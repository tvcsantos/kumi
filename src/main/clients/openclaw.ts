import { isAbsolute, join, normalize } from 'node:path';
import type { ServerSpec } from '@shared/types';
import { ConfigParseError } from '../config-io/json';
import { expandHome } from '../skills/sources';
import { anyExists, commonEntry, createJsonAdapter, parseCommonEntry } from './common';
import type { HostEnv } from './types';

/** A path from a variable, which may start with `~`. OpenClaw resolves a relative one against its own working folder, which Kumi can't know. */
function pathVar(env: HostEnv, name: string, home: string): string | undefined {
  const value = env.vars[name]?.trim();
  const path = value && expandHome(value, home);
  return path && isAbsolute(path) ? normalize(path) : undefined;
}

const openclawHome = (env: HostEnv): string => pathVar(env, 'OPENCLAW_HOME', env.home) ?? env.home;

/** `$OPENCLAW_STATE_DIR`, else `~/.openclaw`, or `~/.openclaw-<name>` for a named `$OPENCLAW_PROFILE`. `$OPENCLAW_HOME` replaces `~`. */
export function openclawDir(env: HostEnv): string {
  const home = openclawHome(env);
  const profile = env.vars.OPENCLAW_PROFILE?.trim() ?? '';
  const named = /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(profile) && profile.toLowerCase() !== 'default';
  return pathVar(env, 'OPENCLAW_STATE_DIR', home) ?? join(home, named ? `.openclaw-${profile}` : '.openclaw');
}

/** OpenClaw only reads the shared skills folder when its own folder is the default one. */
export const usesDefaultDir = (env: HostEnv): boolean => openclawDir(env) === join(openclawHome(env), '.openclaw');

const configPath = (env: HostEnv): string => pathVar(env, 'OPENCLAW_CONFIG_PATH', openclawHome(env)) ?? join(openclawDir(env), 'openclaw.json');

function parse(name: string, raw: unknown): ServerSpec {
  const e = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  // Values in `env` and `headers` can be numbers and booleans too.
  const strings = (v: unknown) =>
    v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'number' || typeof x === 'boolean' ? String(x) : x])) : v;
  const spec = parseCommonEntry(name, { ...e, env: strings(e.env), headers: strings(e.headers) });
  if (spec.transport === 'stdio') return spec;
  // Without a `transport`, OpenClaw uses SSE.
  return { ...spec, transport: e.transport === 'streamable-http' ? 'streamable-http' : 'sse' };
}

const json = createJsonAdapter({
  id: 'openclaw',
  displayName: 'OpenClaw',
  scopes: ['user'],
  transports: ['stdio', 'streamable-http', 'sse'],
  // The Gateway watches the file; the next turn uses the change.
  needsRestart: false,
  configPath,
  detect: async (env) => !!(await env.which('openclaw')) || anyExists(env, [openclawDir(env), configPath(env)]),
  serversPath: () => ['mcp', 'servers'],
  render: (spec) => ({
    entry: { ...commonEntry(spec, () => undefined), ...(spec.transport === 'stdio' ? {} : { transport: spec.transport }) },
    warnings: [],
  }),
  parse,
});

/** OpenClaw accepts all of JSON5, so a file Kumi can't parse may be fine. */
function explainJson5<T>(run: () => T): T {
  try {
    return run();
  } catch (e) {
    if (e instanceof ConfigParseError) throw new ConfigParseError(`${e.message}. OpenClaw may still accept it as JSON5, but Kumi only edits JSON with comments`);
    throw e;
  }
}

export const openclaw: typeof json = {
  ...json,
  readServers(text, scope) {
    // `$include` pulls in servers from another file; it isn't one itself.
    const { $include: _, ...servers } = explainJson5(() => json.readServers(text, scope));
    return servers;
  },
  upsert: (...args) => explainJson5(() => json.upsert(...args)),
  remove: (...args) => explainJson5(() => json.remove(...args)),
};
