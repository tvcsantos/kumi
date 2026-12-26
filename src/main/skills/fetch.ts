// Gets a skill source's latest commit and keeps it unpacked in `<dataDir>/cache/skills/<source>/<commit>/`. Public
// repositories on GitHub come from the same public addresses `git clone` uses, not GitHub's API, whose limit for
// signed-out users is easy to hit. Everything else goes through the user's own Git, and a folder on this computer is
// copied. The last version that worked stays, so browsing works offline.

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type { SkillSource } from '@shared/skill';
import { atomicWrite, readTextOrNull } from '../config-io/fs';
import { download, DownloadError } from '../download';
import { log } from '../log';
import { isInside, realFolder, renameFolder } from './folder';
import { explainGit, Git, GitError, GitMissing } from './git';
import { copyLocalFolder, lookAtFolder } from './local';
import { RepoSnapshot, unpackRepository, type UnpackLimits } from './repository';
import { expandHome, type SourceLocation } from './sources';

const MAX_ARCHIVE_BYTES = 200 * 1024 * 1024;
const MAX_REFS_BYTES = 32 * 1024 * 1024;
const LIMITS: UnpackLimits = { maxBytes: 1024 * 1024 * 1024, maxFiles: 50_000 };
/** For a folder on this computer: far more than skills need, and small enough to notice a wrong folder quickly. */
const FOLDER_LIMITS: UnpackLimits = { maxBytes: 200 * 1024 * 1024, maxFiles: 10_000 };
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

/** Reads the list `git ls-remote` prints. */
export function parseRefLines(text: string): Refs {
  const refs: Refs = new Map();
  for (const line of text.split('\n')) {
    const [commit, name] = line.trimEnd().split('\t');
    if (name && COMMIT.test(commit)) refs.set(name.replace(/\^\{\}$/, ''), commit);
  }
  return refs;
}

/**
 * The commit and folder a source means, and the full name of the branch or tag it comes from. A branch name can contain slashes, and a link doesn't say where it ends, so
 * the first part that is a branch or tag wins. Git doesn't allow both `feat` and `feat/x` as branches.
 */
export function resolveSource(refs: Refs, { repo, ref, path }: SourceLocation): { commit: string; path: string; name: string } {
  if (!ref) {
    const commit = refs.get('HEAD');
    if (!commit) throw new Error(`${repo} has no commits yet.`);
    return { commit, path: path ?? '', name: 'HEAD' };
  }
  const parts = [ref, ...(path ? path.split('/') : [])];
  for (const kind of ['refs/heads/', 'refs/tags/']) {
    for (let n = 1; n <= parts.length; n++) {
      const name = kind + parts.slice(0, n).join('/');
      const commit = refs.get(name);
      if (commit) return { commit, path: parts.slice(n).join('/'), name };
    }
  }
  if (COMMIT.test(ref)) return { commit: ref, path: path ?? '', name: ref };
  throw new Error(`${repo} has no branch or tag called "${ref}".`);
}

function explain(e: unknown, repo: string): Error {
  if (!(e instanceof DownloadError)) return e as Error;
  if (e.status === 404) return new Error(`Kumi can't find ${repo} on GitHub. Check the name.`);
  if (e.status === 403 || e.status === 429) return new Error('GitHub is limiting requests from your network. Try again in a few minutes.');
  if (e.status) return new Error(`GitHub had a problem (error ${e.status}). Try again in a few minutes.`);
  return new Error(`Kumi couldn't reach GitHub (${e.message.split(': ').at(-1)}). Check your connection and try again.`);
}

/** What `current.json` holds: the last commit that worked. */
interface Current {
  commit: string;
  path: string;
  checkedAt: number;
  /** For a private repository on GitHub: the address Git could sign in to. */
  address?: string;
  /** For a folder: what `lookAtFolder` saw. */
  signature?: string;
}

/** The latest version of a source, on disk. */
interface Latest extends Omit<Current, 'commit' | 'checkedAt'> {
  snapshot: RepoSnapshot;
}

/** Puts a version of a source in a folder that doesn't exist yet, and returns its commit. */
type Fetch = (dir: string) => Promise<string>;

export interface FetchedSource {
  snapshot: RepoSnapshot;
  /** Folder to look for skills in; empty for the whole repository. */
  path: string;
  /** Set when the latest version couldn't be fetched, so this is the last one that could. Says why. */
  problem?: string;
}

export interface SkillRepositoriesOptions {
  dataDir: string;
  home?: string;
  git?: Git;
  fetch?: typeof fetch;
  limits?: UnpackLimits;
  now?: () => number;
}

export class SkillRepositories {
  private readonly root: string;
  private readonly home: string;
  private readonly git: Git;
  private readonly fetchImpl: typeof fetch;
  private readonly limits: UnpackLimits;
  private readonly now: () => number;
  private readonly inflight = new Map<string, Promise<FetchedSource>>();
  /** Commits handed out since Kumi started: kept by cleanup, as a wizard may be about to install from them. */
  private readonly pinned = new Set<string>();

