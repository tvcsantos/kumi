// The repositories Kumi looks for skills in, as the user added them.

import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { SkillSource } from '@shared/skill';
import { atomicWrite, readTextOrNull } from '../config-io/fs';

export type SourceLocation = Pick<SkillSource, 'repo' | 'ref' | 'path'>;

const HOW = 'Enter owner/repo or a GitHub link, e.g. anthropics/skills';
/** Underscores appear in the names of company-managed accounts. */
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9_-]{0,98}[A-Za-z0-9_])?$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;

function repoName(owner: string, name: string): string {
  const repo = name.replace(/\.git$/i, '');
  if (!OWNER.test(owner) || !REPO.test(repo) || /^\.+$/.test(repo)) throw new Error(`"${owner}/${name}" isn't a GitHub repository name. ${HOW}.`);
  return `${owner}/${repo}`;
}

/** Decodes one part of a link's path. It ends up in a folder path and a URL, so nothing may lead out of it. */
function decodePart(part: string): string {
  let text: string;
  try {
    text = decodeURIComponent(part);
  } catch {
    throw new Error("This link has characters Kumi can't read.");
  }
  if (text === '.' || text === '..' || /[/\\\p{Cc}]/u.test(text)) throw new Error("This link has characters Kumi can't read.");
  return text;
}

/**
 * Reads what the user typed: `owner/repo`, or a GitHub link, optionally to a branch or a folder in it.
 *
 * GitHub links don't say where a branch name with slashes ends (`/tree/feat/x/skills`), so `ref` is the first part and
 * `path` the rest. Whoever has the list of branches can move the boundary.
 */
export function parseSourceLocation(input: string): SourceLocation {
  const text = input.trim();
  if (!text) throw new Error(`${HOW}.`);

  const short = /^([^/\s:@.]+)\/([^/\s:@]+)$/.exec(text);
  if (short) return { repo: repoName(short[1], short[2]) };
  const ssh = /^(?:ssh:\/\/)?git@([^:/\s]+)[:/]([^/\s]+)\/([^/\s]+?)\/?$/i.exec(text);
  if (ssh) {
    if (ssh[1].toLowerCase() !== 'github.com') throw unsupportedHost(ssh[1]);
    return { repo: repoName(ssh[2], ssh[3]) };
  }

  let url: URL;
  try {
    // `github.com/owner/repo`, copied without the `https://`.
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : /^[^/\s]+\.[^/\s]+\//.test(text) ? `https://${text}` : '');
  } catch {
    throw new Error(`Kumi can't read "${text}". ${HOW}.`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`Kumi can't read "${text}". ${HOW}.`);
  if (url.username || url.password) throw new Error("This link has a password or token in it, which Kumi doesn't store. Remove it and try again.");
  if (!/^(?:www\.)?github\.com$/.test(url.hostname) || url.port) throw unsupportedHost(url.host);

  const [owner, name, page, ...rest] = url.pathname.split('/').filter(Boolean).map(decodePart);
  if (!owner || !name) throw new Error(`This link isn't to a repository. ${HOW}.`);
  const repo = repoName(owner, name);
  if (!page) return { repo };
  // A link to the SKILL.md itself means the folder it's in.
  const file = page === 'blob' && rest.length > 1 && rest.at(-1) === 'SKILL.md';
  if ((page !== 'tree' && !file) || !rest.length) throw new Error('This link is to another page of the repository. Use a link to the repository, or to a folder in it.');
  const [ref, ...folders] = file ? rest.slice(0, -1) : rest;
  return { repo, ref, ...(folders.length ? { path: folders.join('/') } : {}) };
}

function unsupportedHost(host: string): Error {
  return new Error(`Kumi can only add repositories from github.com for now, not ${host}.`);
}

/** GitHub ignores case in owner and repository names, but not in branches and folders. */
const sameSource = (a: SourceLocation, b: SourceLocation) => a.repo.toLowerCase() === b.repo.toLowerCase() && a.ref === b.ref && a.path === b.path;

interface SourcesFile {
  version: 1;
  sources: SkillSource[];
}

export class SkillSourceStore {
  private file: SourcesFile | null = null;
  private readonly path: string;

  constructor(dataDir: string) {
    this.path = join(dataDir, 'skill-sources.json');
  }

  private async load(): Promise<SourcesFile> {
    if (!this.file) {
      const parsed = JSON.parse((await readTextOrNull(this.path)) ?? '{}') as Partial<SourcesFile>;
      this.file = { version: 1, sources: parsed.sources ?? [] };
    }
    return this.file;
  }

  /** Writes the new list first, so a failed write doesn't leave Kumi showing something it didn't save. */
  private async save(sources: SkillSource[]) {
    const next: SourcesFile = { version: 1, sources };
    await atomicWrite(this.path, JSON.stringify(next, null, 2) + '\n');
    this.file = next;
  }

  /** In the order they were added. */
  async list(): Promise<SkillSource[]> {
    return (await this.load()).sources.map((s) => ({ ...s }));
  }

  async find(id: string): Promise<SkillSource | undefined> {
    return (await this.list()).find((s) => s.id === id);
  }

  /** Reads what the user typed, without adding it yet. */
  async prepare(location: string): Promise<SkillSource> {
    const source: SkillSource = { id: randomUUID(), ...parseSourceLocation(location), addedAt: new Date().toISOString() };
    await this.checkNew(source);
    return source;
  }

  /** @param source What `prepare` returned, or what the user typed. */
  async add(source: SkillSource | string): Promise<SkillSource> {
    const added = typeof source === 'string' ? await this.prepare(source) : source;
    // Again, as it may have been added in the meantime.
    await this.checkNew(added);
    await this.save([...(await this.load()).sources, added]);
    return { ...added };
  }

  private async checkNew(source: SkillSource): Promise<void> {
    if ((await this.load()).sources.some((s) => sameSource(s, source))) throw new Error(`${source.repo} is already in your list.`);
  }

  /** Skills installed from it stay installed. */
  async remove(id: string): Promise<void> {
    const { sources } = await this.load();
    await this.save(sources.filter((s) => s.id !== id));
  }
}
