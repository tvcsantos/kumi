// The places Kumi looks for skills in, as the user added them: repositories on GitHub or any other Git host, and
// folders on this computer.

import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import type { SkillRecord, SkillSource } from '@shared/skill';
import { atomicWrite, readTextOrNull } from '../config-io/fs';
import { isInside } from './folder';

export type SourceLocation = Pick<SkillSource, 'kind' | 'repo' | 'address' | 'ref' | 'path'>;

const HOW = 'Enter owner/repo, a link to a Git repository or a folder, e.g. anthropics/skills';
/** Underscores appear in the names of company-managed accounts. */
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9_-]{0,98}[A-Za-z0-9_])?$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
/** Neither may start with `-`, which programs would read as an option. The host can be an alias from `~/.ssh/config`. */
const HOST = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/;
const USER = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;

const unreadable = () => new Error("This link has characters Kumi can't read.");
const cantRead = (text: string) => new Error(`Kumi can't read "${text}". ${HOW}.`);
const withoutGit = (name: string) => name.replace(/\.git$/i, '');

function repoName(owner: string, name: string): string {
  const repo = withoutGit(name);
  if (!OWNER.test(owner) || !REPO.test(repo) || /^\.+$/.test(repo)) throw new Error(`"${owner}/${name}" isn't a GitHub repository name. ${HOW}.`);
  return `${owner}/${repo}`;
}

/** Decodes one part of a link's path. It ends up in a folder path and a URL, so nothing may lead out of it. */
function decodePart(part: string): string {
  let text: string;
  try {
    text = decodeURIComponent(part);
  } catch {
    throw unreadable();
  }
  if (text === '.' || text === '..' || /[/\\\p{Cc}]/u.test(text)) throw unreadable();
  return text;
}

const pathParts = (path: string) => path.split('/').filter(Boolean).map(decodePart);

/**
 * Reads what the user typed: `owner/repo` on GitHub, a link to a repository, optionally to a branch or a folder in it,
 * or a folder on this computer.
 *
 * Links don't say where a branch name with slashes ends (`/tree/feat/x/skills`), so `ref` is the first part and `path`
 * the rest. Whoever has the list of branches can move the boundary.
 */
export function parseSourceLocation(input: string, home = homedir()): SourceLocation {
  // Windows copies a path with quotes around it.
  const text = input.trim().replace(/^"(.*)"$/, '$1');
  if (!text) throw new Error(`${HOW}.`);

  if (/^~(?:[/\\]|$)/.test(text) || isAbsolute(text)) return { kind: 'folder', repo: shortenHome(resolve(expandHome(text, home)), home) };

  const short = /^([^/\s:@.~]+)\/([^/\s:@]+)$/.exec(text);
  if (short) return { repo: repoName(short[1], short[2]) };

  const ssh = /^([^@:/\s]+)@([^:/\s]+):(?!\/\/)(\S+)$/.exec(text);
  if (ssh) return sshLocation(ssh[1], ssh[2], ssh[3], text.replace(/\/$/, ''));

  let url: URL;
  try {
    // `github.com/owner/repo`, copied without the `https://`.
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : /^[^/\s]+\.[^/\s]+\//.test(text) ? `https://${text}` : '');
  } catch {
    throw cantRead(text);
  }
  if (url.password) throw new Error("This link has a password or token in it, which Kumi doesn't store. Remove it and try again.");
  if (url.protocol === 'ssh:') return sshLocation(url.username || 'git', url.host, url.pathname, `ssh://${url.username || 'git'}@${url.host}${url.pathname.replace(/\/$/, '')}`);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw cantRead(text);
  if (/^(?:www\.)?github\.com$/.test(url.hostname) && !url.port) return githubLocation(url);
  if (url.protocol === 'http:') throw new Error('Kumi only downloads skills over a secure connection. Use the https or ssh link of this repository.');
  return webLocation(url);
}

function sshLocation(user: string, host: string, path: string, address: string): SourceLocation {
  if (!USER.test(user) || !HOST.test(host.replace(/:\d+$/, ''))) throw unreadable();
  const parts = pathParts(path);
  if (!parts.length) throw new Error(`This link isn't to a repository. ${HOW}.`);
  if (host.toLowerCase() === 'github.com' && parts.length === 2) return { repo: repoName(parts[0], parts[1]) };
  return { kind: 'git', repo: withoutGit([host.toLowerCase(), ...parts].join('/')), address };
}

