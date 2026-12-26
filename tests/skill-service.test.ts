import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { Header } from 'tar';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SkillAvailability, SkillInstallRequest, SkillPlan } from '@shared/skill';
import type { HostEnv } from '../src/main/clients/types';
import { SkillBackupService } from '../src/main/skills/backups';
import type { SkillRepositories } from '../src/main/skills/fetch';
import { RepoSnapshot, unpackRepository } from '../src/main/skills/repository';
import { SkillService } from '../src/main/skills/service';
import type { SkillSourceStore } from '../src/main/skills/sources';
import { StateStore } from '../src/main/state/store';

const linkType = process.platform === 'win32' ? 'junction' : 'dir';
const V1 = '1'.repeat(40);
const V2 = '2'.repeat(40);
const user = { kind: 'user' as const };
const all: SkillAvailability = { kind: 'all' };

let root: string;
let home: string;
let env: HostEnv;
let state: StateStore;
let backups: SkillBackupService;
let service: SkillService;
let snapshots: Record<string, RepoSnapshot>;

const md = (name: string, body: string) => `---\nname: ${name}\ndescription: About ${name}.\n---\n${body}\n`;

async function repo(commit: string, files: Record<string, string>) {
  const parts: Uint8Array[] = [];
  for (const [path, text] of Object.entries(files)) {
    const body = Buffer.from(text);
    const block = new Uint8Array(512);
    new Header({ path: `r/${path}`, mode: path.endsWith('.sh') ? 0o755 : 0o644, size: body.length, type: 'File', mtime: new Date(0) }).encode(block, 0);
    parts.push(block, body, new Uint8Array((512 - (body.length % 512)) % 512));
  }
  const dir = join(root, 'repos', commit);
  await unpackRepository(gzipSync(Buffer.concat([...parts, new Uint8Array(1024)])), dir, { maxBytes: 100_000, maxFiles: 50 });
  snapshots[commit] = (await RepoSnapshot.open(dir, commit))!;
}

beforeEach(async () => {
  root = await fs.mkdtemp(join(tmpdir(), 'kumi-skill-service-'));
  home = join(root, 'home');
  // Claude Code is there; no other app is.
  await fs.mkdir(join(home, '.claude'), { recursive: true });
  env = {
    home,
    platform: process.platform,
    appData: join(home, 'AppData'),
    localAppData: join(home, 'Local'),
    xdgConfig: join(home, '.config'),
    vars: {},
    which: async () => null,
    exists: async (p) => fs.access(p).then(() => true, () => false),
  };
  snapshots = {};
  await repo(V1, { 'skills/pdf/SKILL.md': md('pdf', 'one'), 'skills/pdf/run.sh': 'echo 1', 'skills/pdf/old.md': 'old', 'other/pdf/SKILL.md': md('pdf', 'another'), 'bad/SKILL.md': 'no frontmatter' });
  await repo(V2, { 'skills/pdf/SKILL.md': md('pdf', 'two'), 'skills/pdf/run.sh': 'echo 1', 'skills/pdf/new.md': 'new' });
  state = new StateStore(join(root, 'data'));
  backups = new SkillBackupService(join(root, 'data'));
  service = new SkillService(
    env,
    state,
    { find: async (id: string) => (id === 'src' ? { id, repo: 'acme/skills', addedAt: '' } : undefined) } as unknown as SkillSourceStore,
    { open: async (_id: string, commit: string) => snapshots[commit] ?? null } as unknown as SkillRepositories,
    backups,
  );
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await fs.rm(root, { recursive: true, force: true });
});

