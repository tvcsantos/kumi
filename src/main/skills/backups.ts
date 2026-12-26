// Copies of skill folders taken before Kumi replaces or removes them. `BackupService` does the same for config files.
// `SkillService` puts one back, as that means more than copying a folder: a skill can be in several places.

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { basename, join } from 'node:path';
import type { SkillBackupInfo } from '@shared/skill';
import { atomicWrite, readTextOrNull } from '../config-io/fs';
import { copyFolder, describeDestination, fingerprintFolder } from './folder';

const KEEP_PER_DESTINATION = 5;

export class SkillBackupService {
  private readonly dir: string;
  private readonly indexPath: string;

  constructor(dataDir: string) {
    this.dir = join(dataDir, 'backups', 'skills');
    this.indexPath = join(this.dir, 'index.json');
  }

  /** Oldest first. */
  async list(): Promise<SkillBackupInfo[]> {
    const text = await readTextOrNull(this.indexPath);
    return text ? (JSON.parse(text) as SkillBackupInfo[]) : [];
  }

  /** A backup whose files are still there. */
  async find(id: string): Promise<SkillBackupInfo> {
    const info = (await this.list()).find((b) => b.id === id);
    if (!info) throw new Error('This backup is no longer there.');
    if ((await describeDestination(info.backupPath)).kind !== 'folder') throw new Error('The files of this backup are gone.');
    return info;
  }

  /**
   * Saves the folder at `path` as it is now. It's a copy, so the original stays in place until the caller changes it, and
   * backups can be on another disk. Links aren't backed up: they hold nothing.
   * @param keep A backup that must survive the clean-up of old ones, as it's being restored.
   */
  async create(path: string, about: Pick<SkillBackupInfo, 'scope' | 'record'>, keep?: string): Promise<SkillBackupInfo> {
    const found = await describeDestination(path);
    if (found.kind !== 'folder') throw new Error(`${path} isn't a folder, so Kumi can't back it up.`);
    const { fingerprint } = found;
    const createdAt = new Date().toISOString();
    const id = randomUUID();
    const name = basename(path);
    const backupPath = join(this.dir, `${createdAt.replace(/[:.]/g, '-')}-${id.slice(0, 8)}-${name}`);
    await fs.mkdir(this.dir, { recursive: true });
    try {
      await copyFolder(path, backupPath);
      if ((await fingerprintFolder(backupPath)) !== fingerprint) throw new Error(`${path} changed while Kumi was backing it up. Try again.`);
    } catch (e) {
      await fs.rm(backupPath, { recursive: true, force: true });
      throw e;
    }
    const info: SkillBackupInfo = { id, name, scope: about.scope, ...(about.record ? { record: about.record } : {}), originalPath: path, backupPath, fingerprint, createdAt };

    const list = [...(await this.list()), info];
    const forPath = list.filter((b) => b.originalPath === path);
    const expired = forPath.slice(0, Math.max(0, forPath.length - KEEP_PER_DESTINATION)).filter((b) => b.id !== keep);
    // The index first: a folder it doesn't list is only wasted space, but a listed one that's gone can't be restored.
    await atomicWrite(this.indexPath, JSON.stringify(list.filter((b) => !expired.includes(b)), null, 2) + '\n');
    for (const old of expired) await fs.rm(old.backupPath, { recursive: true, force: true });
    return info;
  }
}