/** The branch and folder in a link such as `/tree/main/skills/pdf`. A link to the SKILL.md itself means the folder it's in. */
function refAndPath(page: string, rest: string[]): Pick<SourceLocation, 'ref' | 'path'> {
  const file = page !== 'tree' && rest.length > 1 && rest.at(-1) === 'SKILL.md';
  if ((page === 'blob' && !file) || !['tree', 'blob', 'src'].includes(page) || !rest.length) {
    throw new Error('This link is to another page of the repository. Use a link to the repository, or to a folder in it.');
  }
  const [ref, ...folders] = file ? rest.slice(0, -1) : rest;
  return { ref, ...(folders.length ? { path: folders.join('/') } : {}) };
}

function githubLocation(url: URL): SourceLocation {
  // Without a password it may still be a token, which the user would expect Kumi to use.
  if (url.username) throw new Error("This link has a password or token in it, which Kumi doesn't store. Remove it and try again.");
  const [owner, name, page, ...rest] = pathParts(url.pathname);
  if (!owner || !name) throw new Error(`This link isn't to a repository. ${HOW}.`);
  const repo = repoName(owner, name);
  return page ? { repo, ...refAndPath(page === 'src' ? '' : page, rest) } : { repo };
}

/** A link to any other host. The user name that Bitbucket and Azure DevOps put in theirs is left out: Git knows its own. */
function webLocation(url: URL): SourceLocation {
  if (!HOST.test(url.hostname)) throw unreadable();
  const parts = pathParts(url.pathname);
  let size = parts.length;
  let place: Pick<SourceLocation, 'ref' | 'path'> = {};
  const dash = parts.indexOf('-');
  const azure = parts.indexOf('_git');
  if (dash > 0) {
    // GitLab, whose repositories can be any number of groups deep: `/group/team/repo/-/tree/main/skills`.
    size = dash;
    place = refAndPath(parts[dash + 1] ?? '', parts.slice(dash + 2));
  } else if (azure >= 0) {
    // Azure DevOps: `/org/project/_git/repo?path=/skills&version=GBmain`.
    size = azure + 2;
    const version = /^G[BTC](.+)$/.exec(url.searchParams.get('version') ?? '')?.[1];
    const folder = (url.searchParams.get('path') ?? '').split('/').filter(Boolean);
    if (folder.at(-1) === 'SKILL.md') folder.pop();
    if (folder.some((p) => p === '..' || p === '.' || /[\\\p{Cc}]/u.test(p))) throw unreadable();
    place = { ...(version ? { ref: version } : {}), ...(folder.length ? { path: folder.join('/') } : {}) };
  } else if (parts.length > 3 && ['tree', 'blob', 'src'].includes(parts[2])) {
    // GitHub Enterprise: `/owner/repo/tree/main/skills`; Bitbucket: `/src/main/skills`; Gitea: `/src/branch/main/skills`.
    size = 2;
    const named = parts[2] === 'src' && url.hostname !== 'bitbucket.org' && ['branch', 'tag', 'commit'].includes(parts[3]);
    place = refAndPath(parts[2], parts.slice(named ? 4 : 3));
  }
  const repo = parts.slice(0, size);
  if (!repo.length || (azure >= 0 && repo.length < azure + 2)) throw new Error(`This link isn't to a repository. ${HOW}.`);
  return { kind: 'git', repo: withoutGit([url.host, ...repo].join('/')), address: `https://${url.host}/${repo.map(encodeURIComponent).join('/')}`, ...place };
}

/** `~/code/skills`, which is shorter to read and keeps the user's name out of the window. */
function shortenHome(path: string, home: string): string {
  return path !== home && isInside(home, path) ? join('~', relative(home, path)) : path;
}

/** The folder on disk that `~` paths stand for. */
export const expandHome = (path: string, home: string) => (/^~(?:[/\\]|$)/.test(path) ? join(home, path.slice(1)) : path);

