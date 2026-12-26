import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { describeDestination, fingerprintFolder, linksTo, placeFolder, placeLink, plainPath, realFolder, realFolders, removeEmptyFolders, removeFolder, removeLink } from '../src/main/skills/folder';
import { mapSome } from '../src/main/skills/parallel';

const windows = process.platform === 'win32';
let root: string;
let source: string;
let shared: string;
let claude: string;

/** Writes files, keyed by path relative to `dir`. */
async function write(dir: string, files: Record<string, string>) {
  for (const [name, text] of Object.entries(files)) {
    const path = join(dir, name);
    await fs.mkdir(dirname(path), { recursive: true });
    await fs.writeFile(path, text);
  }
}
/** Links a folder the way Kumi and people do: a junction on Windows. */
const link = async (target: string, path: string) => {
  await fs.mkdir(dirname(path), { recursive: true });
  await fs.symlink(target, path, windows ? 'junction' : 'dir');
};
const read = (...path: string[]) => fs.readFile(join(...path), 'utf8');
/** Everything Kumi left lying around next to the skills folders. */
const leftovers = async () => (await fs.readdir(root, { recursive: true })).filter((n) => n.includes('.kumi-'));

beforeEach(async () => {
  // Real, because macOS's temp folder is itself behind a link.
  root = await fs.realpath(await fs.mkdtemp(join(tmpdir(), 'kumi-skill-folder-')));
  source = join(root, 'source', 'pdf');
  shared = join(root, 'home', '.agents', 'skills');
  claude = join(root, 'home', '.claude', 'skills');
  await write(source, { 'SKILL.md': 'one', 'scripts/run.sh': 'echo hi' });
  if (!windows) await fs.chmod(join(source, 'scripts', 'run.sh'), 0o755);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(root, { recursive: true, force: true });
});

