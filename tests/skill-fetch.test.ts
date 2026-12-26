import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { Header } from 'tar';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SkillSource } from '@shared/skill';
import { parseRefs, resolveSource, SkillRepositories } from '../src/main/skills/fetch';
import { Git, GitMissing } from '../src/main/skills/git';
import { RepoSnapshot, unpackRepository } from '../src/main/skills/repository';

const windows = process.platform === 'win32';
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const LIMITS = { maxBytes: 10_000, maxFiles: 50 };

type Entry = { path: string; text?: string; mode?: number; link?: string; type?: 'File' | 'SymbolicLink' | 'Directory' | 'FIFO' | 'Link' };

/** A tar file byte for byte, so tests can hold paths no packing tool would write. */
function tar(entries: Entry[]): Buffer {
  const parts: Uint8Array[] = [];
  for (const e of entries) {
    const body = Buffer.from(e.text ?? '');
    const block = new Uint8Array(512);
    new Header({ path: e.path, mode: e.mode ?? 0o644, size: body.length, type: e.type ?? (e.link !== undefined ? 'SymbolicLink' : 'File'), linkpath: e.link, mtime: new Date(0) }).encode(block, 0);
    parts.push(block, body, new Uint8Array((512 - (body.length % 512)) % 512));
  }
  return Buffer.concat([...parts, new Uint8Array(1024)]);
}
const archive = (entries: Entry[]) => gzipSync(tar(entries.map((e) => ({ ...e, path: `skills-abc/${e.path}` }))));
const skill = (name: string) => `---\nname: ${name}\ndescription: d\n---\n`;

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(join(tmpdir(), 'kumi-skill-fetch-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

const unpack = async (data: Uint8Array, limits = LIMITS) => {
  const dir = join(root, 'repo');
  await unpackRepository(data, dir, limits);
  return (await RepoSnapshot.open(dir, A))!;
};
const names = (snapshot: RepoSnapshot, folder: string) => snapshot.list(folder).map((f) => f.path).sort();

describe('unpackRepository', () => {
  it('writes the files, without the folder around them', async () => {
    const repo = await unpack(archive([{ path: '', type: 'Directory' }, { path: 'pdf/SKILL.md', text: skill('pdf') }, { path: 'pdf/scripts/run.sh', text: 'echo hi', mode: 0o775 }]));
    expect(repo.allFiles()).toEqual([
      { path: 'pdf/SKILL.md', size: skill('pdf').length, executable: false },
      { path: 'pdf/scripts/run.sh', size: 7, executable: true },
    ]);
    expect(await fs.readFile(repo.diskPath('pdf/SKILL.md'), 'utf8')).toBe(skill('pdf'));
    if (!windows) expect((await fs.stat(repo.diskPath('pdf/scripts/run.sh'))).mode & 0o777).toBe(0o755);
  });

  it('writes a file bigger than one read', async () => {
    const text = 'x'.repeat(3 * 1024 * 1024);
    const repo = await unpack(archive([{ path: 'big.txt', text }]), { maxBytes: 4 * 1024 * 1024, maxFiles: 5 });
    expect(await fs.readFile(repo.diskPath('big.txt'), 'utf8')).toBe(text);
  });

  it.each(['skills-abc/../../evil.md', 'skills-abc/pdf/../../../evil.md', 'skills-abc//..//evil.md', 'skills-abc/C:/evil.md'])('refuses a file outside its folder (%s)', async (path) => {
    await expect(unpack(gzipSync(tar([{ path, text: 'x' }])))).rejects.toThrow(/file outside its folder/);
    expect((await fs.readdir(root, { recursive: true })).filter((n) => n.includes('evil'))).toEqual([]);
  });

  it('creates no link, so nothing can be written through one', async () => {
    const outside = join(root, 'outside');
    await fs.mkdir(outside);
    await unpack(archive([{ path: 'way-out', link: outside }, { path: 'way-out/evil.md', text: 'x' }]));
    expect(await fs.readdir(outside)).toEqual([]);
    const found = await fs.readdir(join(root, 'repo'), { recursive: true, withFileTypes: true });
    expect(found.filter((e) => e.isSymbolicLink())).toEqual([]);
  });

  it('refuses one that is too big or has too many files', async () => {
    await expect(unpack(archive([{ path: 'big', text: 'x'.repeat(200_000) }]))).rejects.toThrow('unpacks to more than Kumi accepts');
    await expect(unpack(archive(Array.from({ length: 51 }, (_, i) => ({ path: `f${i}` }))), LIMITS)).rejects.toThrow('unpacks to more than Kumi accepts');
  });

  it.each([
    ['not an archive', Buffer.from('<html>Not found</html>')],
    ['a gzip file of something else', gzipSync(Buffer.from('hello'.repeat(300)))],
    ['a gzip file inside another', gzipSync(archive([{ path: 'a', text: 'x' }]))],
    ['a download that stopped halfway', archive([{ path: 'a', text: 'some text' }]).subarray(0, 60)],
    ['an archive that ends inside a file', gzipSync(tar([{ path: 'r/a', text: 'x'.repeat(2000) }]).subarray(0, 1024))],
    ['nothing', Buffer.alloc(0)],
  ])('refuses %s', async (_label, data) => {
    await expect(unpack(data)).rejects.toThrow(/damaged or isn't an archive/);
  });

  it("notes files it can't store, and refuses only the skills that need them", async () => {
    const repo = await unpack(archive([{ path: 'odd/SKILL.md', text: 'x' }, { path: 'odd/pipe', type: 'FIFO' }, { path: 'odd2/a\\b', text: 'x' }, { path: 'good/SKILL.md', text: 'x' }]));
    expect(() => repo.list('odd')).toThrow(`can't store the file "pipe"`);
    expect(() => repo.list('odd2')).toThrow("can't store the file");
    expect(names(repo, 'good')).toEqual(['SKILL.md']);
  });

  it("never lets a name that differs only in case replace a file", async () => {
    const repo = await unpack(archive([{ path: 'pdf/README.md', text: 'first' }, { path: 'pdf/readme.md', text: 'second' }]));
    expect(await fs.readFile(repo.diskPath('pdf/README.md'), 'utf8')).toBe('first');
    // Disks that tell them apart keep both; the others refuse the skill.
    if (repo.allFiles().length === 1) expect(() => repo.list('pdf')).toThrow(/can't store the file/);
    else expect(await fs.readFile(repo.diskPath('pdf/readme.md'), 'utf8')).toBe('second');
  });

  it("doesn't open a commit that wasn't finished", async () => {
    await fs.mkdir(join(root, 'half', 'files'), { recursive: true });
    expect(await RepoSnapshot.open(join(root, 'half'), A)).toBeNull();
    await fs.writeFile(join(root, 'half', 'snapshot.json'), '{"files": [');
    expect(await RepoSnapshot.open(join(root, 'half'), A)).toBeNull();
  });
});

describe('links in a repository', () => {
  it('follows links to files and folders inside it', async () => {
    const repo = await unpack(
      archive([
        { path: 'plugins/azure/skills/blob/SKILL.md', text: skill('blob') },
        { path: 'plugins/azure/skills/blob/LICENSE', link: '../../../../LICENSE' },
        { path: 'plugins/azure/skills/blob/shared', link: '../../../../common' },
        { path: 'LICENSE', text: 'MIT' },
        { path: 'common/util.py', text: 'pass', mode: 0o755 },
        { path: '.github/skills/blob', link: '../plugins/azure/skills/blob' },
        { path: '.github/plugins', link: '../plugins' },
      ]),
    );
    // Through two links, to where the files really are.
    expect(repo.realPath('.github/skills/blob')).toBe('plugins/azure/skills/blob');
    expect(repo.hasFolder('.github/skills/blob')).toBe(true);
    expect(repo.list('.github/skills/blob')).toEqual(repo.list('plugins/azure/skills/blob'));
    expect(repo.list('.github/skills/blob')).toEqual(
      expect.arrayContaining([
        { path: 'LICENSE', from: 'LICENSE', size: 3, executable: false },
        { path: 'shared/util.py', from: 'common/util.py', size: 4, executable: true },
      ]),
    );

    const dest = join(root, 'out', 'blob');
    await repo.export('.github/skills/blob', dest);
    expect((await fs.readdir(dest, { recursive: true })).map((n) => n.replace(/\\/g, '/')).sort()).toEqual(['LICENSE', 'SKILL.md', 'shared', 'shared/util.py']);
    expect((await fs.lstat(join(dest, 'LICENSE'))).isFile()).toBe(true);
    if (!windows) expect((await fs.stat(join(dest, 'shared', 'util.py'))).mode & 0o777).toBe(0o755);
    await expect(repo.export('.github/skills/blob', dest)).rejects.toThrow();
  });

  it.each([
    ['../../../etc/passwd', /leads outside its source/],
    ['/etc/passwd', /leads outside its source/],
    ['x', /leads outside its source/],
    ['../nowhere', /isn't there/],
    ['.', /leads back to a folder it's in/],
    ['..', /leads back to a folder it's in/],
  ])('refuses a skill with a link to %s', async (link, message) => {
    const repo = await unpack(archive([{ path: 'pdf/SKILL.md', text: 'x' }, { path: 'pdf/x', link }, { path: 'ok/SKILL.md', text: 'x' }]));
    expect(() => repo.list('pdf')).toThrow(message);
    await expect(repo.export('pdf', join(root, 'out'))).rejects.toThrow(message);
    await expect(fs.access(join(root, 'out'))).rejects.toThrow();
    expect(names(repo, 'ok')).toEqual(['SKILL.md']);
  });

  it('stops at links that multiply', async () => {
    const levels: Entry[] = [{ path: 'l0/f', text: '' }];
    for (let i = 1; i <= 8; i++) for (let j = 0; j < 10; j++) levels.push({ path: `l${i}/${j}`, link: `../l${i - 1}` });
    const repo = await unpack(archive(levels), { maxBytes: 1e6, maxFiles: 1000 });
    expect(() => repo.list('l8')).toThrow(/more than 10000 files/);
  });
});

/** Git's list of refs, as GitHub sends it. */
function refsBody(refs: [string, string][]): Buffer {
  const pkt = (line: string) => {
    const data = Buffer.from(line);
    return Buffer.concat([Buffer.from((data.length + 4).toString(16).padStart(4, '0')), data]);
  };
  const flush = Buffer.from('0000');
  return Buffer.concat([pkt('# service=git-upload-pack\n'), flush, ...refs.map(([name, commit], i) => pkt(`${commit} ${name}${i ? '' : '\0multi_ack agent=git/github'}\n`)), flush]);
}

describe('refs', () => {
  const refs = parseRefs(refsBody([['HEAD', A], ['refs/heads/main', A], ['refs/heads/feat/ü', B], ['refs/tags/v1', B], ['refs/tags/v1^{}', A]]));
  const at = (ref?: string, path?: string) => resolveSource(refs, { repo: 'acme/tool', ref, path });

  it('reads names, and the commit behind an annotated tag', () => {
    expect([...refs]).toEqual([['HEAD', A], ['refs/heads/main', A], ['refs/heads/feat/ü', B], ['refs/tags/v1', A]]);
  });

  it("finds the commit, and where a branch name with slashes ends", () => {
    expect(at()).toEqual({ commit: A, path: '', name: 'HEAD' });
    expect(at('main', 'skills/pdf')).toEqual({ commit: A, path: 'skills/pdf', name: 'refs/heads/main' });
    expect(at('feat', 'ü/skills/pdf')).toEqual({ commit: B, path: 'skills/pdf', name: 'refs/heads/feat/ü' });
    expect(at('feat', 'ü')).toEqual({ commit: B, path: '', name: 'refs/heads/feat/ü' });
    expect(at('v1')).toEqual({ commit: A, path: '', name: 'refs/tags/v1' });
    expect(at('c'.repeat(40), 'x')).toEqual({ commit: 'c'.repeat(40), path: 'x', name: 'c'.repeat(40) });
  });

  it("says when there's nothing to find", () => {
    expect(() => at('nope')).toThrow('acme/tool has no branch or tag called "nope".');
    expect(() => resolveSource(parseRefs(refsBody([['capabilities^{}', '0'.repeat(40)]])), { repo: 'acme/tool' })).toThrow('acme/tool has no commits yet.');
    expect(() => parseRefs(Buffer.from('<html>'))).toThrow(/can't read/);
    expect(() => parseRefs(Buffer.from('00ffshort'))).toThrow(/can't read/);
  });
});

describe('SkillRepositories', () => {
  const source: SkillSource = { id: 'src-1', repo: 'acme/tool', addedAt: '' };
  let head: string;
  let archives: Record<string, Uint8Array>;
  let requests: string[];
  let answer: ((url: string) => Response | Error | undefined) | undefined;
  let clock: number;
  let repos: SkillRepositories;

  const fakeFetch = (async (input: string | URL | Request) => {
    const url = String(input);
    requests.push(url);
    const special = answer?.(url);
    if (special instanceof Error) throw special;
    if (special) return special;
    if (url === 'https://github.com/acme/tool.git/info/refs?service=git-upload-pack') return new Response(new Uint8Array(refsBody([['HEAD', head], ['refs/heads/main', head]])));
    const commit = /^https:\/\/github\.com\/acme\/tool\/archive\/(\w+)\.tar\.gz$/.exec(url)?.[1];
    return commit && archives[commit] ? new Response(new Uint8Array(archives[commit])) : new Response('', { status: 404 });
  }) as typeof fetch;
  const offline = () => Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } });
  const noGit = new Git({ maxBytes: 1, find: () => Promise.reject(new GitMissing()) });
  const make = () => new SkillRepositories({ dataDir: root, fetch: fakeFetch, limits: LIMITS, now: () => clock, git: noGit });
  const cached = async () => (await fs.readdir(join(root, 'cache', 'skills', 'src-1')).catch(() => [])).sort();

  beforeEach(() => {
    head = A;
    archives = { [A]: archive([{ path: 'skills/pdf/SKILL.md', text: 'one' }]), [B]: archive([{ path: 'skills/pdf/SKILL.md', text: 'two' }]) };
    requests = [];
    answer = undefined;
    clock = 1_000_000;
    repos = make();
  });

  it('downloads the latest commit once', async () => {
    const [one, two] = await Promise.all([repos.get(source), repos.get(source)]);
    expect(one).toBe(two);
    expect(one).toMatchObject({ path: '', snapshot: { commit: A } });
    expect(one.problem).toBeUndefined();
    await repos.get(source);
    expect(requests).toHaveLength(2);
    // After a restart, and later on, it only asks whether there's a newer commit.
    clock += 11 * 60 * 1000;
    await make().get(source);
    expect(requests).toHaveLength(3);
    expect(await cached()).toEqual([A, 'current.json']);
  });

  it('gets a new commit on refresh, and keeps the old one readable until cleanup', async () => {
    const old = await repos.get(source);
    head = B;
    expect((await repos.get(source)).snapshot.commit).toBe(A);
    const fresh = await repos.get(source, { refresh: true });
    expect(await fs.readFile(fresh.snapshot.diskPath('skills/pdf/SKILL.md'), 'utf8')).toBe('two');

    // A wizard may still be showing the old one.
    await repos.cleanup(['src-1']);
    expect(await fs.readFile(old.snapshot.diskPath('skills/pdf/SKILL.md'), 'utf8')).toBe('one');
    // The next time Kumi starts, nothing is.
    await fs.mkdir(join(root, 'cache', 'skills', 'src-1', '.tmp-left'));
    const next = make();
    await next.cleanup(['src-1']);
    expect(await cached()).toEqual([B, 'current.json']);
    expect(await next.open('src-1', A)).toBeNull();
    expect((await next.open('src-1', B))?.hasFolder('skills/pdf')).toBe(true);
    await next.cleanup([]);
    expect(await cached()).toEqual([]);
  });

  it('uses the last good copy offline, and says why', async () => {
    await repos.get(source);
    answer = offline;
    const got = await make().get(source, { refresh: true });
    expect(got.snapshot.commit).toBe(A);
    expect(got.problem).toBe("Kumi couldn't reach GitHub (ENOTFOUND). Check your connection and try again.");
  });

  it('uses the last good copy when a new commit is unusable', async () => {
    await repos.get(source);
    head = B;
    archives[B] = Buffer.from('broken');
    const got = await repos.get(source, { refresh: true });
    expect(got).toMatchObject({ snapshot: { commit: A }, problem: expect.stringContaining('damaged') });
    expect(await cached()).toEqual([A, 'current.json']);
  });

  it.each([
    [404, /can't find acme\/tool on GitHub.*If it's private, Kumi needs Git/],
    [429, /limiting requests/],
    [503, /error 503/],
  ])('explains a %i', async (status, message) => {
    answer = () => new Response('', { status });
    await expect(repos.get(source)).rejects.toThrow(message);
    expect(await cached()).toEqual([]);
  });

  it('explains no network and too large, with nothing to fall back to', async () => {
    answer = offline;
    await expect(repos.get(source)).rejects.toThrow("Kumi couldn't reach GitHub (ENOTFOUND)");
    answer = (url) => (url.includes('/archive/') ? new Response('x', { headers: { 'content-length': String(201 * 1024 * 1024) } }) : undefined);
    await expect(repos.get(source)).rejects.toThrow('The repository is larger than Kumi accepts.');
    // A failure isn't remembered.
    answer = undefined;
    expect((await repos.get(source)).snapshot.commit).toBe(A);
  });

  it('checks the folder a source asks for', async () => {
    expect(await repos.get({ ...source, ref: 'main', path: 'skills' })).toMatchObject({ path: 'skills' });
    await expect(make().get({ ...source, id: 'src-2', ref: 'main', path: 'nope' })).rejects.toThrow('There\'s no folder "nope" in acme/tool.');
  });

  it("refuses ids that aren't its own", async () => {
    await expect(repos.open('../..', A)).rejects.toThrow('Invalid source id.');
    await expect(repos.open('src-1', '../x')).rejects.toThrow('Invalid commit.');
  });

  it('forgets a source, even while it is downloading', async () => {
    const running = repos.get(source);
    await repos.forget(source.id);
    await running;
    expect(await cached()).toEqual([]);
    await expect(repos.forget('../..')).rejects.toThrow('Invalid source id');
  });
});
