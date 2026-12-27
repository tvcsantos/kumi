import { join } from 'node:path';
import type { ServerSpec } from '@shared/types';
import { anyExists, commonEntry, createJsonAdapter, parseCommonEntry, pathVar, requireProjectDir } from './common';
import type { ClientAdapter, HostEnv } from './types';

/** `$QWEN_HOME`, else `~/.qwen`. */
export function qwenDir(env: HostEnv): string {
  return pathVar(env, 'QWEN_HOME', env.home) ?? join(env.home, '.qwen');
}

/** `httpUrl` is Streamable HTTP and `url` is SSE; `httpUrl` wins when both are there. Qwen Code ignores `type`. */
function parse(name: string, raw: unknown): ServerSpec {
  const e = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const http = typeof e.httpUrl === 'string' && e.httpUrl ? e.httpUrl : undefined;
  const spec = parseCommonEntry(name, { ...e, url: http ?? e.url });
  return spec.transport === 'stdio' ? spec : { ...spec, transport: http ? 'streamable-http' : 'sse' };
}

function render(spec: ServerSpec): Record<string, unknown> {
  const entry = commonEntry(spec, () => undefined);
  if (spec.transport !== 'streamable-http') return entry;
  const { url, ...rest } = entry;
  return { httpUrl: url, ...rest };
}

const base = createJsonAdapter({
  id: 'qwen',
  displayName: 'Qwen Code',
  scopes: ['user', 'project'],
  transports: ['stdio', 'streamable-http', 'sse'],
  // A running session picks up changes to both files.
  needsRestart: false,
  configPath: (env, scope) => join(scope.kind === 'project' ? join(requireProjectDir(scope), '.qwen') : qwenDir(env), 'settings.json'),
  detect: async (env) => !!(await env.which('qwen')) || anyExists(env, [qwenDir(env)]),
  serversPath: () => ['mcpServers'],
  render: (spec) => ({ entry: render(spec), warnings: [] }),
  parse,
});

export const qwen: ClientAdapter = { ...base, alsoReads: (_env, dir) => (dir ? [join(dir, '.mcp.json')] : []) };
