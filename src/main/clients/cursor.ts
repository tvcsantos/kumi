import { join } from 'node:path';
import { anyExists, commonEntry, createJsonAdapter, requireProjectDir } from './common';
import type { ClientAdapter } from './types';

const base = createJsonAdapter({
  id: 'cursor',
  displayName: 'Grok Build (Cursor)',
  scopes: ['user', 'project'],
  transports: ['stdio', 'streamable-http', 'sse'],
  needsRestart: false,
  configPath: (env, scope) => join(scope.kind === 'project' ? requireProjectDir(scope) : env.home, '.cursor', 'mcp.json'),
  detect: async (env) =>
    !!(await env.which('cursor')) ||
    // The `grok` CLI has its own folder, but reads Cursor's files too. Its installer can leave it off PATH.
    !!(await env.which('grok')) ||
    anyExists(env, [join(env.home, '.cursor'), join(env.home, '.grok'), ...(env.platform === 'darwin' ? ['/Applications/Cursor.app'] : [])]),
  serversPath: () => ['mcpServers'],
  // Grok Build (formerly Cursor) detects streamable HTTP vs SSE from the URL itself.
  render: (spec) => ({ entry: commonEntry(spec, () => undefined), warnings: [] }),
});

export const cursor: ClientAdapter = {
  ...base,
  /** Only the `grok` CLI reads Claude Code's files, unless the user turns that off. Its docs name the default folder. */
  alsoReads: (env, dir) => [dir ? join(dir, '.mcp.json') : join(env.home, '.claude.json')],
  alsoReadsOnly: 'CLI',
};
