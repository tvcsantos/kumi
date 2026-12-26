// Putting a skill's folder, or a link to it, into a skills folder, and taking it out again. A new folder is written
// next to the skills folder and renamed into place, so an app never picks up a half-written skill, and the old one goes
// back if that fails. Kumi replaces a link only by removing it first: it never writes through one.

import { createHash, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { SkillFileChange } from '@shared/skill';
import type { RealPath } from './apps';
import { mapSome } from './parallel';

/** Finder writes these into any folder it shows; they aren't part of a skill. */
const IGNORED = '.DS_Store';

const codeOf = (e: unknown) => (e as NodeJS.ErrnoException).code;
const isMissing = (e: unknown) => codeOf(e) === 'ENOENT' || codeOf(e) === 'ENOTDIR';

type FolderEntry = [path: string, kind: 'file' | 'program' | 'link', content: string];

/** Everything in a folder, sorted by path, with a hash of each file. Links inside aren't followed. */
async function readEntries(dir: string): Promise<FolderEntry[]> {
  const found: { path: string; name: string; link: boolean }[] = [];
  const walk = async (folder: string, prefix: string) => {
    for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
      if (entry.name === IGNORED) continue;
      const path = join(folder, entry.name);
      const name = prefix + entry.name;
      if (entry.isDirectory()) await walk(path, `${name}/`);
      else found.push({ path, name, link: entry.isSymbolicLink() });
    }
  };
  await walk(dir, '');
  const entries = await mapSome(found, async ({ path, name, link }): Promise<FolderEntry> => {
    if (link) return [name, 'link', await fs.readlink(path)];
    const executable = process.platform !== 'win32' && !!((await fs.stat(path)).mode & 0o100);
    return [name, executable ? 'program' : 'file', createHash('sha256').update(await fs.readFile(path)).digest('hex')];
  });
  return entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * A hash of everything in a folder: paths, contents and executable bits. Links inside are hashed by where they point,
 * not followed. Windows has no executable bit, so a fingerprint only compares with others from the same machine.
 */
export async function fingerprintFolder(dir: string): Promise<string> {
  return createHash('sha256').update(JSON.stringify(await readEntries(dir))).digest('hex');
}

/** What replacing the folder `before` with `after` does to its files, sorted by path. */
export async function compareFolders(before: string, after: string): Promise<SkillFileChange[]> {
  const old = new Map((await readEntries(before)).map(([path, ...rest]) => [path, rest.join()]));
  const changes: SkillFileChange[] = [];
  for (const [path, ...rest] of await readEntries(after)) {
    const was = old.get(path);
    old.delete(path);
    if (was !== rest.join()) changes.push({ path, change: was === undefined ? 'added' : 'changed' });
  }
  for (const path of old.keys()) changes.push({ path, change: 'removed' });
  return changes.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** What's at the path a skill would go to. */
export type Destination =
  | { kind: 'missing' }
  | { kind: 'folder'; fingerprint: string }
  /** A symlink or a Windows junction, with the absolute path it points at, which may not exist. */
  | { kind: 'link'; target: string }
  /** A file, or something else that isn't a folder. */
  | { kind: 'other' };

async function kindOf(path: string): Promise<Destination['kind']> {
  try {
    const stat = await fs.lstat(path);
    return stat.isSymbolicLink() ? 'link' : stat.isDirectory() ? 'folder' : 'other';
  } catch (e) {
    if (isMissing(e)) return 'missing';
    throw e;
  }
}

export async function describeDestination(path: string): Promise<Destination> {
  const kind = await kindOf(path);
  if (kind === 'folder') return { kind, fingerprint: await fingerprintFolder(path) };
  // A relative link starts from the real folder it's in.
  if (kind === 'link') return { kind, target: resolve(await fs.realpath(dirname(path)), await fs.readlink(path)) };
  return { kind };
}

/** The real path of a folder, following links. The part that doesn't exist yet stays as it is. */
export async function realFolder(path: string): Promise<string> {
  const missing: string[] = [];
  let current = resolve(path);
  for (;;) {
    try {
      return join(await fs.realpath(current), ...missing);
    } catch (e) {
      const parent = dirname(current);
      if (!isMissing(e) || parent === current) throw e;
      missing.unshift(basename(current));
      current = parent;
    }
  }
}

/** The real path of a skill's folder, without following the folder itself when it's a link. */
export const placeOf = async (path: string) => join(await realFolder(dirname(path)), basename(path));

/** Looks up the real path of each folder once, for `mergeSamePlace` and `reachOf`. */
export async function realFolders(paths: string[]): Promise<RealPath> {
  const real = new Map(await Promise.all([...new Set(paths)].map(async (p) => [p, await realFolder(p)] as const)));
  return (p) => real.get(p) ?? p;
}

/** Copies a folder as it is, to a path where there's nothing yet: file modes kept, links inside copied as links. */
export async function copyFolder(from: string, to: string): Promise<void> {
  const files: { source: string; target: string; link: boolean }[] = [];
  const walk = async (source: string, target: string) => {
    await fs.mkdir(target);
    for (const entry of await fs.readdir(source, { withFileTypes: true })) {
      if (entry.name === IGNORED) continue;
      const [a, b] = [join(source, entry.name), join(target, entry.name)];
      if (entry.isDirectory()) await walk(a, b);
      else if (entry.isFile() || entry.isSymbolicLink()) files.push({ source: a, target: b, link: entry.isSymbolicLink() });
      else throw new Error(`${a} is neither a file nor a folder, so Kumi can't copy it.`);
    }
  };
  await walk(from, to);
  await mapSome(files, async ({ source, target, link }) => {
    if (link) await fs.symlink(await fs.readlink(source), target);
    else await fs.copyFile(source, target, fs.constants.COPYFILE_EXCL);
  });
}

const RETRY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);

/** Windows refuses to rename a folder while a virus scanner or an app has a file in it open, usually for a moment. */
export async function renameFolder(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fs.rename(from, to);
    } catch (e) {
      if (process.platform !== 'win32' || attempt === 5 || !RETRY_CODES.has(codeOf(e) ?? '')) throw e;
      await new Promise((done) => setTimeout(done, attempt * 50));
    }
  }
}

