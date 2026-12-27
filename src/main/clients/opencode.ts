import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { ScopeRef, ServerSpec } from '@shared/types';
import { anyExists, createJsonAdapter, requireProjectDir, stringRecord } from './common';
import type { HostEnv } from './types';

// OpenCode uses ~/.config/opencode on every platform (it follows XDG_CONFIG_HOME, not %APPDATA%).
export function userDir(env: HostEnv): string {
  return join(env.xdgConfig, 'opencode');
}

const FILES = ['opencode.json', 'opencode.jsonc'];

/** OpenCode merges all of a scope's files. `opencode mcp add` edits the first of these that exists, else creates the first, and so does Kumi. */
function configFile(env: HostEnv, scope: ScopeRef): string {
  const dirs = scope.kind === 'project' ? [requireProjectDir(scope), join(requireProjectDir(scope), '.opencode')] : [userDir(env)];
  const files = dirs.flatMap((dir) => FILES.map((name) => join(dir, name)));
  return files.find((file) => existsSync(file)) ?? files[0]!;
}

/** `{ type: "local", command: [cmd, ...args], environment }` or `{ type: "remote", url, headers }`. */
export function render(spec: ServerSpec): Record<string, unknown> {
  if (spec.transport === 'stdio') {
    return {
      type: 'local',
      command: [spec.command, ...(spec.args ?? [])],
      ...(spec.env && Object.keys(spec.env).length ? { environment: spec.env } : {}),
    };
  }
  return {
    type: 'remote',
    url: spec.url,
    ...(spec.headers && Object.keys(spec.headers).length ? { headers: spec.headers } : {}),
  };
}

export function parse(name: string, raw: unknown): ServerSpec {
  const e = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  if (e.type === 'remote' || typeof e.url === 'string') {
    const headers = stringRecord(e.headers);
    return { name, transport: 'streamable-http', url: typeof e.url === 'string' ? e.url : undefined, ...(headers ? { headers } : {}) };
  }
  const command = Array.isArray(e.command) ? e.command.map(String) : typeof e.command === 'string' ? [e.command] : [];
  const env = stringRecord(e.environment);
  return { name, transport: 'stdio', command: command[0], args: command.slice(1), ...(env ? { env } : {}) };
}

export const opencode = createJsonAdapter({
  id: 'opencode',
  displayName: 'OpenCode',
  scopes: ['user', 'project'],
  // Remote servers use Streamable HTTP only.
  transports: ['stdio', 'streamable-http'],
  bridgeable: ['sse'],
  needsRestart: false,
  configPath: configFile,
  detect: async (env) => !!(await env.which('opencode')) || anyExists(env, [userDir(env)]),
  serversPath: () => ['mcp', 'servers'],
  render: (spec) => ({ entry: render(spec), warnings: [] }),
  parse,
});
