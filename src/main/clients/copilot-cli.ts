import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { claudeCode } from './claude-code';
import { anyExists, commonEntry, createJsonAdapter, requireProjectDir } from './common';
import type { ClientAdapter } from './types';

/**
 * `.mcp.json`, which it shares with Claude Code. In a project that only has `.github/mcp.json` it's that one:
 * Copilot CLI stops reading it once there's a `.mcp.json`, so adding one would turn off the servers in it.
 */
function projectFile(dir: string): string {
  const root = join(dir, '.mcp.json');
  const github = join(dir, '.github', 'mcp.json');
  return !existsSync(root) && existsSync(github) ? github : root;
}

const base = createJsonAdapter({
  id: 'copilot-cli',
  displayName: 'GitHub Copilot CLI',
  scopes: ['user', 'project'],
  transports: ['stdio', 'streamable-http', 'sse'],
  needsRestart: false,
  configPath: (env, scope) => (scope.kind === 'project' ? projectFile(requireProjectDir(scope)) : join(env.home, '.copilot', 'mcp-config.json')),
  detect: async (env) => !!(await env.which('copilot')) || anyExists(env, [join(env.home, '.copilot')]),
  serversPath: () => ['mcpServers'],
  render: (spec) => ({
    entry: { ...commonEntry(spec, (t) => (t === 'stdio' ? 'local' : t === 'sse' ? 'sse' : 'http')), tools: ['*'] },
    warnings: [],
  }),
});

export const copilotCli: ClientAdapter = {
  ...base,
  upsert(text, spec, scope, opts) {
    if (scope.kind !== 'project') return base.upsert(text, spec, scope, opts);
    // Claude Code reads the same file, so both get an entry they understand: Copilot CLI takes `stdio` too, and turns on every tool by default.
    return claudeCode.upsert(text, spec, scope, opts);
  },
};