  constructor(opts: SkillRepositoriesOptions) {
    this.root = join(opts.dataDir, 'cache', 'skills');
    this.home = opts.home ?? homedir();
    this.git = opts.git ?? new Git({ maxBytes: MAX_ARCHIVE_BYTES });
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
   * @param opts.refresh Look for a newer version even if Kumi did a moment ago.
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
    // A negative age means the clock was moved back. A folder is on this computer, so Kumi always looks.
    if (current && last && !refresh && source.kind !== 'folder' && age >= 0 && age < FRESH_MS) return { snapshot: last, path: current.path };
    try {
      const { snapshot, ...rest } = await this.latest(source, current, refresh);
      const { path } = rest;
      if (path && !snapshot.hasFolder(path)) throw new Error(`There's no folder "${path}" in ${source.repo}.`);
      const next: Current = { commit: snapshot.commit, ...rest, checkedAt: this.now() };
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

  private async latest(source: SkillSource, current: Current | null, refresh: boolean): Promise<Latest> {
    if (source.kind === 'folder') return this.latestFolder(source, refresh ? null : current);
    if (source.kind !== 'git') return this.latestOnGitHub(source, current?.address);
    const address = source.address!;
    return this.latestWithGit(source, address).catch((e: unknown) => {
      throw explainGit(e, source.repo, address);
    });
  }

  private async latestOnGitHub(source: SkillSource, address?: string): Promise<Latest> {
    const { repo } = source;
    let refs: Refs;
    try {
      const url = `https://github.com/${repo}.git/info/refs?service=git-upload-pack`;
      refs = parseRefs(await download(this.fetchImpl, url, { what: 'list of branches', maxBytes: MAX_REFS_BYTES, timeoutMs: REFS_TIMEOUT_MS }));
    } catch (e) {
      // GitHub asks for a sign-in, rather than say that a repository doesn't exist.
      if (e instanceof DownloadError && (e.status === 401 || e.status === 404)) return this.latestPrivate(source, address);
      throw e;
    }
    const { commit, path } = resolveSource(refs, source);
    const snapshot = await this.need(source.id, commit, async (dir) => {
      const url = `https://github.com/${repo}/archive/${commit}.tar.gz`;
      await unpackRepository(await download(this.fetchImpl, url, { what: 'repository', maxBytes: MAX_ARCHIVE_BYTES, timeoutMs: ARCHIVE_TIMEOUT_MS }), dir, this.limits);
      return commit;
    });
    return { snapshot, path };
  }

  /** A repository GitHub doesn't show to everyone. People set up Git to sign in over https or ssh, so Kumi tries both. */
  private async latestPrivate(source: SkillSource, worked?: string): Promise<Latest> {
    const { repo } = source;
    const addresses = [`https://github.com/${repo}.git`, `git@github.com:${repo}.git`];
    if (worked === addresses[1]) addresses.reverse();
    for (const address of addresses) {
      try {
        return { ...(await this.latestWithGit(source, address)), address };
      } catch (e) {
        if (e instanceof GitMissing) throw new Error(`Kumi can't find ${repo} on GitHub. Check the name. If it's private, Kumi needs Git to read it: install it from https://git-scm.com, then try again.`);
        if (!(e instanceof GitError)) throw e;
        void log('info', 'skills', `Git couldn't read ${address}: ${e.output.slice(0, 500)}`);
      }
    }
    throw new Error(`Kumi can't find ${repo} on GitHub. Check the name. If it's private, check that "git clone ${addresses[0]}" works in a terminal.`);
  }

  private async latestWithGit(source: SkillSource, address: string): Promise<Latest> {
    const { commit, path, name } = resolveSource(parseRefLines(await this.git.listRefs(address)), source);
    const snapshot = await this.need(source.id, commit, async (dir) => {
      const bare = `${dir}-git`;
      try {
        const arrived = await this.git.fetch(address, name, bare);
        await unpackRepository(this.git.archive(bare, arrived), dir, this.limits);
        return arrived;
      } catch (e) {
        // Git could sign in, so another address wouldn't help.
        throw explainGit(e, source.repo, address);
      } finally {
        await fs.rm(bare, { recursive: true, force: true });
      }
    });
    return { snapshot, path };
  }

  private async latestFolder(source: SkillSource, current: Current | null): Promise<Latest> {
    const folder = resolve(expandHome(source.repo, this.home));
    // Its own copies would be in there, with one more each time.
    if (isInside(await realFolder(folder), await realFolder(this.root))) throw new Error(`Kumi keeps its own files in ${source.repo}. Use the folder your skills are in.`);
    const look = await lookAtFolder(folder, source.repo, FOLDER_LIMITS);
    const copy: Fetch = (dir) => copyLocalFolder(look, source.repo, dir);
    const { signature } = look;
    // Its version is only known once it's copied.
    const snapshot = current?.signature === signature ? await this.need(source.id, current.commit, copy) : await this.store(source.id, copy);
    return { snapshot, path: '', signature };
  }

  private async need(sourceId: string, commit: string, fetch: Fetch): Promise<RepoSnapshot> {
    return (await this.open(sourceId, commit)) ?? (await this.store(sourceId, fetch));
  }

  /** Runs `fetch` in a temporary folder, and moves what it made to where `open` looks for it. */
  private async store(sourceId: string, fetch: Fetch): Promise<RepoSnapshot> {
    const tmp = this.dirFor(sourceId, `.tmp-${randomUUID()}`);
    try {
      const commit = await fetch(tmp);
      // The same version may be here already.
      const known = await this.open(sourceId, commit);
      if (known) return known;
      const dir = this.dirFor(sourceId, commit);
      // Left over from an unpack that never finished.
      await fs.rm(dir, { recursive: true, force: true });
      await renameFolder(tmp, dir);
      const snapshot = await this.open(sourceId, commit);
      if (!snapshot) throw new Error("Kumi couldn't read back the repository it downloaded.");
      return snapshot;
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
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
