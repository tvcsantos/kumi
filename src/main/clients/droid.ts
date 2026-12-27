import { join } from 'node:path';
import { anyExists, commonEntry, createJsonAdapter, requireProjectDir } from './common';
import type { HostEnv } from './types';

/** The same on every platform; no variable moves it. */
export function factoryDir(env: HostEnv): string {
  return join(env.home, '.factory');
}

export const droid = createJsonAdapter({
  id: 'droid',
  displayName: 'Factory Droid',
  scopes: ['user', 'project'],
  transports: ['stdio', 'streamable-http', 'sse'],
  // Droid reloads when the file changes.
  needsRestart: false,
  configPath: (env, scope) => join(scope.kind === 'project' ? join(requireProjectDir(scope), '.factory') : factoryDir(env), 'mcp.json'),
  // `factory-desktop` is the Factory App on Linux.
  detect: async (env) => !!(await env.which('droid')) || !!(await env.which('factory-desktop')) || anyExists(env, [factoryDir(env)]),
  serversPath: () => ['mcpServers'],
  render: (spec) => ({
    entry: commonEntry(spec, (t) => (t === 'stdio' ? 'stdio' : t === 'sse' ? 'sse' : 'http')),
    warnings: [],
  }),
});
