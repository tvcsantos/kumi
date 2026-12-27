import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ServerSpec } from '@shared/types';
import { ADAPTERS, adaptersFor, getAdapter } from '../src/main/clients';
import { parseJson } from '../src/main/config-io/json';
import { parseToml } from '../src/main/config-io/toml';
import { parseYaml } from '../src/main/config-io/yaml';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures/configs', name), 'utf8');
const mac = { platform: 'darwin' } as const;
const user = { kind: 'user' } as const;

const stdio: ServerSpec = {
  name: 'context7',
  transport: 'stdio',
  command: 'npx',
  args: ['-y', '@upstash/context7-mcp@1.0.0'],
  env: { CONTEXT7_API_KEY: 'sk-1' },
  secretEnv: ['CONTEXT7_API_KEY'],
};
const remote: ServerSpec = {
  name: 'remote',
  transport: 'streamable-http',
  url: 'https://example.com/mcp',
  headers: { Authorization: 'Bearer t' },
  secretHeaders: ['Authorization'],
};

describe.each(ADAPTERS.map((a) => [a.id, a] as const))('%s adapter', (_id, adapter) => {
  it('round-trips a stdio server into an empty config', () => {
    const { text } = adapter.upsert('', stdio, user, mac);
    const read = adapter.readServers(text, user).context7;
    expect(read).toMatchObject({ transport: 'stdio', command: 'npx', args: stdio.args, env: stdio.env });
    expect(adapter.remove(text, 'context7', user)).not.toContain('context7');
  });

  it('handles remote servers natively or through the bridge', () => {
    const { text, warnings } = adapter.upsert('', remote, user, mac);
    const read = adapter.readServers(text, user).remote;
    if (adapter.transports.includes('streamable-http')) {
      expect(read).toMatchObject({ transport: 'streamable-http', url: remote.url, headers: remote.headers });
      expect(warnings).toEqual([]);
    } else {
      expect(read.command).toBe('npx');
      expect(read.args).toContain('mcp-remote');
      expect(warnings[0]).toMatch(/mcp-remote/);
    }
  });

  // Hermes and goose resolve npx through PATHEXT themselves, so they keep the plain command (see their own tests).
  it.skipIf(adapter.id === 'hermes' || adapter.id === 'goose')('wraps npx with cmd /c on Windows', () => {
    const { text } = adapter.upsert('', stdio, user, { ...mac, platform: 'win32' });
    expect(adapter.readServers(text, user).context7).toMatchObject({ command: 'cmd', args: ['/c', 'npx', ...stdio.args!] });
  });
});

describe('claude-code', () => {
  const adapter = getAdapter('claude-code');

  it('writes user scope at the top level and keeps unrelated state', () => {
    const before = fixture('claude.json');
    const { text } = adapter.upsert(before, remote, user, mac);
    const json = parseJson(text) as { numStartups: number; mcpServers: Record<string, unknown> };
    expect(json.numStartups).toBe(42);
    expect(json.mcpServers.remote).toEqual({ type: 'http', url: remote.url, headers: remote.headers });
    expect(Object.keys(adapter.readServers(text, user))).toEqual(['existing', 'remote']);
  });

  it('writes local scope under projects[dir]', () => {
    const scope = { kind: 'local', projectDir: '/Users/me/other' } as const;
    const { text } = adapter.upsert(fixture('claude.json'), stdio, scope, mac);
    const json = parseJson(text) as { projects: Record<string, { mcpServers?: Record<string, unknown> }> };
    expect(json.projects['/Users/me/other'].mcpServers?.context7).toBeDefined();
    expect(json.projects['/Users/me/app']).toEqual({ allowedTools: [], mcpServers: {} });
    expect(adapter.readServers(text, user).context7).toBeUndefined();
  });

  it('writes Windows folders and accents like Claude Code does', () => {
    const keys = (projectDir: string) => Object.keys((parseJson(adapter.upsert('', stdio, { kind: 'local', projectDir }, mac).text) as { projects: object }).projects);
    expect(keys('c:\\Users\\me\\app')).toEqual(['C:/Users/me/app']);
    expect(keys('\\\\server\\share\\app')).toEqual(['//server/share/app']);
    expect(keys('/me/co\u0301digo')).toEqual(['/me/c\u00f3digo']);
    expect(keys('/me/odd\\name')).toEqual(['/me/odd\\name']);
  });

  it('uses .mcp.json for project scope', () => {
    expect(adapter.configPath({ home: '/h', vars: {} } as never, { kind: 'project', projectDir: '/repo' })).toBe(join('/repo', '.mcp.json'));
  });
});

describe('claude-desktop on Windows', () => {
  const adapter = getAdapter('claude-desktop');
  const FILE = 'claude_desktop_config.json';
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'kumi-claude-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const place = () =>
    adapter.configPath({ home: root, platform: 'win32', appData: join(root, 'Roaming'), localAppData: join(root, 'Local'), vars: {} } as never, user);
  const folder = (...path: string[]) => {
    const dir = join(root, ...path);
    mkdirSync(dir, { recursive: true });
    return join(dir, FILE);
  };
  const config = (...path: string[]) => {
    const file = folder(...path);
    writeFileSync(file, '{}');
    return file;
  };
  const inPackage = (name: string) => ['Local', 'Packages', name, 'LocalCache', 'Roaming', 'Claude'];

  it('uses the folder of the current version, even when older ones are left', () => {
    config('Roaming', 'Claude');
    config(...inPackage('Claude_pzs8sxrjxfjjc'));
    expect(place()).not.toContain('Claude-Data');
    folder('Local', 'Claude-Data', 'ClaudeNestBeta_pzs8sxrjxfjjc');
    folder('Local', 'Claude-Data', 'logs');
    expect(place()).not.toContain('Claude-Data');
    const other = folder('Local', 'Claude-Data', 'claude_0123456789abc');
    expect(place()).toBe(other);
    const store = folder('Local', 'Claude-Data', 'anthropicpbc.claude_fnn82j28hfe8t');
    expect(place()).toBe(store);
    expect(place()).not.toBe(folder('Local', 'Claude-Data', 'claude_zzzzzzzzzzzzz'));
    const current = folder('Local', 'Claude-Data', 'claude_pzs8sxrjxfjjc');
    expect(place()).toBe(current);
  });

  it("prefers a packaged app's own copy, which hides the one in AppData", () => {
    expect(place()).toBe(join(root, 'Roaming', 'Claude', FILE));
    const own = folder(...inPackage('Claude_pzs8sxrjxfjjc'));
    expect(place()).toBe(own);
    // Until it has its own copy, a packaged app reads the outside file.
    const outside = config('Roaming', 'Claude');
    expect(place()).toBe(outside);
    config(...inPackage('Claude_pzs8sxrjxfjjc'));
    expect(place()).toBe(own);
  });
});

describe('vscode', () => {
  const adapter = getAdapter('vscode');
  const copilot = getAdapter('copilot-cli');
  const project = { kind: 'project', projectDir: '/repo' } as const;

  it("uses Copilot CLI's files and entries, not the ones of the old Local harness", () => {
    const env = { home: '/h', platform: 'darwin', vars: {} } as never;
    expect(adapter.configPath(env, user)).toBe(join('/h', '.copilot', 'mcp-config.json'));
    expect(adapter.configPath(env, project)).toBe(join('/repo', '.mcp.json'));
    for (const scope of [user, project]) {
      for (const spec of [stdio, remote]) expect(adapter.upsert('', spec, scope, mac)).toEqual(copilot.upsert('', spec, scope, mac));
    }
  });

  it('is detected by its commands or its settings, Insiders included, and not by Copilot CLI', async () => {
    const env = (bins: string[], paths: string[] = []) =>
      ({ home: '/h', platform: 'darwin', vars: {}, which: async (b: string) => (bins.includes(b) ? b : null), exists: async (p: string) => paths.includes(p) }) as never;
    const settings = (name: string) => join('/h', 'Library', 'Application Support', name, 'User');
    expect(await adapter.detect(env(['copilot'], [join('/h', '.copilot')]))).toBe(false);
    expect(await adapter.detect(env(['code']))).toBe(true);
    expect(await adapter.detect(env(['code-insiders']))).toBe(true);
    expect(await adapter.detect(env([], [settings('Code')]))).toBe(true);
    expect(await adapter.detect(env([], [settings('Code - Insiders')]))).toBe(true);
  });
});