describe('fingerprintFolder', () => {
  it('is the same for the same files, wherever they are', async () => {
    const copy = join(root, 'copy');
    await write(copy, { 'scripts/run.sh': 'echo hi', 'SKILL.md': 'one' });
    if (!windows) await fs.chmod(join(copy, 'scripts', 'run.sh'), 0o755);
    expect(await fingerprintFolder(copy)).toBe(await fingerprintFolder(source));
  });

  it('notices changed, added, renamed and removed files', async () => {
    const seen = new Set([await fingerprintFolder(source)]);
    await write(source, { 'SKILL.md': 'two' });
    seen.add(await fingerprintFolder(source));
    await write(source, { 'extra.md': '' });
    seen.add(await fingerprintFolder(source));
    await fs.rename(join(source, 'extra.md'), join(source, 'other.md'));
    seen.add(await fingerprintFolder(source));
    await fs.rm(join(source, 'scripts'), { recursive: true });
    seen.add(await fingerprintFolder(source));
    expect(seen.size).toBe(5);
  });

  it("ignores Finder's .DS_Store", async () => {
    const before = await fingerprintFolder(source);
    await write(source, { '.DS_Store': 'x', 'scripts/.DS_Store': 'x' });
    expect(await fingerprintFolder(source)).toBe(before);
  });

  it.skipIf(windows)('notices a script made executable', async () => {
    const before = await fingerprintFolder(source);
    await fs.chmod(join(source, 'SKILL.md'), 0o755);
    expect(await fingerprintFolder(source)).not.toBe(before);
  });

  it("doesn't follow links inside, even to a parent", async () => {
    await link(source, join(source, 'loop'));
    expect(await fingerprintFolder(source)).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe('describeDestination', () => {
  it('tells what is there', async () => {
    await write(shared, { 'file': 'x' });
    await link(source, join(shared, 'linked'));
    await link(join(root, 'gone'), join(shared, 'dangling'));
    expect(await describeDestination(join(shared, 'nope'))).toEqual({ kind: 'missing' });
    expect(await describeDestination(join(root, 'no', 'such', 'folder'))).toEqual({ kind: 'missing' });
    expect(await describeDestination(join(shared, 'file'))).toEqual({ kind: 'other' });
    expect(await describeDestination(source)).toEqual({ kind: 'folder', fingerprint: await fingerprintFolder(source) });
    expect(await describeDestination(join(shared, 'linked'))).toEqual({ kind: 'link', target: source });
    expect(await describeDestination(join(shared, 'dangling'))).toEqual({ kind: 'link', target: join(root, 'gone') });
  });

  it.skipIf(windows)('resolves a relative link', async () => {
    await link(relative(shared, source), join(shared, 'pdf'));
    expect(await describeDestination(join(shared, 'pdf'))).toEqual({ kind: 'link', target: source });
  });
});

describe('real folders', () => {
  it("resolves links, and keeps the part that doesn't exist", async () => {
    await fs.mkdir(shared, { recursive: true });
    await link(shared, claude);
    expect(await realFolder(claude)).toBe(shared);
    expect(await realFolder(join(claude, 'not', 'yet'))).toBe(join(shared, 'not', 'yet'));
    const real = await realFolders([claude, shared]);
    expect(real(claude)).toBe(real(shared));
    expect(real('/unknown')).toBe('/unknown');
  });
});

describe('placeFolder', () => {
  it('creates the skills folder and copies the skill', async () => {
    const placed = await placeFolder(source, join(shared, 'pdf'));
    expect(placed).toEqual({ mode: 'copy', fingerprint: await fingerprintFolder(source), createdFolder: join(root, 'home') });
    expect(await fingerprintFolder(join(shared, 'pdf'))).toBe(placed.fingerprint);
    if (!windows) expect((await fs.stat(join(shared, 'pdf', 'scripts', 'run.sh'))).mode & 0o777).toBe(0o755);
    expect(await leftovers()).toEqual([]);
  });

  it('replaces the whole folder, without mixing versions', async () => {
    await write(join(shared, 'pdf'), { 'SKILL.md': 'old', 'gone.md': 'old' });
    const placed = await placeFolder(source, join(shared, 'pdf'));
    expect(placed.createdFolder).toBeUndefined();
    expect((await fs.readdir(join(shared, 'pdf'))).sort()).toEqual(['SKILL.md', 'scripts']);
    expect(await leftovers()).toEqual([]);
  });

  it('puts the old folder back when the new one can\'t be moved in', async () => {
    await write(join(shared, 'pdf'), { 'SKILL.md': 'old' });
    const rename = fs.rename.bind(fs);
    vi.spyOn(fs, 'rename').mockImplementation(async (from, to) => {
      if (String(from).includes('.kumi-new-')) throw Object.assign(new Error('disk trouble'), { code: 'EIO' });
      return rename(from, to);
    });
    await expect(placeFolder(source, join(shared, 'pdf'))).rejects.toThrow('disk trouble');
    expect(await read(shared, 'pdf', 'SKILL.md')).toBe('old');
    expect(await leftovers()).toEqual([]);
  });

  it('says where the old folder is when even that fails', async () => {
    await write(join(shared, 'pdf'), { 'SKILL.md': 'old' });
    const rename = fs.rename.bind(fs);
    vi.spyOn(fs, 'rename').mockImplementation(async (from, to) => {
      if (String(from).includes('.kumi-')) throw Object.assign(new Error('disk trouble'), { code: 'EIO' });
      return rename(from, to);
    });
    const error = (await placeFolder(source, join(shared, 'pdf')).catch((e: Error) => e)) as Error;
    const kept = /It's in (.*)\.$/.exec(error.message)![1];
    expect(await read(kept, 'SKILL.md')).toBe('old');
  });

  it('leaves nothing behind when copying fails', async () => {
    vi.spyOn(fs, 'copyFile').mockRejectedValue(new Error('no space'));
    await expect(placeFolder(source, join(shared, 'pdf'))).rejects.toThrow('no space');
    await expect(fs.access(join(root, 'home'))).rejects.toThrow();
    expect(await leftovers()).toEqual([]);
  });

  it('never writes through a link, or over a file', async () => {
    const theirs = join(root, 'theirs');
    await write(theirs, { 'SKILL.md': 'theirs' });
    await link(theirs, join(shared, 'pdf'));
    await write(shared, { notes: 'x' });
    await expect(placeFolder(source, join(shared, 'pdf'))).rejects.toThrow(/is a link/);
    await expect(placeFolder(source, join(shared, 'notes'))).rejects.toThrow(/is a file/);
    expect(await read(theirs, 'SKILL.md')).toBe('theirs');
    expect(await read(shared, 'notes')).toBe('x');
  });

  it('works when the skills folder is a link', async () => {
    await fs.mkdir(shared, { recursive: true });
    await link(shared, claude);
    await placeFolder(source, join(claude, 'pdf'));
    expect(await read(shared, 'pdf', 'SKILL.md')).toBe('one');
    expect((await fs.lstat(claude)).isSymbolicLink()).toBe(true);
    expect(await leftovers()).toEqual([]);
  });
});

describe('placeLink', () => {
  beforeEach(async () => {
    await placeFolder(source, join(shared, 'pdf'));
  });

  it('links to the shared copy, and does nothing the second time', async () => {
    const placed = await placeLink(join(shared, 'pdf'), join(claude, 'pdf'));
    expect(placed).toEqual({ mode: 'link', fingerprint: await fingerprintFolder(source), createdFolder: dirname(claude) });
    expect(await linksTo(join(claude, 'pdf'), join(shared, 'pdf'))).toBe(true);
    expect(await read(claude, 'pdf', 'SKILL.md')).toBe('one');
    expect(await placeLink(join(shared, 'pdf'), join(claude, 'pdf'))).toEqual({ mode: 'link', fingerprint: placed.fingerprint });
    expect(await leftovers()).toEqual([]);
  });

  it('replaces a folder', async () => {
    await write(join(claude, 'pdf'), { 'SKILL.md': 'old' });
    expect((await placeLink(join(shared, 'pdf'), join(claude, 'pdf'))).mode).toBe('link');
    expect(await read(claude, 'pdf', 'SKILL.md')).toBe('one');
    expect(await leftovers()).toEqual([]);
  });

  it("copies when the system can't make links", async () => {
    vi.spyOn(fs, 'symlink').mockRejectedValue(Object.assign(new Error('not permitted'), { code: 'EPERM' }));
    expect(await placeLink(join(shared, 'pdf'), join(claude, 'pdf'))).toMatchObject({ mode: 'copy', createdFolder: dirname(claude) });
    expect((await fs.lstat(join(claude, 'pdf'))).isSymbolicLink()).toBe(false);
    expect(await read(claude, 'pdf', 'SKILL.md')).toBe('one');
  });

  it("refuses a link that isn't Kumi's", async () => {
    await link(source, join(claude, 'pdf'));
    await expect(placeLink(join(shared, 'pdf'), join(claude, 'pdf'))).rejects.toThrow(/is a link/);
    expect((await describeDestination(join(claude, 'pdf')))).toEqual({ kind: 'link', target: source });
  });

  it("doesn't link a folder to itself when both skills folders are the same", async () => {
    await link(shared, claude);
    await expect(placeLink(join(shared, 'pdf'), join(claude, 'pdf'))).rejects.toThrow(/are the same folder/);
    expect(await read(shared, 'pdf', 'SKILL.md')).toBe('one');
  });
});

describe('removing', () => {
  it('removes a folder, and is fine when it is already gone', async () => {
    await placeFolder(source, join(shared, 'pdf'));
    await removeFolder(join(shared, 'pdf'));
    await removeFolder(join(shared, 'pdf'));
    expect(await fs.readdir(shared)).toEqual([]);
    expect(await leftovers()).toEqual([]);
  });

  it('removes a link and keeps what it leads to', async () => {
    await placeFolder(source, join(shared, 'pdf'));
    await placeLink(join(shared, 'pdf'), join(claude, 'pdf'));
    await expect(removeFolder(join(claude, 'pdf'))).rejects.toThrow(/isn't a folder/);
    await removeLink(join(claude, 'pdf'), join(shared, 'pdf'));
    await removeLink(join(claude, 'pdf'), join(shared, 'pdf'));
    expect(await fs.readdir(claude)).toEqual([]);
    expect(await read(shared, 'pdf', 'SKILL.md')).toBe('one');
  });

  it('removes a link whose shared copy is gone', async () => {
    await placeFolder(source, join(shared, 'pdf'));
    await placeLink(join(shared, 'pdf'), join(claude, 'pdf'));
    await removeFolder(join(shared, 'pdf'));
    await removeLink(join(claude, 'pdf'), join(shared, 'pdf'));
    expect(await fs.readdir(claude)).toEqual([]);
  });

  it('leaves a link that was pointed elsewhere, and a folder that replaced it', async () => {
    await link(source, join(claude, 'pdf'));
    await write(join(claude, 'doc'), { 'SKILL.md': 'theirs' });
    await expect(removeLink(join(claude, 'pdf'), join(shared, 'pdf'))).rejects.toThrow(/left it alone/);
    await expect(removeLink(join(claude, 'doc'), join(shared, 'doc'))).rejects.toThrow(/left it alone/);
    expect((await fs.readdir(claude)).sort()).toEqual(['doc', 'pdf']);
  });

  it('removes only the empty folders Kumi created', async () => {
    await fs.mkdir(join(root, 'home'));
    const { createdFolder } = await placeFolder(source, join(shared, 'pdf'));
    expect(createdFolder).toBe(join(root, 'home', '.agents'));
    await removeEmptyFolders(shared, createdFolder!);
    expect(await fs.readdir(shared)).toEqual(['pdf']);
    await removeFolder(join(shared, 'pdf'));
    await removeEmptyFolders(shared, createdFolder!);
    expect(await fs.readdir(join(root, 'home'))).toEqual([]);
  });
});

describe('plainPath', () => {
  it('drops what Node puts before a Windows path', () => {
    expect(plainPath('\\\\?\\C:\\Users\\me\\.agents')).toBe('C:\\Users\\me\\.agents');
    expect(plainPath('\\\\?\\UNC\\server\\share\\me')).toBe('\\\\server\\share\\me');
    for (const path of ['C:\\Users\\me', '\\\\server\\share', '/home/me/.agents']) expect(plainPath(path)).toBe(path);
  });
});

describe('mapSome', () => {
  it('keeps the order, limits how many run at once, and waits for them when one fails', async () => {
    let running = 0;
    let most = 0;
    const work = async (n: number) => {
      most = Math.max(most, ++running);
      await new Promise((done) => setTimeout(done, n % 3));
      running--;
      if (n === 20) throw new Error('twenty');
      return n * 2;
    };
    const items = Array.from({ length: 19 }, (_, i) => i);
    expect(await mapSome(items, work)).toEqual(items.map((n) => n * 2));
    expect(most).toBe(16);
    const tried: number[] = [];
    await expect(mapSome([...items, 20, ...Array.from({ length: 100 }, () => 1)], async (n) => (tried.push(n), work(n)))).rejects.toThrow('twenty');
    expect(running).toBe(0);
    expect(tried.length).toBeLessThan(60);
    expect(await mapSome([], work)).toEqual([]);
  });
});
