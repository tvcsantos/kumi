import { execFileSync } from 'node:child_process';
import { promises as fs, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ClientId, InstallRequest, ServerSpec } from '@shared/types';
import type { HostEnv } from '../src/main/clients/types';
import { InstallService, PROJECT_BUNDLE_ERROR } from '../src/main/install/service';
import { BackupService } from '../src/main/state/backups';
import { StateStore } from '../src/main/state/store';
import type { SecretBox } from '../src/main/secrets/secrets';

let root: string;
let env: HostEnv;
let service: InstallService;
let backups: BackupService;

const fakeBox: SecretBox = {
  available: async () => true,
  encrypt: async (s: string) => Buffer.from(s).toString('base64'),
  decrypt: async (s: string) => Buffer.from(s, 'base64').toString(),
};

const spec: ServerSpec = {
  name: 'context7',
  transport: 'stdio',
  command: 'npx',
  args: ['-y', '@upstash/context7-mcp@1.0.0'],
  env: { CONTEXT7_API_KEY: 'sk-secret-value' },
  secretEnv: ['CONTEXT7_API_KEY'],
};

const request = (over: Partial<InstallRequest> = {}): InstallRequest => ({
  spec,
  targets: [
    { clientId: 'cursor', scope: { kind: 'user' } },
    { clientId: 'codex', scope: { kind: 'user' } },
  ],
  values: { 'env.CONTEXT7_API_KEY': 'sk-secret-value', other: 'x' },
  secretValueKeys: ['env.CONTEXT7_API_KEY'],
  ...over,
});