describe('cursor', () => {
  it('is detected by the cursor or grok command, their folders or the app', async () => {
    const env = (platform: NodeJS.Platform, commands: string[], paths: string[] = []) => ({
      platform,
      home: '/h',
      appData: '/h/Roaming',
      localAppData: '/h/Local',
      xdgConfig: '/h/.config',
      vars: {},
      which: async (bin: string) => (commands.includes(bin) ? `/bin/${bin}` : null),
      exists: async (path: string) => paths.includes(path),
    });
    const adapter = getAdapter('cursor');
    expect(await adapter.detect(env('darwin', []))).toBe(false);
    expect(await adapter.detect(env('darwin', ['cursor']))).toBe(true);
    expect(await adapter.detect(env('linux', ['grok']))).toBe(true);
    expect(await adapter.detect(env('win32', [], [join('/h', '.cursor')]))).toBe(true);
    expect(await adapter.detect(env('win32', [], [join('/h', '.grok')]))).toBe(true);
    expect(await adapter.detect(env('darwin', [], ['/Applications/Cursor.app']))).toBe(true);
  });
});

describe('codex', () => {
  const adapter = getAdapter('codex');

  it('appends a section and leaves the rest byte-identical', () => {
    const before = fixture('codex.toml');
    const { text } = adapter.upsert(before, stdio, user, mac);
    expect(text.startsWith(before)).toBe(true);
    expect(text.slice(before.length)).toBe(
      '\n[mcp_servers.context7]\ncommand = "npx"\nargs = ["-y", "@upstash/context7-mcp@1.0.0"]\n\n[mcp_servers.context7.env]\nCONTEXT7_API_KEY = "sk-1"\n',
    );
    expect(adapter.remove(text, 'context7', user)).toBe(before);
  });

  it('replaces an existing server in place of its old sections', () => {
    const { text } = adapter.upsert(fixture('codex.toml'), { ...stdio, name: 'existing' }, user, mac);
    const parsed = parseToml(text) as { profiles: unknown; mcp_servers: Record<string, { env: unknown }> };
    expect(parsed.mcp_servers.existing.env).toEqual({ CONTEXT7_API_KEY: 'sk-1' });
    expect(parsed.profiles).toEqual({ fast: { model: 'gpt-5-mini' } });
    expect(text).toContain('# Profiles below\n[profiles.fast]');
  });

  it('keeps CRLF line endings when the existing file uses them', () => {
    const before = fixture('codex.toml').replace(/\n/g, '\r\n');
    const { text } = adapter.upsert(before, stdio, user, mac);
    expect(text.startsWith(before)).toBe(true);
    expect(text.replace(/\r\n/g, '')).not.toContain('\n');
    expect(adapter.remove(text, 'context7', user)).toBe(before);
  });

  it('maps remote headers to http_headers', () => {
    const { text } = adapter.upsert('', remote, user, mac);
    expect(text).toBe('[mcp_servers.remote]\nurl = "https://example.com/mcp"\n\n[mcp_servers.remote.http_headers]\nAuthorization = "Bearer t"\n');
  });

  it('uses ~/.codex, $CODEX_HOME or .codex in the project', () => {
    const env = (vars = {}) => ({ home: '/h', vars }) as never;
    expect(adapter.configPath(env(), user)).toBe(join('/h', '.codex', 'config.toml'));
    expect(adapter.configPath(env({ CODEX_HOME: '/codex' }), user)).toBe(join('/codex', 'config.toml'));
    expect(adapter.configPath(env({ CODEX_HOME: '/codex' }), { kind: 'project', projectDir: '/repo' })).toBe(join('/repo', '.codex', 'config.toml'));
  });
});

describe('copilot-cli', () => {
  it('uses ~/.copilot or $COPILOT_HOME', async () => {
    const env = (vars = {}, there = '') => ({ home: '/h', vars, which: async () => null, exists: async (p: string) => p === there }) as never;
    const adapter = getAdapter('copilot-cli');
    expect(adapter.configPath(env(), user)).toBe(join('/h', '.copilot', 'mcp-config.json'));
    expect(adapter.configPath(env({ COPILOT_HOME: join('/', 'moved') }), user)).toBe(join('/', 'moved', 'mcp-config.json'));
    expect(await adapter.detect(env({ COPILOT_HOME: join('/', 'moved') }, join('/', 'moved')))).toBe(true);
  });

  it('writes the type and enables all tools', () => {
    const { text } = getAdapter('copilot-cli').upsert('', stdio, user, mac);
    expect((parseJson(text) as { mcpServers: Record<string, unknown> }).mcpServers.context7).toMatchObject({ type: 'stdio', tools: ['*'] });
  });

  it("writes Claude Code's entry in a project, as they share .mcp.json", () => {
    const project = { kind: 'project', projectDir: '/repo' } as const;
    for (const spec of [stdio, remote, { ...remote, transport: 'sse' as const }]) {
      expect(getAdapter('copilot-cli').upsert('', spec, project, mac)).toEqual(getAdapter('claude-code').upsert('', spec, project, mac));
    }
  });

  it("doesn't add mcpServers to a project file that lists servers without it", () => {
    const project = { kind: 'project', projectDir: '/repo' } as const;
    for (const id of ['copilot-cli', 'claude-code'] as const) {
      expect(() => getAdapter(id).upsert('{ "mine": { "command": "node" } }', stdio, project, mac)).toThrow(/without "mcpServers"/);
      expect(() => getAdapter(id).upsert('{ "$schema": "x", "mcpServers": {} }', stdio, project, mac)).not.toThrow();
    }
  });
});