const besideName = (kind: 'new' | 'old') => `.kumi-${kind}-${randomBytes(6).toString('hex')}`;

/** Node names the folders it makes on Windows as `\\?\C:\…`, which never compares equal to the same `C:\…`. */
export function plainPath(path: string): string {
  return path.replace(/^\\\\\?\\(UNC\\)?/i, (_, unc) => (unc ? '\\\\' : ''));
}

/** Whether `path` is `folder`, or somewhere in it. */
export function isInside(folder: string, path: string): boolean {
  const inside = relative(folder, path);
  return inside !== '..' && !inside.startsWith(`..${sep}`) && !isAbsolute(inside);
}

/** Removes `from` and then its parents, up to and including `upTo`, for as long as they're empty. */
export async function removeEmptyFolders(from: string, upTo: string): Promise<void> {
  for (let current = from; ; current = dirname(current)) {
    if (!isInside(upTo, current)) return;
    try {
      await fs.rmdir(current);
    } catch (e) {
      if (!isMissing(e)) return;
    }
  }
}

export interface Placed {
  mode: 'copy' | 'link';
  fingerprint: string;
  /** The topmost folder that had to be created to hold the skill, so removing the skill can remove it too. */
  createdFolder?: string;
}

/**
 * Makes the new thing with `make` next to the skills folder, then swaps it in for whatever folder is at `dest`.
 * @param oldLink Where a link at `dest` has to lead for it to be replaced too. The link goes, not what it leads to.
 */
