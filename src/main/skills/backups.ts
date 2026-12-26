// Copies of skill folders taken before Kumi replaces or removes them. `BackupService` does the same for config files.

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { basename, join } from 'node:path';
import type { SkillBackupInfo } from '@shared/skill';
import { atomicWrite, readTextOrNull } from '../config-io/fs';
import { copyFolder, describeDestination, fingerprintFolder, placeFolder, removeFolder } from './folder';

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

  /**
   * Saves the folder at `path` as it is now, or that there's nothing there. It's a copy, so the original stays in place
   * until the caller changes it, and backups can be on another disk. Links aren't backed up: they hold nothing.
   */
  async create(path: string): Promise<SkillBackupInfo> {
    return this.save(path);
  }

  /** @param keep A backup that must survive the clean-up of old ones. */
  private async save(path: string, keep?: string): Promise<SkillBackupInfo> {
    const found = await describeDestination(path);
    if (found.kind === 'link' || found.kind === 'other') throw new Error(`${path} isn't a folder, so Kumi can't back it up.`);
    const createdAt = new Date().toISOString();
    const id = randomUUID();
    const name = basename(path);
    const backupPath = join(this.dir, `${createdAt.replace(/[:.]/g, '-')}-${id.slice(0, 8)}-${name}`);
    if (found.kind === 'folder') {
      await fs.mkdir(this.dir, { recursive: true });
      try {
        await copyFolder(path, backupPath);
        if ((await fingerprintFolder(backupPath)) !== found.fingerprint) throw new Error(`${path} changed while Kumi was backing it up. Try again.`);
      } catch (e) {
        await fs.rm(backupPath, { recursive: true, force: true });
        throw e;
      }
    }
    const info: SkillBackupInfo = { id, name, originalPath: path, backupPath, createdAt, existed: found.kind === 'folder' };

    const list = [...(await this.list()), info];
    const forPath = list.filter((b) => b.originalPath === path);
    const expired = forPath.slice(0, Math.max(0, forPath.length - KEEP_PER_DESTINATION)).filter((b) => b.id !== keep);
    // The index first: a folder it doesn't list is only wasted space, but a listed one that's gone can't be restored.
    await atomicWrite(this.indexPath, JSON.stringify(list.filter((b) => !expired.includes(b)), null, 2) + '\n');
    for (const old of expired) await fs.rm(old.backupPath, { recursive: true, force: true });
    return info;
  }

  /** Puts the folder back the way it was. What's there now is backed up first, so a restore can be undone. */
  async restore(id: string): Promise<SkillBackupInfo> {
    const info = (await this.list()).find((b) => b.id === id);
    if (!info) throw new Error('Backup not found');
    if (info.existed && (await describeDestination(info.backupPath)).kind !== 'folder') throw new Error('Backup folder is missing');
    await this.save(info.originalPath, id);
    if (info.existed) await placeFolder(info.backupPath, info.originalPath);
    else await removeFolder(info.originalPath);
    return info;
  }
}
