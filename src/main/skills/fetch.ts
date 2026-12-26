// Gets a skill source's latest commit from GitHub and keeps it unpacked in `<dataDir>/cache/skills/<source>/<commit>/`.
// It uses the same public addresses as `git clone`, not GitHub's API, whose limit for signed-out users is easy to hit.
// The last commit that worked stays, so browsing works offline.

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import type { SkillSource } from '@shared/skill';
import { atomicWrite, readTextOrNull } from '../config-io/fs';
import { download, DownloadError } from '../download';
import { log } from '../log';
import { renameFolder } from './folder';
import { RepoSnapshot, unpackRepository, type UnpackLimits } from './repository';
import type { SourceLocation } from './sources';

const MAX_ARCHIVE_BYTES = 200 * 1024 * 1024;
const MAX_REFS_BYTES = 32 * 1024 * 1024;
const LIMITS: UnpackLimits = { maxBytes: 1024 * 1024 * 1024, maxFiles: 50_000 };
const REFS_TIMEOUT_MS = 25_000;
const ARCHIVE_TIMEOUT_MS = 5 * 60 * 1000;
/** How long an answer about the latest commit is trusted. */
const FRESH_MS = 10 * 60 * 1000;

/** SHA-1, or SHA-256 in repositories that use it. */
const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const SOURCE_ID = /^[A-Za-z0-9-]+$/;

/** Commits by ref name: `HEAD`, `refs/heads/main`, `refs/tags/v1`. */
export type Refs = Map<string, string>;

/** Reads Git's list of refs: lines that each start with their length as four hex digits. */
export function parseRefs(data: Uint8Array): Refs {
  const buf = Buffer.from(data);
  const refs: Refs = new Map();
  for (let at = 0; at + 4 <= buf.length; ) {
    const digits = buf.toString('latin1', at, at + 4);
    const length = /^[0-9a-f]{4}$/i.test(digits) ? parseInt(digits, 16) : NaN;
    // 0000 only separates sections.
    if (length === 0) {
      at += 4;
      continue;
    }
    if (!(length >= 4) || at + length > buf.length) throw new Error("GitHub sent a list of branches Kumi can't read.");
    // The first ref is followed by a NUL and what the server supports.
    const line = buf.toString('utf8', at + 4, at + length).split('\0')[0].trimEnd();
    at += length;
    const space = line.indexOf(' ');
    const commit = line.slice(0, space);
    if (!COMMIT.test(commit)) continue;
    // `refs/tags/v1^{}` is the commit an annotated tag stands for, listed after the tag itself.
    refs.set(line.slice(space + 1).replace(/\^\{\}$/, ''), commit);
  }
  return refs;
}

/**
 * The commit and folder a source means. A branch name can contain slashes, and a link doesn't say where it ends, so
 * the first part that is a branch or tag wins. Git doesn't allow both `feat` and `feat/x` as branches.
 */
export function resolveSource(refs: Refs, { repo, ref, path }: SourceLocation): { commit: string; path: string } {
  if (!ref) {
    const commit = refs.get('HEAD');
    if (!commit) throw new Error(`${repo} has no commits yet.`);
    return { commit, path: path ?? '' };
  }
  const parts = [ref, ...(path ? path.split('/') : [])];
  for (const kind of ['refs/heads/', 'refs/tags/']) {
    for (let n = 1; n <= parts.length; n++) {
      const commit = refs.get(kind + parts.slice(0, n).join('/'));
      if (commit) return { commit, path: parts.slice(n).join('/') };
    }
  }
  if (COMMIT.test(ref)) return { commit: ref, path: path ?? '' };
  throw new Error(`${repo} has no branch or tag called "${ref}".`);
}

function explain(e: unknown, repo: string): Error {
  if (!(e instanceof DownloadError)) return e as Error;
  // GitHub asks for a sign-in, rather than say that a repository doesn't exist.
  if (e.status === 401 || e.status === 404) return new Error(`Kumi can't find ${repo} on GitHub. Check the name. Private repositories aren't supported yet.`);
  if (e.status === 403 || e.status === 429) return new Error('GitHub is limiting requests from your network. Try again in a few minutes.');
  if (e.status) return new Error(`GitHub had a problem (error ${e.status}). Try again in a few minutes.`);
  return new Error(`Kumi couldn't reach GitHub (${e.message.split(': ').at(-1)}). Check your connection and try again.`);
}

/** What `current.json` holds: the last commit that worked. */
interface Current {
  commit: string;
  path: string;
  checkedAt: number;
}

export interface FetchedSource {
  snapshot: RepoSnapshot;
  /** Folder to look for skills in; empty for the whole repository. */
  path: string;
  /** Set when the latest version couldn't be fetched, so this is the last one that could. Says why. */
  problem?: string;
}

export interface SkillRepositoriesOptions {
  dataDir: string;
  fetch?: typeof fetch;
  limits?: UnpackLimits;
  now?: () => number;
}

export class SkillRepositories {
  private readonly root: string;
  private readonly fetchImpl: typeof fetch;
  private readonly limits: UnpackLimits;
  private readonly now: () => number;
  private readonly inflight = new Map<string, Promise<FetchedSource>>();
  /** Commits handed out since Kumi started: kept by cleanup, as a wizard may be about to install from them. */
  private readonly pinned = new Set<string>();

