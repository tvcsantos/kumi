import type { ReleaseInfo, UpdateChannel } from '@shared/api';

/** Downloads and installs a release in place. One per kind of install that can update itself. */
export interface Installer {
  /** Why this copy can't update itself right now (e.g. it runs from the disk image), or null when it can. */
  blocker(): Promise<string | null>;
  /** Whether installing asks for an administrator's password. Such an update only installs on request, never on quit. */
  needsPassword?(): Promise<boolean>;
  /** Downloads and verifies the release. Once this resolves, the update installs when Kumi quits, unless it needs a password. */
  download(release: ReleaseInfo, channel: UpdateChannel, onProgress: (fraction: number) => void): Promise<void>;
  /**
   * Whatever has to happen before Kumi may quit for `restart`, like asking for the password.
   * Rejects when the update can't go ahead; with `InstallCancelled` when the user chose not to.
   */
  prepareRestart?(): Promise<void>;
  /** Quits Kumi, installs the downloaded update and starts the new version. */
  restart(): void;
}