describe('opencode', () => {
  const adapter = getAdapter('opencode');

  it('writes a local server as a command array under mcp.servers, keeping comments and other servers', () => {
    const { text } = adapter.upsert(fixture('opencode.jsonc'), stdio, user, mac);
    expect(text).toContain('// Theme and model');
    const json = parseJson(text) as { model: string; mcp: { servers: Record<string, unknown> } };
    expect(json.model).toBe('anthropic/claude-sonnet-5-5');
    expect(json.mcp.servers.context7).toEqual({
      type: 'local',
      command: ['npx', '-y', '@upstash/context7-mcp@1.0.0'],
      environment: { CONTEXT7_API_KEY: 'sk-1' },
    });
    expect(adapter.readServers(text, user).existing).toEqual({
      name: 'existing',
      transport: 'stdio',
      command: 'uvx',
      args: ['mcp-server-git'],
      env: { LOG_LEVEL: 'info' },
    });
  });

  it('writes remote servers with the remote type', () => {
    const { text } = adapter.upsert('', remote, user, mac);
    expect((parseJson(text) as { mcp: { servers: Record<string, unknown> } }).mcp.servers.remote).toEqual({
      type: 'remote',
      url: remote.url,
      headers: remote.headers,
    });
  });

  it('bridges SSE servers through mcp-remote', () => {
    const { text, warnings } = adapter.upsert('', { ...remote, transport: 'sse' }, user, mac);
    expect(adapter.readServers(text, user).remote).toMatchObject({ command: 'npx', transport: 'stdio' });
    expect(warnings[0]).toMatch(/mcp-remote/);
  });

  it('uses ~/.config/opencode for user scope and opencode.json in the project', () => {
    const env = { home: '/h', xdgConfig: '/h/.config', vars: {} } as never;
    expect(adapter.configPath(env, user)).toBe(join('/h/.config', 'opencode', 'opencode.json'));
    expect(adapter.configPath(env, { kind: 'project', projectDir: '/repo' })).toBe(join('/repo', 'opencode.json'));
  });

  it('uses the file that is there, in the order `opencode mcp add` does', () => {
    const root = mkdtempSync(join(tmpdir(), 'kumi-opencode-'));
    try {
      const project = { kind: 'project', projectDir: root } as const;
      const env = { home: root, xdgConfig: join(root, 'xdg'), vars: {} } as never;
      const create = (...path: string[]) => {
        const file = join(root, ...path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, '{}');
        return file;
      };
      for (const path of [['.opencode', 'opencode.jsonc'], ['.opencode', 'opencode.json'], ['opencode.jsonc'], ['opencode.json']]) {
        const file = create(...path);
        expect(adapter.configPath(env, project)).toBe(file);
      }
      for (const name of ['opencode.jsonc', 'opencode.json']) {
        const file = create('xdg', 'opencode', name);
        expect(adapter.configPath(env, user)).toBe(file);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('pi', () => {
  const adapter = getAdapter('pi');

  it('writes plain mcpServers entries without a type', () => {
    const { text } = adapter.upsert('', remote, user, mac);
    expect((parseJson(text) as { mcpServers: Record<string, unknown> }).mcpServers.remote).toEqual({ url: remote.url, headers: remote.headers });
  });

  it('bridges SSE servers, which Pi rejects', () => {
    const { warnings } = adapter.upsert('', { ...remote, transport: 'sse' }, user, mac);
    expect(warnings[0]).toMatch(/mcp-remote/);
  });

  it('uses the agent dir (honoring PI_CODING_AGENT_DIR) and .pi/mcp.json in the project', () => {
    expect(adapter.configPath({ home: '/h', vars: {} } as never, user)).toBe(join('/h', '.pi', 'agent', 'mcp.json'));
    expect(adapter.configPath({ home: '/h', vars: { PI_CODING_AGENT_DIR: '/pi' } } as never, user)).toBe(join('/pi', 'mcp.json'));
    expect(adapter.configPath({ home: '/h', vars: {} } as never, { kind: 'project', projectDir: '/repo' })).toBe(join('/repo', '.pi', 'mcp.json'));
  });
});

describe('junie', () => {
  const adapter = getAdapter('junie');

  it('writes plain mcpServers entries without a type', () => {
    const { text } = adapter.upsert('', remote, user, mac);
    expect((parseJson(text) as { mcpServers: Record<string, unknown> }).mcpServers.remote).toEqual({ url: remote.url, headers: remote.headers });
  });

  it('bridges SSE servers', () => {
    const { warnings } = adapter.upsert('', { ...remote, transport: 'sse' }, user, mac);
    expect(warnings[0]).toMatch(/mcp-remote/);
  });

  it('uses ~/.junie/mcp/mcp.json and .junie/mcp/mcp.json in the project', () => {
    expect(adapter.configPath({ home: '/h', vars: {} } as never, user)).toBe(join('/h', '.junie', 'mcp', 'mcp.json'));
    expect(adapter.configPath({ home: '/h', vars: {} } as never, { kind: 'project', projectDir: '/repo' })).toBe(join('/repo', '.junie', 'mcp', 'mcp.json'));
  });
});

describe('jetbrains-air', () => {
  const adapter = getAdapter('jetbrains-air');

  it('writes plain mcpServers entries without a type', () => {
    const { text } = adapter.upsert('', remote, user, mac);
    expect((parseJson(text) as { mcpServers: Record<string, unknown> }).mcpServers.remote).toEqual({ url: remote.url, headers: remote.headers });
  });

  it('bridges SSE servers, which Air in IDEs rejects', () => {
    const { warnings } = adapter.upsert('', { ...remote, transport: 'sse' }, user, mac);
    expect(warnings[0]).toMatch(/mcp-remote/);
  });

  it('uses the global ~/.jetbrains/mcp/mcp.json only', () => {
    expect(adapter.configPath({ home: '/h', vars: {} } as never, user)).toBe(join('/h', '.jetbrains', 'mcp', 'mcp.json'));
    expect(adapter.scopes).toEqual(['user']);
  });
});

describe('zed', () => {
  const adapter = getAdapter('zed');

  it('writes plain context_servers entries without a type', () => {
    const { text } = adapter.upsert('', remote, user, mac);
    expect((parseJson(text) as { context_servers: Record<string, unknown> }).context_servers.remote).toEqual({ url: remote.url, headers: remote.headers });
  });

  it('leaves the rest of settings.json, comments included, untouched', () => {
    const settings = '{\n  // my theme\n  "theme": "One Dark",\n  "context_servers": {}\n}\n';
    const { text } = adapter.upsert(settings, stdio, user, mac);
    expect(text).toContain('// my theme');
    expect(text).toContain('"theme": "One Dark"');
    expect(adapter.readServers(text, user).context7).toMatchObject({ command: 'npx' });
  });

  it('bridges SSE servers', () => {
    const { warnings } = adapter.upsert('', { ...remote, transport: 'sse' }, user, mac);
    expect(warnings[0]).toMatch(/mcp-remote/);
  });

  it('uses ~/.config/zed, %APPDATA%\\Zed and .zed/settings.json in the project', () => {
    expect(adapter.configPath({ home: '/h', platform: 'darwin', xdgConfig: '/x', vars: {} } as never, user)).toBe(join('/h', '.config', 'zed', 'settings.json'));
    expect(adapter.configPath({ home: '/h', platform: 'linux', xdgConfig: '/x', vars: {} } as never, user)).toBe(join('/x', 'zed', 'settings.json'));
    expect(adapter.configPath({ home: '/h', platform: 'win32', appData: '/a', vars: {} } as never, user)).toBe(join('/a', 'Zed', 'settings.json'));
    expect(adapter.configPath({ home: '/h', vars: {} } as never, { kind: 'project', projectDir: '/repo' })).toBe(join('/repo', '.zed', 'settings.json'));
  });
});

describe('cline', () => {
  const adapter = getAdapter('cline');
  type Settings = { mcpServers: Record<string, unknown>; someOtherSetting?: boolean };

  it('always writes a type, since Cline reads a bare url as SSE', () => {
    const http = parseJson(adapter.upsert('', remote, user, mac).text) as Settings;
    expect(http.mcpServers.remote).toEqual({ type: 'streamableHttp', url: remote.url, headers: remote.headers });
    const sse = parseJson(adapter.upsert('', { ...remote, transport: 'sse' }, user, mac).text) as Settings;
    expect(sse.mcpServers.remote).toMatchObject({ type: 'sse', url: remote.url });
    const local = parseJson(adapter.upsert('', stdio, user, mac).text) as Settings;
    expect(local.mcpServers.context7).toEqual({ type: 'stdio', command: 'npx', args: stdio.args, env: stdio.env });
  });

  it('reads legacy, aliased and nested entries the way Cline does', () => {
    const servers = adapter.readServers(fixture('cline_mcp_settings.json'), user);
    expect(servers['legacy-sse']).toMatchObject({ transport: 'sse', url: 'https://legacy.example.com/sse' });
    expect(servers['http-alias']).toMatchObject({ transport: 'streamable-http', url: 'https://alias.example.com/mcp' });
    expect(servers.nested).toMatchObject({ transport: 'streamable-http', url: 'https://nested.example.com/mcp', headers: { 'X-Team': 'core' } });
    expect(servers.fs).toMatchObject({ transport: 'stdio', command: 'npx' });
  });

  it('keeps other servers and settings on install and remove', () => {
    const before = fixture('cline_mcp_settings.json');
    const { text } = adapter.upsert(before, stdio, user, mac);
    const json = parseJson(text) as Settings;
    expect(json.someOtherSetting).toBe(true);
    expect(json.mcpServers.fs).toEqual((parseJson(before) as Settings).mcpServers.fs);
    expect(Object.keys(adapter.readServers(text, user))).toEqual(['legacy-sse', 'http-alias', 'nested', 'fs', 'context7']);
    expect(parseJson(adapter.remove(text, 'context7', user))).toEqual(parseJson(before));
  });

  it('uses ~/.cline/data/settings and follows the Cline env vars', () => {
    const file = 'cline_mcp_settings.json';
    expect(adapter.configPath({ home: '/h', vars: {} } as never, user)).toBe(join('/h', '.cline', 'data', 'settings', file));
    expect(adapter.configPath({ home: '/h', vars: { CLINE_DIR: '/c' } } as never, user)).toBe(join('/c', 'data', 'settings', file));
    expect(adapter.configPath({ home: '/h', vars: { CLINE_DIR: '/c', CLINE_DATA_DIR: '/d' } } as never, user)).toBe(join('/d', 'settings', file));
    expect(adapter.configPath({ home: '/h', vars: { CLINE_DATA_DIR: '/d', CLINE_MCP_SETTINGS_PATH: '/m.json' } } as never, user)).toBe('/m.json');
    expect(adapter.scopes).toEqual(['user']);
  });
});

describe('hermes', () => {
  const adapter = getAdapter('hermes');
  const env = (vars: Record<string, string> = {}, platform: NodeJS.Platform = 'darwin') =>
    ({ home: '/h', platform, localAppData: 'C:\\Users\\me\\AppData\\Local', vars }) as never;

  it('appends to mcp_servers and leaves the rest of the file byte-identical', () => {
    const before = fixture('hermes.yaml');
    const { text } = adapter.upsert(before, stdio, user, mac);
    const inserted = '    auth: oauth\n  context7:\n    command: "npx"\n    args: ["-y", "@upstash/context7-mcp@1.0.0"]\n    env:\n      CONTEXT7_API_KEY: "sk-1"\n';
    expect(text).toBe(before.replace('    auth: oauth\n', inserted));
    expect(Object.keys(adapter.readServers(text, user))).toEqual(['github', 'linear', 'context7']);
    expect(adapter.remove(text, 'context7', user)).toBe(before);
  });

  it('replaces an existing server in place, keeping the comment above the next one', () => {
    const before = fixture('hermes.yaml');
    const { text } = adapter.upsert(before, { ...remote, name: 'github' }, user, mac);
    expect(text).toContain('mcp_servers:\n  github:\n    url: "https://example.com/mcp"\n    headers:\n      Authorization: "Bearer t"\n\n  # Hosted\n  linear:');
    expect(text).not.toContain('rotate monthly');
    expect(parseYaml(text).terminal).toEqual({ backend: 'local' });
  });

  it('removes a server and the blank line before it', () => {
    const before = fixture('hermes.yaml');
    const text = adapter.remove(before, 'linear', user);
    expect(text).toContain('      include: [list_issues, create_issue]\n\n# Terminal backend');
    expect(Object.keys(adapter.readServers(text, user))).toEqual(['github']);
  });

  it('writes legacy SSE servers natively with transport: sse', () => {
    const { text, warnings } = adapter.upsert('model: x\n', { ...remote, transport: 'sse', headers: undefined }, user, mac);
    expect(warnings).toEqual([]);
    expect(text).toBe('model: x\n\nmcp_servers:\n  remote:\n    url: "https://example.com/mcp"\n    transport: "sse"\n');
    expect(adapter.readServers(text, user).remote).toEqual({ name: 'remote', transport: 'sse', url: 'https://example.com/mcp' });
  });

  it('drops mcp_servers once its last server is removed', () => {
    const { text } = adapter.upsert('model: x\n', stdio, user, mac);
    expect(adapter.remove(text, 'context7', user)).toBe('model: x\n');
  });

  it('keeps npx as is on Windows', () => {
    const { text } = adapter.upsert('', stdio, user, { ...mac, platform: 'win32' });
    expect(adapter.readServers(text, user).context7).toMatchObject({ command: 'npx', args: stdio.args });
  });

  it('keeps CRLF line endings', () => {
    const before = fixture('hermes.yaml').replace(/\n/g, '\r\n');
    const { text } = adapter.upsert(before, stdio, user, mac);
    expect(text.replace(/\r\n/g, '')).not.toContain('\n');
    expect(adapter.remove(text, 'context7', user)).toBe(before);
  });

  it('uses ~/.hermes, %LOCALAPPDATA%\\hermes on Windows, or $HERMES_HOME', () => {
    expect(adapter.configPath(env(), user)).toBe(join('/h', '.hermes', 'config.yaml'));
    expect(adapter.configPath(env({}, 'win32'), user)).toBe(join('C:\\Users\\me\\AppData\\Local', 'hermes', 'config.yaml'));
    expect(adapter.configPath(env({ HERMES_HOME: '/srv/hermes' }), user)).toBe(join('/srv/hermes', 'config.yaml'));
    expect(adapter.configPath(env({ HERMES_HOME: '~/alt' }), user)).toBe(join('/h/alt', 'config.yaml'));
  });
});

describe('antigravity', () => {
  const adapter = getAdapter('antigravity');
  type Config = { mcpServers: Record<string, unknown> };

  it('writes serverUrl and no type', () => {
    const http = parseJson(adapter.upsert('', remote, user, mac).text) as Config;
    expect(http.mcpServers.remote).toEqual({ serverUrl: remote.url, headers: remote.headers });
    const local = parseJson(adapter.upsert('', stdio, user, mac).text) as Config;
    expect(local.mcpServers.context7).toEqual({ command: 'npx', args: stdio.args, env: stdio.env });
  });

  it('bridges SSE servers, which Antigravity does not support', () => {
    const { warnings } = adapter.upsert('', { ...remote, transport: 'sse' }, user, mac);
    expect(warnings[0]).toMatch(/mcp-remote/);
  });

  it('reads url as well as serverUrl', () => {
    const servers = adapter.readServers(fixture('antigravity_mcp_config.json'), user);
    expect(servers['url-remote']).toEqual({ name: 'url-remote', transport: 'streamable-http', url: 'https://url.example.com/mcp', headers: { 'X-Team': 'core' } });
    expect(servers['sqlite-helper']).toMatchObject({ transport: 'stdio', command: 'sqlite-mcp-server' });
  });

  it('keeps other servers and their Antigravity-only fields on install and remove', () => {
    const before = fixture('antigravity_mcp_config.json');
    const { text } = adapter.upsert(before, stdio, user, mac);
    expect((parseJson(text) as Config).mcpServers['sqlite-helper']).toEqual((parseJson(before) as Config).mcpServers['sqlite-helper']);
    expect(Object.keys(adapter.readServers(text, user))).toEqual(['sqlite-helper', 'url-remote', 'context7']);
    expect(parseJson(adapter.remove(text, 'context7', user))).toEqual(parseJson(before));
  });

  it('uses ~/.gemini/config/mcp_config.json and .agents/mcp_config.json in the project', () => {
    expect(adapter.configPath({ home: '/h', vars: {} } as never, user)).toBe(join('/h', '.gemini', 'config', 'mcp_config.json'));
    expect(adapter.configPath({ home: '/h', vars: {} } as never, { kind: 'project', projectDir: '/repo' })).toBe(join('/repo', '.agents', 'mcp_config.json'));
  });

  it('is detected by its commands or its own folders, not by ~/.gemini alone', async () => {
    const env = (bins: string[], dirs: string[]) =>
      ({ home: '/h', vars: {}, which: async (b: string) => (bins.includes(b) ? `/bin/${b}` : null), exists: async (p: string) => dirs.includes(p) }) as never;
    expect(await adapter.detect(env(['agy'], []))).toBe(true);
    expect(await adapter.detect(env(['antigravity-ide'], []))).toBe(true);
    expect(await adapter.detect(env([], [join('/h', '.gemini', 'config')]))).toBe(true);
    expect(await adapter.detect(env([], [join('/h', '.gemini', 'antigravity-ide')]))).toBe(true);
    expect(await adapter.detect(env([], [join('/h', '.gemini')]))).toBe(false);
  });
});

describe('goose', () => {
  const adapter = getAdapter('goose');
  const env = (vars: Record<string, string> = {}, platform: NodeJS.Platform = 'darwin', paths: string[] = []) =>
    ({
      home: '/h',
      platform,
      xdgConfig: join('/h', '.config'),
      appData: join('/h', 'Roaming'),
      localAppData: join('/h', 'Local'),
      vars,
      which: async () => '/usr/local/bin/goose',
      exists: async (p: string) => paths.includes(p),
    }) as never;

  it('appends to extensions and leaves the rest of the file byte-identical', () => {
    const before = fixture('goose.yaml');
    const { text } = adapter.upsert(before, stdio, user, mac);
    const inserted =
      '  context7:\n    name: "context7"\n    enabled: true\n    type: "stdio"\n    cmd: "npx"\n    args: ["-y", "@upstash/context7-mcp@1.0.0"]\n' +
      '    envs:\n      CONTEXT7_API_KEY: "sk-1"\n    timeout: 300\n';
    expect(text).toBe(before.replace('slash_commands:', `${inserted}slash_commands:`));
    expect(adapter.remove(text, 'context7', user)).toBe(before);
  });

  it('writes a remote server as streamable_http', () => {
    const { text } = adapter.upsert('', remote, user, mac);
    expect(text).toBe(
      'extensions:\n  remote:\n    name: "remote"\n    enabled: true\n    type: "streamable_http"\n    uri: "https://example.com/mcp"\n' +
        '    headers:\n      Authorization: "Bearer t"\n    timeout: 300\n',
    );
  });

  it("always writes args, which goose can't do without", () => {
    const { text } = adapter.upsert('', { name: 'bare', transport: 'stdio', command: 'bare' }, user, mac);
    expect((parseYaml(text).extensions as Record<string, object>).bare).toEqual({ name: 'bare', enabled: true, type: 'stdio', cmd: 'bare', args: [], timeout: 300 });
  });

  it("lists MCP servers, not goose's own extensions", () => {
    expect(adapter.readServers(fixture('goose.yaml'), user)).toEqual({
      GitHub: { name: 'GitHub', transport: 'stdio', command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'] },
      linear: { name: 'linear', transport: 'streamable-http', url: 'https://mcp.linear.app/mcp', headers: { 'X-Team': 'core' } },
    });
  });

  it('keys a server by its lowercased name, like goose does', () => {
    const { text } = adapter.upsert('', { ...remote, name: 'MyServer' }, user, mac);
    expect(parseYaml(text).extensions).toMatchObject({ myserver: { name: 'MyServer' } });
    expect(Object.keys(adapter.readServers(text, user))).toEqual(['MyServer']);
    expect(adapter.remove(text, 'MyServer', user)).toBe('');

    const before = fixture('goose.yaml');
    const replaced = adapter.upsert(before, { ...remote, name: 'GitHub' }, user, mac).text;
    expect(Object.keys(adapter.readServers(replaced, user))).toEqual(['GitHub', 'linear']);
    expect(replaced).toContain('  # Hosted\n  linear:');
    expect(() => adapter.upsert(before, { ...remote, name: 'github' }, user, mac)).toThrow(/already has "GitHub"/);
  });

  it("refuses the names of goose's own extensions, which goose would put back", () => {
    expect(() => adapter.upsert(fixture('goose.yaml'), { ...stdio, name: 'memory' }, user, mac)).toThrow(/own extension called "memory"/);
    expect(() => adapter.upsert('', { ...stdio, name: 'Memory' }, user, mac)).toThrow(/own extension called "memory"/);
    const future = 'extensions:\n  brandnew:\n    enabled: true\n    type: platform\n    name: brandnew\n';
    expect(() => adapter.upsert(future, { ...stdio, name: 'brandnew' }, user, mac)).toThrow(/own extension called "brandnew"/);
  });

  it('bridges SSE servers, which goose no longer supports', () => {
    const { text, warnings } = adapter.upsert('', { ...remote, transport: 'sse' }, user, mac);
    expect(warnings[0]).toMatch(/mcp-remote/);
    expect(adapter.readServers(text, user).remote.args).toContain('sse-only');
  });

  it('keeps npx as is on Windows', () => {
    const { text } = adapter.upsert('', stdio, user, { ...mac, platform: 'win32' });
    expect(adapter.readServers(text, user).context7).toMatchObject({ command: 'npx', args: stdio.args });
  });

  it('uses ~/.config/goose, %APPDATA%\\Block\\goose\\config on Windows, or $GOOSE_PATH_ROOT/config', () => {
    expect(adapter.configPath(env(), user)).toBe(join('/h', '.config', 'goose', 'config.yaml'));
    expect(adapter.configPath(env({}, 'win32'), user)).toBe(join('/h', 'Roaming', 'Block', 'goose', 'config', 'config.yaml'));
    expect(adapter.configPath(env({ GOOSE_PATH_ROOT: '/srv/goose' }), user)).toBe(join('/srv/goose', 'config', 'config.yaml'));
    expect(adapter.configPath(env({ GOOSE_PATH_ROOT: 'relative' }), user)).toBe(join('/h', '.config', 'goose', 'config.yaml'));
  });

  it("isn't detected by a goose command alone, which may be the database migration tool", async () => {
    expect(await adapter.detect(env())).toBe(false);
    expect(await adapter.detect(env({}, 'darwin', [join('/h', '.config', 'goose')]))).toBe(true);
    expect(await adapter.detect(env({}, 'darwin', ['/Applications/Goose.app']))).toBe(true);
    expect(await adapter.detect(env({}, 'win32', [join('/h', 'Local', 'Programs', 'Goose')]))).toBe(true);
  });
});

describe('kiro', () => {
  const adapter = getAdapter('kiro');
  type Config = { mcpServers: Record<string, unknown> };
  const env = (vars: Record<string, string> = {}, platform: NodeJS.Platform = 'darwin', bins: string[] = [], paths: string[] = []) =>
    ({
      home: join('/h', 'me'),
      platform,
      localAppData: join('/h', 'me', 'Local'),
      vars,
      which: async (b: string) => (bins.includes(b) ? `/bin/${b}` : null),
      exists: async (p: string) => paths.includes(p),
    }) as never;

  it('writes local and remote servers without a type', () => {
    const local = parseJson(adapter.upsert('', stdio, user, mac).text) as Config;
    expect(local.mcpServers.context7).toEqual({ command: 'npx', args: stdio.args, env: stdio.env });
    const http = parseJson(adapter.upsert('', remote, user, mac).text) as Config;
    expect(http.mcpServers.remote).toEqual({ url: remote.url, headers: remote.headers });
  });

  it('connects to SSE servers directly, by their URL alone', () => {
    const { text, warnings } = adapter.upsert('', { ...remote, transport: 'sse' }, user, mac);
    expect(warnings).toEqual([]);
    expect((parseJson(text) as Config).mcpServers.remote).toEqual({ url: remote.url, headers: remote.headers });
  });

  it('keeps other servers, their Kiro-only fields and the organization sign-in on install and remove', () => {
    const before = fixture('kiro_mcp.json');
    const { text } = adapter.upsert(before, stdio, user, mac);
    expect(Object.keys(adapter.readServers(text, user))).toEqual(['web-search', 'figma', 'context7']);
    const { context7, ...others } = (parseJson(text) as Config).mcpServers;
    expect(context7).toBeDefined();
    expect({ ...(parseJson(text) as Config), mcpServers: others }).toEqual(parseJson(before));
    expect(parseJson(adapter.remove(text, 'context7', user))).toEqual(parseJson(before));
  });

  it('uses settings/mcp.json in ~/.kiro, $KIRO_HOME or the project', () => {
    const fallback = join('/h', 'me', '.kiro', 'settings', 'mcp.json');
    expect(adapter.configPath(env(), user)).toBe(fallback);
    expect(adapter.configPath(env(), { kind: 'project', projectDir: '/repo' })).toBe(join('/repo', '.kiro', 'settings', 'mcp.json'));
    for (const root of [join('/srv', 'kiro'), join('/h', 'me', 'kiro-work'), join('/h', 'me', '..kiro')]) {
      expect(adapter.configPath(env({ KIRO_HOME: root }), user)).toBe(join(root, 'settings', 'mcp.json'));
    }
    // Kiro ignores these too.
    for (const root of ['', 'relative', '~/kiro', '/', '/h', join('/h', 'me')]) {
      expect(adapter.configPath(env({ KIRO_HOME: root }), user)).toBe(fallback);
    }
  });

  it('is detected by its commands, its folder or the app', async () => {
    expect(await adapter.detect(env())).toBe(false);
    expect(await adapter.detect(env({}, 'darwin', ['kiro']))).toBe(true);
    expect(await adapter.detect(env({}, 'linux', ['kiro-cli']))).toBe(true);
    expect(await adapter.detect(env({}, 'linux', [], [join('/h', 'me', '.kiro')]))).toBe(true);
    expect(await adapter.detect(env({}, 'darwin', [], ['/Applications/Kiro.app']))).toBe(true);
    expect(await adapter.detect(env({}, 'win32', [], [join('/h', 'me', 'Local', 'Programs', 'Kiro')]))).toBe(true);
  });
});

describe('visual-studio', () => {
  const adapter = getAdapter('visual-studio');
  const project = { kind: 'project', projectDir: '/repo' } as const;
  const local = { kind: 'local', projectDir: '/repo' } as const;
  const env = (platform: NodeJS.Platform = 'win32', bins: string[] = [], paths: string[] = []) =>
    ({ home: '/h', platform, vars: { ProgramFiles: '/pf' }, which: async (b: string) => (bins.includes(b) ? b : null), exists: async (p: string) => paths.includes(p) }) as never;

  it('adds an empty mcpServers for Claude Code and Copilot CLI, which report a file without it as broken', () => {
    for (const scope of [user, project]) {
      const { text, warnings } = adapter.upsert('', remote, scope, mac);
      expect(parseJson(text)).toEqual({ mcpServers: {}, servers: { remote: { type: 'http', url: remote.url, headers: remote.headers } } });
      expect(warnings).toEqual([]);
    }
    expect(Object.keys(parseJson(adapter.upsert('', stdio, local, mac).text))).toEqual(['servers']);
  });

  it("keeps the other apps' servers, comments and inputs", () => {
    const before = '{\n  // Ours\n  "inputs": [{ "id": "k" }],\n  "mcpServers": { "theirs": { "command": "node" } },\n  "servers": { "mine": { "command": "dotnet" } }\n}\n';
    const { text } = adapter.upsert(before, stdio, project, mac);
    expect(text).toContain('// Ours');
    expect(Object.keys(adapter.readServers(text, project))).toEqual(['mine', 'context7']);
    expect(Object.keys(getAdapter('claude-code').readServers(text, project))).toEqual(['theirs']);
    expect(parseJson(adapter.remove(text, 'context7', project))).toEqual(parseJson(before));
  });

  it("doesn't turn off servers that Copilot CLI reads from the top of the file", () => {
    expect(() => adapter.upsert('{ "bare": { "command": "node" } }', stdio, project, mac)).toThrow(/without "mcpServers"/);
  });

  it('uses the user folder, the solution folder or its .vs folder', () => {
    expect(adapter.configPath(env(), user)).toBe(join('/h', '.mcp.json'));
    expect(adapter.configPath(env(), project)).toBe(join('/repo', '.mcp.json'));
    expect(adapter.configPath(env(), local)).toBe(join('/repo', '.vs', 'mcp.json'));
  });

  it('is only there on Windows, and detected by its program', async () => {
    const devenv = join('/pf', 'Microsoft Visual Studio', '18', 'Community', 'Common7', 'IDE', 'devenv.exe');
    expect(await adapter.detect(env())).toBe(false);
    expect(await adapter.detect(env('win32', [], [devenv]))).toBe(true);
    expect(await adapter.detect(env('win32', ['devenv']))).toBe(true);
    expect(await adapter.detect(env('darwin', ['devenv'], [devenv]))).toBe(false);
    expect(adaptersFor(env()).map((a) => a.id)).toContain('visual-studio');
    expect(adaptersFor(env('darwin')).map((a) => a.id)).not.toContain('visual-studio');
  });
});

describe('devin', () => {
  const adapter = getAdapter('devin');
  type Config = { mcpServers: Record<string, unknown> };
  const local = { kind: 'local', projectDir: '/repo' } as const;
  const env = (platform: NodeJS.Platform = 'darwin', bins: string[] = [], paths: string[] = []) =>
    ({
      home: '/h',
      platform,
      appData: join('/h', 'Roaming'),
      localAppData: join('/h', 'Local'),
      xdgConfig: join('/h', '.config'),
      vars: {},
      which: async (b: string) => (bins.includes(b) ? `/bin/${b}` : null),
      exists: async (p: string) => paths.includes(p),
    }) as never;

  it('writes the transport of remote servers, and none for local ones', () => {
    const command = parseJson(adapter.upsert('', stdio, user, mac).text) as Config;
    expect(command.mcpServers.context7).toEqual({ command: 'npx', args: stdio.args, env: stdio.env });
    const http = parseJson(adapter.upsert('', remote, user, mac).text) as Config;
    expect(http.mcpServers.remote).toEqual({ url: remote.url, transport: 'http', headers: remote.headers });
    const sse = adapter.upsert('', { ...remote, transport: 'sse' }, user, mac);
    expect(sse.warnings).toEqual([]);
    expect((parseJson(sse.text) as Config).mcpServers.remote).toEqual({ url: remote.url, transport: 'sse', headers: remote.headers });
  });

  it('reads the transport back', () => {
    const servers = adapter.readServers(fixture('devin_mcp_config.json'), user);
    expect(servers.github).toMatchObject({ transport: 'stdio', command: 'npx' });
    expect(servers.legacy).toEqual({ name: 'legacy', transport: 'sse', url: 'https://legacy.example.com/sse', headers: { 'X-Team': 'core' } });
    expect(servers.internal).toEqual({ name: 'internal', transport: 'streamable-http', url: 'https://mcp.example.com/mcp' });
  });

  it('keeps comments, other servers and their Devin-only fields on install and remove', () => {
    const before = fixture('devin_mcp_config.json');
    const { text } = adapter.upsert(before, stdio, user, mac);
    expect(text).toContain('// Devin allows comments here.');
    const { context7, ...others } = (parseJson(text) as Config).mcpServers;
    expect(context7).toBeDefined();
    expect({ mcpServers: others }).toEqual(parseJson(before));
    expect(parseJson(adapter.remove(text, 'context7', user))).toEqual(parseJson(before));
  });

  it('uses the config folder of the system, or .devin in the project', () => {
    expect(adapter.configPath(env(), user)).toBe(join('/h', '.config', 'devin', 'mcp_config.json'));
    expect(adapter.configPath(env('win32'), user)).toBe(join('/h', 'Roaming', 'devin', 'mcp_config.json'));
    expect(adapter.configPath(env(), { kind: 'project', projectDir: '/repo' })).toBe(join('/repo', '.devin', 'mcp_config.json'));
    expect(adapter.configPath(env(), local)).toBe(join('/repo', '.devin', 'mcp_config.local.json'));
  });

  it('is detected by its commands, its folder or the app', async () => {
    expect(await adapter.detect(env())).toBe(false);
    expect(await adapter.detect(env('linux', ['devin']))).toBe(true);
    expect(await adapter.detect(env('linux', ['devin-desktop']))).toBe(true);
    expect(await adapter.detect(env('linux', [], [join('/h', '.config', 'devin')]))).toBe(true);
    expect(await adapter.detect(env('darwin', [], ['/Applications/Devin.app']))).toBe(true);
    expect(await adapter.detect(env('win32', [], [join('/h', 'Local', 'Programs', 'Devin')]))).toBe(true);
  });
});

describe('droid', () => {
  const adapter = getAdapter('droid');
  type Config = { mcpServers: Record<string, unknown> };
  const env = (bins: string[] = [], paths: string[] = []) =>
    ({
      home: '/h',
      platform: 'darwin',
      vars: {},
      which: async (b: string) => (bins.includes(b) ? `/bin/${b}` : null),
      exists: async (p: string) => paths.includes(p),
    }) as never;

  it('writes the type of every server and connects to SSE directly', () => {
    const local = parseJson(adapter.upsert('', stdio, user, mac).text) as Config;
    expect(local.mcpServers.context7).toEqual({ type: 'stdio', command: 'npx', args: stdio.args, env: stdio.env });
    const http = parseJson(adapter.upsert('', remote, user, mac).text) as Config;
    expect(http.mcpServers.remote).toEqual({ type: 'http', url: remote.url, headers: remote.headers });
    const sse = adapter.upsert('', { ...remote, transport: 'sse' }, user, mac);
    expect(sse.warnings).toEqual([]);
    expect((parseJson(sse.text) as Config).mcpServers.remote).toEqual({ type: 'sse', url: remote.url, headers: remote.headers });
  });

  it('reads every transport, with or without a type for stdio', () => {
    const servers = adapter.readServers(fixture('droid_mcp.json'), user);
    expect(servers.playwright).toMatchObject({ transport: 'stdio', command: 'npx' });
    expect(servers.airtable).toMatchObject({ transport: 'stdio', env: { AIRTABLE_API_KEY: '${AIRTABLE_API_KEY}' } });
    expect(servers.legacy).toEqual({ name: 'legacy', transport: 'sse', url: 'https://mcp.example.com/sse', headers: { 'X-Team': 'core' } });
    expect(servers.partner).toEqual({ name: 'partner', transport: 'streamable-http', url: 'https://mcp.partner.example.com/mcp' });
  });

  it('keeps other servers and their Droid-only fields on install and remove', () => {
    const before = fixture('droid_mcp.json');
    const { text } = adapter.upsert(before, stdio, user, mac);
    const { context7, ...others } = (parseJson(text) as Config).mcpServers;
    expect(context7).toBeDefined();
    expect({ mcpServers: others }).toEqual(parseJson(before));
    expect(parseJson(adapter.remove(text, 'context7', user))).toEqual(parseJson(before));
  });

  it('uses mcp.json in ~/.factory or the project', () => {
    expect(adapter.configPath(env(), user)).toBe(join('/h', '.factory', 'mcp.json'));
    expect(adapter.configPath(env(), { kind: 'project', projectDir: '/repo' })).toBe(join('/repo', '.factory', 'mcp.json'));
  });

  it('is detected by its commands or its folder', async () => {
    expect(await adapter.detect(env())).toBe(false);
    expect(await adapter.detect(env(['droid']))).toBe(true);
    expect(await adapter.detect(env(['factory-desktop']))).toBe(true);
    expect(await adapter.detect(env([], [join('/h', '.factory')]))).toBe(true);
  });
});

describe('openclaw', () => {
  const adapter = getAdapter('openclaw');
  type Config = { mcp: { servers: Record<string, unknown> } };
  const env = (vars: Record<string, string> = {}, bins: string[] = [], paths: string[] = []) =>
    ({
      home: '/h',
      platform: 'darwin',
      vars,
      which: async (b: string) => (bins.includes(b) ? `/bin/${b}` : null),
      exists: async (p: string) => paths.includes(p),
    }) as never;

  it('always writes the transport of a remote server, since OpenClaw reads a bare url as SSE', () => {
    const local = parseJson(adapter.upsert('', stdio, user, mac).text) as Config;
    expect(local.mcp.servers.context7).toEqual({ command: 'npx', args: stdio.args, env: stdio.env });
    const http = parseJson(adapter.upsert('', remote, user, mac).text) as Config;
    expect(http.mcp.servers.remote).toEqual({ url: remote.url, headers: remote.headers, transport: 'streamable-http' });
    const sse = adapter.upsert('', { ...remote, transport: 'sse' }, user, mac);
    expect(sse.warnings).toEqual([]);
    expect((parseJson(sse.text) as Config).mcp.servers.remote).toEqual({ url: remote.url, headers: remote.headers, transport: 'sse' });
  });

  it('reads servers the way OpenClaw does, and not `$include`', () => {
    const servers = adapter.readServers(fixture('openclaw.json'), user);
    expect(Object.keys(servers)).toEqual(['playwright', 'legacy', 'docs']);
    expect(servers.playwright).toMatchObject({ transport: 'stdio', command: 'npx', env: { PORT: '9000', HEADLESS: 'true', TOKEN: '${PLAYWRIGHT_TOKEN}' } });
    expect(servers.legacy).toEqual({ name: 'legacy', transport: 'sse', url: 'https://mcp.example.com/sse', headers: { 'X-Team': 'core' } });
    expect(servers.docs).toEqual({ name: 'docs', transport: 'streamable-http', url: 'https://mcp.example.com/mcp' });
  });

  it('keeps everything else in the file on install and remove', () => {
    const before = fixture('openclaw.json');
    const { text } = adapter.upsert(before, stdio, user, mac);
    expect(text).toContain('// Written by hand');
    const after = parseJson(text) as Config;
    expect(after.mcp.servers.context7).toBeDefined();
    delete after.mcp.servers.context7;
    expect(after).toEqual(parseJson(before));
    expect(parseJson(adapter.remove(text, 'context7', user))).toEqual(parseJson(before));
  });

  it('refuses a file with JSON5-only syntax instead of breaking it', () => {
    const json5 = "{ mcp: { servers: { docs: { url: 'https://mcp.example.com/mcp' } } } }";
    expect(() => adapter.readServers(json5, user)).toThrow(/Invalid JSON at line 1.*JSON5/);
    expect(() => adapter.upsert(json5, stdio, user, mac)).toThrow(/Invalid JSON at line 1.*JSON5/);
  });

  it('uses openclaw.json in ~/.openclaw and follows the OpenClaw env vars', () => {
    const path = (vars: Record<string, string>) => adapter.configPath(env(vars), user);
    const usual = join('/h', '.openclaw', 'openclaw.json');
    expect(path({})).toBe(usual);
    expect(path({ OPENCLAW_PROFILE: 'work' })).toBe(join('/h', '.openclaw-work', 'openclaw.json'));
    expect(path({ OPENCLAW_PROFILE: 'Default' })).toBe(usual);
    expect(path({ OPENCLAW_PROFILE: '../x' })).toBe(usual);
    expect(path({ OPENCLAW_HOME: '~/claw' })).toBe(join('/h', 'claw', '.openclaw', 'openclaw.json'));
    expect(path({ OPENCLAW_STATE_DIR: '/s', OPENCLAW_PROFILE: 'work' })).toBe(join('/s', 'openclaw.json'));
    expect(path({ OPENCLAW_STATE_DIR: 'relative' })).toBe(usual);
    expect(path({ OPENCLAW_STATE_DIR: '/s', OPENCLAW_CONFIG_PATH: '~/c.json' })).toBe(join('/h', 'c.json'));
    expect(adapter.scopes).toEqual(['user']);
  });

  it('is detected by its command, its folder or a moved config', async () => {
    expect(await adapter.detect(env())).toBe(false);
    expect(await adapter.detect(env({}, ['openclaw']))).toBe(true);
    expect(await adapter.detect(env({}, [], [join('/h', '.openclaw')]))).toBe(true);
    expect(await adapter.detect(env({ OPENCLAW_CONFIG_PATH: '/c.json' }, [], [join('/c.json')]))).toBe(true);
  });
});

describe('qwen', () => {
  const adapter = getAdapter('qwen');
  type Config = { mcpServers: Record<string, unknown> };
  const env = (vars: Record<string, string> = {}, bins: string[] = [], paths: string[] = []) =>
    ({
      home: '/h',
      platform: 'darwin',
      vars,
      which: async (b: string) => (bins.includes(b) ? `/bin/${b}` : null),
      exists: async (p: string) => paths.includes(p),
    }) as never;

  it('writes httpUrl for Streamable HTTP and url for SSE', () => {
    const local = parseJson(adapter.upsert('', stdio, user, mac).text) as Config;
    expect(local.mcpServers.context7).toEqual({ command: 'npx', args: stdio.args, env: stdio.env });
    const http = parseJson(adapter.upsert('', remote, user, mac).text) as Config;
    expect(http.mcpServers.remote).toEqual({ httpUrl: remote.url, headers: remote.headers });
    const sse = adapter.upsert('', { ...remote, transport: 'sse' }, user, mac);
    expect(sse.warnings).toEqual([]);
    expect((parseJson(sse.text) as Config).mcpServers.remote).toEqual({ url: remote.url, headers: remote.headers });
  });

  it('reads servers the way Qwen Code does: httpUrl wins and type is ignored', () => {
    const servers = adapter.readServers(fixture('qwen_settings.json'), user);
    expect(servers['python-tools']).toMatchObject({ transport: 'stdio', command: 'python', env: { API_KEY: '${EXTERNAL_API_KEY}' } });
    expect(servers.docs).toEqual({ name: 'docs', transport: 'streamable-http', url: 'https://mcp.example.com/mcp', headers: { 'X-Team': 'core' } });
    expect(servers.legacy).toEqual({ name: 'legacy', transport: 'sse', url: 'https://mcp.example.com/sse' });
    expect(servers.both).toEqual({ name: 'both', transport: 'streamable-http', url: 'https://both.example.com/mcp' });
  });

  it('keeps other settings and servers on install and remove', () => {
    const before = fixture('qwen_settings.json');
    const { text } = adapter.upsert(before, stdio, user, mac);
    expect(text).toContain('// Qwen Code keeps servers');
    const after = parseJson(text) as Config;
    expect(after.mcpServers.context7).toBeDefined();
    delete after.mcpServers.context7;
    expect(after).toEqual(parseJson(before));
    expect(adapter.remove(text, 'context7', user)).toBe(before);
  });

  it('uses settings.json in ~/.qwen, $QWEN_HOME or the project', () => {
    expect(adapter.configPath(env(), user)).toBe(join('/h', '.qwen', 'settings.json'));
    expect(adapter.configPath(env({ QWEN_HOME: '/q' }), user)).toBe(join('/q', 'settings.json'));
    expect(adapter.configPath(env({ QWEN_HOME: '~/q' }), user)).toBe(join('/h', 'q', 'settings.json'));
    expect(adapter.configPath(env({ QWEN_HOME: 'relative' }), user)).toBe(join('/h', '.qwen', 'settings.json'));
    expect(adapter.configPath(env({ QWEN_HOME: '/q' }), { kind: 'project', projectDir: '/repo' })).toBe(join('/repo', '.qwen', 'settings.json'));
  });

  it('is detected by its command or its folder', async () => {
    expect(await adapter.detect(env())).toBe(false);
    expect(await adapter.detect(env({}, ['qwen']))).toBe(true);
    expect(await adapter.detect(env({}, [], [join('/h', '.qwen')]))).toBe(true);
  });
});

describe('kilo', () => {
  const adapter = getAdapter('kilo');
  type Config = { mcp: Record<string, unknown> };

  it('writes OpenCode-style entries directly under mcp', () => {
    const local = parseJson(adapter.upsert('', stdio, user, mac).text) as Config;
    expect(local.mcp).toEqual({ context7: { type: 'local', command: ['npx', ...stdio.args!], environment: stdio.env } });
    for (const transport of ['streamable-http', 'sse'] as const) {
      const { text, warnings } = adapter.upsert('', { ...remote, transport }, user, mac);
      expect(warnings).toEqual([]);
      expect((parseJson(text) as Config).mcp).toEqual({ remote: { type: 'remote', url: remote.url, headers: remote.headers } });
    }
  });

  it('reads its servers, and skips the other things under mcp', () => {
    expect(adapter.readServers(fixture('kilo.jsonc'), user)).toEqual({
      git: { name: 'git', transport: 'stdio', command: 'uvx', args: ['mcp-server-git'], env: { LOG_LEVEL: 'info' } },
      aliased: { name: 'aliased', transport: 'stdio', command: 'node', args: ['server.js'], env: { TOKEN: '{env:MY_TOKEN}' } },
      docs: { name: 'docs', transport: 'streamable-http', url: 'https://mcp.example.com/mcp', headers: { 'X-Team': 'core' } },
    });
    expect(adapter.readServers('{ "mcp": { "servers": { "nested": { "type": "local", "command": ["x"] } } } }', user)).toEqual({});
  });

  it('keeps other settings and servers on install and remove', () => {
    const before = fixture('kilo.jsonc');
    const { text } = adapter.upsert(before, stdio, user, mac);
    expect(text).toContain('// Turns off a server');
    const after = parseJson(text) as Config;
    expect(after.mcp.context7).toBeDefined();
    delete after.mcp.context7;
    expect(after).toEqual(parseJson(before));
    expect(parseJson(adapter.remove(text, 'context7', user))).toEqual(parseJson(before));
  });

  describe('config file', () => {
    let dir: string;
    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'kumi-kilo-'));
    });
    afterEach(() => rmSync(dir, { recursive: true, force: true }));
    const add = (...path: string[]) => {
      const file = join(dir, ...path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, '{}');
      return file;
    };

    it('is the first global one that exists, else kilo.jsonc', () => {
      const path = () => adapter.configPath({ xdgConfig: dir } as never, user);
      expect(path()).toBe(join(dir, 'kilo', 'kilo.jsonc'));
      for (const name of ['config.json', 'opencode.json', 'opencode.jsonc', 'kilo.json', 'kilo.jsonc']) {
        const file = add('kilo', name);
        expect(path()).toBe(file);
      }
    });

    it("is the first project one that exists, else .kilo/kilo.jsonc, and never OpenCode's", () => {
      const path = () => adapter.configPath({ xdgConfig: '/none' } as never, { kind: 'project', projectDir: dir });
      add('opencode.json');
      expect(path()).toBe(join(dir, '.kilo', 'kilo.jsonc'));
      for (const parts of [['kilo.json'], ['kilo.jsonc'], ['.kilocode', 'kilo.json'], ['.kilo', 'kilo.json'], ['.kilo', 'kilo.jsonc']]) {
        const file = add(...parts);
        expect(path()).toBe(file);
      }
    });
  });

  it('is detected by either command or its folder', async () => {
    const env = (bins: string[], paths: string[] = []) =>
      ({ xdgConfig: '/c', which: async (b: string) => (bins.includes(b) ? b : null), exists: async (p: string) => paths.includes(p) }) as never;
    expect(await adapter.detect(env([]))).toBe(false);
    expect(await adapter.detect(env(['kilo']))).toBe(true);
    expect(await adapter.detect(env(['kilocode']))).toBe(true);
    expect(await adapter.detect(env([], [join('/c', 'kilo')]))).toBe(true);
  });
});