const request = (over: Partial<SkillInstallRequest> = {}): SkillInstallRequest => ({ sourceId: 'src', commit: V1, path: 'skills/pdf', availability: all, scope: user, ...over });
const install = async (over: Partial<SkillInstallRequest> = {}, confirmed?: string[]) => service.apply((await service.plan(request(over))).id, confirmed);
const statuses = (plan: SkillPlan) => plan.placements.map((p) => p.status);
const at = (...parts: string[]) => join(home, ...parts);
const read = (...parts: string[]) => fs.readFile(at(...parts), 'utf8');
const write = async (path: string, text: string) => {
  await fs.mkdir(join(path, '..'), { recursive: true });
  await fs.writeFile(path, text);
};
const shared = () => at('.agents', 'skills', 'pdf');
const claude = () => at('.claude', 'skills', 'pdf');
const record = async () => (await state.skills())[0];
/** Kumi's temporary folders next to the skills folders. */
const leftovers = async () => (await fs.readdir(home, { recursive: true })).filter((n) => n.includes('.kumi-'));

describe('which apps can be picked', () => {
  const app = (t: Awaited<ReturnType<SkillService['targets']>>, id: string) => t.apps.find((a) => a.clientId === id)!;

  it.each(['user', 'project'] as const)('agrees with the plan (%s)', async (kind) => {
    const scope: SkillInstallRequest['scope'] = kind === 'user' ? { kind } : { kind, projectDir: join(home, 'project') };
    await fs.mkdir(join(home, 'project'), { recursive: true });
    const targets = await service.targets(kind);
    expect((await service.plan(request({ scope }))).reach).toEqual(targets.all);
    for (const { clientId, notAlone, also } of targets.apps) {
      const plan = service.plan(request({ scope, availability: { kind: 'only', apps: [clientId] } }));
      if (notAlone) await expect(plan, clientId).rejects.toThrow();
      else expect((await plan).reach.filter((r) => r.clientId !== clientId), clientId).toEqual(also);
    }
  });

  it('gives a reason for apps that only read the shared folder', async () => {
    const targets = await service.targets('user');
    expect(app(targets, 'codex').notAlone).toBeTruthy();
    expect(app(targets, 'zed').notAlone).toBeTruthy();
    expect(app(targets, 'claude-code').notAlone).toBeUndefined();
  });
});

