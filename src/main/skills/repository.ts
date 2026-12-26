// One version of a skill source on disk. The archive comes from someone Kumi doesn't know, so Kumi writes only plain files
// and never creates a link from it: it remembers the links instead, and follows them itself, inside the repository only.

import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import { createGunzip } from 'node:zlib';
import { entries, type ReadEntry } from 'tar';
import type { SkillFile } from '@shared/skill';
import { atomicWrite, readTextOrNull } from '../config-io/fs';
import { safeEntryPath } from '../download';
import { mapSome } from './parallel';

export interface UnpackLimits {
  /** Largest unpacked size accepted, against zip bombs. */
  maxBytes: number;
  maxFiles: number;
}

/** What `snapshot.json` holds. Paths are relative to the repository, with `/`. */
export interface SnapshotData {
  files: SkillFile[];
  /** Links, with where each points as the repository has it. */
  links: [path: string, target: string][];
  /** Files this computer can't store, because of their name. */
  lost: string[];
}

/** The folder the files are in, next to `snapshot.json`. */
export const FILES = 'files';
const DATA = 'snapshot.json';
/** Far more than a real skill has; links to links can multiply without end. */
const MAX_SKILL_FILES = 10_000;
/** Files up to this size are written in one go. */
const SMALL_FILE = 1024 * 1024;
const PLAIN_FILES = new Set<ReadEntry['type']>(['File', 'OldFile', 'ContiguousFile']);

