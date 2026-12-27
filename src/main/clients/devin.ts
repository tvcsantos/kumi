import { join } from 'node:path';
import { anyExists, commonEntry, createJsonAdapter, parseCommonEntry, requireProjectDir } from './common';
import type { ClientAdapter, HostEnv } from './types';

/** `%APPDATA%\devin` on Windows, `$XDG_CONFIG_HOME/devin` or `~/.config/devin` elsewhere, macOS included. */
export function devinDir(env: HostEnv): string {
  return join(env.platform === 'win32' ? env.appData : env.xdgConfig, 'devin');
}

const base = createJsonAdapter({
  id: 'devin',
  displayName: 'Devin',
  scopes: ['user', 'project', 'local'],
  transports: ['stdio', 'streamable-http', 'sse'],
  needsRestart: false,
  // Before v3000.3 servers were in config.json. Devin moves those here itself when it starts.
  configPath: (env, scope) => {
    if (scope.kind === 'user') return join(devinDir(env), 'mcp_config.json');
    return join(requireProjectDir(scope), '.devin', scope.kind === 'local' ? 'mcp_config.local.json' : 'mcp_config.json');
  },
  detect: async (env) =>
    !!(await env.which('devin')) ||
    !!(await env.which('devin-desktop')) ||
    anyExists(env, [
      devinDir(env),
      ...(env.platform === 'darwin' ? ['/Applications/Devin.app'] : []),
      ...(env.platform === 'win32' ? [join(env.localAppData, 'Programs', 'Devin')] : []),
    ]),
  serversPath: () => ['mcpServers'],
  // Devin calls the type of a remote server `transport`, and has none for stdio.
  render: (spec) => ({
    entry: {
      ...commonEntry(spec, () => undefined),
      ...(spec.transport === 'stdio' ? {} : { transport: spec.transport === 'sse' ? 'sse' : 'http' }),
    },
    warnings: [],
  }),
  parse: (name, raw) => {
    const spec = parseCommonEntry(name, raw);
    const isSse = spec.transport !== 'stdio' && (raw as { transport?: unknown }).transport === 'sse';
    return isSse ? { ...spec, transport: 'sse' } : spec;
  },
});

/** Devin Desktop and the `devin` CLI read the same files. */
export const devin: ClientAdapter = {
  ...base,
  /**
   * It imports these from Claude Code, Cursor (projects only), OpenCode and Zed, unless `read_config_from` turns that
   * off. The global paths are the ones its docs name, so an app whose config is somewhere else isn't covered.
   */
  alsoReads: (env, dir) =>
    dir
      ? [join(dir, '.mcp.json'), join(dir, '.cursor', 'mcp.json'), join(dir, 'opencode.json'), join(dir, '.zed', 'settings.json')]
      : [join(env.home, '.claude.json'), join(env.home, '.config', 'opencode', 'opencode.json'), join(env.home, '.config', 'zed', 'settings.json')],
  upsert(text, spec, scope, opts) {
    const result = base.upsert(text, spec, scope, opts);
    // Unlike Claude Code's local scope, this file is inside the repo.
    if (scope.kind === 'local' && (spec.secretEnv?.length || spec.secretHeaders?.length)) {
      result.warnings.push("This file is in the project folder and will hold your secrets. Kumi doesn't add it to .gitignore, so check that Git ignores it.");
    }
    return result;
  },
};
