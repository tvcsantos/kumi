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

const write = async (text: string) => {
  await fs.mkdir(skill, { recursive: true });
  await fs.writeFile(join(skill, 'SKILL.md'), text);
};
const read = () => fs.readFile(join(skill, 'SKILL.md'), 'utf8');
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
  it('restores a folder with the same fingerprint, binary files and links included', async () => {
    await write('one');
    await fs.writeFile(join(skill, 'logo.png'), new Uint8Array([0, 255, 128, 10, 13]));
    await fs.writeFile(join(skill, 'run.sh'), 'echo hi', { mode: 0o755 });
    if (!windows) await fs.symlink('SKILL.md', join(skill, 'README.md'));
    const before = await fingerprintFolder(skill);
    const info = await backups.create(skill);
    expect(info).toMatchObject({ name: 'pdf', originalPath: skill, existed: true });
    expect(await fingerprintFolder(skill)).toBe(before);

    await fs.rm(skill, { recursive: true });
    await write('two');
    await backups.restore(info.id);
    expect(await fingerprintFolder(skill)).toBe(before);
  });

  it('can undo a restore', async () => {
    await write('one');
    const first = await backups.create(skill);
    await write('two');
    await backups.restore(first.id);
    expect(await read()).toBe('one');
    const undo = (await backups.list()).at(-1)!;
    await backups.restore(undo.id);
    expect(await read()).toBe('two');
  });

  it('remembers that there was nothing, and brings back a removed folder', async () => {
    const nothing = await backups.create(skill);
    expect(nothing.existed).toBe(false);
    await write('one');
    await backups.restore(nothing.id);
    expect(await exists(skill)).toBe(false);
    await backups.restore((await backups.list()).at(-1)!.id);
    expect(await read()).toBe('one');
  });

  it('keeps the last 5 of each folder', async () => {
    const other = join(root, 'home', '.hermes', 'skills', 'pdf');
    await fs.mkdir(other, { recursive: true });
    const otherBackup = await backups.create(other);
    const made = [];
    for (let i = 0; i < 7; i++) {
      await write(String(i));
      made.push(await backups.create(skill));
    }
    expect((await backups.list()).map((b) => b.id)).toEqual([otherBackup.id, ...made.slice(2).map((b) => b.id)]);
    expect(await Promise.all(made.map((b) => exists(b.backupPath)))).toEqual([false, false, true, true, true, true, true]);
  });

  it("doesn't drop the oldest backup while restoring it", async () => {
    const made = [];
    for (let i = 0; i < 5; i++) {
      await write(String(i));
      made.push(await backups.create(skill));
    }
    await backups.restore(made[0].id);
    expect(await read()).toBe('0');
  });

  it('refuses a link, and never writes through one', async () => {
    await write('one');
    const info = await backups.create(skill);
    const theirs = join(root, 'theirs');
    await fs.rename(skill, theirs);
    await fs.symlink(theirs, skill, windows ? 'junction' : 'dir');
    await fs.writeFile(join(theirs, 'SKILL.md'), 'theirs');
    await expect(backups.create(skill)).rejects.toThrow(/isn't a folder/);
    await expect(backups.restore(info.id)).rejects.toThrow(/isn't a folder/);
    expect(await fs.readFile(join(theirs, 'SKILL.md'), 'utf8')).toBe('theirs');
  });

  it('changes nothing when the backup is gone', async () => {
    await write('one');
    const info = await backups.create(skill);
    await write('two');
    await fs.rm(info.backupPath, { recursive: true });
    await expect(backups.restore(info.id)).rejects.toThrow('Backup folder is missing');
    await expect(backups.restore('nope')).rejects.toThrow('Backup not found');
    expect(await read()).toBe('two');
    expect(await backups.list()).toHaveLength(1);
  });

  it('keeps no half-made backup', async () => {
    await write('one');
    vi.spyOn(fs, 'copyFile').mockRejectedValue(new Error('no space'));
    await expect(backups.create(skill)).rejects.toThrow('no space');
    expect(await backups.list()).toEqual([]);
    expect(await fs.readdir(join(root, 'data', 'backups', 'skills'))).toEqual([]);
  });
});
