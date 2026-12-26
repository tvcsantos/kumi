import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SkillBackupService } from '../src/main/skills/backups';
import { fingerprintFolder } from '../src/main/skills/folder';

const windows = process.platform === 'win32';
let root: string;
let skill: string;
let backups: SkillBackupService;

const about = { scope: { kind: 'user' as const } };

const write = async (text: string) => {
  await fs.mkdir(skill, { recursive: true });
  await fs.writeFile(join(skill, 'SKILL.md'), text);
};
const exists = (path: string) => fs.access(path).then(() => true, () => false);

beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(join(tmpdir(), 'kumi-skill-backups-')));
  skill = join(root, 'home', '.agents', 'skills', 'pdf');
  backups = new SkillBackupService(join(root, 'data'));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(root, { recursive: true, force: true });
});

describe('SkillBackupService', () => {
  it('copies a folder with the same fingerprint, binary files and links included', async () => {
    await write('one');
    await fs.writeFile(join(skill, 'logo.png'), new Uint8Array([0, 255, 128, 10, 13]));
    await fs.writeFile(join(skill, 'run.sh'), 'echo hi', { mode: 0o755 });
    if (!windows) await fs.symlink('SKILL.md', join(skill, 'README.md'));
    const before = await fingerprintFolder(skill);
    const info = await backups.create(skill, about);
    expect(info).toMatchObject({ name: 'pdf', scope: about.scope, originalPath: skill, fingerprint: before });
    expect(await fingerprintFolder(skill)).toBe(before);
    expect(await fingerprintFolder(info.backupPath)).toBe(before);
    expect(await backups.find(info.id)).toEqual(info);
  });

  it('keeps the last 5 of each folder', async () => {
    const other = join(root, 'home', '.hermes', 'skills', 'pdf');
    await fs.mkdir(other, { recursive: true });
    const otherBackup = await backups.create(other, about);
    const made = [];
    for (let i = 0; i < 7; i++) {
      await write(String(i));
      made.push(await backups.create(skill, about));
    }
    expect((await backups.list()).map((b) => b.id)).toEqual([otherBackup.id, ...made.slice(2).map((b) => b.id)]);
    expect(await Promise.all(made.map((b) => exists(b.backupPath)))).toEqual([false, false, true, true, true, true, true]);
  });

  it('keeps the one that is being restored', async () => {
    const made = [];
    for (let i = 0; i < 5; i++) {
      await write(String(i));
      made.push(await backups.create(skill, about));
    }
    await backups.create(skill, about, made[0].id);
    expect(await exists(made[0].backupPath)).toBe(true);
    expect(await backups.list()).toHaveLength(6);
  });

  it("refuses what isn't a folder", async () => {
    await expect(backups.create(skill, about)).rejects.toThrow(/isn't a folder/);
    const theirs = join(root, 'theirs');
    await fs.mkdir(theirs);
    await fs.mkdir(join(skill, '..'), { recursive: true });
    await fs.symlink(theirs, skill, windows ? 'junction' : 'dir');
    await expect(backups.create(skill, about)).rejects.toThrow(/isn't a folder/);
    expect(await backups.list()).toEqual([]);
  });

  it('says when a backup is gone', async () => {
    await write('one');
    const info = await backups.create(skill, about);
    await fs.rm(info.backupPath, { recursive: true });
    await expect(backups.find(info.id)).rejects.toThrow('files of this backup are gone');
    await expect(backups.find('nope')).rejects.toThrow('no longer there');
  });

  it('keeps no half-made backup', async () => {
    await write('one');
    vi.spyOn(fs, 'copyFile').mockRejectedValue(new Error('no space'));
    await expect(backups.create(skill, about)).rejects.toThrow('no space');
    expect(await backups.list()).toEqual([]);
    expect(await fs.readdir(join(root, 'data', 'backups', 'skills'))).toEqual([]);
  });
});
