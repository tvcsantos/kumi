import type { ClientId } from '@shared/types';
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
import type { ClientAdapter } from './types';
import { vscode } from './vscode';
import { zed } from './zed';

export const ADAPTERS: ClientAdapter[] = [claudeDesktop, claudeCode, vscode, cursor, codex, copilotCli, opencode, pi, junie, jetbrainsAir, zed, cline, hermes, antigravity, goose, kiro, devin, droid, openclaw, qwen, kilo];

export function getAdapter(id: ClientId): ClientAdapter {
  const adapter = ADAPTERS.find((a) => a.id === id);
  if (!adapter) throw new Error(`Unknown client: ${id}`);
  return adapter;
}
