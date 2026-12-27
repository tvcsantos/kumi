import type { ClientId, ScopeRef } from '@shared/types';
import { antigravity } from './antigravity';
import { claudeCode } from './claude-code';
import { cline } from './cline';
import { claudeDesktop } from './claude-desktop';
import { codex } from './codex';
import { copilotCli } from './copilot-cli';
import { cursor } from './cursor';
import { devin } from './devin';
import { droid } from './droid';
import { goose } from './goose';
import { hermes } from './hermes';
import { jetbrainsAir } from './jetbrains-air';
import { junie } from './junie';
import { kilo } from './kilo';
import { kiro } from './kiro';
import { openclaw } from './openclaw';
import { opencode } from './opencode';
import { pi } from './pi';
import { qwen } from './qwen';
import type { ClientAdapter, HostEnv } from './types';
import { visualStudio } from './visual-studio';
import { vscode } from './vscode';
import { zed } from './zed';

export const ADAPTERS: ClientAdapter[] = [claudeDesktop, claudeCode, vscode, visualStudio, cursor, codex, copilotCli, opencode, pi, junie, jetbrainsAir, zed, cline, hermes, antigravity, goose, kiro, devin, droid, openclaw, qwen, kilo];

export function getAdapter(id: ClientId): ClientAdapter {
  const adapter = ADAPTERS.find((a) => a.id === id);
  if (!adapter) throw new Error(`Unknown client: ${id}`);
  return adapter;
}

/** The apps that exist on this system. */
export function adaptersFor(env: HostEnv): ClientAdapter[] {
  return ADAPTERS.filter((a) => !a.platforms || a.platforms.includes(env.platform));
}

/** Which of a file's lists of servers an app uses. Empty for the usual one. */
export function serverListOf(id: ClientId): string {
  return ADAPTERS.find((a) => a.id === id)?.serverList ?? '';
}

/** Other apps that keep this scope's servers in the same list of the same file, like Claude Code and Copilot CLI in a project's `.mcp.json`. */
export function sharedWith(env: HostEnv, id: ClientId, scope: ScopeRef): ClientId[] {
  const path = getAdapter(id).configPath(env, scope);
  return adaptersFor(env)
    .filter((a) => a.id !== id && a.scopes.includes(scope.kind) && serverListOf(a.id) === serverListOf(id) && a.configPath(env, scope) === path)
    .map((a) => a.id);
}

/** Apps with their own file for this scope that read this one too, like Qwen Code and a project's `.mcp.json`. */
export function readBy(env: HostEnv, id: ClientId, scope: ScopeRef): ClientId[] {
  // Claude Code's local scope is in its global file, but under the project, where the others aren't known to look.
  if (scope.kind === 'local') return [];
  // They read the usual list.
  if (serverListOf(id)) return [];
  const projectDir = scope.kind === 'project' ? scope.projectDir : undefined;
  const path = getAdapter(id).configPath(env, scope);
  return adaptersFor(env).filter((a) => a.id !== id && a.alsoReads?.(env, projectDir).includes(path)).map((a) => a.id);
}
