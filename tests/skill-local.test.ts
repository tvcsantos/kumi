import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SkillSource } from '@shared/skill';
import { SkillCatalog } from '../src/main/skills/catalog';
import { SkillRepositories } from '../src/main/skills/fetch';
import { lookAtFolder } from '../src/main/skills/local';
import { SkillSourceStore } from '../src/main/skills/sources';

const windows = process.platform === 'win32';
const skill = (name: string, text = '') => `---\nname: ${name}\ndescription: About ${name}.\n---\n${text}`;

let home: string;
let folder: string;
let dataDir: string;
const source: SkillSource = { id: 'src-1', kind: 'folder', repo: join('~', 'code', 'skills'), addedAt: '' };
const write = async (path: string, text: string) => {
  await fs.mkdir(join(folder, path, '..'), { recursive: true });
  await fs.writeFile(join(folder, path), text);
};
const make = () => new SkillRepositories({ dataDir, home });
const cached = async () => (await fs.readdir(join(dataDir, 'cache', 'skills', 'src-1')).catch(() => [])).sort();

beforeEach(async () => {
  home = await fs.realpath(await fs.mkdtemp(join(tmpdir(), 'kumi-skill-local-')));
  folder = join(home, 'code', 'skills');
  dataDir = join(home, '.kumi');
  await write('pdf/SKILL.md', skill('pdf'));
});
afterEach(async () => {
  await fs.rm(home, { recursive: true, force: true });
});

describe('a folder on this computer', () => {
  it('is copied, without what no skill needs', async () => {
    await write('pdf/run.sh', 'echo hi');
    if (!windows) await fs.chmod(join(folder, 'pdf/run.sh'), 0o755);
    for (const skipped of ['.git/config', 'node_modules/x/SKILL.md', 'pdf/.DS_Store']) await write(skipped, 'x');
    const { snapshot, path } = await make().get(source);
    expect(path).toBe('');
    expect(snapshot.allFiles().map((f) => [f.path, f.executable])).toEqual([['pdf/SKILL.md', false], ['pdf/run.sh', !windows]]);
    expect(snapshot.commit).toMatch(/^[0-9a-f]{64}$/);
    expect(await cached()).toEqual([snapshot.commit, 'current.json'].sort());
  });

  it('notices a change right away, and keeps the version being reviewed', async () => {
    const repos = make();
    const before = (await repos.get(source)).snapshot;
    expect((await repos.get(source)).snapshot.commit).toBe(before.commit);
    await write('pdf/SKILL.md', skill('pdf', 'More.'));
    const after = (await repos.get(source)).snapshot;
    expect(after.commit).not.toBe(before.commit);
    expect(await fs.readFile(before.diskPath('pdf/SKILL.md'), 'utf8')).toBe(skill('pdf'));
    // The same content is the same version again, as when a change is undone.
    await write('pdf/SKILL.md', skill('pdf'));
    expect((await repos.get(source)).snapshot.commit).toBe(before.commit);
    expect((await cached()).filter((n) => n.startsWith('.tmp'))).toEqual([]);
  });

  it.skipIf(windows)('follows links inside it, and refuses skills with a link out of it', async () => {
    await write('common/util.py', 'pass');
    await fs.symlink('../common', join(folder, 'pdf', 'relative'));
    await fs.symlink(join(folder, 'common', 'util.py'), join(folder, 'pdf', 'absolute.py'));
    await write('leaky/SKILL.md', skill('leaky'));
    await fs.writeFile(join(home, 'secret'), 's3cret');
    await fs.symlink(join(home, 'secret'), join(folder, 'leaky', 'secret'));
    const { snapshot } = await make().get(source);
    expect(snapshot.list('pdf').map((f) => f.path).sort()).toEqual(['SKILL.md', 'absolute.py', 'relative/util.py']);
    expect(() => snapshot.list('leaky')).toThrow('leads outside its source');
    expect((await fs.readdir(snapshot.dir, { recursive: true })).some((n) => n.includes('secret'))).toBe(false);
  });

  it("explains a folder that's gone, too large or Kumi's own", async () => {
    await expect(make().get({ ...source, id: 'x', repo: '/nowhere/skills' })).rejects.toThrow("There's no folder /nowhere/skills on this computer.");
    await expect(make().get({ ...source, id: 'x', repo: home })).rejects.toThrow('Kumi keeps its own files in');
    await expect(lookAtFolder(folder, 'here', { maxBytes: 5, maxFiles: 10 })).rejects.toThrow('here has more files than Kumi accepts');
    await expect(lookAtFolder(folder, 'here', { maxBytes: 5000, maxFiles: 0 })).rejects.toThrow('here has more files than Kumi accepts');
    const repos = make();
    const { snapshot } = await repos.get(source);
    await fs.rm(folder, { recursive: true });
    expect(await repos.get(source)).toMatchObject({ snapshot: { commit: snapshot.commit }, problem: expect.stringContaining("There's no folder") });
  });

  it('is added by its path, and its skills are listed without a link to the web', async () => {
    const catalog = new SkillCatalog(new SkillSourceStore(dataDir, home), make());
    const added = await catalog.addSource(folder);
    expect(added).toMatchObject({ kind: 'folder', repo: join('~', 'code', 'skills') });
    const { skills } = await catalog.search('pdf');
    expect(skills).toMatchObject([{ name: 'pdf', repo: added.repo, path: 'pdf', installable: true }]);
    expect(skills[0].url).toBeUndefined();
    await expect(catalog.addSource('~/code/skills/')).rejects.toThrow('already in your list');
    await fs.mkdir(join(home, 'empty'));
    await expect(catalog.addSource('~/empty')).rejects.toThrow('Kumi found no skills in');
  });
});
