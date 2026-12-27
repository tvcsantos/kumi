import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { anyExists, createJsonAdapter, requireProjectDir } from './common';
import { parse, render } from './opencode';
import type { ClientAdapter, HostEnv } from './types';

/** Kilo Code uses ~/.config/kilo on every platform, like OpenCode, which it's built on. */
export function kiloDir(env: HostEnv): string {
  return join(env.xdgConfig, 'kilo');
}

const KILO_FILES = ['kilo.jsonc', 'kilo.json'];

/** Kilo merges all of these. It edits the first one that exists, else creates the first, and so does Kumi. */
function userFiles(env: HostEnv): string[] {
  return [...KILO_FILES, 'opencode.jsonc', 'opencode.json', 'config.json'].map((name) => join(kiloDir(env), name));
}

/** Kilo also reads and edits a project's `opencode.json` and `opencode.jsonc`. Kumi leaves those to OpenCode. */
function projectFiles(dir: string): string[] {
  return [join(dir, '.kilo'), join(dir, '.kilocode'), dir].flatMap((d) => KILO_FILES.map((name) => join(d, name)));
}

const base = createJsonAdapter({
  id: 'kilo',
  displayName: 'Kilo Code',
  scopes: ['user', 'project'],
  // For a remote server it tries Streamable HTTP first, then SSE.
  transports: ['stdio', 'streamable-http', 'sse'],
  needsRestart: false,
  configPath: (env, scope) => {
    const files = scope.kind === 'project' ? projectFiles(requireProjectDir(scope)) : userFiles(env);
    return files.find((file) => existsSync(file)) ?? files[0]!;
  },
  // The CLI and the editor extensions create the folder when they first run.
  detect: async (env) => !!(await env.which('kilo')) || !!(await env.which('kilocode')) || anyExists(env, [kiloDir(env)]),
  serversPath: () => ['mcp'],
  render: (spec) => ({ entry: render(spec), warnings: [] }),
  // `env` is Kilo's alias for `environment`.
  parse: (name, raw) => {
    const e = raw as { env?: unknown; environment?: unknown };
    return parse(name, { ...e, environment: e.environment ?? e.env });
  },
});

export const kilo: ClientAdapter = {
  ...base,
  alsoReads: (_env, dir) => (dir ? ['opencode.json', 'opencode.jsonc'].map((name) => join(dir, name)) : []),
  readServers(text, scope) {
    return Object.fromEntries(Object.entries(base.readServers(text, scope)).filter(([, spec]) => spec.command || spec.url));
  },
};
