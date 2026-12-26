// A skill's files in a temporary folder, for as long as something needs them.

import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copyFolder } from './folder';
import type { RepoSnapshot } from './repository';

async function withTemp<T>(fill: (folder: string) => Promise<void>, use: (folder: string) => Promise<T>): Promise<T> {
  const temp = await fs.mkdtemp(join(tmpdir(), 'kumi-skill-'));
  try {
    const folder = join(temp, 'skill');
    await fill(folder);
    return await use(folder);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

/** The files of the skill at `path` in a repository. */
export const withSnapshotFiles = <T>(snapshot: RepoSnapshot, path: string, use: (folder: string) => Promise<T>): Promise<T> => withTemp((folder) => snapshot.export(path, folder), use);

/** A copy of a skill's folder, which stays the same when the original is replaced meanwhile. */
export const withCopyOf = <T>(original: string, use: (folder: string) => Promise<T>): Promise<T> => withTemp((folder) => copyFolder(original, folder), use);
