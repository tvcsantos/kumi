import { createHash, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { dirname, resolve } from 'node:path';

/** Reads a text file; a missing file reads as null. */
export async function readTextOrNull(path: string): Promise<string | null> {
  try {
    return await fs.readFile(path, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}

export function hashText(text: string | null): string {
  return text === null ? 'missing' : createHash('sha256').update(text).digest('hex');
}

/**
 * The file a write to `path` should land in: `path` itself, or, when it's a symlink, the file the link points to.
 * A dangling link resolves to its missing target, so the write creates that file rather than replacing the link.
 */
async function writeTarget(path: string): Promise<string> {
  try {
    return await fs.realpath(path);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  let current = path;
  for (let hops = 0; hops < 40; hops++) {
    let link: string;
    try {
      link = await fs.readlink(current);
    } catch (e) {
      // EINVAL: not a link; ENOENT: nothing there yet. Either way this is the file to create.
      const code = (e as NodeJS.ErrnoException).code;
      if (code === 'EINVAL' || code === 'ENOENT') return current;
      throw e;
    }
    current = resolve(dirname(current), link);
  }
  throw Object.assign(new Error(`Too many levels of symbolic links: ${path}`), { code: 'ELOOP' });
}

/**
 * Writes via a temp file + rename so a crash never leaves a half-written config. Keeps the original file mode.
 * Writes through symlinks (dotfile managers, migrated app folders) instead of replacing the link with a file.
 */
export async function atomicWrite(linkOrPath: string, text: string): Promise<void> {
  // The temp file sits next to the real file: rename can't cross filesystems.
  const path = await writeTarget(linkOrPath);
  await fs.mkdir(dirname(path), { recursive: true });
  let mode: number | undefined;
  try {
    mode = (await fs.stat(path)).mode & 0o777;
  } catch {
    mode = undefined;
  }
  const tmp = `${path}.kumi-${randomBytes(4).toString('hex')}.tmp`;
  const handle = await fs.open(tmp, 'w', mode ?? 0o600);
  try {
    await handle.writeFile(text, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await fs.rename(tmp, path);
  } catch (e) {
    await fs.rm(tmp, { force: true });
    throw e;
  }
}