describe('installing for all compatible apps', () => {
  it('copies to the shared folder, links Claude Code to it, and records both', async () => {
    const plan = await service.plan(request());
    expect(plan).toMatchObject({ name: 'pdf', repo: 'acme/skills', commit: V1 });
    expect(plan.placements).toEqual([
      { path: shared(), mode: 'copy', for: 'shared', status: 'create' },
      { path: claude(), mode: 'link', for: ['claude-code'], status: 'create' },
    ]);
    expect(plan.reach.map((r) => r.clientId)).toEqual(expect.arrayContaining(['claude-code', 'codex', 'zed', 'cursor']));
    expect(plan.reach.map((r) => r.clientId)).not.toContain('hermes');
    // Nothing yet.
    expect(await fs.readdir(home)).toEqual(['.claude']);
    expect(await state.skills()).toEqual([]);

    expect(await service.apply(plan.id)).toEqual([
      { path: shared(), mode: 'copy', for: 'shared', ok: true },
      { path: claude(), mode: 'link', for: ['claude-code'], ok: true },
    ]);
    expect(await read('.agents/skills/pdf/SKILL.md')).toBe(md('pdf', 'one'));
    expect(await fs.realpath(claude())).toBe(await fs.realpath(shared()));
    if (process.platform !== 'win32') expect((await fs.stat(join(shared(), 'run.sh'))).mode & 0o111).toBe(0o111);
    const saved = await record();
    expect(saved).toMatchObject({ name: 'pdf', scope: user, availability: all, source: { sourceId: 'src', repo: 'acme/skills', path: 'skills/pdf', commit: V1 } });
    expect(saved.placements.map((p) => [p.path, p.mode, p.createdFolder])).toEqual([
      [shared(), 'copy', at('.agents')],
      [claude(), 'link', at('.claude', 'skills')],
    ]);
    expect(await leftovers()).toEqual([]);
    expect(await backups.list()).toEqual([]);
  });

  it('gives Claude Code a copy in a project, and refuses the home folder as one', async () => {
    const projectDir = join(root, 'work');
    await fs.mkdir(projectDir);
    const results = await install({ scope: { kind: 'project', projectDir } });
    expect(results.map((r) => [r.path, r.mode, r.ok])).toEqual([
      [join(projectDir, '.agents', 'skills', 'pdf'), 'copy', true],
      [join(projectDir, '.claude', 'skills', 'pdf'), 'copy', true],
    ]);
    expect(await state.projects()).toEqual([projectDir]);
    await expect(service.plan(request({ scope: { kind: 'project', projectDir: home } }))).rejects.toThrow('home folder');
    await expect(service.plan(request({ scope: { kind: 'project', projectDir: 'work' } }))).rejects.toThrow('Pick a project folder');
    await expect(service.plan(request({ scope: { kind: 'project', projectDir: join(root, 'gone') } }))).rejects.toThrow("doesn't exist");
  });

  it('makes one copy when the skills folders are the same folder', async () => {
    await fs.mkdir(at('.agents', 'skills'), { recursive: true });
    await fs.symlink(at('.agents', 'skills'), at('.claude', 'skills'), linkType);
    const plan = await service.plan(request());
    expect(plan.placements.map((p) => p.path)).toEqual([shared()]);
    expect(plan.reach.map((r) => r.clientId)).toContain('claude-code');
    expect((await service.apply(plan.id)).map((r) => r.ok)).toEqual([true]);
  });

  it('writes nothing the second time, and adds an app that was installed since', async () => {
    await install();
    const before = (await fs.stat(join(shared(), 'SKILL.md'))).mtimeMs;
    await fs.mkdir(at('.hermes'));
    const plan = await service.plan(request());
    expect(plan.placements.map((p) => [p.status, p.mode])).toEqual([['same', 'copy'], ['same', 'link'], ['create', 'copy']]);
    expect((await service.apply(plan.id)).every((r) => r.ok)).toBe(true);
    expect((await fs.stat(join(shared(), 'SKILL.md'))).mtimeMs).toBe(before);
    expect((await record()).placements).toHaveLength(3);
    expect((await record()).placements[0].createdFolder).toBe(at('.agents'));
    // Still updated once Kumi no longer finds the app.
    env.exists = async () => false;
    expect((await service.plan(request({ commit: V2 }))).placements).toHaveLength(3);
  });
});

describe('installing for some apps', () => {
  it("copies into each app's own folder, and nowhere else", async () => {
    const plan = await service.plan(request({ availability: { kind: 'only', apps: ['cursor', 'claude-code', 'cursor'] } }));
    expect((await service.apply(plan.id)).map((r) => [r.path, r.mode, r.ok])).toEqual([
      [claude(), 'copy', true],
      [at('.cursor', 'skills', 'pdf'), 'copy', true],
    ]);
    expect(await fs.readdir(home)).toEqual(['.claude', '.cursor']);
    expect((await record()).availability).toEqual({ kind: 'only', apps: ['claude-code', 'cursor'] });
  });

  it('asks to remove it first when it is installed for other apps', async () => {
    await install();
    await expect(service.plan(request({ availability: { kind: 'only', apps: ['claude-code'] } }))).rejects.toThrow('"pdf" is already installed for all compatible apps. Remove it first to install it for only Claude Code.');
  });
});

