import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLEARED_VARS, tempEnv } from '../scripts/dev-temp.mjs';
import { SHELL_VARS } from '../src/main/host';

// Read from the login shell, but not for where files are: certificates and how Git signs in.
const NOT_LOCATIONS = ['NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'REQUESTS_CA_BUNDLE', 'CURL_CA_BUNDLE', 'SSH_AUTH_SOCK', 'GIT_SSH_COMMAND'];

describe('dev:temp', () => {
  // A new variable in SHELL_VARS goes in the script's CLEARED_VARS, or above if it doesn't move any file.
  it('clears every config location Kumi reads from the login shell', () => {
    expect(SHELL_VARS.filter((name) => !NOT_LOCATIONS.includes(name) && !CLEARED_VARS.includes(name))).toEqual([]);
  });

  it('moves the home and data folders, and drops what points back', () => {
    const env = tempEnv(
      { PATH: '/bin', HOME: '/real', CODEX_HOME: '/real/codex', ZDOTDIR: '/real/zsh', npm_config_userconfig: '/real/.npmrc' },
      '/temp',
      'linux',
    );
    expect(env).toEqual({ PATH: '/bin', HOME: '/temp', KUMI_DATA_DIR: join('/temp', '.kumi') });
  });

  it('moves the Windows folders too, whatever the case of their names', () => {
    const env = tempEnv({ Path: 'C:\\bin', AppData: 'C:\\real', Codex_Home: 'C:\\real' }, 'T', 'win32');
    expect(env).toEqual({
      Path: 'C:\\bin',
      HOME: 'T',
      KUMI_DATA_DIR: join('T', '.kumi'),
      USERPROFILE: 'T',
      APPDATA: join('T', 'AppData', 'Roaming'),
      LOCALAPPDATA: join('T', 'AppData', 'Local'),
    });
  });
});
