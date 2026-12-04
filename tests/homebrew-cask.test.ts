import { describe, expect, it } from 'vitest';
import { dmgName, updateCask } from '../scripts/homebrew-cask.mjs';

const OLD_ARM = 'a'.repeat(64);
const OLD_INTEL = 'b'.repeat(64);
const ARM = 'c'.repeat(64);
const INTEL = 'd'.repeat(64);

// The parts of tvcsantos/homebrew-kumi's Casks/kumi.rb the script touches, laid out as there.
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

describe('dmgName', () => {
  it('matches electron-builder.yml and the cask url', () => {
    expect(dmgName('0.10.1', 'arm64')).toBe('Kumi-0.10.1-arm64.dmg');
    expect(dmgName('0.10.1', 'x64')).toBe('Kumi-0.10.1-x64.dmg');
  });
});
