import { isAbsolute, join } from 'node:path';
import type { ServerSpec } from '@shared/types';
import { assertOnlyEntryChanged, parseYaml, removeEntry, upsertEntry, type YamlMap } from '../config-io/yaml';
import { adaptTransport, anyExists, stringRecord, UnsupportedError } from './common';
import type { ClientAdapter, HostEnv } from './types';

const ROOT = 'extensions';

/** What goose writes for a new extension, in seconds. */
const TIMEOUT = 300;

/**
 * goose's own extensions. They share the `extensions` map with MCP servers, and goose puts its own entry back when it
 * finds another one under these names, so a server can't use them.
 */
const OWN_EXTENSIONS = new Set([
  'analyze',
  'apps',
  'autovisualiser',
  'chatrecall',
  'code_execution',
  'computercontroller',
  'developer',
  'extensionmanager',
  'memory',
  'scheduler',
  'summarize',
  'summon',
  'todo',
  'tom',
  'tutorial',
]);

/** `$GOOSE_PATH_ROOT/config`, else `%APPDATA%\Block\goose\config` on Windows and `~/.config/goose` elsewhere (as goose's `Paths` resolves it). */
export function gooseConfigDir(env: HostEnv): string {
  const root = env.vars.GOOSE_PATH_ROOT;
  // goose ignores a relative one too.
  if (root && isAbsolute(root)) return join(root, 'config');
  if (env.platform === 'win32') return join(env.appData, 'Block', 'goose', 'config');
  return join(env.xdgConfig, 'goose');
}

/** goose skips an entry without `enabled`, and a stdio one without `args`, so both are always there. */
function toEntry(spec: ServerSpec): YamlMap {
  const common = { name: spec.name, enabled: true };
  if (spec.transport === 'stdio') {
    return {
      ...common,
      type: 'stdio',
      cmd: spec.command,
      args: spec.args ?? [],
      ...(spec.env && Object.keys(spec.env).length ? { envs: spec.env } : {}),
      timeout: TIMEOUT,
    };
  }
  return {
    ...common,
    type: 'streamable_http',
    uri: spec.url,
    ...(spec.headers && Object.keys(spec.headers).length ? { headers: spec.headers } : {}),
    timeout: TIMEOUT,
  };
}

/** Null for goose's own extensions (`builtin`, `platform`), which aren't MCP servers the user added. */
function fromEntry(name: string, raw: unknown): ServerSpec | null {
  const e = (raw && typeof raw === 'object' ? raw : {}) as YamlMap;
  if (e.type === 'stdio') {
    const env = stringRecord(e.envs ?? e.env);
    return {
      name,
      transport: 'stdio',
      command: typeof e.cmd === 'string' ? e.cmd : undefined,
      args: Array.isArray(e.args) ? e.args.map(String) : undefined,
      ...(env ? { env } : {}),
    };
  }
  // goose dropped SSE, but old configs still have such entries.
  if (e.type === 'streamable_http' || e.type === 'sse') {
    const headers = stringRecord(e.headers);
    return {
      name,
      transport: e.type === 'sse' ? 'sse' : 'streamable-http',
      url: typeof e.uri === 'string' ? e.uri : undefined,
      ...(headers ? { headers } : {}),
    };
  }
  return null;
}

function extensionsIn(text: string): YamlMap {
  const extensions = parseYaml(text)[ROOT];
  return extensions && typeof extensions === 'object' && !Array.isArray(extensions) ? (extensions as YamlMap) : {};
}

/** goose keys an extension by its lowercased name and keeps the name itself in `name`: `github: { name: GitHub }`. */
function nameOf(key: string, raw: unknown): string {
  const name = (raw as YamlMap | null)?.name;
  return typeof name === 'string' && name.toLowerCase() === key ? name : key;
}

/** The key a server has, or would get. */
function keyFor(extensions: YamlMap, name: string): string {
  const lower = name.toLowerCase();
  return name in extensions ? name : (Object.keys(extensions).find((k) => k.toLowerCase() === lower) ?? lower);
}

export const goose: ClientAdapter = {
  id: 'goose',
  displayName: 'goose',
  scopes: ['user'],
  transports: ['stdio', 'streamable-http'],
  bridgeable: ['sse'],
  // Every new session reads config.yaml.
  needsRestart: false,
  supportsSecureSecrets: false,
  configPath: (env) => join(gooseConfigDir(env), 'config.yaml'),
  // Not by `goose` on PATH: a popular database migration tool has the same command.
  detect: (env) => {
    const apps =
      env.platform === 'darwin'
        ? ['/Applications/Goose.app', join(env.home, 'Applications', 'Goose.app')]
        : env.platform === 'win32'
          ? [join(env.localAppData, 'Programs', 'Goose')]
          : [];
    return anyExists(env, [gooseConfigDir(env), ...apps]);
  },
  readServers(text) {
    const servers: Record<string, ServerSpec> = {};
    for (const [key, raw] of Object.entries(extensionsIn(text))) {
      const name = nameOf(key, raw);
      const spec = fromEntry(name, raw);
      if (spec) servers[name] = spec;
    }
    return servers;
  },
  // No Windows `cmd /c` wrapping: goose resolves `npx` through PATHEXT itself, and its malware check only recognises
  // the command when it's `npx`.
  upsert(text, spec) {
    const extensions = extensionsIn(text);
    const key = keyFor(extensions, spec.name);
    const taken = extensions[key];
    if (OWN_EXTENSIONS.has(key.toLowerCase()) || (taken !== undefined && !fromEntry(key, taken))) {
      throw new UnsupportedError(`goose has its own extension called "${key}". Pick another name.`);
    }
    if (taken !== undefined && nameOf(key, taken) !== spec.name) {
      throw new UnsupportedError(`goose already has "${nameOf(key, taken)}", and ignores case in names. Pick another name.`);
    }
    const adapted = adaptTransport(spec, goose);
    const entry = toEntry(adapted.spec);
    const out = upsertEntry(text, ROOT, key, entry);
    assertOnlyEntryChanged(text, out, ROOT, key, entry);
    return { text: out, warnings: adapted.warnings };
  },
  remove(text, name) {
    const key = keyFor(extensionsIn(text), name);
    const out = removeEntry(text, ROOT, key);
    assertOnlyEntryChanged(text, out, ROOT, key);
    return out;
  },
};