const WINDOWS_NAME = /[<>:"|?*\u0000-\u001F]|[. ]$|^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i;
/** What writing a file fails with when its name is the problem, or another name differs only in case. */
const NAME_ERRORS = new Set(['EEXIST', 'EINVAL', 'EISDIR', 'ENOTDIR', 'ENAMETOOLONG', 'EILSEQ']);

function gunzip(archive: Uint8Array): AsyncIterable<Uint8Array> {
  const stream = createGunzip({ chunkSize: 64 * 1024 });
  stream.end(archive);
  return stream;
}

/** The bytes of a tar file, up to a limit. */
async function* limited(tar: AsyncIterable<Uint8Array>, maxBytes: number): AsyncGenerator<Uint8Array> {
  let total = 0;
  for await (const chunk of tar) {
    // The tar reader would unpack another gzip file inside, past this limit.
    if (total === 0 && chunk[0] === 0x1f && chunk[1] === 0x8b) throw new Error('not a tar file');
    total += chunk.length;
    if (total > maxBytes) throw new TooBig();
    yield chunk;
  }
}

class TooBig extends Error {}

/**
 * Unpacks one commit into `dir`, which must not exist yet: a `.tar.gz` in memory, or a tar file as it arrives. The
 * archive has everything in one folder, which is left out.
 */
export async function unpackRepository(archive: Uint8Array | AsyncIterable<Uint8Array>, dir: string, limits: UnpackLimits): Promise<void> {
  const root = join(dir, FILES);
  await fs.mkdir(root, { recursive: true });
  const data: SnapshotData = { files: [], links: [], lost: [] };
  const madeFolders = new Set<string>();
  // The headers and padding of the archive count too; 1 KB a file covers them.
  const maxTarBytes = limits.maxBytes + limits.maxFiles * 1024;

  const add = async (entry: ReadEntry) => {
    const path = entry.path
      .split('/')
      .slice(1)
      .filter((p) => p && p !== '.')
      .join('/');
    if (!path || entry.type === 'Directory') return;
    if (data.files.length + data.links.length + data.lost.length >= limits.maxFiles) throw new TooBig();
    const target = safeEntryPath(root, path);
    if (!target) throw new Error(`The repository contains a file outside its folder (${entry.path}).`);
    if (entry.type === 'SymbolicLink') {
      data.links.push([path, entry.linkpath ?? '']);
      return;
    }
    // Git has no other kinds, so anything else is left out like a file that can't be stored.
    if (!PLAIN_FILES.has(entry.type) || path.includes('\\') || (process.platform === 'win32' && path.split('/').some((p) => WINDOWS_NAME.test(p)))) {
      data.lost.push(path);
      return;
    }
    const executable = !!((entry.mode ?? 0) & 0o100);
    try {
      const folder = dirname(target);
      if (!madeFolders.has(folder)) await fs.mkdir(folder, { recursive: true });
      madeFolders.add(folder);
      // `wx`: on a disk that ignores case, a second name for the same file must not replace the first.
      await fs.writeFile(target, entry.size > SMALL_FILE ? entry.body : await entry.bytes(), { flag: 'wx', mode: executable ? 0o755 : 0o644 });
    } catch (e) {
      if (!NAME_ERRORS.has((e as NodeJS.ErrnoException).code ?? '')) throw e;
      data.lost.push(path);
      return;
    }
    data.files.push({ path, size: entry.size, executable });
  };

  try {
    for await (const entry of entries(limited(archive instanceof Uint8Array ? gunzip(archive) : archive, maxTarBytes), { strict: true, platform: 'posix' })) await add(entry);
  } catch (e) {
    if (e instanceof TooBig) throw new Error('The repository unpacks to more than Kumi accepts.');
    const { code, tarCode } = e as { code?: string; tarCode?: string };
    if (tarCode || code?.startsWith('Z_') || (e as Error).message === 'not a tar file') throw new Error("The downloaded repository is damaged or isn't an archive Kumi can read. Try again.");
    throw e;
  }
  await saveSnapshot(dir, data);
}

/** Written last: a snapshot without it isn't complete. */
export const saveSnapshot = (dir: string, data: SnapshotData) => atomicWrite(join(dir, DATA), JSON.stringify(data) + '\n');

/** A file as a skill sees it, and where its content is in the repository. */
export interface SnapshotFile extends SkillFile {
  from: string;
}

type Kind = 'file' | 'link' | 'lost' | 'folder';

export class RepoSnapshot {
  private readonly files = new Map<string, SkillFile>();
  private readonly links: Map<string, string>;
  private readonly folders = new Map<string, Map<string, Kind>>([['', new Map()]]);

  private constructor(
    readonly dir: string,
    readonly commit: string,
    data: SnapshotData,
  ) {
    this.links = new Map(data.links);
    for (const f of data.files) this.files.set(f.path, f);
    for (const f of data.files) this.index(f.path, 'file');
    for (const [path] of data.links) this.index(path, 'link');
    for (const path of data.lost) this.index(path, 'lost');
  }

  /** The commit unpacked in `dir`, or null when it isn't there or is incomplete. */
  static async open(dir: string, commit: string): Promise<RepoSnapshot | null> {
    const text = await readTextOrNull(join(dir, DATA));
    if (text === null) return null;
    try {
      return new RepoSnapshot(dir, commit, JSON.parse(text) as SnapshotData);
    } catch {
      return null;
    }
  }

  private index(path: string, kind: Kind) {
    const parts = path.split('/');
    let folder = '';
    parts.forEach((name, i) => {
      const last = i === parts.length - 1;
      const children = this.folders.get(folder)!;
      if (!children.has(name)) children.set(name, last ? kind : 'folder');
      folder = folder ? `${folder}/${name}` : name;
      if (!last && !this.folders.has(folder)) this.folders.set(folder, new Map());
    });
  }

  /** Every plain file, wherever it is. Files reached only through a link show up once, at their real place. */
  allFiles(): SkillFile[] {
    return [...this.files.values()];
  }

  /**
   * Follows the links in a path the way an operating system does. Null when that leaves the repository or never ends.
   * The result may not exist.
   */
  realPath(path: string): string | null {
    let todo = path.split('/');
    const done: string[] = [];
    for (let hops = 0; todo.length; ) {
      const name = todo.shift()!;
      if (!name || name === '.') continue;
      if (name === '..') {
        if (done.pop() === undefined) return null;
        continue;
      }
      const target = this.links.get([...done, name].join('/'));
      if (target === undefined) {
        done.push(name);
        continue;
      }
      if (++hops > 40 || target.startsWith('/')) return null;
      todo = [...target.split('/'), ...todo];
    }
    return done.join('/');
  }

  /** What's directly in a folder, given its real path. Links keep their own name; follow them with `realPath`. */
  children(real: string): [name: string, kind: Kind][] {
    return [...(this.folders.get(real) ?? [])];
  }

  /** The file at a real path. */
  file(real: string): SkillFile | undefined {
    return this.files.get(real);
  }

  /** Whether there's a folder at this path, following links. */
  hasFolder(path: string): boolean {
    const real = this.realPath(path);
    return real !== null && this.folders.has(real);
  }

  /** Where a file found by `list` is on disk. */
  diskPath(from: string): string {
    return join(this.dir, FILES, ...from.split('/'));
  }

  /**
   * Every file in a folder, with links replaced by what they lead to. Throws, with a message for the user, when a link
   * can't be followed or a file is missing: half a skill is worse than none.
   */
  list(folder: string): SnapshotFile[] {
    const found: SnapshotFile[] = [];
    const walk = (real: string, prefix: string, above: string[]) => {
      if (above.includes(real)) throw new Error(`The link "${prefix.slice(0, -1)}" leads back to a folder it's in.`);
      for (const [name, kind] of this.folders.get(real)!) {
        const path = prefix + name;
        const at = real ? `${real}/${name}` : name;
        const target = kind === 'link' ? this.realPath(at) : at;
        if (target === null) throw new Error(`The link "${path}" leads outside its source, or to itself.`);
        const file = this.files.get(target);
        if (file) found.push({ ...file, path, from: target });
        else if (this.folders.has(target)) walk(target, `${path}/`, [...above, real]);
        else if (kind === 'link') throw new Error(`The link "${path}" leads to something that isn't there.`);
        else throw new Error(`This computer can't store the file "${path}", because of its name.`);
        if (found.length > MAX_SKILL_FILES) throw new Error(`It has more than ${MAX_SKILL_FILES} files.`);
      }
    };
    const real = this.realPath(folder);
    if (real === null || !this.folders.has(real)) throw new Error(`There's no folder "${folder}" in this source.`);
    walk(real, '', []);
    return found;
  }

  /** Writes a folder's files to `dest`, which must not exist yet, with links replaced by what they lead to. */
  async export(folder: string, dest: string): Promise<void> {
    const files = this.list(folder);
    await fs.mkdir(dirname(dest), { recursive: true });
    await fs.mkdir(dest);
    await mapSome(files, async (f) => {
      const target = join(dest, ...f.path.split('/'));
      await fs.mkdir(dirname(target), { recursive: true });
      await fs.copyFile(this.diskPath(f.from), target);
      await fs.chmod(target, f.executable ? 0o755 : 0o644);
    });
  }
}
