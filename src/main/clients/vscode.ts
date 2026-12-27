import { join } from 'node:path';
import { anyExists } from './common';
import { copilotCli } from './copilot-cli';
import type { ClientAdapter, HostEnv } from './types';

/** The settings folders of VS Code and VS Code Insiders. Servers aren't in there. */
function settingsDirs(env: HostEnv): string[] {
  const root = env.platform === 'darwin' ? join(env.home, 'Library', 'Application Support') : env.platform === 'win32' ? env.appData : env.xdgConfig;
  return ['Code', 'Code - Insiders'].map((name) => join(root, name, 'User'));
}

/**
 * VS Code runs chats on Copilot CLI's engine, which reads Copilot CLI's files. Its own `mcp.json` files, in the profile
 * and in `.vscode`, are for the Local harness, which Microsoft removes in February 2027.
 */
export const vscode: ClientAdapter = {
  ...copilotCli,
  id: 'vscode',
  displayName: 'VS Code (Copilot)',
  detect: async (env) => !!(await env.which('code')) || !!(await env.which('code-insiders')) || anyExists(env, settingsDirs(env)),
};
