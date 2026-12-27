// Points the Homebrew casks (tvcsantos/homebrew-kumi) at a release: their `version` and the
// sha256 of the arm64 and x64 DMGs. publish.yml runs it once the release is published:
//
//   node scripts/homebrew-cask.mjs <checkout of the tap> <version> <folder with the DMGs>
//
// A release candidate goes to Casks/kumi@rc.rb only. A stable release goes to Casks/kumi.rb and
// to kumi@rc.rb, so people on release candidates move on to the final release.
//
// Only those three values change; the rest of a cask is edited by hand in the tap. A release
// older than a cask's version (a patch to an older line) leaves that cask alone.

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isNewer, isPrerelease, parseVersion } from './release-levels.mjs';

const VERSION_LINE = /^( *version )"([^"]*)"$/m;
const SHA256 = /^[0-9a-f]{64}$/;

/** The DMG electron-builder names for `arch` (electron-builder.yml's artifactName). */
export function dmgName(version, arch) {
  return `Kumi-${version}-${arch}.dmg`;
}

/** The casks a release goes to. Pre-releases other than `-rc` have none: `kumi@rc` doesn't follow them. */
export function casksFor(version) {
  if (!parseVersion(version)) {
    throw new Error(`Not a version: ${version}`);
  }
  if (!isPrerelease(version)) {
    return ['kumi', 'kumi@rc'];
  }
  return /-rc\b/.test(version) ? ['kumi@rc'] : [];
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

async function main([tap, version, dist]) {
  if (!tap || !version || !dist) {
    throw new Error('Usage: node scripts/homebrew-cask.mjs <tap folder> <version> <dist folder>');
  }

  const names = casksFor(version);
  if (names.length === 0) {
    console.log(`No cask follows releases like ${version}.`);
    return;
  }

  const arm = await sha256Of(join(dist, dmgName(version, 'arm64')));
  const intel = await sha256Of(join(dist, dmgName(version, 'x64')));

  // All of them before writing any, so a cask that can't be updated leaves the tap untouched.
  const results = [];
  for (const name of names) {
    const path = join(tap, 'Casks', `${name}.rb`);
    try {
      results.push({ name, path, ...updateCask(await readFile(path, 'utf8'), { version, arm, intel }) });
    } catch (error) {
      throw new Error(`${name}: ${error.message}`);
    }
  }

  console.log(`${version}\n  arm:   ${arm}\n  intel: ${intel}`);
  for (const { name, path, cask, current, skipped } of results) {
    if (skipped) {
      console.log(`${name} is at ${current}, newer than ${version}: left as it is.`);
      continue;
    }
    await writeFile(path, cask);
    console.log(`${name}: ${current} → ${version}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