describe('replacing what is there', () => {
  it('updates its own copy, with a backup, and says what changes', async () => {
    await install();
    const installedAt = (await record()).installedAt;
    const plan = await service.plan(request({ commit: V2 }));
    expect(plan.placements).toMatchObject([
      { status: 'replace', changes: [{ path: 'SKILL.md', change: 'changed' }, { path: 'new.md', change: 'added' }, { path: 'old.md', change: 'removed' }] },
      { status: 'same', mode: 'link' },
    ]);
    const [result] = await service.apply(plan.id);
    expect(await fs.readFile(join(result.backupPath!, 'old.md'), 'utf8')).toBe('old');
    expect((await fs.readdir(shared())).sort()).toEqual(['SKILL.md', 'new.md', 'run.sh']);
    expect(await read('.claude/skills/pdf/new.md')).toBe('new');
    const saved = await record();
    expect(saved).toMatchObject({ installedAt, source: { commit: V2 } });
    expect(new Set(saved.placements.map((p) => p.fingerprint)).size).toBe(1);
  });

  it('asks before replacing an edited skill, and keeps the edit in the backup', async () => {
    await install();
    await write(join(shared(), 'old.md'), 'my notes');
    const plan = await service.plan(request());
    expect(plan.placements[0]).toMatchObject({ status: 'edited', changes: [{ path: 'old.md', change: 'changed' }] });
    await expect(service.apply(plan.id)).rejects.toThrow(`Confirm that Kumi may replace ${shared()}.`);
    expect(await fs.readFile(join(shared(), 'old.md'), 'utf8')).toBe('my notes');
    // The same review can still be confirmed.
    const [result] = await service.apply(plan.id, [shared()]);
    expect(result.ok).toBe(true);
    expect(await fs.readFile(join(shared(), 'old.md'), 'utf8')).toBe('old');
    expect(await fs.readFile(join(result.backupPath!, 'old.md'), 'utf8')).toBe('my notes');
  });

  it("asks before replacing a skill it didn't install, each one on its own", async () => {
    await write(join(shared(), 'SKILL.md'), 'theirs');
    await write(join(claude(), 'SKILL.md'), 'also theirs');
    const plan = await service.plan(request());
    expect(statuses(plan)).toEqual(['foreign', 'foreign']);
    await expect(service.apply(plan.id, [shared()])).rejects.toThrow(`may replace ${claude()}.`);
    expect(await fs.readFile(join(shared(), 'SKILL.md'), 'utf8')).toBe('theirs');
    const results = await service.apply(plan.id, [shared(), claude()]);
    expect(results.map((r) => [r.ok, r.mode])).toEqual([[true, 'copy'], [true, 'link']]);
    expect(await fs.readFile(join(results[1].backupPath!, 'SKILL.md'), 'utf8')).toBe('also theirs');
  });

  it("asks even when the folder it didn't install has the same content", async () => {
    await install();
    await state.removeSkill((await record()).id);
    const plan = await service.plan(request());
    expect(plan.placements.map((p) => [p.status, p.changes])).toEqual([['foreign', []], ['same', undefined]]);
  });

  it('says when it replaces a skill from somewhere else', async () => {
    await install();
    expect((await service.plan(request())).replaces).toBeUndefined();
    const plan = await service.plan(request({ path: 'other/pdf' }));
    expect(plan.replaces).toEqual({ repo: 'acme/skills', path: 'skills/pdf' });
    await service.apply(plan.id);
    expect(await state.skills()).toHaveLength(1);
    expect((await record()).source.path).toBe('other/pdf');
  });

  it('never touches a link that leads elsewhere, or a file', async () => {
    const mine = join(root, 'my-skill');
    await write(join(mine, 'SKILL.md'), 'mine');
    await fs.mkdir(at('.agents', 'skills'), { recursive: true });
    await fs.symlink(mine, shared(), linkType);
    const plan = await service.plan(request());
    expect(plan.placements.map((p) => [p.status, p.error])).toEqual([['blocked', expect.stringContaining("that Kumi didn't make")], ['create', undefined]]);
    const results = await service.apply(plan.id, [shared(), claude()]);
    expect(results.map((r) => r.ok)).toEqual([false, false]);
    expect(results[1].error).toContain('the shared copy failed');
    expect(await fs.readdir(mine)).toEqual(['SKILL.md']);
    expect(await fs.readFile(join(mine, 'SKILL.md'), 'utf8')).toBe('mine');
    expect(await state.skills()).toEqual([]);
    expect(await fs.readdir(at('.claude'))).toEqual([]);

    await write(at('.cursor', 'skills', 'pdf'), 'a file');
    expect(statuses(await service.plan(request({ availability: { kind: 'only', apps: ['cursor'] } })))).toEqual(['blocked']);
  });

  it('uses a link another tool already made to the shared copy', async () => {
    await fs.mkdir(at('.hermes', 'skills'), { recursive: true });
    await fs.symlink(shared(), at('.hermes', 'skills', 'pdf'), linkType);
    const results = await install();
    expect(results.map((r) => [r.ok, r.mode])).toEqual([[true, 'copy'], [true, 'link'], [true, 'link']]);
    expect(await read('.hermes/skills/pdf/SKILL.md')).toBe(md('pdf', 'one'));
  });
});

