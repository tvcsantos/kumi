import { join } from 'node:path';
import type { ServerSpec } from '@shared/types';
import { anyExists, commonEntry, createJsonAdapter, requireProjectDir } from './common';
import type { HostEnv } from './types';

export function geminiDir(env: HostEnv): string {
  return join(env.home, '.gemini');
}

/** `url` → `serverUrl`: every Antigravity version reads `serverUrl`, while 1.x rejects `url`. */
function render(spec: ServerSpec) {
  const { url, ...rest } = commonEntry(spec, () => undefined);
  return { entry: url === undefined ? rest : { serverUrl: url, ...rest }, warnings: [] };
}

/**
 * The Antigravity app, Antigravity IDE and the `agy` CLI share one language server, which reads global MCP
 * servers from `~/.gemini/config/mcp_config.json` (1.x used `~/.gemini/antigravity/`, which it migrates).
 * `~/.gemini` alone isn't a signal: Gemini CLI uses it too.
 */
export const antigravity = createJsonAdapter({
  id: 'antigravity',
  displayName: 'Antigravity',
  scopes: ['user', 'project'],
  // Antigravity speaks Streamable HTTP but not the legacy HTTP+SSE transport.
  transports: ['stdio', 'streamable-http'],
  bridgeable: ['sse'],
  // Picked up by Refresh in the MCP Servers view, or `/mcp` in the CLI.
  needsRestart: false,
  configPath: (env, scope) =>
    scope.kind === 'project'
      ? join(requireProjectDir(scope), '.agents', 'mcp_config.json')
      : join(geminiDir(env), 'config', 'mcp_config.json'),
  detect: async (env) => {
    for (const bin of ['agy', 'antigravity', 'antigravity-ide', 'agy-ide']) if (await env.which(bin)) return true;
    const gemini = ['config', 'antigravity', 'antigravity-ide', 'antigravity-cli'].map((d) => join(geminiDir(env), d));
    return anyExists(env, [...gemini, join(env.home, '.antigravity'), join(env.home, '.antigravity-ide')]);
  },
  serversPath: () => ['mcpServers'],
  // `command` selects stdio and a URL selects Streamable HTTP; there's no `type` field, and Antigravity flags one.
  // Reading accepts both `serverUrl` and `url` (see parseCommonEntry).
  render,
});
