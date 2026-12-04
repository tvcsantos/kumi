// Points the Homebrew cask (tvcsantos/homebrew-kumi, Casks/kumi.rb) at a release: its `version`
// and the sha256 of the arm64 and x64 DMGs. publish.yml runs it once the release is published:
//
//   node scripts/homebrew-cask.mjs <path to kumi.rb> <version> <folder with the DMGs>
//
// Only those three values change; the rest of the cask is edited by hand in the tap. A release
// older than the cask's version (a patch to an older line) leaves the cask alone.

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isNewer, parseVersion } from './release-levels.mjs';

const VERSION_LINE = /^( *version )"([^"]*)"$/m;
const SHA256 = /^[0-9a-f]{64}$/;

/** The DMG electron-builder names for `arch` (electron-builder.yml's artifactName). */
export function dmgName(version, arch) {
  return `Kumi-${version}-${arch}.dmg`;
}

/**
 * The cask pointed at `version`, with the arm64 and x64 checksums.
 * `skipped` is true when the cask already names a newer version, and the cask is returned unchanged.
 * Throws when the cask's layout no longer has exactly one of each line to replace.
 */
export function updateCask(cask, { version, arm, intel }) {
  if (!parseVersion(version)) {
    throw new Error(`Not a version: ${version}`);
  }
  for (const [arch, sha] of [['arm', arm], ['intel', intel]]) {
    if (!SHA256.test(sha)) {
      throw new Error(`Not a sha256 for ${arch}: ${sha}`);
    }
  }

  const current = cask.match(VERSION_LINE)?.[2];
  if (!current) {
    throw new Error('The cask has no version line');
  }
  if (isNewer(current, version)) {
    return { cask, current, skipped: true };
  }

  let next = replaceOnce(cask, VERSION_LINE, `$1"${version}"`, 'version');
  next = replaceOnce(next, /(\barm:\s+)"[0-9a-f]{64}"/, `$1"${arm}"`, 'arm sha256');
  next = replaceOnce(next, /(\bintel:\s+)"[0-9a-f]{64}"/, `$1"${intel}"`, 'intel sha256');

  return { cask: next, current, skipped: false };
}

function replaceOnce(text, pattern, replacement, what) {
  const count = text.match(new RegExp(pattern.source, `${pattern.flags}g`))?.length ?? 0;
  if (count !== 1) {
    throw new Error(`Expected one ${what} in the cask, found ${count}`);
  }
  return text.replace(pattern, replacement);
}

async function sha256Of(path) {
  return createHash('sha256').update(await readFile(path)).digest('hex');
}

async function main([caskPath, version, dist]) {
  if (!caskPath || !version || !dist) {
    throw new Error('Usage: node scripts/homebrew-cask.mjs <kumi.rb> <version> <dist folder>');
  }

  const arm = await sha256Of(join(dist, dmgName(version, 'arm64')));
  const intel = await sha256Of(join(dist, dmgName(version, 'x64')));
  const result = updateCask(await readFile(caskPath, 'utf8'), { version, arm, intel });

  if (result.skipped) {
    console.log(`The cask is at ${result.current}, newer than ${version}: left as it is.`);
    return;
  }

  await writeFile(caskPath, result.cask);
  console.log(`Cask: ${result.current} → ${version}\n  arm:   ${arm}\n  intel: ${intel}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
