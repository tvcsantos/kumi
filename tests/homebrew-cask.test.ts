import { describe, expect, it } from 'vitest';
import { casksFor, dmgName, updateCask } from '../scripts/homebrew-cask.mjs';

const OLD_ARM = 'a'.repeat(64);
const OLD_INTEL = 'b'.repeat(64);
const ARM = 'c'.repeat(64);
const INTEL = 'd'.repeat(64);

// The parts of the casks in tvcsantos/homebrew-kumi the script touches, laid out as there.
const cask = (version = '0.10.0') => `cask "kumi" do
  arch arm: "arm64", intel: "x64"

  version "${version}"
  sha256 arm:   "${OLD_ARM}",
         intel: "${OLD_INTEL}"

  url "https://github.com/tvcsantos/kumi/releases/download/v#{version}/Kumi-#{version}-#{arch}.dmg"
  app "Kumi.app"
end
`;

describe('updateCask', () => {
  it('sets the version and both checksums, and nothing else', () => {
    const result = updateCask(cask(), { version: '0.10.1', arm: ARM, intel: INTEL });

    expect(result.skipped).toBe(false);
    expect(result.current).toBe('0.10.0');
    expect(result.cask).toBe(
      cask('0.10.1').replace(OLD_ARM, ARM).replace(OLD_INTEL, INTEL),
    );
  });

  it('keeps the arch line, whose arm: and intel: hold no checksum', () => {
    const result = updateCask(cask(), { version: '0.10.1', arm: ARM, intel: INTEL });
    expect(result.cask).toContain('arch arm: "arm64", intel: "x64"');
  });

  it('rewrites the checksums of the same version, for a re-run that rebuilt the DMGs', () => {
    const result = updateCask(cask('0.10.1'), { version: '0.10.1', arm: ARM, intel: INTEL });
    expect(result.skipped).toBe(false);
    expect(result.cask).toContain(ARM);
  });

  it('leaves a cask at a newer version alone', () => {
    const result = updateCask(cask('0.11.0'), { version: '0.10.2', arm: ARM, intel: INTEL });
    expect(result).toEqual({ cask: cask('0.11.0'), current: '0.11.0', skipped: true });
  });

  it('compares versions as numbers, not text', () => {
    const result = updateCask(cask('0.9.0'), { version: '0.10.0', arm: ARM, intel: INTEL });
    expect(result.skipped).toBe(false);
  });

  it('moves a release candidate to the next one, then to the final release', () => {
    const rc1 = updateCask(cask('0.14.0-rc.0'), { version: '0.14.0-rc.1', arm: ARM, intel: INTEL });
    expect(rc1).toMatchObject({ current: '0.14.0-rc.0', skipped: false });
    const final = updateCask(rc1.cask, { version: '0.14.0', arm: ARM, intel: INTEL });
    expect(final).toMatchObject({ current: '0.14.0-rc.1', skipped: false });
    expect(final.cask).toContain('version "0.14.0"');
  });

  it('keeps a release candidate when an older line gets a fix', () => {
    const result = updateCask(cask('0.14.0-rc.1'), { version: '0.13.1', arm: ARM, intel: INTEL });
    expect(result.skipped).toBe(true);
  });

  it('refuses a cask whose layout changed', () => {
    const noIntel = cask().replace(`intel: "${OLD_INTEL}"`, 'intel: :no_check');
    expect(() => updateCask(noIntel, { version: '0.10.1', arm: ARM, intel: INTEL })).toThrow(
      'Expected one intel sha256 in the cask, found 0',
    );
    expect(() =>
      updateCask('cask "kumi" do\nend\n', { version: '0.10.1', arm: ARM, intel: INTEL }),
    ).toThrow('no version line');
  });

  it('refuses a bad version or checksum', () => {
    expect(() => updateCask(cask(), { version: 'latest', arm: ARM, intel: INTEL })).toThrow(
      'Not a version',
    );
    expect(() => updateCask(cask(), { version: '0.10.1', arm: 'abc', intel: INTEL })).toThrow(
      'Not a sha256 for arm',
    );
  });
});

describe('casksFor', () => {
  it('sends stable releases to both casks, and release candidates to kumi@rc only', () => {
    expect(casksFor('0.14.0')).toEqual(['kumi', 'kumi@rc']);
    expect(casksFor('0.14.0-rc.1')).toEqual(['kumi@rc']);
  });

  it('sends other pre-releases nowhere', () => {
    expect(casksFor('0.14.0-beta.1')).toEqual([]);
  });

  it('refuses a bad version', () => {
    expect(() => casksFor('latest')).toThrow('Not a version');
  });
});

describe('dmgName', () => {
  it('matches electron-builder.yml and the cask url', () => {
    expect(dmgName('0.10.1', 'arm64')).toBe('Kumi-0.10.1-arm64.dmg');
    expect(dmgName('0.10.1', 'x64')).toBe('Kumi-0.10.1-x64.dmg');
  });
});
