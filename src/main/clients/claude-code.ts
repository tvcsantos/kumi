import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { parseJson } from '../config-io/json';
import { anyExists, commonEntry, createJsonAdapter, requireProjectDir } from './common';
import type { ClientAdapter, HostEnv } from './types';

function userFile(env: HostEnv): string {
  return join(env.vars.CLAUDE_CONFIG_DIR ?? env.home, '.claude.json');
}

/** The main repository of a worktree, or `root` itself when it isn't one. */
function mainRepository(root: string): string {
  try {
    const read = (...path: string[]) => readFileSync(join(...path), 'utf8').trim();
    // Throws for an ordinary repository, where `.git` is a folder, and for a submodule, which has no `commondir`.
    const gitDir = resolve(root, read(root, '.git').replace(/^gitdir:\s*/, ''));
    const common = realpathSync.native(resolve(gitDir, read(gitDir, 'commondir')));
    // Claude Code ignores the link when the repository doesn't point back, like after moving the worktree by hand.
    if (realpathSync.native(dirname(resolve(gitDir, read(gitDir, 'gitdir')))) !== root) return root;
    return basename(common) === '.git' ? dirname(common) : common;
  } catch {
    return root;
  }
}

/** The folder Claude Code keeps a project's local servers under: the main repository `dir` is in, else `dir`, without symlinks. */
function localProject(dir: string): string {
  if (!isAbsolute(dir)) return dir;
  let start: string;
  try {
    start = realpathSync.native(dir);
  } catch {
    return dir;
  }
  for (let at = start; ; at = dirname(at)) {
    if (existsSync(join(at, '.git'))) return mainRepository(at);
    if (at === dirname(at)) return start;
  }
}

/** How Claude Code writes a folder in `~/.claude.json`: accents composed, and on Windows like `C:/me/app`. */
function projectKey(dir: string): string {
  const key = dir.normalize('NFC');
  return /^([a-z]:)?\\/i.test(key) ? key.replaceAll('\\', '/').replace(/^[a-z]:/, (drive) => drive.toUpperCase()) : key;
}

const base = createJsonAdapter({
  id: 'claude-code',
  displayName: 'Claude Code',
  scopes: ['user', 'project', 'local'],
  transports: ['stdio', 'streamable-http', 'sse'],
  needsRestart: false,
  configPath: (env, scope) => (scope.kind === 'project' ? join(requireProjectDir(scope), '.mcp.json') : userFile(env)),
  detect: async (env) => !!(await env.which('claude')) || anyExists(env, [userFile(env), join(env.home, '.claude')]),
  // user → top-level mcpServers; local → per-project block inside ~/.claude.json; project → .mcp.json in the repo.
  serversPath: (scope) => (scope.kind === 'local' ? ['projects', projectKey(requireProjectDir(scope)), 'mcpServers'] : ['mcpServers']),
  render: (spec) => ({
    entry: commonEntry(spec, (t) => (t === 'stdio' ? 'stdio' : t === 'sse' ? 'sse' : 'http')),
    warnings: [],
  }),
});

/** A project's `.mcp.json` can have its servers at the top, without `mcpServers`. Copilot CLI ignores those once there's an `mcpServers`. */
function hasBareServers(text: string): boolean {
  const root = parseJson(text) as Record<string, unknown>;
  const isServer = (v: unknown) => !!v && typeof v === 'object' && ('command' in v || 'url' in v);
  return !('mcpServers' in root) && Object.values(root).some(isServer);
}

export function refuseBareServers(text: string): void {
  if (!hasBareServers(text)) return;
  throw new Error('This file lists its servers without "mcpServers", and adding that would turn them off in Copilot CLI and VS Code. Move them into "mcpServers" first.');
}

export const claudeCode: ClientAdapter = {
  ...base,
  resolveScope: (scope) => (scope.kind === 'local' && scope.projectDir ? { ...scope, projectDir: localProject(scope.projectDir) } : scope),
  /** Copilot CLI and VS Code read `.mcp.json` too, and then ignore a `.github/mcp.json` next to it. */
  async sideEffects(env, scope) {
    if (scope.kind !== 'project') return [];
    const createsFile = !(await env.exists(base.configPath(env, scope)));
    if (!createsFile || !(await env.exists(join(requireProjectDir(scope), '.github', 'mcp.json')))) return [];
    return ['Copilot CLI and VS Code will stop reading .github/mcp.json in this project, because they ignore that file when there\'s a .mcp.json. To keep its servers in those apps, move them to .mcp.json.'];
  },
  upsert(text, spec, scope, opts) {
    if (scope.kind === 'project') refuseBareServers(text);
    return base.upsert(text, spec, scope, opts);
  },
};
