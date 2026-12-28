// `npm run dev:temp`: `npm run dev` with a temporary home folder, so trying Kumi leaves your real configs
// and skills folders alone. It isn't a sandbox: installed apps are still found, and on Windows and Linux your
// OS keychain is still used.
//
// The folder is kept between runs. Delete it to start over.

import { spawn } from 'node:child_process';
import { mkdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Variables that would point Kumi, or a program it starts, back at your own files. tests/dev-temp.test.ts
 * fails when src/main/host.ts reads a new one from the login shell and it's missing here.
 */
export const CLEARED_VARS = [
  // Where apps keep their config and skills.
  'CLAUDE_CONFIG_DIR',
  'CODEX_HOME',
  'COPILOT_HOME',
  'PI_CODING_AGENT_DIR',
  'HERMES_HOME',
  'GOOSE_PATH_ROOT',
  'KIRO_HOME',
  'OPENCLAW_HOME',
  'OPENCLAW_STATE_DIR',
  'OPENCLAW_CONFIG_PATH',
  'OPENCLAW_PROFILE',
  'QWEN_HOME',
  'CLINE_DIR',
  'CLINE_DATA_DIR',
  'CLINE_MCP_SETTINGS_PATH',
  'XDG_CONFIG_HOME',
  'XDG_STATE_HOME',
  // Where the servers that "Test connection" starts keep their downloads and data.
  'XDG_CACHE_HOME',
  'XDG_DATA_HOME',
  'GIT_CONFIG_GLOBAL',
  // Kumi asks your login shell for the variables above. These would make that shell read your own profile,
  // which sets them again.
  'ZDOTDIR',
  'BASH_ENV',
  'ENV',
];

/**
 * The environment `npm run dev` gets.
 * @param {NodeJS.ProcessEnv} env The current environment.
 * @param {string} home The temporary home folder.
 * @param {NodeJS.Platform} platform
 * @returns {NodeJS.ProcessEnv}
 */
export function tempEnv(env, home, platform) {
  const own = {
    HOME: home,
    KUMI_DATA_DIR: join(home, '.kumi'),
    ...(platform === 'win32'
      ? { USERPROFILE: home, APPDATA: join(home, 'AppData', 'Roaming'), LOCALAPPDATA: join(home, 'AppData', 'Local') }
      : {}),
  };
  // Windows ignores the case of a variable's name, but a copy of `process.env` doesn't.
  const normalize = (name) => (platform === 'win32' ? name.toUpperCase() : name);
  const dropped = new Set([...CLEARED_VARS, ...Object.keys(own)].map(normalize));
  const kept = Object.entries(env).filter(
    // `npm run` passes its settings on as `npm_config_*`, with the paths to your own .npmrc and npm cache.
    ([name]) => !dropped.has(normalize(name)) && !/^npm_config_/i.test(name),
  );
  return { ...Object.fromEntries(kept), ...own };
}

function main() {
  const npm = process.env.npm_execpath;
  if (!npm) throw new Error('Start this with `npm run dev:temp`.');

  const folder = join(tmpdir(), 'kumi-dev-temp');
  mkdirSync(folder, { recursive: true });
  // macOS reaches its temporary folder through a link.
  const home = realpathSync(folder);
  const env = tempEnv(process.env, home, process.platform);
  for (const dir of [env.KUMI_DATA_DIR, env.APPDATA, env.LOCALAPPDATA]) {
    if (dir?.startsWith(home)) mkdirSync(dir, { recursive: true });
  }

  console.log(`Kumi is using a temporary home folder: ${home}\nDelete it to start over.\n`);

  // Electron finds its own data folder without looking at HOME, so it needs to be told.
  const switches = [`--user-data-dir=${join(home, 'electron')}`];
  // macOS looks for your keychain under HOME, finds none and asks to reset it. This gives Electron a stand-in,
  // whose key is public, in place of the keychain.
  if (process.platform === 'darwin') switches.push('--use-mock-keychain');
  const args = ['run', 'dev', '--', '--', ...switches];
  const child = spawn(process.execPath, [npm, ...args], { env, stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code ?? 1));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