  constructor(opts: SkillRepositoriesOptions) {
    this.root = join(opts.dataDir, 'cache', 'skills');
    this.fetchImpl = opts.fetch ?? fetch;
    this.limits = opts.limits ?? LIMITS;
    this.now = opts.now ?? Date.now;
  }

  private dirFor(sourceId: string, ...rest: string[]): string {
    if (!SOURCE_ID.test(sourceId)) throw new Error('Invalid source id.');
    return join(this.root, sourceId, ...rest);
  }

  /** A commit that was fetched before, or null when it's no longer on disk. */
  async open(sourceId: string, commit: string): Promise<RepoSnapshot | null> {
    if (!COMMIT.test(commit)) throw new Error('Invalid commit.');
    const snapshot = await RepoSnapshot.open(this.dirFor(sourceId, commit), commit);
    if (snapshot) this.pinned.add(`${sourceId}/${commit}`);
    return snapshot;
  }

  /**
   * The source's latest commit, downloaded unless it's already here. Falls back to the last one that worked, and throws
   * only when there is none.
   * @param opts.refresh Ask GitHub even if Kumi did a moment ago.
   */
  get(source: SkillSource, opts: { refresh?: boolean } = {}): Promise<FetchedSource> {
    const running = this.inflight.get(source.id);
    if (running) return running;
    const job = this.load(source, !!opts.refresh).finally(() => this.inflight.delete(source.id));
    this.inflight.set(source.id, job);
    return job;
  }

  private async load(source: SkillSource, refresh: boolean): Promise<FetchedSource> {
    const current = await this.current(source.id);
    const last = current && (await this.open(source.id, current.commit));
    const age = current ? this.now() - current.checkedAt : Infinity;
    // A negative age means the clock was moved back.
    if (current && last && !refresh && age >= 0 && age < FRESH_MS) return { snapshot: last, path: current.path };
    try {
      const { commit, path } = resolveSource(await this.refs(source.repo), source);
      const snapshot = (await this.open(source.id, commit)) ?? (await this.fetchCommit(source, commit));
      if (path && !snapshot.hasFolder(path)) throw new Error(`There's no folder "${path}" in ${source.repo}.`);
      const next: Current = { commit, path, checkedAt: this.now() };
      await atomicWrite(this.dirFor(source.id, 'current.json'), JSON.stringify(next) + '\n');
      return { snapshot, path };
    } catch (e) {
      const error = explain(e, source.repo);
      void log('warn', 'skills', `Couldn't fetch ${source.repo}: ${(e as Error).message}`);
      if (!current || !last) throw error;
      return { snapshot: last, path: current.path, problem: error.message };
    }
  }

  private async current(sourceId: string): Promise<Current | null> {
    try {
      const parsed = JSON.parse((await readTextOrNull(this.dirFor(sourceId, 'current.json'))) ?? 'null') as Current | null;
      return parsed && COMMIT.test(parsed.commit) ? parsed : null;
    } catch {
      return null;
    }
  }

  private async refs(repo: string): Promise<Refs> {
    const url = `https://github.com/${repo}.git/info/refs?service=git-upload-pack`;
    return parseRefs(await download(this.fetchImpl, url, { what: 'list of branches', maxBytes: MAX_REFS_BYTES, timeoutMs: REFS_TIMEOUT_MS }));
  }

  private async fetchCommit(source: SkillSource, commit: string): Promise<RepoSnapshot> {
    const url = `https://github.com/${source.repo}/archive/${commit}.tar.gz`;
    const archive = await download(this.fetchImpl, url, { what: 'repository', maxBytes: MAX_ARCHIVE_BYTES, timeoutMs: ARCHIVE_TIMEOUT_MS });
    const dir = this.dirFor(source.id, commit);
    const tmp = this.dirFor(source.id, `.tmp-${randomUUID()}`);
    try {
      await unpackRepository(archive, tmp, this.limits);
      // Left over from an unpack that never finished.
      await fs.rm(dir, { recursive: true, force: true });
      await renameFolder(tmp, dir);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
    const snapshot = await this.open(source.id, commit);
    if (!snapshot) throw new Error("Kumi couldn't read back the repository it downloaded.");
    return snapshot;
  }

  /** Deletes everything downloaded for a source. */
  async forget(sourceId: string): Promise<void> {
    const dir = this.dirFor(sourceId);
    // Let a download that's still running finish, or it would write to the folder again.
    await this.inflight.get(sourceId)?.catch(() => undefined);
    for (const key of this.pinned) if (key.startsWith(`${sourceId}/`)) this.pinned.delete(key);
    await fs.rm(dir, { recursive: true, force: true });
  }

  /** Deletes the copies of removed sources, old commits, and leftovers of interrupted downloads. */
  async cleanup(sourceIds: string[]): Promise<void> {
    for (const id of await fs.readdir(this.root).catch(() => [] as string[])) {
      if (!SOURCE_ID.test(id) || this.inflight.has(id)) continue;
      if (!sourceIds.includes(id)) {
        await fs.rm(join(this.root, id), { recursive: true, force: true });
        continue;
      }
      const current = await this.current(id);
      for (const name of await fs.readdir(join(this.root, id))) {
        if (name === 'current.json' || name === current?.commit || this.pinned.has(`${id}/${name}`)) continue;
        await fs.rm(join(this.root, id, name), { recursive: true, force: true });
      }
    }
  }
}
