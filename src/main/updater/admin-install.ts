// Installing a macOS update with an administrator's password, for accounts that can't write to the
// Applications folder themselves (Finder asked for the password when the app was dragged there).
//
// The script below runs as root, so it trusts nothing the user's account can change: it isn't read
// from a file, and it copies the zip into a folder only root can write to before checking its hash.

import { execFile } from 'node:child_process';

/** The user closed the password prompt. Nothing was changed. */
export class InstallCancelled extends Error {
  constructor() {
    super('The installation was cancelled');
  }
}

/**
 * Replaces the app with the one in the zip. Args: zip, its sha512 in hex, app path.
 * The old app goes back if the new one can't take its place. The new one keeps the old one's owner.
 */
export const ADMIN_SCRIPT = `
umask 022
zip="$1"; sha="$2"; dest="$3"
fail() { echo "$1" >&2; exit 1; }
stage=$(/usr/bin/mktemp -d "\${dest%/*}/.kumi-update.XXXXXX") || fail "Couldn't write to \${dest%/*}"
trap '/bin/rm -rf "$stage"' EXIT
/bin/cp "$zip" "$stage/update.zip" || fail "Couldn't copy the update"
actual=$(/usr/bin/shasum -a 512 "$stage/update.zip" | /usr/bin/cut -d ' ' -f 1)
[ "$actual" = "$sha" ] || fail "The downloaded update was changed after Kumi checked it"
/usr/bin/ditto -x -k "$stage/update.zip" "$stage/new" || fail "Couldn't unpack the update"
set -- "$stage"/new/*.app
[ "$#" = 1 ] && [ -d "$1" ] || fail "The update should hold exactly one app"
owner=$(/usr/bin/stat -f %u:%g "$dest") || fail "Couldn't find $dest"
/usr/sbin/chown -Rh "$owner" "$1" || fail "Couldn't set the new app's owner"
/bin/mv "$dest" "$stage/previous.app" || fail "Couldn't move the current app aside"
if ! /bin/mv "$1" "$dest"; then
  # Never clean up the only copy left.
  /bin/mv "$stage/previous.app" "$dest" || trap - EXIT
  fail "Couldn't move the new app into place"
fi
`;

/** Runs a shell script as root with these arguments. Rejects with `InstallCancelled` when the user declines. */
export type RunAsAdmin = (script: string, args: string[], prompt: string) => Promise<void>;

const quote = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`;

/** The command line for `do shell script`, with none of the user's environment. */
export function adminCommand(script: string, args: string[]): string {
  const words = ['/usr/bin/env', '-i', 'PATH=/usr/bin:/bin:/usr/sbin:/sbin', '/bin/sh', '-c', script, 'kumi-update', ...args];
  return words.map(quote).join(' ');
}

/** What osascript's stderr means. -128 is AppleScript's "user canceled", in every language. */
export function adminError(stderr: string): Error {
  const text = stderr.trim();
  if (/\(-128\)$/.test(text)) return new InstallCancelled();
  const reason = text.replace(/^.*?execution error: /s, '').replace(/ \(-?\d+\)$/, '');
  return new Error(reason || "macOS didn't run the installation");
}

const APPLESCRIPT = `on run argv
  do shell script (item 1 of argv) with prompt (item 2 of argv) with administrator privileges
end run`;

/** Shows macOS's own password prompt. Kumi never sees the password. */
export const runAsAdmin: RunAsAdmin = (script, args, prompt) =>
  new Promise((resolve, reject) => {
    execFile('/usr/bin/osascript', ['-e', APPLESCRIPT, adminCommand(script, args), prompt], (error, _stdout, stderr) => {
      if (error) reject(adminError(stderr));
      else resolve();
    });
  });
