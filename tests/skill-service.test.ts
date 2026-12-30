import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { Header } from 'tar';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SkillAvailability, SkillInstallRequest, SkillPlan, SkillSource } from '@shared/skill';
import { backupHasEdits } from '@shared/skill';
import { hermesHome } from '../src/main/clients/hermes';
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
/** What the source has now, or why it can't be read. */
let latest: string | Error;
let sources: SkillSource[];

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
  await fs.rm(dir, { recursive: true, force: true });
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
  latest = V1;
  sources = [{ id: 'src', repo: 'acme/skills', addedAt: '' }];
  await repo(V1, { 'skills/pdf/SKILL.md': md('pdf', 'one'), 'skills/pdf/run.sh': 'echo 1', 'skills/pdf/old.md': 'old', 'other/pdf/SKILL.md': md('pdf', 'another'), 'bad/SKILL.md': 'no frontmatter' });
  await repo(V2, { 'skills/pdf/SKILL.md': md('pdf', 'two'), 'skills/pdf/run.sh': 'echo 1', 'skills/pdf/new.md': 'new' });
  state = new StateStore(join(root, 'data'));
  backups = new SkillBackupService(join(root, 'data'));
  service = new SkillService(
    env,
    state,
    { find: async (id: string) => sources.find((s) => s.id === id), findFor: async (from: { repo: string }) => sources.find((s) => s.repo === from.repo) } as unknown as SkillSourceStore,
    {
      open: async (_id: string, commit: string) => snapshots[commit] ?? null,
      get: vi.fn(async () => {
        if (latest instanceof Error) throw latest;
        return { snapshot: snapshots[latest], path: '' };
      }),
    } as unknown as SkillRepositories,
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
/** Hermes keeps its files somewhere else on Windows. */
const hermes = (...parts: string[]) => join(hermesHome(env), ...parts);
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
    expect(app(targets, 'zed').notAlone).toBeTruthy();
    expect(app(targets, 'codex').notAlone).toBeUndefined();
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
    await fs.mkdir(hermes(), { recursive: true });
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
    await expect(service.apply(plan.id)).rejects.toThrow(`Confirm that Kumi may replace or remove ${shared()}.`);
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
    await expect(service.apply(plan.id, [shared()])).rejects.toThrow(`may replace or remove ${claude()}.`);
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
    await fs.mkdir(hermes('skills'), { recursive: true });
    await fs.symlink(shared(), hermes('skills', 'pdf'), linkType);
    const results = await install();
    expect(results.map((r) => [r.ok, r.mode])).toEqual([[true, 'copy'], [true, 'link'], [true, 'link']]);
    expect(await fs.readFile(hermes('skills', 'pdf', 'SKILL.md'), 'utf8')).toBe(md('pdf', 'one'));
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
    const old = (await record()).placements[0];
    const create = backups.create.bind(backups);
    vi.spyOn(backups, 'create').mockImplementation(async (path, about) => {
      if (path.includes('.claude')) throw new Error('Disk full.');
      return create(path, about);
    });
    const results = await install({ availability, commit: V2 });
    expect(results.map((r) => r.error)).toEqual(['Disk full.', undefined]);
    // No backup, no replacement.
    expect(await read('.claude/skills/pdf/old.md')).toBe('old');
    expect((await record()).placements).toEqual(expect.arrayContaining([old]));
    expect(statuses(await service.plan(request({ availability, commit: V2 })))).toEqual(['replace', 'same']);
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
    await expect(service.plan(request({ availability: { kind: 'only', apps: ['zed'] } }))).rejects.toThrow('only reads the shared folder');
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
const only = (...apps: ('claude-code' | 'cursor' | 'junie' | 'antigravity')[]): SkillAvailability => ({ kind: 'only', apps });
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

const V3 = '3'.repeat(40);
const id = async () => (await record()).id;
const update = async () => (await service.checkUpdates())[0];
const appsOf = (reach: { clientId: string }[]) => reach.map((r) => r.clientId);

describe('checking for updates', () => {
  it("only reports a version that changes the skill itself", async () => {
    await install();
    expect(await update()).toEqual({ id: await id(), status: 'current' });
    // Another commit, with the same skill.
    await repo(V3, { 'skills/pdf/SKILL.md': md('pdf', 'one'), 'skills/pdf/run.sh': 'echo 1', 'skills/pdf/old.md': 'old', 'README.md': 'new' });
    latest = V3;
    expect((await update()).status).toBe('current');
    latest = V2;
    expect(await update()).toEqual({ id: await id(), status: 'available', commit: V2 });
    // An edit of the user's isn't a new version.
    latest = V1;
    await write(join(shared(), 'old.md'), 'my notes');
    expect((await update()).status).toBe('current');
  });

  it('says when the skill is gone, renamed or broken, and when the source is', async () => {
    await install();
    await repo(V3, { 'skills/other/SKILL.md': md('other', 'x') });
    latest = V3;
    expect(await update()).toMatchObject({ status: 'gone', message: expect.stringContaining("doesn't have this skill any more") });
    await repo(V3, { 'skills/pdf/SKILL.md': md('pdf-tools', 'x') });
    expect(await update()).toMatchObject({ status: 'unknown', message: expect.stringContaining('called "pdf-tools"') });
    await repo(V2, { 'skills/pdf/SKILL.md': 'no frontmatter' });
    latest = V2;
    expect(await update()).toMatchObject({ status: 'unknown', message: expect.stringContaining("can't install its latest version") });
    latest = new Error('No connection.');
    expect(await update()).toMatchObject({ status: 'unknown', message: 'No connection.' });
    sources = [];
    expect(await update()).toMatchObject({ status: 'unknown', message: expect.stringContaining("isn't in your list") });
    await expect(service.planUpdate(await id())).rejects.toThrow("isn't in your list");
    // All of that leaves the installed skill alone.
    expect(await read('.agents/skills/pdf/SKILL.md')).toBe(md('pdf', 'one'));
  });

  it("doesn't mention skills without files, or ones Kumi didn't install", async () => {
    await write(at('.claude', 'skills', 'mine', 'SKILL.md'), md('mine', 'x'));
    await install();
    latest = V2;
    await fs.rm(shared(), { recursive: true });
    expect((await service.checkUpdates()).map((u) => u.status)).toEqual(['current']);
  });
});

describe('updating', () => {
  it('replaces every copy, and shows what is new in it', async () => {
    await fs.mkdir(hermes(), { recursive: true });
    await install();
    await repo(V2, { 'skills/pdf/SKILL.md': md('pdf', 'two'), 'skills/pdf/run.sh': 'echo 1', 'skills/pdf/new.sh': 'rm -rf x', 'skills/pdf/logo': '\0' });
    latest = V2;
    const plan = await service.planUpdate(await id());
    expect(plan).toMatchObject({ from: V1, commit: V2, removals: [], loses: [] });
    expect(plan.placements.map((p) => [p.status, p.current === plan.placements[0].current])).toEqual([['replace', true], ['same', false], ['replace', true]]);
    expect(plan.placements[0].changes).toEqual([
      { path: 'SKILL.md', change: 'changed' },
      { path: 'logo', change: 'added' },
      { path: 'new.sh', change: 'added', script: true },
      { path: 'old.md', change: 'removed' },
    ]);
    // The script it already had isn't news.
    expect(plan.newFindings).toMatchObject([{ id: 'scripts', evidence: [{ text: 'new.sh' }] }]);

    const diff = (file: string) => service.planDiff(plan.id, shared(), file);
    expect((await diff('SKILL.md')).lines!.filter((l) => l.kind === 'add' || l.kind === 'del')).toEqual([{ kind: 'del', text: 'one' }, { kind: 'add', text: 'two' }]);
    expect((await diff('old.md')).lines).toEqual([{ kind: 'del', text: 'old' }]);
    expect((await diff('logo')).problem).toContain("isn't a text file");
    await expect(diff('run.sh')).rejects.toThrow("doesn't change");
    await expect(diff('../../../secret')).rejects.toThrow("doesn't change");
    await expect(service.planDiff(plan.id, home, 'SKILL.md')).rejects.toThrow("doesn't change");

    expect((await service.apply(plan.id)).map((r) => [r.ok, r.error])).toEqual([[true, undefined], [true, undefined], [true, undefined]]);
    expect(await fs.readFile(hermes('skills', 'pdf', 'new.sh'), 'utf8')).toBe('rm -rf x');
    expect(await update()).toMatchObject({ status: 'current' });
    // The same folder twice is backed up once.
    expect(await backups.list()).toHaveLength(1);
  });

  it('is still offered when only part of it worked', async () => {
    await install({ availability: only('claude-code', 'cursor') });
    latest = V2;
    vi.spyOn(backups, 'create').mockRejectedValueOnce(new Error('Disk full.'));
    expect((await service.apply((await service.planUpdate(await id())).id)).map((r) => r.ok)).toEqual([false, true]);
    expect((await record()).source.commit).toBe(V2);
    expect((await update()).status).toBe('available');
    expect(statuses(await service.planUpdate(await id()))).toEqual(['replace', 'same']);
  });

  it('asks about edits, and stops asking about a version the user turned down', async () => {
    await install();
    await write(join(shared(), 'old.md'), 'my notes');
    latest = V2;
    const plan = await service.planUpdate(await id());
    expect(statuses(plan)).toEqual(['edited', 'same']);
    await expect(service.apply(plan.id)).rejects.toThrow('Confirm');
    await service.keepMine(plan.id);
    expect(await update()).toMatchObject({ status: 'available', skipped: true });
    expect(await fs.readFile(join(shared(), 'old.md'), 'utf8')).toBe('my notes');
    // The next version is a new question.
    await repo(V3, { 'skills/pdf/SKILL.md': md('pdf', 'three') });
    latest = V3;
    expect((await update()).skipped).toBeUndefined();
    await service.apply((await service.planUpdate(await id())).id, [shared()]);
    expect(await update()).toMatchObject({ status: 'current' });
    expect(await fs.readdir(shared())).toEqual(['SKILL.md']);
  });

  it('works after its source was removed and added again', async () => {
    await install();
    sources = [{ id: 'new', repo: 'acme/skills', addedAt: '' }];
    latest = V2;
    await service.apply((await service.planUpdate(await id())).id);
    expect((await record()).source).toMatchObject({ sourceId: 'new', commit: V2 });
  });
});

describe('restoring a backup', () => {
  const backup = async () => (await service.backupsList())[0];
  const restore = async (confirmed?: string[]) => service.apply((await service.planRestore((await backup()).id)).id, confirmed);

  it('goes back to the version before an update, which can then be offered again', async () => {
    await install();
    latest = V2;
    await service.apply((await service.planUpdate(await id())).id);
    const plan = await service.planRestore((await backup()).id);
    expect(plan).toMatchObject({ from: V2, commit: V1, repo: 'acme/skills' });
    expect(statuses(plan)).toEqual(['replace', 'same']);
    await service.apply(plan.id);
    expect(await read('.claude/skills/pdf/old.md')).toBe('old');
    expect((await row()).locations.map((l) => l.state)).toEqual(['ok', 'ok']);
    expect(await update()).toMatchObject({ status: 'available' });
    // And that can be undone too.
    await restore();
    expect(await read('.claude/skills/pdf/new.md')).toBe('new');
  });

  it.each([['all compatible apps', all], ['some apps', only('claude-code', 'cursor')]])('brings back a removed skill for %s', async (_label, availability) => {
    await install({ availability });
    const before = await tree(home);
    const was = await record();
    await service.remove({ id: was.id });
    expect((await restore()).every((r) => r.ok)).toBe(true);
    expect(await tree(home)).toEqual(before);
    expect(await record()).toMatchObject({ id: was.id, availability, source: was.source, placements: was.placements });
  });

  it('still knows that it was edited', async () => {
    await install();
    await write(join(shared(), 'old.md'), 'my notes');
    await service.remove({ id: await id(), confirmed: true });
    expect(backupHasEdits(await backup())).toBe(true);
    await restore();
    expect(await fs.readFile(join(shared(), 'old.md'), 'utf8')).toBe('my notes');
    expect((await row()).locations[0].state).toBe('edited');
    expect(statuses(await service.plan(request({ commit: V2 })))).toEqual(['edited', 'same']);
  });

  it('goes back to the apps it was for', async () => {
    await install({ availability: only('cursor') });
    await service.remove({ id: await id() });
    await install({ commit: V2 });
    const plan = await service.planRestore((await backup()).id);
    expect(plan.removals.map((r) => r.path)).toEqual([claude(), shared()]);
    await service.apply(plan.id);
    expect((await record()).availability).toEqual(only('cursor'));
    expect(await fs.readdir(home)).toEqual(['.claude', '.cursor']);
  });

  it("puts back a folder Kumi didn't install, but not over Kumi's own", async () => {
    await write(join(shared(), 'SKILL.md'), md('pdf', 'theirs'));
    await install({}, [shared()]);
    const theirs = await backup();
    expect(theirs.record).toBeUndefined();
    await expect(service.planRestore(theirs.id)).rejects.toThrow('Remove it first');
    await service.remove({ id: await id() });
    const plan = await service.planRestore(theirs.id);
    expect(plan.repo).toBeUndefined();
    expect((await service.apply(plan.id)).map((r) => r.ok)).toEqual([true]);
    expect(await fs.readFile(join(shared(), 'SKILL.md'), 'utf8')).toBe(md('pdf', 'theirs'));
    expect(await state.skills()).toEqual([]);
  });

  it('asks before replacing someone else’s folder', async () => {
    await install();
    await service.remove({ id: await id() });
    await write(join(shared(), 'SKILL.md'), md('pdf', 'theirs'));
    const saved = await backup();
    const plan = await service.planRestore(saved.id);
    expect(statuses(plan)).toEqual(['foreign', 'create']);
    await expect(service.apply(plan.id)).rejects.toThrow('Confirm');
    expect((await service.apply(plan.id, [shared()])).every((r) => r.ok)).toBe(true);
    expect(await read('.agents/skills/pdf/SKILL.md')).toBe(md('pdf', 'one'));
  });
});

describe('changing the apps of an installed skill', () => {
  const change = async (availability: SkillAvailability) => service.planApps(await id(), availability);

  it('goes from all apps to some, and leaves nothing behind', async () => {
    await install();
    const plan = await change(only('claude-code', 'cursor'));
    expect(plan.placements.map((p) => [p.path, p.mode, p.status])).toEqual([[claude(), 'copy', 'switch'], [at('.cursor', 'skills', 'pdf'), 'copy', 'create']]);
    expect(plan.removals).toEqual([{ path: shared(), mode: 'copy', for: 'shared' }]);
    expect(appsOf(plan.loses)).toEqual(expect.arrayContaining(['codex', 'zed']));
    expect(appsOf(plan.loses)).not.toContain('claude-code');
    // Nothing yet.
    expect((await fs.lstat(claude())).isSymbolicLink()).toBe(true);

    expect((await service.apply(plan.id)).map((r) => [r.path, r.ok, !!r.removed])).toEqual([[claude(), true, false], [at('.cursor', 'skills', 'pdf'), true, false], [shared(), true, true]]);
    expect((await fs.lstat(claude())).isSymbolicLink()).toBe(false);
    expect(await read('.claude/skills/pdf/SKILL.md')).toBe(md('pdf', 'one'));
    expect(await fs.readdir(home)).toEqual(['.claude', '.cursor']);
    expect(await record()).toMatchObject({ availability: only('claude-code', 'cursor'), source: { commit: V1 } });
    expect((await row()).locations.map((l) => l.state)).toEqual(['ok', 'ok']);
    expect(await leftovers()).toEqual([]);
  });

  it('goes from some apps to all, and back to where it started', async () => {
    await install({ availability: only('claude-code', 'cursor') });
    const before = await tree(home);
    const plan = await change(all);
    expect(plan.placements.map((p) => [p.path, p.mode, p.status])).toEqual([[shared(), 'copy', 'create'], [claude(), 'link', 'switch']]);
    expect(plan.removals.map((r) => r.path)).toEqual([at('.cursor', 'skills', 'pdf')]);
    // Cursor reads the shared folder too.
    expect(plan.loses).toEqual([]);
    expect((await service.apply(plan.id)).every((r) => r.ok)).toBe(true);
    expect(await fs.realpath(claude())).toBe(await fs.realpath(shared()));
    expect(await fs.readdir(home)).toEqual(['.agents', '.claude']);
    expect((await record()).availability).toEqual(all);

    await service.apply((await change(only('claude-code', 'cursor'))).id);
    expect(await tree(home)).toEqual(before);
    await service.remove({ id: await id() });
    expect(await fs.readdir(home)).toEqual(['.claude']);
  });

  it('takes edits along, and still knows about them', async () => {
    await install();
    await write(join(shared(), 'old.md'), 'my notes');
    const plan = await change(only('claude-code'));
    expect(plan.removals.map((r) => r.confirm)).toEqual([undefined]);
    await service.apply(plan.id);
    expect(await read('.claude/skills/pdf/old.md')).toBe('my notes');
    expect((await row()).locations.map((l) => l.state)).toEqual(['edited']);
  });

  it('asks when edits would go, and leaves the other copies alone', async () => {
    await install({ availability: only('claude-code', 'cursor') });
    const cursor = at('.cursor', 'skills', 'pdf');
    await write(join(cursor, 'old.md'), 'my notes');
    const adds = await change(only('claude-code', 'cursor', 'junie'));
    expect(statuses(adds)).toEqual(['same', 'same', 'create']);
    await service.apply(adds.id);
    expect((await row()).locations.map((l) => l.state)).toEqual(['ok', 'edited', 'ok']);

    const plan = await change(only('claude-code'));
    expect(plan.removals.map((r) => [r.path, r.confirm])).toEqual([[cursor, 'edited'], [at('.junie', 'skills', 'pdf'), undefined]]);
    await expect(service.apply(plan.id)).rejects.toThrow(`remove ${cursor}.`);
    const results = await service.apply(plan.id, [cursor]);
    expect(await fs.readFile(join(results[1].backupPath!, 'old.md'), 'utf8')).toBe('my notes');
    expect((await record()).availability).toEqual(only('claude-code'));
  });

  it('asks about links that others made to the copy that goes', async () => {
    await install();
    const link = at('.cursor', 'skills', 'pdf');
    await fs.mkdir(at('.cursor', 'skills'), { recursive: true });
    await fs.symlink(shared(), link, linkType);
    const plan = await change(only('claude-code'));
    expect(plan.removals.map((r) => [r.path, r.confirm])).toEqual([[link, 'theirs'], [shared(), undefined]]);
    await expect(service.apply(plan.id)).rejects.toThrow('Confirm');
    expect((await service.apply(plan.id, [link])).every((r) => r.ok)).toBe(true);
    expect(await fs.readdir(at('.cursor', 'skills'))).toEqual([]);
  });

  it('removes nothing when a new copy fails, and a second try finishes it', async () => {
    await install();
    await write(at('.cursor', 'skills'), 'in the way');
    const results = await service.apply((await change(only('claude-code', 'cursor'))).id);
    expect(results.map((r) => r.ok)).toEqual([true, false, false]);
    expect(results[2].error).toContain('Left there');
    expect(await read('.agents/skills/pdf/SKILL.md')).toBe(md('pdf', 'one'));
    expect(await read('.claude/skills/pdf/SKILL.md')).toBe(md('pdf', 'one'));
    // Every app still sees it, and Kumi says so.
    expect((await record()).availability).toEqual(all);

    await fs.rm(at('.cursor', 'skills'));
    expect((await service.apply((await change(only('claude-code', 'cursor'))).id)).every((r) => r.ok)).toBe(true);
    expect((await record()).availability).toEqual(only('claude-code', 'cursor'));
    expect(await fs.readdir(home)).toEqual(['.claude', '.cursor']);
  });

  it('works for skills folders that are the same folder', async () => {
    await fs.mkdir(at('.agents', 'skills'), { recursive: true });
    await fs.symlink(at('.agents', 'skills'), at('.claude', 'skills'), linkType);
    await install();
    const plan = await change(only('claude-code'));
    expect([statuses(plan), plan.removals, plan.loses]).toEqual([['same'], [], []]);
    await service.apply(plan.id);
    expect(await read('.claude/skills/pdf/SKILL.md')).toBe(md('pdf', 'one'));
    expect((await row()).locations.map((l) => l.state)).toEqual(['ok']);
  });

  it('happens in one go with a new version, from Discover', async () => {
    await install();
    const plan = await service.plan(request({ commit: V2, availability: only('claude-code') }));
    await service.apply(plan.id);
    expect(await read('.claude/skills/pdf/new.md')).toBe('new');
    expect(await fs.readdir(home)).toEqual(['.claude']);
    expect(await record()).toMatchObject({ availability: only('claude-code'), source: { commit: V2 } });
  });

  it('needs files to work with', async () => {
    await install();
    await fs.rm(shared(), { recursive: true });
    await expect(change(only('claude-code'))).rejects.toThrow('Install it again from Discover');
    await expect(change(only())).rejects.toThrow();
  });
});

describe('apps installed after a skill', () => {
  const unseenBy = async () => (await service.installed()).skills.map((s) => s.unseenBy);
  const linkTo = (path: string) => fs.symlink(shared(), path, linkType);

  it('get every skill they miss, without touching the skills', async () => {
    await fs.rm(at('.claude'), { recursive: true });
    await repo(V3, { 'skills/docs/SKILL.md': md('docs', 'one') });
    await install();
    await install({ commit: V3, path: 'skills/docs' });
    // Whether they're here is for the window to say, as it is for `reach`.
    expect(await unseenBy()).toEqual([['claude-code', 'hermes'], ['claude-code', 'hermes']]);
    expect(await service.planMissing()).toEqual([]);
    await write(join(shared(), 'SKILL.md'), md('pdf', 'mine'));
    await fs.mkdir(at('.claude'));
    await fs.mkdir(hermes(), { recursive: true });

    const plans = await service.planMissing();
    expect(plans.map((p) => [p.name, statuses(p), p.placements.map((x) => x.mode), p.removals, p.loses])).toEqual(
      ['docs', 'pdf'].map((name) => [name, ['same', 'create', 'create'], ['copy', 'link', 'copy'], [], []]),
    );
    for (const plan of plans) expect((await service.apply(plan.id)).map((r) => [r.ok, r.backupPath])).toEqual([[true, undefined], [true, undefined], [true, undefined]]);
    expect(await read('.claude/skills/pdf/SKILL.md')).toBe(md('pdf', 'mine'));
    expect(await fs.readFile(hermes('skills', 'pdf', 'SKILL.md'), 'utf8')).toBe(md('pdf', 'mine'));
    expect(await read('.claude/skills/docs/SKILL.md')).toBe(md('docs', 'one'));
    const [docs, pdf] = (await service.installed()).skills;
    expect([docs.unseenBy, pdf.unseenBy]).toEqual([undefined, undefined]);
    expect(pdf.locations.map((l) => l.state)).toEqual(['edited', 'edited', 'ok']);
    expect(await service.planMissing()).toEqual([]);
  });

  it('get back a link that is gone, and nothing else changes', async () => {
    await fs.mkdir(hermes(), { recursive: true });
    await install();
    await write(hermes('skills', 'pdf', 'SKILL.md'), md('pdf', 'mine'));
    await fs.unlink(claude());
    const [plan] = await service.planMissing();
    expect(plan.placements.map((p) => [p.path, p.status])).toEqual([[shared(), 'same'], [claude(), 'create']]);
    await service.apply(plan.id);
    expect((await record()).placements).toHaveLength(3);
    expect(await fs.readFile(hermes('skills', 'pdf', 'SKILL.md'), 'utf8')).toBe(md('pdf', 'mine'));
  });

  it('only miss a skill that is for all apps and still there', async () => {
    await install({ availability: only('claude-code') });
    await write(at('.agents/skills/mine/SKILL.md'), md('mine', 'by hand'));
    expect(await unseenBy()).toEqual([undefined, undefined]);
    await fs.rm(at('.agents'), { recursive: true });
    await install();
    expect(await unseenBy()).toEqual([['hermes']]);
    await fs.rm(shared(), { recursive: true });
    expect(await unseenBy()).toEqual([undefined]);
  });

  it("don't miss it when they get to it in another way", async () => {
    await fs.rm(at('.claude'), { recursive: true });
    await install();
    await fs.mkdir(at('.claude', 'skills'), { recursive: true });
    await linkTo(claude());
    expect(await unseenBy()).toEqual([['hermes']]);
    await fs.rm(at('.claude', 'skills'), { recursive: true });
    await fs.symlink(at('.agents', 'skills'), at('.claude', 'skills'), linkType);
    expect(await unseenBy()).toEqual([['hermes']]);
  });

  it('keep another skill by that name', async () => {
    await fs.rm(at('.claude'), { recursive: true });
    await install();
    await write(join(claude(), 'SKILL.md'), md('pdf', 'theirs'));
    await fs.mkdir(hermes(), { recursive: true });
    expect((await service.installed()).skills.find((s) => s.record)?.unseenBy).toEqual(['hermes']);
    const [plan] = await service.planMissing();
    expect(plan.placements.map((p) => p.for)).toEqual(['shared', ['hermes']]);
    await service.apply(plan.id);
    expect(await read('.claude/skills/pdf/SKILL.md')).toBe(md('pdf', 'theirs'));
    expect(await service.planMissing()).toEqual([]);
  });

  it('get a copy in a project, where Hermes reads the shared folder', async () => {
    const projectDir = join(root, 'project');
    await fs.mkdir(projectDir);
    await fs.rm(at('.claude'), { recursive: true });
    await install({ scope: { kind: 'project', projectDir } });
    expect(await unseenBy()).toEqual([['claude-code']]);
    await fs.mkdir(at('.claude'));
    const [plan] = await service.planMissing();
    expect(plan.placements.map((p) => [p.status, p.mode])).toEqual([['same', 'copy'], ['create', 'copy']]);
    await service.apply(plan.id);
    expect(await unseenBy()).toEqual([undefined]);
  });
});

describe('a skill in a project', () => {
  let projectDir: string;
  let scope: SkillInstallRequest['scope'];
  const inProject = (...parts: string[]) => join(projectDir, ...parts);
  const text = (...parts: string[]) => fs.readFile(inProject(...parts), 'utf8');
  /** Everything in the project but its own files. */
  const added = async () => (await fs.readdir(projectDir, { recursive: true })).filter((p) => p.endsWith('SKILL.md')).map((p) => p.replaceAll('\\', '/')).sort();
  const here = async () => (await service.installed()).skills.filter((s) => s.scope.kind === 'project');
  const both = ['.agents/skills/pdf/SKILL.md', '.claude/skills/pdf/SKILL.md'];

  beforeEach(async () => {
    projectDir = join(root, 'webshop');
    scope = { kind: 'project', projectDir };
    await write(inProject('.claude', 'settings.json'), '{}');
    await install({ scope });
  });

  it('is updated in every copy, and the global one stays as it is', async () => {
    await install();
    latest = V2;
    const [skill] = await here();
    expect((await service.checkUpdates()).map((u) => u.status)).toEqual(['available', 'available']);
    const plan = await service.planUpdate(skill.id);
    expect(plan.placements.map((p) => [p.path, p.mode, p.status])).toEqual([
      [inProject('.agents', 'skills', 'pdf'), 'copy', 'replace'],
      [inProject('.claude', 'skills', 'pdf'), 'copy', 'replace'],
    ]);
    expect((await service.apply(plan.id)).map((r) => r.ok)).toEqual([true, true]);
    expect([await text(both[0]), await text(both[1]), await read('.agents/skills/pdf/SKILL.md')]).toEqual([md('pdf', 'two'), md('pdf', 'two'), md('pdf', 'one')]);
    expect(await service.checkUpdates()).toEqual(expect.arrayContaining([{ id: skill.id, status: 'current' }, expect.objectContaining({ status: 'available' })]));
    expect(await backups.list()).toMatchObject([{ scope, record: { scope } }]);
  });

  it('goes back to an earlier version, in the project it was in', async () => {
    const [skill] = await here();
    latest = V2;
    await service.apply((await service.planUpdate(skill.id)).id);
    const [backup] = await service.backupsList();
    await service.apply((await service.planRestore(backup.id)).id);
    expect([await text(both[0]), await text(both[1])]).toEqual([md('pdf', 'one'), md('pdf', 'one')]);
    expect(await fs.readdir(home)).toEqual(['.claude']);

    // Also after it was removed, but not when the whole project is gone.
    await service.remove({ id: skill.id });
    expect(await added()).toEqual([]);
    const [last] = await service.backupsList();
    await service.apply((await service.planRestore(last.id)).id);
    expect(await added()).toEqual(both);
    expect((await here()).map((s) => [s.origin, s.record?.availability.kind])).toEqual([['kumi', 'all']]);
    await fs.rm(projectDir, { recursive: true });
    await expect(service.planRestore(last.id)).rejects.toThrow("doesn't exist");
  });

  it('goes from all apps to some and back, always as copies', async () => {
    const [skill] = await here();
    const plan = await service.planApps(skill.id, only('claude-code', 'cursor'));
    expect(plan.placements.map((p) => [p.path, p.mode, p.status])).toEqual([
      [inProject('.claude', 'skills', 'pdf'), 'copy', 'same'],
      [inProject('.cursor', 'skills', 'pdf'), 'copy', 'create'],
    ]);
    expect(plan.removals.map((r) => r.path)).toEqual([inProject('.agents', 'skills', 'pdf')]);
    expect(appsOf(plan.loses)).toEqual(expect.arrayContaining(['codex', 'zed', 'antigravity']));
    expect((await service.apply(plan.id)).every((r) => r.ok)).toBe(true);
    expect(await added()).toEqual(['.claude/skills/pdf/SKILL.md', '.cursor/skills/pdf/SKILL.md']);
    await expect(service.planApps(skill.id, only('antigravity'))).rejects.toThrow('in projects');

    await service.apply((await service.planApps(skill.id, all)).id);
    expect(await added()).toEqual(both);
    expect((await fs.lstat(inProject('.claude', 'skills', 'pdf'))).isSymbolicLink()).toBe(false);
    expect((await fs.readdir(projectDir)).sort()).toEqual(['.agents', '.claude']);
  });

  it('is removed from the project only, with the folders Kumi made', async () => {
    await install();
    const [skill] = await here();
    expect((await service.remove({ id: skill.id })).map((r) => r.ok)).toEqual([true, true]);
    expect(await fs.readdir(projectDir)).toEqual(['.claude']);
    expect(await fs.readdir(inProject('.claude'))).toEqual(['settings.json']);
    expect((await service.installed()).skills.map((s) => [s.scope.kind, s.locations.map((l) => l.state)])).toEqual([['user', ['ok', 'ok']]]);
  });

  it('can be forgotten when the project is gone', async () => {
    const [skill] = await here();
    await fs.rm(projectDir, { recursive: true });
    expect((await here()).map((s) => s.locations.map((l) => l.state))).toEqual([['missing', 'missing']]);
    expect((await service.checkUpdates()).map((u) => u.status)).toEqual(['current']);
    expect((await service.remove({ id: skill.id })).map((r) => r.ok)).toEqual([true, true]);
    expect(await state.skills()).toEqual([]);
    await expect(fs.access(projectDir)).rejects.toThrow();
  });

  it('is up to date when a teammate updated it and the user pulled that', async () => {
    const [skill] = await here();
    latest = V2;
    for (const folder of ['.agents', '.claude']) {
      await write(inProject(folder, 'skills', 'pdf', 'SKILL.md'), md('pdf', 'two'));
      await write(inProject(folder, 'skills', 'pdf', 'new.md'), 'new');
      await fs.rm(inProject(folder, 'skills', 'pdf', 'old.md'));
    }
    expect(await service.checkUpdates()).toEqual([{ id: skill.id, status: 'current', caughtUp: true }]);
    expect(await service.checkUpdates()).toEqual([{ id: skill.id, status: 'current' }]);
    const [after] = await here();
    expect(after.locations.map((l) => l.state)).toEqual(['ok', 'ok']);
    expect(after.record!.source.commit).toBe(V2);
    // Nothing was written, so there's nothing to back up.
    expect(await backups.list()).toEqual([]);
  });

  it('is still an update when only one copy is the new version', async () => {
    const [skill] = await here();
    latest = V2;
    await fs.rm(inProject('.agents', 'skills', 'pdf', 'old.md'));
    await write(inProject('.agents', 'skills', 'pdf', 'SKILL.md'), md('pdf', 'two'));
    await write(inProject('.agents', 'skills', 'pdf', 'new.md'), 'new');
    expect((await service.checkUpdates()).map((u) => u.status)).toEqual(['available']);
    const plan = await service.planUpdate(skill.id);
    expect(statuses(plan)).toEqual(['same', 'replace']);
    await service.apply(plan.id);
    expect((await service.checkUpdates()).map((u) => u.status)).toEqual(['current']);
    expect((await here())[0].locations.map((l) => l.state)).toEqual(['ok', 'ok']);
  });
});