async function swapIn(dest: string, make: (staged: string) => Promise<void>, oldLink?: string): Promise<string | undefined> {
  const kind = await kindOf(dest);
  if (kind === 'link' && !(oldLink && (await linksTo(dest, oldLink)))) throw new Error(`${dest} is a link, so Kumi won't write to it.`);
  if (kind === 'other') throw new Error(`${dest} is a file, not a folder.`);

  const skillsFolder = dirname(dest);
  const made = await fs.mkdir(skillsFolder, { recursive: true });
  const createdFolder = made && plainPath(made);
  // Next to the real folder: a rename can't cross disks, and the skills folder may be a link to another one.
  const real = await fs.realpath(skillsFolder);
  const target = join(real, basename(dest));
  const staged = join(dirname(real), besideName('new'));
  const old = join(dirname(real), besideName('old'));
  try {
    await make(staged);
    const replaces = kind !== 'missing';
    if (replaces) await renameFolder(target, old);
    try {
      await renameFolder(staged, target);
    } catch (e) {
      if (replaces) {
        await renameFolder(old, target).catch(() => {
          throw new Error(`Kumi couldn't replace ${dest}, or put the previous version back. It's in ${old}.`);
        });
      }
      throw e;
    }
  } catch (e) {
    await fs.rm(staged, { recursive: true, force: true });
    if (createdFolder) await removeEmptyFolders(skillsFolder, createdFolder);
    throw e;
  }
  // The skill is in place by now, so a leftover isn't worth failing over.
  await (kind === 'link' ? fs.unlink(old) : fs.rm(old, { recursive: true, force: true })).catch(() => undefined);
  return createdFolder;
}

/** Copies `source` to `dest`, replacing the folder that's there. Refuses a `dest` that is a link, except one to `oldLink`. */
export async function placeFolder(source: string, dest: string, oldLink?: string): Promise<Placed> {
  const fingerprint = await fingerprintFolder(source);
  const createdFolder = await swapIn(dest, async (staged) => {
    await copyFolder(source, staged);
    if ((await fingerprintFolder(staged)) !== fingerprint) throw new Error(`The copy for ${dest} doesn't match the original.`);
  }, oldLink);
  return { mode: 'copy', fingerprint, createdFolder };
}

/** Whether `path` is a link that leads to `target`, even when the target is gone. */
export async function linksTo(path: string, target: string): Promise<boolean> {
  const found = await describeDestination(path);
  return found.kind === 'link' && (await realFolder(found.target)) === (await realFolder(target));
}

/**
 * Makes `dest` a link to the folder `target`, replacing the folder that's there. Copies instead when the system can't
 * make the link. On Windows it's a junction, which needs no administrator rights.
 */
export async function placeLink(target: string, dest: string): Promise<Placed> {
  const fingerprint = await fingerprintFolder(target);
  if (await linksTo(dest, target)) return { mode: 'link', fingerprint };
  const realTarget = await realFolder(target);
  if (join(await realFolder(dirname(dest)), basename(dest)) === realTarget) throw new Error(`${dest} and ${target} are the same folder.`);

  let cantLink = false;
  try {
    const createdFolder = await swapIn(dest, async (staged) => {
      try {
        await fs.symlink(resolve(target), staged, process.platform === 'win32' ? 'junction' : 'dir');
        if ((await fs.realpath(staged)) !== realTarget) throw new Error('The link leads somewhere else.');
      } catch (e) {
        cantLink = true;
        throw e;
      }
    });
    return { mode: 'link', fingerprint, createdFolder };
  } catch (e) {
    if (!cantLink) throw e;
    return placeFolder(target, dest);
  }
}

/** Removes a skill's folder. It leaves the skills folder in one step, so an app never sees half of it. */
export async function removeFolder(path: string): Promise<void> {
  const kind = await kindOf(path);
  if (kind === 'missing') return;
  if (kind !== 'folder') throw new Error(`${path} isn't a folder, so Kumi left it alone.`);
  const real = await fs.realpath(dirname(path));
  const old = join(dirname(real), besideName('old'));
  await renameFolder(join(real, basename(path)), old);
  await fs.rm(old, { recursive: true, force: true });
}

/** Removes a link that leads to `target`, never what it leads to. Refuses anything else. */
export async function removeLink(path: string, target: string): Promise<void> {
  if ((await kindOf(path)) === 'missing') return;
  if (!(await linksTo(path, target))) throw new Error(`${path} no longer links to Kumi's copy, so Kumi left it alone.`);
  await fs.unlink(path);
}
