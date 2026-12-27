export function dmgName(version: string, arch: 'arm64' | 'x64'): string;
export function casksFor(version: string): string[];

export interface CaskUpdate {
  cask: string;
  /** The version the cask named before. */
  current: string;
  /** True when the cask already names a newer version and was left unchanged. */
  skipped: boolean;
}

export function updateCask(
  cask: string,
  values: { version: string; arm: string; intel: string },
): CaskUpdate;
