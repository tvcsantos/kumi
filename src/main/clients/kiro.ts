import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { anyExists, commonEntry, createJsonAdapter, requireProjectDir } from './common';
import type { HostEnv } from './types';

/** Whether `path` is `dir` or somewhere below it. */
function isInside(path: string, dir: string): boolean {
  const rel = relative(dir, path);
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`);
}

/** `$KIRO_HOME`, else `~/.kiro`. Like Kiro, ignores a relative path, a filesystem root, and the home folder or one above it. */
export function kiroDir(env: HostEnv): string {
  const root = env.vars.KIRO_HOME;
  if (root && isAbsolute(root) && dirname(root) !== root && !isInside(env.home, root)) return root;
  return join(env.home, '.kiro');
}

/** Kiro IDE and the `kiro-cli` CLI read the same files. */
export const kiro = createJsonAdapter({
  id: 'kiro',
  displayName: 'Kiro',
  scopes: ['user', 'project'],
  transports: ['stdio', 'streamable-http', 'sse'],
  // Both watch the file and reconnect the servers that changed.
  needsRestart: false,
  configPath: (env, scope) =>
    join(scope.kind === 'project' ? join(requireProjectDir(scope), '.kiro') : kiroDir(env), 'settings', 'mcp.json'),
  detect: async (env) =>
    !!(await env.which('kiro')) ||
    !!(await env.which('kiro-cli')) ||
    anyExists(env, [
      kiroDir(env),
      ...(env.platform === 'darwin' ? ['/Applications/Kiro.app'] : []),
      ...(env.platform === 'win32' ? [join(env.localAppData, 'Programs', 'Kiro')] : []),
    ]),
  serversPath: () => ['mcpServers'],
  // `command` selects stdio and `url` a remote server; Kiro tells Streamable HTTP from SSE itself, and documents no `type`.
  render: (spec) => ({ entry: commonEntry(spec, () => undefined), warnings: [] }),
});
