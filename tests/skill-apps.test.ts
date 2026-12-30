import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SkillAvailability, SkillScope } from '@shared/skill';
import { CLIENT_IDS, type ClientId } from '@shared/types';
import { mergeSamePlace, placementsFor, reachOf, SKILL_APP_IDS, skillFolders, whyNotAlone } from '../src/main/skills/apps';
import type { HostEnv } from '../src/main/clients/types';

const home = join('/', 'home', 'me');
const projectDir = join('/', 'work', 'app');
const user: SkillScope = { kind: 'user' };
const project: SkillScope = { kind: 'project', projectDir };
const all: SkillAvailability = { kind: 'all' };
const only = (...apps: ClientId[]): SkillAvailability => ({ kind: 'only', apps });

const makeEnv = (over: Partial<HostEnv> = {}): HostEnv => ({
  home,
  platform: 'darwin',
  appData: join(home, 'AppData', 'Roaming'),
  localAppData: join(home, 'AppData', 'Local'),
  xdgConfig: join(home, '.config'),
  vars: {},
  which: async () => null,
  exists: async () => false,
  ...over,
});
const env = makeEnv();

const shared = join(home, '.agents', 'skills');
const claude = join(home, '.claude', 'skills');
const windows = makeEnv({ platform: 'win32' });
const reachIds = (folders: string[], scope: SkillScope, on = env) => reachOf(on, folders, scope).map((r) => r.clientId);

/** Own folder per app, relative to the home or project folder. Missing: it only reads the shared folder. */
const OWN: Partial<Record<ClientId, { user?: string[]; project?: string[] }>> = {
  'claude-code': { user: ['.claude'], project: ['.claude'] },
  vscode: { user: ['.copilot'], project: ['.github'] },
  'visual-studio': { user: ['.copilot'], project: ['.github'] },
  cursor: { user: ['.cursor'], project: ['.cursor'] },
  codex: { user: ['.codex'], project: ['.codex'] },
  'copilot-cli': { user: ['.copilot'], project: ['.github'] },
  opencode: { user: ['.config', 'opencode'], project: ['.opencode'] },
  pi: { user: ['.pi', 'agent'], project: ['.pi'] },
  junie: { user: ['.junie'], project: ['.junie'] },
  zed: {},
  cline: { user: ['.cline'], project: ['.cline'] },
  hermes: { user: ['.hermes'], project: ['.hermes'] },
  antigravity: { user: ['.gemini', 'config'] },
  goose: { user: ['.config', 'goose'], project: ['.goose'] },
  kiro: { user: ['.kiro'], project: ['.kiro'] },
  devin: { user: ['.config', 'devin'], project: ['.devin'] },
  droid: { user: ['.factory'], project: ['.factory'] },
  openclaw: { user: ['.openclaw'] },
  qwen: { user: ['.qwen'], project: ['.qwen'] },
  kilo: { user: ['.kilo'], project: ['.kilo'] },
};

