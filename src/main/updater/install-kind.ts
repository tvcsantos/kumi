// macOS paths, whatever platform the tests run on.
import { posix } from 'node:path';
import type { InstallKind, UpdateChannel } from '@shared/api';

export interface InstallFacts {
  platform: NodeJS.Platform;
  isPackaged: boolean;
  env: NodeJS.ProcessEnv;
  /** Whether a path exists. Injected so tests don't touch the disk. */
  exists: (path: string) => boolean;
  /** The running `.app` bundle, on macOS. */
  appPath?: string;
  home?: string;
}

/** Where Homebrew keeps installed casks: Apple silicon, then Intel. */
export const CASKROOMS = ['/opt/homebrew/Caskroom', '/usr/local/Caskroom'];

/**
 * Kumi's casks, which can't be installed together, and the releases each one gets.
 * `kumi@rc` follows release candidates, then the stable release once it's out.
 */
export const CASKS = { kumi: 'stable', 'kumi@rc': 'prerelease' } as const satisfies Record<string, UpdateChannel>;
export type Cask = keyof typeof CASKS;

export interface Install {
  kind: InstallKind;
  /** The Homebrew cask it came from, for `homebrew`. */
  cask?: Cask;
}

export function detectInstall({ platform, isPackaged, env, exists, appPath, home }: InstallFacts): Install {
  if (!isPackaged) return { kind: 'dev' };
  switch (platform) {
    case 'darwin': {
      // The cask puts the app in an Applications folder; a copy elsewhere isn't the one brew manages.
      const appDirs = ['/Applications', ...(home ? [posix.join(home, 'Applications')] : [])];
      const inAppDir = !appPath || appDirs.includes(posix.dirname(appPath));
      const cask = inAppDir ? (Object.keys(CASKS) as Cask[]).find((c) => CASKROOMS.some((room) => exists(posix.join(room, c)))) : undefined;
      return cask ? { kind: 'homebrew', cask } : { kind: 'mac' };
    }
    case 'win32':
      return { kind: 'windows' };
    default:
      // AppImage's runtime sets APPIMAGE to the image's path; anything else came from a package (.deb).
      return { kind: env.APPIMAGE ? 'appimage' : 'linux-package' };
  }
}

/** The command that updates a cask. */
export function brewUpgrade(cask: Cask): string {
  return `brew upgrade --cask ${cask}`;
}
