import { join } from 'node:path';
import { parseJson, setAt } from '../config-io/json';
import { claudeCode, refuseBareServers } from './claude-code';
import { anyExists, commonEntry, createJsonAdapter, localSecretsWarning, requireProjectDir } from './common';
import type { ClientAdapter, HostEnv } from './types';

/** Visual Studio 2022 and 2026 in their default folders. The Build Tools have no `devenv.exe`. */
function programs(env: HostEnv): string[] {
  const root = join(env.vars.ProgramFiles ?? 'C:\\Program Files', 'Microsoft Visual Studio');
  const editions = ['Community', 'Professional', 'Enterprise', 'Preview', 'Insiders'];
  return ['2022', '18'].flatMap((version) => editions.map((edition) => join(root, version, edition, 'Common7', 'IDE', 'devenv.exe')));
}

const base = createJsonAdapter({
  id: 'visual-studio',
  displayName: 'Visual Studio (Copilot)',
  scopes: ['user', 'project', 'local'],
  transports: ['stdio', 'streamable-http', 'sse'],
  needsRestart: false,
  // "Project" is the solution's folder: Visual Studio only looks next to the solution.
  configPath: (env, scope) => {
    if (scope.kind === 'user') return join(env.home, '.mcp.json');
    return scope.kind === 'local' ? join(requireProjectDir(scope), '.vs', 'mcp.json') : join(requireProjectDir(scope), '.mcp.json');
  },
  detect: async (env) => env.platform === 'win32' && (!!(await env.which('devenv')) || anyExists(env, programs(env))),
  serversPath: () => ['servers'],
  render: (spec) => ({
    entry: commonEntry(spec, (t) => (t === 'stdio' ? 'stdio' : t === 'sse' ? 'sse' : 'http')),
    warnings: [],
  }),
});

/**
 * Its `.mcp.json` is also Claude Code's and Copilot CLI's, but they read `mcpServers` in it and Visual Studio reads
 * `servers`. Both ignore the other key, so one file holds two lists.
 */
export const visualStudio: ClientAdapter = {
  ...base,
  platforms: ['win32'],
  serverList: 'servers',
  alsoReads: (_env, dir) => (dir ? [join(dir, '.vscode', 'mcp.json'), join(dir, '.cursor', 'mcp.json')] : []),
  // A new `.mcp.json` hides `.github/mcp.json` from Copilot CLI, whichever app it's for.
  sideEffects: claudeCode.sideEffects,
  upsert(text, spec, scope, opts) {
    if (scope.kind === 'local') {
      const result = base.upsert(text, spec, scope, opts);
      return { ...result, warnings: [...result.warnings, ...localSecretsWarning(spec)] };
    }
    refuseBareServers(text);
    // Without `mcpServers`, Claude Code and Copilot CLI report the file as broken. Claude Code also reads the global one, in every project below the home folder.
    return base.upsert('mcpServers' in parseJson(text) ? text : setAt(text, ['mcpServers'], {}), spec, scope, opts);
  },
};