describe('supported apps', () => {
  it('covers every app except the two that manage skills themselves', () => {
    const unsupported: ClientId[] = ['claude-desktop', 'jetbrains-air'];
    expect([...SKILL_APP_IDS].sort()).toEqual(CLIENT_IDS.filter((id) => !unsupported.includes(id)).sort());
    expect(Object.keys(OWN).sort()).toEqual([...SKILL_APP_IDS].sort());
    for (const id of unsupported) {
      expect(whyNotAlone(id, 'user')).toMatch(/can't install skills/);
      expect(() => placementsFor(env, only(id), user, [])).toThrow(/can't install skills/);
    }
  });
});

describe('only these apps', () => {
  for (const scope of [user, project]) {
    const root = scope.kind === 'user' ? home : projectDir;
    it.each(SKILL_APP_IDS)(`${scope.kind} scope: %s gets a copy in its own folder, or a reason why not`, (id) => {
      const own = OWN[id]![scope.kind];
      if (!own) {
        expect(whyNotAlone(id, scope.kind)).toMatch(/only reads the shared folder.*"All compatible apps"/);
        expect(() => placementsFor(env, only(id), scope, [])).toThrow(/only reads the shared folder/);
        return;
      }
      expect(whyNotAlone(id, scope.kind)).toBeNull();
      const folder = join(root, ...own, 'skills');
      expect(placementsFor(env, only(id), scope, [])).toEqual([{ folder, mode: 'copy', for: [id] }]);
      // The app itself always sees it, whatever part of the project it needs to trust.
      expect(reachIds([folder], scope, id === 'visual-studio' ? windows : env)).toContain(id);
    });
  }

  it('makes one copy for apps that share a folder', () => {
    expect(placementsFor(env, only('vscode', 'pi', 'copilot-cli', 'pi'), user, [])).toEqual([
      { folder: join(home, '.copilot', 'skills'), mode: 'copy', for: ['vscode', 'copilot-cli'] },
      { folder: join(home, '.pi', 'agent', 'skills'), mode: 'copy', for: ['pi'] },
    ]);
  });

  it('needs an app', () => {
    expect(() => placementsFor(env, only(), user, [])).toThrow('Pick at least one app.');
  });

  it('says who else sees a skill meant for Claude Code', () => {
    expect(reachOf(env, [claude], user)).toEqual([{ clientId: 'claude-code' }, { clientId: 'vscode', only: 'Local mode' }, { clientId: 'cursor' }, { clientId: 'opencode' }, { clientId: 'goose' }, { clientId: 'devin' }, { clientId: 'kilo', only: 'CLI' }]);
    expect(reachIds([join(projectDir, '.claude', 'skills')], project)).toEqual(['claude-code', 'vscode', 'cursor', 'copilot-cli', 'opencode', 'cline', 'goose', 'devin', 'kilo']);
  });

  it('says VS Code and Copilot CLI come together, and Devin reads their folder too', () => {
    expect(reachIds([join(home, '.copilot', 'skills')], user)).toEqual(['vscode', 'copilot-cli', 'devin']);
  });

  it("says Grok Build and Devin read Codex's folder too", () => {
    expect(reachOf(env, [join(home, '.codex', 'skills')], user)).toEqual([{ clientId: 'cursor' }, { clientId: 'codex' }, { clientId: 'devin' }]);
    expect(reachOf(env, [join(projectDir, '.codex', 'skills')], project)).toEqual([{ clientId: 'cursor' }, { clientId: 'codex' }, { clientId: 'devin' }]);
  });
});

describe('Visual Studio', () => {
  it('sees the same folders as VS Code, on Windows only', () => {
    for (const folder of [shared, claude, join(home, '.copilot', 'skills')]) {
      expect(reachOf(windows, [folder], user)).toContainEqual({ clientId: 'visual-studio', only: 'version 2026' });
      expect(reachIds([folder], user)).not.toContain('visual-studio');
    }
    expect(reachIds([join(projectDir, '.github', 'skills')], project, windows)).toEqual(['vscode', 'visual-studio', 'copilot-cli', 'devin']);
  });
});

describe('all compatible apps', () => {
  it("adds a link for Claude Code and copies for Hermes and Kiro, which don't fully read the shared folder", () => {
    expect(placementsFor(env, all, user, [...CLIENT_IDS])).toEqual([
      { folder: shared, mode: 'copy', for: 'shared' },
      { folder: claude, mode: 'link', for: ['claude-code'] },
      { folder: join(home, '.hermes', 'skills'), mode: 'copy', for: ['hermes'] },
      { folder: join(home, '.kiro', 'skills'), mode: 'copy', for: ['kiro'] },
    ]);
  });

  it('only copies in a project', () => {
    expect(placementsFor(env, all, project, [...CLIENT_IDS])).toEqual([
      { folder: join(projectDir, '.agents', 'skills'), mode: 'copy', for: 'shared' },
      { folder: join(projectDir, '.claude', 'skills'), mode: 'copy', for: ['claude-code'] },
      { folder: join(projectDir, '.kiro', 'skills'), mode: 'copy', for: ['kiro'] },
    ]);
  });

  it("adds nothing for apps that aren't there", () => {
    expect(placementsFor(env, all, user, ['codex', 'zed'])).toEqual([{ folder: shared, mode: 'copy', for: 'shared' }]);
  });

  it.each([user, project])('reaches every supported app when all are detected (%j)', (scope) => {
    // Windows has every app.
    const folders = placementsFor(windows, all, scope, [...CLIENT_IDS]).map((p) => p.folder);
    const reach = reachOf(windows, folders, scope);
    expect(reach.map((r) => r.clientId)).toEqual(SKILL_APP_IDS);
    // Only trust, where an agent works and the version are left to the user; no app sees it in just one of its parts.
    for (const r of reach) expect([undefined, 'once you trust the project', "when it's an agent's workspace", 'version 2026']).toContain(r.only);
  });

  it('says what the shared folder alone reaches', () => {
    const reach = reachOf(env, [shared], user);
    expect(reach).toContainEqual({ clientId: 'antigravity' });
    expect(reach).toContainEqual({ clientId: 'kiro', only: 'CLI' });
    expect(reach.map((r) => r.clientId)).not.toContain('claude-code');
    expect(reach.map((r) => r.clientId)).not.toContain('hermes');
  });
});

describe('folders', () => {
  it('follows the variables that move them', () => {
    const at = (name: string) => join('/', 'moved', name);
    const moved = makeEnv({
      xdgConfig: at('xdg'),
      vars: { CLAUDE_CONFIG_DIR: at('claude'), HERMES_HOME: at('hermes'), PI_CODING_AGENT_DIR: at('pi'), CLINE_DIR: at('cline'), KIRO_HOME: at('kiro'), QWEN_HOME: at('qwen'), COPILOT_HOME: at('copilot'), CODEX_HOME: at('codex') },
    });
    const folderOf = (id: ClientId) => placementsFor(moved, only(id), user, [])[0].folder;
    expect(folderOf('claude-code')).toBe(join(at('claude'), 'skills'));
    expect(folderOf('hermes')).toBe(join(at('hermes'), 'skills'));
    expect(folderOf('pi')).toBe(join(at('pi'), 'skills'));
    expect(folderOf('cline')).toBe(join(at('cline'), 'skills'));
    expect(folderOf('kiro')).toBe(join(at('kiro'), 'skills'));
    expect(folderOf('qwen')).toBe(join(at('qwen'), 'skills'));
    expect(folderOf('copilot-cli')).toBe(join(at('copilot'), 'skills'));
    expect(folderOf('vscode')).toBe(join(at('copilot'), 'skills'));
    expect(folderOf('codex')).toBe(join(at('codex'), 'skills'));
    // Grok Build and Devin only look in the usual folder.
    expect(reachOf(moved, [join(at('codex'), 'skills')], user)).toEqual([{ clientId: 'codex' }]);
    // Visual Studio's and Devin's docs only name the usual folder.
    expect(reachOf(moved, [join(at('copilot'), 'skills')], user).map((r) => r.clientId)).toEqual(['vscode', 'copilot-cli']);
    expect(folderOf('opencode')).toBe(join(at('xdg'), 'opencode', 'skills'));
    expect(folderOf('goose')).toBe(join(at('xdg'), 'goose', 'skills'));
    expect(folderOf('devin')).toBe(join(at('xdg'), 'devin', 'skills'));
    // Other apps look for Claude Code's skills in the usual place, so they don't see the moved ones.
    expect(reachOf(moved, [join(at('claude'), 'skills')], user)).toEqual([{ clientId: 'claude-code' }]);
  });

  it('knows OpenClaw skips the shared folder unless its own is the default one', () => {
    const reads = (vars: Record<string, string>) => reachOf(makeEnv({ vars }), [shared], user).some((r) => r.clientId === 'openclaw');
    expect(reads({})).toBe(true);
    expect(reads({ OPENCLAW_HOME: join('/', 'moved') })).toBe(true);
    expect(reads({ OPENCLAW_STATE_DIR: '~/.openclaw' })).toBe(true);
    expect(reads({ OPENCLAW_PROFILE: 'work' })).toBe(false);
    expect(reads({ OPENCLAW_STATE_DIR: join('/', 'moved') })).toBe(false);
    const work = makeEnv({ vars: { OPENCLAW_PROFILE: 'work' } });
    expect(placementsFor(work, only('openclaw'), user, [])[0].folder).toBe(join(home, '.openclaw-work', 'skills'));
  });

  it("uses Hermes' folder on Windows", () => {
    const win = makeEnv({ platform: 'win32' });
    expect(placementsFor(win, only('hermes'), user, [])[0].folder).toBe(join(win.localAppData, 'hermes', 'skills'));
  });

  it("uses Devin's folder on Windows", () => {
    const win = makeEnv({ platform: 'win32' });
    expect(placementsFor(win, only('devin'), user, [])[0].folder).toBe(join(win.appData, 'devin', 'skills'));
  });

  it('lists each folder once, the shared one first', () => {
    const folders = skillFolders(env, user);
    expect(folders[0]).toBe(shared);
    expect(new Set(folders).size).toBe(folders.length);
    expect(folders).toContain(claude);
    expect(skillFolders(env, project).every((f) => f.startsWith(projectDir))).toBe(true);
  });
});

describe('skills folders that are the same place', () => {
  const real = (p: string) => (p === claude ? shared : p);

  it('keeps one copy, not a link to itself', () => {
    const placements = placementsFor(env, all, user, ['claude-code']);
    expect(mergeSamePlace(placements, real)).toEqual([{ folder: shared, mode: 'copy', for: 'shared' }]);
    expect(mergeSamePlace(placements, (p) => p)).toEqual(placements);
  });

  it('joins the apps of two folders that are one', () => {
    const pi = join(home, '.pi', 'agent', 'skills');
    expect(mergeSamePlace(placementsFor(env, only('claude-code', 'pi'), user, []), (p) => (p === pi ? claude : p))).toEqual([
      { folder: claude, mode: 'copy', for: ['claude-code', 'pi'] },
    ]);
  });

  it('counts everyone who reads the real folder', () => {
    expect(reachOf(env, [claude], user, real).map((r) => r.clientId)).toEqual(expect.arrayContaining(['claude-code', 'codex', 'zed']));
  });
});