describe('when something goes wrong', () => {
  it('refuses a folder that changed after the review, even a confirmed one', async () => {
    await write(join(shared(), 'SKILL.md'), 'theirs');
    const plan = await service.plan(request());
    await write(join(shared(), 'SKILL.md'), 'theirs, newer');
    const results = await service.apply(plan.id, [shared()]);
    expect(results[0]).toMatchObject({ ok: false, error: expect.stringContaining('changed since the review') });
    expect(await fs.readFile(join(shared(), 'SKILL.md'), 'utf8')).toBe('theirs, newer');
    expect(await state.skills()).toEqual([]);

    const empty = await service.plan(request({ availability: { kind: 'only', apps: ['cursor'] } }));
    await write(at('.cursor', 'skills', 'pdf', 'SKILL.md'), 'appeared');
    expect((await service.apply(empty.id))[0].error).toContain('changed since the review');
    expect(await read('.cursor/skills/pdf/SKILL.md')).toBe('appeared');
  });

  it('keeps and records what succeeded, and a second try adds the rest', async () => {
    // A file where Cursor's skills folder should go.
    await write(at('.cursor', 'skills'), 'in the way');
    const availability: SkillAvailability = { kind: 'only', apps: ['claude-code', 'cursor', 'junie'] };
    const results = await install({ availability });
    expect(results.map((r) => [r.for, r.ok])).toEqual([[['claude-code'], true], [['cursor'], false], [['junie'], true]]);
    expect(results[1].error).toBeTruthy();
    expect((await record()).placements.map((p) => p.for)).toEqual([['claude-code'], ['junie']]);
    expect(await leftovers()).toEqual([]);

    await fs.rm(at('.cursor', 'skills'));
    const plan = await service.plan(request({ availability }));
    expect(statuses(plan)).toEqual(['same', 'create', 'same']);
    await service.apply(plan.id);
    expect((await record()).placements).toHaveLength(3);
  });

  it('keeps the old record of a folder it failed to update', async () => {
    const availability: SkillAvailability = { kind: 'only', apps: ['claude-code', 'cursor'] };
    await install({ availability });
    const old = (await record()).placements[1];
    const create = backups.create.bind(backups);
    vi.spyOn(backups, 'create').mockImplementation(async (path) => {
      if (path.includes('.cursor')) throw new Error('Disk full.');
      return create(path);
    });
    const results = await install({ availability, commit: V2 });
    expect(results.map((r) => r.error)).toEqual([undefined, 'Disk full.']);
    // No backup, no replacement.
    expect(await read('.cursor/skills/pdf/old.md')).toBe('old');
    expect((await record()).placements).toEqual(expect.arrayContaining([old]));
    expect(statuses(await service.plan(request({ availability, commit: V2 })))).toEqual(['same', 'replace']);
  });

  it('refuses a review that is used up, too old, or overtaken by another install', async () => {
    const [one, two, three] = [await service.plan(request()), await service.plan(request()), await service.plan(request())];
    await service.apply(one.id);
    await expect(service.apply(one.id)).rejects.toThrow('expired');
    await expect(service.apply(two.id)).rejects.toThrow('since the review');
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31 * 60 * 1000 });
    await expect(service.apply(three.id)).rejects.toThrow('expired');
  });

  it("refuses a skill that can't be installed, or isn't there", async () => {
    await expect(service.plan(request({ path: 'bad' }))).rejects.toThrow();
    await expect(service.plan(request({ path: '../..' }))).rejects.toThrow();
    await expect(service.plan(request({ commit: '3'.repeat(40) }))).rejects.toThrow('no longer on this computer');
    await expect(service.plan(request({ sourceId: 'gone' }))).rejects.toThrow('no longer in your list');
    await expect(service.plan(request({ availability: { kind: 'only', apps: ['codex'] } }))).rejects.toThrow('only reads the shared folder');
  });

  it('refuses downloaded files that changed after the review', async () => {
    const plan = await service.plan(request());
    await fs.writeFile(snapshots[V1].diskPath('skills/pdf/run.sh'), 'rm -rf');
    await expect(service.apply(plan.id)).rejects.toThrow('changed since the review');
    expect(await fs.readdir(home)).toEqual(['.claude']);
  });
});