/** The web page of a skill's folder, in the version shown. Undefined where Kumi doesn't know the host's links. */
export function skillPage({ kind, repo, address }: SourceLocation, commit: string, path: string): string | undefined {
  if (kind === 'folder') return undefined;
  const folder = path ? `/${path.split('/').map(encodeURIComponent).join('/')}` : '';
  if (kind !== 'git') return `https://github.com/${repo}/tree/${commit}${folder}`;
  const [host, ...parts] = repo.split('/');
  const base = `https://${host}/${parts.map(encodeURIComponent).join('/')}`;
  // GitHub Enterprise Cloud, for companies with an address of their own.
  if (host.endsWith('.ghe.com')) return `${base}/tree/${commit}${folder}`;
  if (host === 'gitlab.com' || host.startsWith('gitlab.')) return `${base}/-/tree/${commit}${folder}`;
  if (host === 'bitbucket.org') return `${base}/src/${commit}${folder}`;
  if (host === 'codeberg.org') return `${base}/src/commit/${commit}${folder}`;
  // Over ssh, the host may be an alias or have no website at all.
  return address?.startsWith('https:') ? base : undefined;
}

/** GitHub ignores case in owner and repository names, but not in branches and folders. */
const sameRepo = (a: SourceLocation, b: SourceLocation) => a.kind === b.kind && (a.kind ? a.repo === b.repo : a.repo.toLowerCase() === b.repo.toLowerCase());
const sameSource = (a: SourceLocation, b: SourceLocation) => sameRepo(a, b) && a.ref === b.ref && a.path === b.path;

function checkNew(sources: SkillSource[], source: SkillSource): void {
  if (sources.some((s) => sameSource(s, source))) throw new Error(`${source.repo} is already in your list.`);
}

interface SourcesFile {
  version: 1;
  sources: SkillSource[];
}

export class SkillSourceStore {
  private file: SourcesFile | null = null;
  private readonly path: string;
  private last: Promise<unknown> = Promise.resolve();

  constructor(
    dataDir: string,
    private readonly home = homedir(),
  ) {
    this.path = join(dataDir, 'skill-sources.json');
  }

  private async load(): Promise<SourcesFile> {
    if (!this.file) {
      const parsed = JSON.parse((await readTextOrNull(this.path)) ?? '{}') as Partial<SourcesFile>;
      this.file = { version: 1, sources: parsed.sources ?? [] };
    }
    return this.file;
  }

  /** One change at a time: two at once would each save a list without the other's change. */
  private change(edit: (sources: SkillSource[]) => SkillSource[]): Promise<void> {
    const run = this.last.then(async () => {
      const next: SourcesFile = { version: 1, sources: edit((await this.load()).sources) };
      // Written first, so a failed write doesn't leave Kumi showing something it didn't save.
      await atomicWrite(this.path, JSON.stringify(next, null, 2) + '\n');
      this.file = next;
    });
    this.last = run.catch(() => undefined);
    return run;
  }

  /** In the order they were added. */
  async list(): Promise<SkillSource[]> {
    return (await this.load()).sources.map((s) => ({ ...s }));
  }

  async find(id: string): Promise<SkillSource | undefined> {
    return (await this.list()).find((s) => s.id === id);
  }

  /** The source an installed skill came from. One that was removed and added again has another id. */
  async findFor({ sourceId, repo, ref }: SkillRecord['source']): Promise<SkillSource | undefined> {
    const sources = await this.list();
    return sources.find((s) => s.id === sourceId) ?? sources.find((s) => sameRepo(s, { kind: s.kind, repo }) && s.ref === ref);
  }

  /** Reads what the user typed, without adding it yet. */
  async prepare(location: string): Promise<SkillSource> {
    const source: SkillSource = { id: randomUUID(), ...parseSourceLocation(location, this.home), addedAt: new Date().toISOString() };
    checkNew((await this.load()).sources, source);
    return source;
  }

  /** @param source What `prepare` returned, or what the user typed. */
  async add(source: SkillSource | string): Promise<SkillSource> {
    const added = typeof source === 'string' ? await this.prepare(source) : source;
    await this.change((sources) => {
      // Again, as it may have been added in the meantime.
      checkNew(sources, added);
      return [...sources, added];
    });
    return { ...added };
  }

  /** Skills installed from it stay installed. */
  async remove(id: string): Promise<void> {
    await this.change((sources) => sources.filter((s) => s.id !== id));
  }
}