beforeEach(async () => {
  root = await fs.mkdtemp(join(tmpdir(), 'kumi-test-'));
  const home = join(root, 'home');
  env = {
    home,
    platform: 'darwin',
    appData: join(home, 'AppData'),
    localAppData: join(home, 'Local'),
    xdgConfig: join(home, '.config'),
    vars: {},
    which: async (bin) => (bin === 'npx' ? '/usr/bin/npx' : null),
    exists: async (p) => fs.access(p).then(() => true, () => false),
  };
  const data = join(root, 'data');
  backups = new BackupService(data);
  service = new InstallService(env, new StateStore(data), backups, fakeBox);
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe('InstallService', () => {
  it('plans with masked diffs, applies, records, and uninstalls', async () => {
    const plan = await service.plan(request());
    expect(plan.changes.map((c) => c.error)).toEqual([undefined, undefined]);
    const diffText = plan.changes.flatMap((c) => c.diff.map((l) => l.text)).join('\n');
    expect(diffText).not.toContain('sk-secret-value');
    expect(diffText).toContain('••••••••');

    const results = await service.apply(plan.id);
    expect(results.every((r) => r.ok)).toBe(true);
    const cursorFile = await fs.readFile(join(env.home, '.cursor', 'mcp.json'), 'utf8');
    expect(cursorFile).toContain('sk-secret-value');

    const view = await service.listInstalled();
    expect(view.entries.map((e) => [e.clientId, e.name, !!e.record])).toEqual([
      ['cursor', 'context7', true],
      ['codex', 'context7', true],
    ]);
    const record = view.entries[0].record!;
    expect(record.values).toEqual({ other: 'x' });
    expect(await service.recordValues(record.id)).toEqual({ other: 'x', 'env.CONTEXT7_API_KEY': 'sk-secret-value' });

    const removed = await service.uninstall({ clientId: 'cursor', scope: { kind: 'user' }, name: 'context7' });
    expect(removed.ok).toBe(true);
    expect((await service.listInstalled()).entries.map((e) => e.clientId)).toEqual(['codex']);
  });

  it('still records the install when the keychain fails to encrypt, just without the secrets', async () => {
    // macOS can report the keychain available and then fail, e.g. when HOME has no login keychain.
    const brokenBox: SecretBox = { ...fakeBox, encrypt: async () => Promise.reject(new Error('Error while encrypting')) };
    service = new InstallService(env, new StateStore(join(root, 'data')), backups, brokenBox);

    const results = await service.apply((await service.plan(request())).id);
    expect(results.map((r) => [r.ok, r.error])).toEqual([
      [true, undefined],
      [true, undefined],
    ]);
    const record = (await service.listInstalled()).entries[0].record!;
    expect(record.encryptedSecrets).toBeUndefined();
    expect(await service.recordValues(record.id)).toEqual({ other: 'x' });
  });

  it('refuses to overwrite servers it does not own unless asked', async () => {
    const path = join(env.home, '.cursor', 'mcp.json');
    await fs.mkdir(join(env.home, '.cursor'), { recursive: true });
    await fs.writeFile(path, '{ "mcpServers": { "context7": { "command": "mine" } } }\n');

    const plan = await service.plan(request({ targets: [{ clientId: 'cursor', scope: { kind: 'user' } }] }));
    expect(plan.changes[0].error).toMatch(/wasn't installed by Kumi/);

    const forced = await service.plan(request({ targets: [{ clientId: 'cursor', scope: { kind: 'user' } }], overwriteForeign: true }));
    expect(forced.changes[0]).toMatchObject({ replaces: true, foreign: true });
    expect(forced.changes[0].error).toBeUndefined();

    const removal = await service.uninstall({ clientId: 'cursor', scope: { kind: 'user' }, name: 'context7' });
    expect(removal.ok).toBe(false);
  });

  it('does not write when the file changed after the preview', async () => {
    const plan = await service.plan(request({ targets: [{ clientId: 'cursor', scope: { kind: 'user' } }] }));
    await fs.mkdir(join(env.home, '.cursor'), { recursive: true });
    await fs.writeFile(join(env.home, '.cursor', 'mcp.json'), '{}\n');
    const [result] = await service.apply(plan.id);
    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/changed since the preview/) });
    expect(await fs.readFile(join(env.home, '.cursor', 'mcp.json'), 'utf8')).toBe('{}\n');
  });

  it('chains user and local scopes that share ~/.claude.json', async () => {
    const projectDir = join(root, 'repo');
    const plan = await service.plan(
      request({
        targets: [
          { clientId: 'claude-code', scope: { kind: 'user' } },
          { clientId: 'claude-code', scope: { kind: 'local', projectDir } },
        ],
      }),
    );
    const results = await service.apply(plan.id);
    expect(results).toHaveLength(1);
    expect(results[0].ok).toBe(true);
    const json = JSON.parse(await fs.readFile(join(env.home, '.claude.json'), 'utf8'));
    expect(json.mcpServers.context7).toBeDefined();
    expect(json.projects[projectDir.replaceAll('\\', '/')].mcpServers.context7).toBeDefined();
    expect((await service.listInstalled()).entries.filter((e) => e.record)).toHaveLength(2);
  });

  it("puts Claude Code's local servers under the main repository, where it looks for them", async () => {
    const [repo, worktree, plain, link, moved] = ['repo', 'worktree', 'plain', 'link', 'moved'].map((name) => join(root, name));
    const me = ['-c', 'user.name=a', '-c', 'user.email=a@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath='];
    const git = (dir: string, ...args: string[]) => execFileSync('git', ['-C', dir, ...me, ...args], { stdio: 'pipe' });
    await fs.mkdir(join(repo, 'packages', 'app'), { recursive: true });
    await fs.mkdir(plain);
    await fs.symlink(plain, link, 'junction');
    git(repo, 'init', '-q');
    git(repo, 'commit', '-q', '--allow-empty', '-m', 'one');
    git(repo, 'worktree', 'add', '-q', worktree);
    git(repo, 'worktree', 'add', '-q', join(root, 'old'));
    await fs.rename(join(root, 'old'), moved);

    const at = async (projectDir: string) => {
      const plan = await service.plan(request({ targets: [{ clientId: 'claude-code', scope: { kind: 'local', projectDir } }] }));
      return plan.changes[0].scope.projectDir;
    };
    const real = (dir: string) => realpathSync.native(dir);
    for (const dir of [repo, join(repo, 'packages', 'app'), worktree]) expect(await at(dir)).toBe(real(repo));
    for (const dir of [plain, link]) expect(await at(dir)).toBe(real(plain));
    expect(await at(moved)).toBe(real(moved));

    // Known from any of its folders, listed once, and removable from another one.
    const local = (projectDir: string) => ({ clientId: 'claude-code' as const, scope: { kind: 'local' as const, projectDir } });
    await service.apply((await service.plan(request({ targets: [local(worktree)] }))).id);
    const json = JSON.parse(await fs.readFile(join(env.home, '.claude.json'), 'utf8'));
    expect(Object.keys(json.projects)).toEqual([real(repo).replaceAll('\\', '/')]);
    await service.apply((await service.plan(request({ targets: [local(join(repo, 'packages'))] }))).id);
    const { entries } = await service.listInstalled();
    expect(entries.map((e) => [e.scope.projectDir, !!e.record])).toEqual([[real(repo), true]]);
    expect(await service.uninstall({ ...local(repo), name: 'context7' })).toMatchObject({ ok: true });
    expect((await service.listInstalled()).entries).toEqual([]);
  });

  it('keeps bundles out of project configs', async () => {
    const projectDir = join(root, 'repo');
    const bundled: ServerSpec = { name: 'files', transport: 'stdio', command: 'node', args: [join(root, 'data', 'bundles', 'a'.repeat(64), 'index.js')] };
    const plan = await service.plan(
      request({
        spec: bundled,
        targets: [
          { clientId: 'claude-code', scope: { kind: 'project', projectDir } },
          { clientId: 'claude-code', scope: { kind: 'local', projectDir } },
        ],
      }),
    );
    expect(plan.changes[0].error).toBe(PROJECT_BUNDLE_ERROR);
    expect(plan.changes[1].error).toBeUndefined();
  });

  it('backs up before writing and restores', async () => {
    const path = join(env.home, '.cursor', 'mcp.json');
    await fs.mkdir(join(env.home, '.cursor'), { recursive: true });
    await fs.writeFile(path, '{\n  // original\n}\n');
    const plan = await service.plan(request({ targets: [{ clientId: 'cursor', scope: { kind: 'user' } }] }));
    await service.apply(plan.id);
    const [backup] = await backups.list();
    expect(backup).toMatchObject({ clientId: 'cursor', originalPath: path, existed: true });
    await backups.restore(backup.id);
    expect(await fs.readFile(path, 'utf8')).toBe('{\n  // original\n}\n');
  });

  it('reports malformed configs instead of touching them', async () => {
    await fs.mkdir(join(env.home, '.cursor'), { recursive: true });
    await fs.writeFile(join(env.home, '.cursor', 'mcp.json'), '{ broken');
    const plan = await service.plan(request({ targets: [{ clientId: 'cursor', scope: { kind: 'user' } }] }));
    expect(plan.changes[0].error).toMatch(/Invalid JSON/);
    expect((await service.listInstalled()).errors).toHaveLength(1);
  });

  describe('apps that share a project file', () => {
    let projectDir: string;
    const target = (clientId: 'claude-code' | 'copilot-cli') => ({ clientId, scope: { kind: 'project' as const, projectDir } });
    const install = async (...ids: ('claude-code' | 'copilot-cli')[]) => {
      const plan = await service.plan(request({ targets: ids.map(target) }));
      return { plan, results: await service.apply(plan.id) };
    };
    const places = async () => (await service.listInstalled()).entries.map((e) => [e.clientId, e.sharedWith, relative(projectDir, e.configPath), !!e.record]);
    beforeEach(async () => {
      projectDir = join(root, 'repo');
      await fs.mkdir(projectDir);
    });

    it('writes one entry for both, and lists it once', async () => {
      const { plan, results } = await install('claude-code', 'copilot-cli');
      expect(plan.changes).toHaveLength(1);
      expect(plan.changes[0]).toMatchObject({ clientId: 'claude-code', sharedWith: ['vscode', 'copilot-cli'], replaces: false });
      expect(results).toHaveLength(1);
      expect(results[0]).toMatchObject({ ok: true, clientId: 'claude-code', sharedWith: ['vscode', 'copilot-cli'] });
      expect(await places()).toEqual([['claude-code', ['vscode', 'copilot-cli'], '.mcp.json', true]]);
    });

    it('keeps the app it was installed for first, and lets the other one update or remove it', async () => {
      await install('copilot-cli');
      expect(await places()).toEqual([['copilot-cli', ['claude-code', 'vscode'], '.mcp.json', true]]);
      const { plan } = await install('claude-code');
      expect(plan.changes[0]).toMatchObject({ replaces: true, foreign: false });
      expect(plan.changes[0].error).toBeUndefined();
      expect(await places()).toHaveLength(1);
      expect(await service.uninstall({ ...target('copilot-cli'), name: 'context7' })).toMatchObject({ ok: true, sharedWith: ['claude-code', 'vscode'] });
      expect(await places()).toEqual([]);
    });

    it('says who else would see a server', () => {
      expect(service.seenBy([target('claude-code')])).toEqual(['vscode', 'copilot-cli', 'cursor', 'devin', 'qwen']);
      expect(service.seenBy([target('copilot-cli')])).toEqual(['claude-code', 'vscode', 'cursor', 'devin', 'qwen']);
      expect(service.seenBy([target('claude-code'), target('copilot-cli')])).toEqual(['vscode', 'cursor', 'devin', 'qwen']);
      const local = { kind: 'local' as const, projectDir };
      expect(service.seenBy([{ clientId: 'claude-code', scope: local }, { clientId: 'cursor', scope: { kind: 'user' } }])).toEqual([]);
      expect(service.seenBy([target('claude-code'), { clientId: 'copilot-cli', scope: { kind: 'user' } }])).toEqual(['vscode', 'copilot-cli', 'cursor', 'devin', 'qwen']);
    });

    it('uses .github/mcp.json when the project only has that one, as Copilot CLI ignores it next to a .mcp.json', async () => {
      await fs.mkdir(join(projectDir, '.github'));
      await fs.writeFile(join(projectDir, '.github', 'mcp.json'), '{ "mcpServers": { "mine": { "command": "node" } } }');
      expect(service.seenBy([target('copilot-cli')])).toEqual(['vscode']);
      await install('copilot-cli');
      const file = join('.github', 'mcp.json');
      expect(await places()).toEqual([
        ['vscode', ['copilot-cli'], file, false],
        ['copilot-cli', ['vscode'], file, true],
      ]);
      await fs.writeFile(join(projectDir, '.mcp.json'), '{}');
      expect(service.seenBy([target('copilot-cli')])).toEqual(['claude-code', 'vscode', 'cursor', 'devin', 'qwen']);
    });

    it('warns before a new .mcp.json makes Copilot CLI ignore .github/mcp.json', async () => {
      const warnings = async (id: 'claude-code' | 'copilot-cli') => (await service.plan(request({ spec: { ...spec, secretEnv: [] }, targets: [target(id)] }))).changes[0].warnings;
      expect(await warnings('claude-code')).toEqual([]);
      await fs.mkdir(join(projectDir, '.github'));
      await fs.writeFile(join(projectDir, '.github', 'mcp.json'), '{ "mcpServers": {} }');
      expect(await warnings('claude-code')).toEqual([expect.stringContaining('Copilot CLI and VS Code will stop reading .github/mcp.json')]);
      expect(await warnings('copilot-cli')).toEqual([]);
      await fs.writeFile(join(projectDir, '.mcp.json'), '{}');
      expect(await warnings('claude-code')).toEqual([]);
    });

    it('warns about secrets in a file inside the project, once per file', async () => {
      const warned = async (over: Partial<InstallRequest>) => (await service.plan(request(over))).changes.map((c) => c.warnings);
      const at = (clientId: ClientId, kind: 'user' | 'project' | 'local') => ({ clientId, scope: kind === 'user' ? { kind } : { kind, projectDir } });
      const shared = expect.stringContaining('usually shared through Git');
      expect(await warned({ targets: [at('claude-code', 'project'), at('codex', 'project')] })).toEqual([[shared], [shared]]);
      expect(await warned({ targets: [at('devin', 'local')] })).toEqual([[expect.stringContaining('.gitignore')]]);
      // Claude Code keeps local servers in the home folder.
      expect(await warned({ targets: [at('claude-code', 'local'), at('codex', 'user')] })).toEqual([[], []]);
      expect(await warned({ spec: { ...spec, secretEnv: [] }, targets: [at('codex', 'project')] })).toEqual([[]]);
      expect(await warned({ spec: { ...spec, secretEnv: [], secretArgs: [1] }, targets: [at('codex', 'project')] })).toEqual([[shared]]);

      env.platform = 'win32';
      expect(await warned({ targets: [at('claude-code', 'project'), at('visual-studio', 'project')] })).toEqual([[shared], []]);
    });

    it('keeps VS Code and Copilot CLI servers in one global file', async () => {
      const plan = await service.plan(request({ targets: [{ clientId: 'vscode', scope: { kind: 'user' } }, { clientId: 'copilot-cli', scope: { kind: 'user' } }] }));
      expect(plan.changes).toMatchObject([{ clientId: 'vscode', sharedWith: ['copilot-cli'], configPath: join(env.home, '.copilot', 'mcp-config.json') }]);
    });

    it('says which apps read a file besides their own, without writing to it for them', async () => {
      const project = { kind: 'project' as const, projectDir };
      const readers = (clientId: ClientId) => service.seenBy([{ clientId, scope: project }]);
      expect(readers('opencode')).toEqual(['devin', 'kilo']);
      expect(readers('cursor')).toEqual(['devin']);
      expect(readers('zed')).toEqual(['devin']);
      // It goes one way: the others don't read these.
      expect(['qwen', 'kilo', 'devin'].flatMap((id) => readers(id as ClientId))).toEqual([]);

      const plan = await service.plan(request({ targets: [target('claude-code'), { clientId: 'qwen', scope: project }] }));
      expect(plan.changes.map((c) => [c.clientId, c.sharedWith, c.readBy, relative(projectDir, c.configPath)])).toEqual([
        ['claude-code', ['vscode', 'copilot-cli'], ['cursor', 'devin', 'qwen'], '.mcp.json'],
        ['qwen', [], [], join('.qwen', 'settings.json')],
      ]);
      expect(await service.apply(plan.id)).toMatchObject([{ ok: true, clientId: 'claude-code' }, { ok: true, clientId: 'qwen' }]);
      expect((await service.listInstalled()).entries.map((e) => [e.clientId, e.readBy])).toEqual([['claude-code', ['cursor', 'devin', 'qwen']], ['qwen', []]]);
    });

    it('marks Devin on the global servers it imports, but not on local ones', async () => {
      const user = { kind: 'user' as const };
      const readers = (clientId: ClientId) => service.seenBy([{ clientId, scope: user }]);
      // The `grok` CLI reads Claude Code's too.
      expect(readers('claude-code')).toEqual(['cursor', 'devin']);
      for (const id of ['opencode', 'zed'] as const) expect(readers(id)).toEqual(['devin']);
      // Its docs only name Cursor's project file.
      for (const id of ['cursor', 'devin'] as const) expect(readers(id)).toEqual([]);
      expect(readers('copilot-cli')).toEqual(['vscode']);

      const local = { kind: 'local' as const, projectDir };
      const plan = await service.plan(request({ targets: [{ clientId: 'claude-code', scope: user }, { clientId: 'claude-code', scope: local }] }));
      await service.apply(plan.id);
      expect((await service.listInstalled()).entries.map((e) => [e.scope.kind, e.readBy])).toEqual([['user', ['cursor', 'devin']], ['local', []]]);

      env.vars.CLAUDE_CONFIG_DIR = join(root, 'elsewhere');
      expect(readers('claude-code')).toEqual([]);
    });

    describe('with Visual Studio, which has its own list in .mcp.json', () => {
      const vs = (kind: 'project' | 'local' = 'project') => ({ clientId: 'visual-studio' as const, scope: { kind, projectDir } });
      const read = async () => JSON.parse(await fs.readFile(join(projectDir, '.mcp.json'), 'utf8'));
      beforeEach(() => {
        env.platform = 'win32';
      });

      it('writes one entry per list in a single write, and removes them one by one', async () => {
        const plan = await service.plan(request({ targets: [target('claude-code'), vs(), target('copilot-cli')] }));
        expect(plan.changes.map((c) => [c.clientId, c.sharedWith, c.readBy, c.error])).toEqual([
          ['claude-code', ['vscode', 'copilot-cli'], ['cursor', 'devin', 'qwen'], undefined],
          ['visual-studio', [], [], undefined],
        ]);
        const results = await service.apply(plan.id);
        expect(results).toMatchObject([{ ok: true, clientId: 'claude-code' }, { ok: true, clientId: 'visual-studio' }]);
        expect(await backups.list()).toHaveLength(1);
        expect(await places()).toEqual([
          ['claude-code', ['vscode', 'copilot-cli'], '.mcp.json', true],
          ['visual-studio', [], '.mcp.json', true],
        ]);

        expect(await service.uninstall({ ...target('claude-code'), name: 'context7' })).toMatchObject({ ok: true });
        expect(await places()).toEqual([['visual-studio', [], '.mcp.json', true]]);
        expect(await read()).toMatchObject({ mcpServers: {}, servers: { context7: { type: 'stdio' } } });
        expect(await service.uninstall({ ...vs(), name: 'context7' })).toMatchObject({ ok: true });
        expect(await read()).toEqual({ mcpServers: {}, servers: {} });
      });

      it("doesn't mix up who owns a server with the same name in the other list", async () => {
        await install('claude-code');
        const file = await read();
        await fs.writeFile(join(projectDir, '.mcp.json'), JSON.stringify({ ...file, servers: { context7: { command: 'dotnet' } } }));
        const plan = await service.plan(request({ targets: [vs()] }));
        expect(plan.changes[0]).toMatchObject({ foreign: true, error: expect.stringContaining('already exists') });
        expect(await service.uninstall({ ...vs(), name: 'context7' })).toMatchObject({ ok: false });
      });

      it('marks it on the project servers of Cursor, not on those of Claude Code and VS Code', () => {
        const readers = (clientId: ClientId) => service.seenBy([{ clientId, scope: { kind: 'project', projectDir } }]);
        expect(readers('cursor')).toEqual(['visual-studio', 'devin']);
        for (const id of ['claude-code', 'vscode'] as const) expect(readers(id)).not.toContain('visual-studio');
        expect(service.seenBy([vs(), vs('local'), { clientId: 'visual-studio', scope: { kind: 'user' } }])).toEqual([]);
        env.platform = 'darwin';
        expect(readers('cursor')).toEqual(['devin']);
      });

      it('warns once when the new .mcp.json hides .github/mcp.json', async () => {
        await fs.mkdir(join(projectDir, '.github'));
        await fs.writeFile(join(projectDir, '.github', 'mcp.json'), '{ "mcpServers": {} }');
        const warned = async (...targets: InstallRequest['targets']) => (await service.plan(request({ targets }))).changes.map((c) => c.warnings.filter((w) => w.includes('.github')).length);
        expect(await warned(vs())).toEqual([1]);
        expect(await warned(target('claude-code'), vs())).toEqual([1, 0]);
        expect(await warned(vs('local'))).toEqual([0]);
      });

      it('reports the broken file once', async () => {
        await install('claude-code');
        await fs.writeFile(join(projectDir, '.mcp.json'), '{ broken');
        expect((await service.listInstalled()).errors).toHaveLength(1);
      });
    });

    it('reports a broken shared file once', async () => {
      await install('claude-code');
      await fs.writeFile(join(projectDir, '.mcp.json'), '{ broken');
      expect((await service.listInstalled()).errors).toHaveLength(1);
    });
  });
});