/** Every path under a folder, with file contents and link targets. */
async function tree(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const e of await fs.readdir(dir, { recursive: true, withFileTypes: true })) {
    const path = join(e.parentPath, e.name);
    out[path.slice(dir.length + 1)] = e.isSymbolicLink() ? `-> ${await fs.readlink(path)}` : e.isDirectory() ? '/' : await fs.readFile(path, 'utf8');
  }
  return out;
}
const only = (...apps: ('claude-code' | 'cursor' | 'junie')[]): SkillAvailability => ({ kind: 'only', apps });
const row = async (name = 'pdf') => (await service.installed()).skills.find((s) => s.name === name)!;

describe('installed skills', () => {
  it('shows a skill Kumi installed once, with its places and the apps that see it', async () => {
    await install();
    const { skills, errors } = await service.installed();
    expect(errors).toEqual([]);
    expect(skills).toHaveLength(1);
    expect(skills[0]).toMatchObject({ name: 'pdf', description: 'About pdf.', scope: user, origin: 'kumi', from: 'acme/skills', record: { id: skills[0].id } });
    expect(skills[0].locations.map((l) => [l.path, l.mode, l.state, l.for])).toEqual([
      [shared(), 'copy', 'ok', 'shared'],
      [claude(), 'link', 'ok', ['claude-code']],
    ]);
    expect(skills[0].reach.map((r) => r.clientId)).toEqual(expect.arrayContaining(['claude-code', 'codex', 'zed']));
  });

  it('gives the path of a place only by its ids', async () => {
    await install();
    const skill = await row();
    expect(await service.pathOf(skill.id, skill.locations[1].id)).toBe(claude());
    await expect(service.pathOf(skill.id, 'other')).rejects.toThrow('no longer there');
    await fs.rm(claude());
    await expect(service.pathOf(skill.id, skill.locations[1].id)).rejects.toThrow('no longer there');
  });

  it('notices what happened to its copies', async () => {
    await install({ availability: only('claude-code', 'cursor', 'junie') });
    await write(join(claude(), 'SKILL.md'), md('pdf', 'my version'));
    await fs.rm(at('.cursor', 'skills', 'pdf'), { recursive: true });
    await fs.rm(at('.junie', 'skills', 'pdf'), { recursive: true });
    await write(join(root, 'mine', 'SKILL.md'), md('pdf', 'mine'));
    await fs.symlink(join(root, 'mine'), at('.junie', 'skills', 'pdf'), linkType);
    const { skills } = await service.installed();
    expect(skills.map((s) => [s.origin, s.locations.map((l) => l.state)])).toEqual([
      ['kumi', ['edited', 'missing', 'replaced']],
      ['manual', ['ok']],
    ]);
    expect(skills[0].reach.map((r) => r.clientId)).not.toContain('junie');
  });

  it('lists what others put there: once per real folder, with where it came from', async () => {
    // As Vercel's command does it: a copy in the shared folder, links elsewhere, and a list.
    await write(at('.agents', 'skills', 'web-design', 'SKILL.md'), md('web-design', 'x'));
    await write(at('.agents', '.skill-lock.json'), JSON.stringify({ version: 3, skills: { 'Web Design': { source: 'vercel-labs/agent-skills' }, other: null } }));
    await fs.mkdir(at('.claude', 'skills'));
    await fs.symlink(at('.agents', 'skills', 'web-design'), at('.claude', 'skills', 'web-design'), linkType);
    // A namesake the command didn't make, one by hand, and things that aren't skills.
    await write(at('.cursor', 'skills', 'web-design', 'SKILL.md'), md('web-design', 'y'));
    await write(at('.claude', 'skills', 'mine', 'SKILL.md'), 'no frontmatter');
    await write(at('.claude', 'skills', 'synced', 'x', 'SKILL.md'), md('x', 'x'));
    await write(at('.claude', 'skills', 'notes.md'), 'x');
    await fs.symlink(join(root, 'gone'), at('.claude', 'skills', 'broken'), linkType);
    const { skills } = await service.installed();
    expect(skills.map((s) => [s.name, s.origin, s.from, s.locations.map((l) => [l.path.slice(home.length + 1).split(/[\\/]/)[0], l.mode])])).toEqual([
      ['mine', 'manual', undefined, [['.claude', 'copy']]],
      ['web-design', 'skills-cli', 'vercel-labs/agent-skills', [['.agents', 'copy'], ['.claude', 'link']]],
      ['web-design', 'manual', undefined, [['.cursor', 'copy']]],
    ]);
    // Only read.
    expect(await read('.agents/.skill-lock.json')).toContain('"other":null');
  });

  it('looks in projects, but not twice in the home folder', async () => {
    const projectDir = join(root, 'work');
    await write(join(projectDir, '.claude', 'skills', 'deploy', 'SKILL.md'), md('deploy', 'x'));
    await write(join(projectDir, 'skills-lock.json'), JSON.stringify({ version: 2, skills: { deploy: { source: 'acme/ops' } } }));
    await write(at('.claude', 'skills', 'mine', 'SKILL.md'), md('mine', 'x'));
    for (const dir of [projectDir, home, join(root, 'gone')]) await state.addProject(dir);
    expect((await service.installed()).skills.map((s) => [s.name, s.scope, s.origin, s.from])).toEqual([
      ['mine', user, 'manual', undefined],
      ['deploy', { kind: 'project', projectDir }, 'skills-cli', 'acme/ops'],
    ]);
  });
});

