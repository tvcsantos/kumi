import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { anyExists, commonEntry, createJsonAdapter } from './common';
import type { HostEnv } from './types';

const FILE = 'claude_desktop_config.json';

/** Its names as a Windows package: from Anthropic's installer, and from the Microsoft Store. Windows derives the ending from the publisher. */
const PACKAGES = ['claude_pzs8sxrjxfjjc', 'anthropicpbc.claude_fnn82j28hfe8t'];

/** The folders in `dir` named after Claude Desktop's package, the known names first. Another ending is fine, in case the publisher changes. */
function packageFolders(dir: string): string[] {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  const rank = (name: string) => [...PACKAGES, name.toLowerCase()].indexOf(name.toLowerCase());
  return names
    .filter((name) => /^(anthropicpbc\.)?claude_[a-z0-9]{13}$/i.test(name))
    .sort((a, b) => rank(a) - rank(b))
    .map((name) => join(dir, name));
}

/**
 * Current versions use a folder in `%LOCALAPPDATA%\Claude-Data`. Before that it was `%APPDATA%\Claude`, but Windows gives
 * a packaged app its own copy of that under `Packages`, which hides the file outside. Uninstalling deletes that copy, so
 * when it's there the app uses it.
 */
function windowsDir(env: HostEnv): string {
  const [current] = packageFolders(join(env.localAppData, 'Claude-Data'));
  if (current) return current;
  const roaming = join(env.appData, 'Claude');
  const packaged = packageFolders(join(env.localAppData, 'Packages')).map((dir) => join(dir, 'LocalCache', 'Roaming', 'Claude'));
  return [...packaged, roaming].find((dir) => existsSync(join(dir, FILE))) ?? packaged.find((dir) => existsSync(dir)) ?? roaming;
}

function configDir(env: HostEnv): string {
  if (env.platform === 'darwin') return join(env.home, 'Library', 'Application Support', 'Claude');
  if (env.platform === 'win32') return windowsDir(env);
  return join(env.xdgConfig, 'Claude');
}

export const claudeDesktop = createJsonAdapter({
  id: 'claude-desktop',
  displayName: 'Claude Desktop',
  scopes: ['user'],
  transports: ['stdio'],
  // Remote servers are added as Connectors in the app; from the config file they go through mcp-remote.
  bridgeable: ['streamable-http', 'sse'],
  needsRestart: true,
  configPath: (env) => join(configDir(env), FILE),
  detect: (env) =>
    anyExists(env, [
      configDir(env),
      ...(env.platform === 'darwin' ? ['/Applications/Claude.app', join(env.home, 'Applications', 'Claude.app')] : []),
      ...(env.platform === 'win32' ? [join(env.localAppData, 'AnthropicClaude'), ...packageFolders(join(env.localAppData, 'Packages'))] : []),
    ]),
  serversPath: () => ['mcpServers'],
  render: (spec) => ({ entry: commonEntry(spec, () => undefined), warnings: [] }),
});
