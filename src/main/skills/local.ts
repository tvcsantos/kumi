// Reads a folder on this computer as a skill source. Kumi works on a copy, like it does with a repository, so what's
// installed is exactly what was reviewed, even when the folder changes in between.

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { fingerprintFolder, isInside } from './folder';
import { mapSome } from './parallel';
import { FILES, saveSnapshot, type SnapshotData, type UnpackLimits } from './repository';

/** Not part of any skill, and often large. */
const SKIPPED = new Set(['.git', 'node_modules', '.DS_Store']);

export interface LocalFolder {
  /** Its real path, following links. */
  root: string;
  files: { path: string; executable: boolean }[];
  /** Links, with where each points, relative when that's in the folder too. */
  links: [path: string, target: string][];
  lost: string[];
  /** Changes when a file is added, removed or saved, without reading any of them. */
  signature: string;
}

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Lists what's in a folder. `name` is what the user calls it. */
export async function lookAtFolder(path: string, name: string, limits: UnpackLimits): Promise<LocalFolder> {
  const root = await fs.realpath(path).catch(() => null);
  if (!root || !(await fs.stat(root)).isDirectory()) throw new Error(`There's no folder ${name} on this computer.`);
  const tooBig = () => new Error(`${name} has more files than Kumi accepts. Use the folder your skills are in.`);
  const found: string[] = [];
  const links: [string, string][] = [];
  const lost: string[] = [];
  const walk = async (folder: string, prefix: string) => {
    for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
      if (SKIPPED.has(entry.name)) continue;
      const at = prefix + entry.name;
      if (found.length + links.length + lost.length >= limits.maxFiles) throw tooBig();
      if (entry.isSymbolicLink()) links.push([at, await targetOf(root, join(folder, entry.name))]);
      else if (entry.isDirectory()) await walk(join(folder, entry.name), `${at}/`);
      else if (entry.isFile() && !entry.name.includes('\\')) found.push(at);
      else lost.push(at);
    }
  };
  try {
    await walk(root, '');
    const stats = await mapSome(found.sort(), (at) => fs.stat(join(root, ...at.split('/'))));
    if (stats.reduce((sum, s) => sum + s.size, 0) > limits.maxBytes) throw tooBig();
    links.sort(([a], [b]) => (a < b ? -1 : 1));
    lost.sort();
    return {
      root,
      files: found.map((at, i) => ({ path: at, executable: process.platform !== 'win32' && !!(stats[i].mode & 0o100) })),
      links,
      lost,
      signature: hash([root, found.map((at, i) => [at, stats[i].size, stats[i].mtimeMs, stats[i].mode]), links, lost]),
    };
  } catch (e) {
    throw explain(e, name);
  }
}

/** Where a link points. An absolute path in the folder becomes a relative one, as repositories have. */
async function targetOf(root: string, link: string): Promise<string> {
  const target = await fs.readlink(link);
  if (!isAbsolute(target)) return target.split(sep).join('/');
  const real = await fs.realpath(target).catch(() => target);
  return isInside(root, real) ? relative(dirname(link), real).split(sep).join('/') || '.' : '/';
}

function explain(e: unknown, name: string): Error {
  const { code, path } = e as NodeJS.ErrnoException;
  if (code === 'EACCES' || code === 'EPERM') return new Error(`Kumi isn't allowed to read ${path ?? name}.`);
  if (code === 'ENOENT') return new Error(`${name} changed while Kumi was reading it. Try again.`);
  return e as Error;
}

/** Copies the folder into `dir`, which must not exist yet, and returns a hash of the copy: the folder's version. */
export async function copyLocalFolder({ root, files, links, lost }: LocalFolder, name: string, dir: string): Promise<string> {
  const copy = join(dir, FILES);
  const made = new Set<string>();
  await fs.mkdir(copy, { recursive: true });
  try {
    const data: SnapshotData = { files: [], links, lost };
    data.files = await mapSome(files, async ({ path, executable }) => {
      const target = join(copy, ...path.split('/'));
      if (!made.has(dirname(target))) await fs.mkdir(dirname(target), { recursive: true });
      made.add(dirname(target));
      await fs.copyFile(join(root, ...path.split('/')), target, fs.constants.COPYFILE_FICLONE);
      await fs.chmod(target, executable ? 0o755 : 0o644);
      return { path, size: (await fs.stat(target)).size, executable };
    });
    const version = hash([await fingerprintFolder(copy), links, lost]);
    await saveSnapshot(dir, data);
    return version;
  } catch (e) {
    throw explain(e, name);
  }
}