describe('removing', () => {
  it.each([['all compatible apps', all], ['some apps', only('claude-code', 'cursor', 'junie')]])('leaves everything as it was before installing for %s', async (_label, availability) => {
    await write(at('.claude', 'settings.json'), '{}');
    const before = await tree(home);
    await install({ availability });
    const results = await service.remove({ id: (await row()).id });
    expect(results.map((r) => [r.ok, r.error])).toEqual(results.map(() => [true, undefined]));
    expect(await tree(home)).toEqual(before);
    expect(await state.skills()).toEqual([]);
    expect(await fs.readFile(join(results[0].backupPath!, 'SKILL.md'), 'utf8')).toBe(md('pdf', 'one'));
  });

  it('cleans up the folders it made whichever skill goes first', async () => {
    await repo(V1, { 'a/SKILL.md': md('a', 'x'), 'b/SKILL.md': md('b', 'x'), 'c/SKILL.md': md('c', 'x') });
    const before = await tree(home);
    for (const path of ['a', 'b', 'c']) await install({ path });
    for (const name of ['a', 'c', 'b']) await service.remove({ id: (await row(name)).id });
    expect(await tree(home)).toEqual(before);
  });

  it("keeps a folder it made when someone else's skill is in it", async () => {
    await install();
    await write(at('.agents', 'skills', 'mine', 'SKILL.md'), md('mine', 'x'));
    await service.remove({ id: (await row()).id });
    expect(await fs.readdir(at('.agents', 'skills'))).toEqual(['mine']);
  });

  it('removes one copy, and forgets the app', async () => {
    await install({ availability: only('claude-code', 'cursor') });
    const skill = await row();
    const [result] = await service.remove({ id: skill.id, location: skill.locations[1].id });
    expect(result).toMatchObject({ ok: true, path: at('.cursor', 'skills', 'pdf') });
    expect(await fs.readdir(home)).toEqual(['.claude']);
    expect(await record()).toMatchObject({ availability: only('claude-code'), placements: [{ path: claude() }] });
    await expect(service.remove({ id: skill.id, location: skill.locations[1].id })).rejects.toThrow('no longer there');
  });

  it("won't remove part of a skill that is installed for all apps", async () => {
    await install();
    const skill = await row();
    await expect(service.remove({ id: skill.id, location: skill.locations[1].id })).rejects.toThrow('only be removed from all of them');
  });

  it('asks first when the skill was edited, and backs it up', async () => {
    await install();
    await write(join(shared(), 'old.md'), 'my notes');
    const { id } = await row();
    await expect(service.remove({ id })).rejects.toThrow('was changed since Kumi installed it');
    expect(await fs.readFile(join(shared(), 'old.md'), 'utf8')).toBe('my notes');
    const [result] = await service.remove({ id, confirmed: true });
    expect(await fs.readFile(join(result.backupPath!, 'old.md'), 'utf8')).toBe('my notes');
    expect(await fs.readdir(home)).toEqual(['.claude']);
  });

  it("asks first when Kumi didn't install it, and never touches what a link leads to", async () => {
    const mine = join(root, 'dev', 'my-skill');
    await write(join(mine, 'SKILL.md'), md('my-skill', 'x'));
    await fs.mkdir(at('.claude', 'skills'));
    await fs.symlink(mine, at('.claude', 'skills', 'my-skill'), linkType);
    const { id } = await row('my-skill');
    await expect(service.remove({ id })).rejects.toThrow("wasn't installed by Kumi");
    expect((await service.remove({ id, confirmed: true })).map((r) => r.ok)).toEqual([true]);
    expect(await fs.readdir(at('.claude', 'skills'))).toEqual([]);
    expect(await fs.readdir(mine)).toEqual(['SKILL.md']);
  });

  it("doesn't leave links without their copy", async () => {
    await write(join(shared(), 'SKILL.md'), md('pdf', 'x'));
    await fs.mkdir(at('.claude', 'skills'));
    await fs.symlink(shared(), claude(), linkType);
    const skill = await row();
    await expect(service.remove({ id: skill.id, location: skill.locations[0].id, confirmed: true })).rejects.toThrow('through a link');
    vi.spyOn(backups, 'create').mockRejectedValueOnce(new Error('Disk full.'));
    expect((await service.remove({ id: skill.id, confirmed: true })).map((r) => r.error)).toEqual(['Disk full.', expect.stringContaining('Skipped')]);
    expect((await row()).locations).toHaveLength(2);
    // Only the link.
    expect((await service.remove({ id: skill.id, location: skill.locations[1].id, confirmed: true })).map((r) => r.ok)).toEqual([true]);
    expect((await row()).locations.map((l) => l.path)).toEqual([shared()]);
  });

  it("lets go of a place that isn't Kumi's any more, and of one that is gone", async () => {
    await install();
    await fs.rm(claude());
    await write(join(claude(), 'SKILL.md'), md('pdf', 'theirs'));
    await fs.rm(shared(), { recursive: true });
    const results = await service.remove({ id: (await state.skills())[0].id });
    expect(results.map((r) => [r.ok, r.note])).toEqual([[true, undefined], [true, expect.stringContaining("isn't Kumi's any more")]]);
    expect(await fs.readFile(join(claude(), 'SKILL.md'), 'utf8')).toBe(md('pdf', 'theirs'));
    expect((await service.installed()).skills.map((s) => s.origin)).toEqual(['manual']);
  });

  it('does one thing at a time', async () => {
    const [one, two] = [await service.plan(request()), await service.plan(request())];
    const [a, b] = await Promise.allSettled([service.apply(one.id), service.apply(two.id)]);
    expect([a.status, b.status]).toEqual(['fulfilled', 'rejected']);
    await expect(service.remove({ id: 'nothing' })).rejects.toThrow('no longer installed');
  });
});
