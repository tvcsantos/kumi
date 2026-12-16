// macOS updates without Squirrel.Mac, which refuses ad-hoc signed apps: Kumi's signature
// changes with every build, so the new one never matches the old one's designated requirement.
//
// 1. Read the release's latest-mac.yml and pick the zip for this CPU.
// 2. Download it, checking its size and sha512 against the yml.
// 3. Unzip with ditto, then check the bundle's signature is intact and its version is the expected one.
// 4. When Kumi quits, a detached script waits for it to exit, swaps the bundle (keeping the old one
//    until the new one is in place) and, for "Restart to update", opens the new version.
//
// When this account can't write to the app's folder, step 4 is different: the zip is kept, and
// "Install update" swaps the app with an administrator's password (see admin-install.ts) while Kumi
// is still open, so a cancelled prompt or a failure leaves it running. Quitting never asks.
//
// Files Kumi downloads itself carry no quarantine flag, so Gatekeeper doesn't stop the new version.
// Integrity rests on HTTPS to GitHub plus the yml's hash: the same trust as the first download.

import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, createReadStream, createWriteStream, promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { load } from 'js-yaml';
import { z } from 'zod';
import type { ReleaseInfo, UpdateChannel } from '@shared/api';
import { networkReason, type Fetch } from '../catalog/http';
import { ADMIN_SCRIPT, runAsAdmin, type RunAsAdmin } from './admin-install';
import { releaseFileUrl, type ReleaseFeed } from './github';
import type { Installer } from './installer';

const exec = promisify(execFile);

const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;

const macYml = z.object({
  version: z.coerce.string(),
  files: z.array(z.object({ url: z.string(), sha512: z.string(), size: z.number().int().positive() })),
});

export type ReleaseFile = z.infer<typeof macYml>['files'][number];

/** The `.app` bundle an executable belongs to: `/Applications/Kumi.app/Contents/MacOS/Kumi` → `/Applications/Kumi.app`. */
export function bundlePath(execPath: string): string {
  return posix.resolve(execPath, '../../..');
}

/** The zip for this CPU from a latest-mac.yml. */
export function pickZip(ymlText: string, version: string, arch: string): ReleaseFile {
  const yml = macYml.parse(load(ymlText));
  if (yml.version !== version) throw new Error(`latest-mac.yml is for ${yml.version}, not ${version}`);
  const file = yml.files.find((f) => f.url.endsWith(`-${arch}.zip`));
  if (!file) throw new Error(`Kumi ${version} has no download for ${arch} Macs`);
  return file;
}

/** Downloads `url` to `dest`, failing unless the size and sha512 (base64, as in latest-mac.yml) match. */
export async function downloadVerified(fetchImpl: Fetch, url: string, file: ReleaseFile, dest: string, onProgress: (fraction: number) => void): Promise<void> {
  let res: Response;
  try {
    res = await fetchImpl(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  } catch (e) {
    throw new Error(`Couldn't download ${file.url}: ${networkReason(e)}`);
  }
  if (!res.ok || !res.body) throw new Error(`Couldn't download ${file.url}: the server answered ${res.status}`);

  const hash = createHash('sha512');
  let received = 0;
  const meter = new Transform({
    transform(chunk: Buffer, _enc, done) {
      received += chunk.length;
      if (received > file.size) return done(new Error(`${file.url} is larger than the release says`));
      hash.update(chunk);
      onProgress(received / file.size);
      done(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), meter, createWriteStream(dest));
  if (received !== file.size) throw new Error(`${file.url} is ${received} bytes, but the release says ${file.size}`);
  if (hash.digest('base64') !== file.sha512) throw new Error(`${file.url} doesn't match the release's checksum`);
}

/** Replaces the app once Kumi exits. Args: pid, new app, app path, relaunch (1/0), staging dir. */
const SWAP_SCRIPT = `#!/bin/sh
pid="$1"; new="$2"; dest="$3"; relaunch="$4"; stage="$5"
i=0
while kill -0 "$pid" 2>/dev/null; do
  i=$((i + 1))
  [ "$i" -gt 600 ] && exit 1
  sleep 0.2
done
old="$stage/previous.app"
if mv "$dest" "$old"; then
  if mv "$new" "$dest"; then
    rm -rf "$stage"
  else
    mv "$old" "$dest"
  fi
fi
[ "$relaunch" = 1 ] && open "$dest"
exit 0
`;

/** Opens the app once Kumi exits. Args: pid, app path. */
const REOPEN_SCRIPT = `
i=0
while kill -0 "$1" 2>/dev/null; do
  i=$((i + 1))
  [ "$i" -gt 600 ] && exit 1
  sleep 0.2
done
open "$2"
`;

/** Deletes a folder that may hold an unpacked Kumi. Electron's `fs` sees `app.asar` as a folder, so `fs.rm` fails on it. */
async function removeTree(dir: string): Promise<void> {
  await exec('/bin/rm', ['-rf', dir]);
}

/** Whether `path` holds exactly the release's file. */
async function matches(path: string, file: ReleaseFile): Promise<boolean> {
  try {
    if ((await fs.stat(path)).size !== file.size) return false;
    const hash = createHash('sha512');
    await pipeline(createReadStream(path), hash);
    return hash.digest('base64') === file.sha512;
  } catch {
    return false;
  }
}

/** A verified update: an unpacked app to swap in on quit, or a zip to install with a password. */
type Staged = { kind: 'swap'; app: string; dir: string } | { kind: 'password'; zip: string; sha512: string; version: string; installed: boolean };

export interface MacInstallerOptions {
  /** The running `Kumi.app`. */
  appPath: string;
  arch: string;
  feed: ReleaseFeed;
  /** Quits Kumi, which then runs the `onQuit` callbacks. */
  quit: () => void;
  /** Registers a callback for when Kumi is about to exit. */
  onQuit: (callback: () => void) => void;
  fetch?: Fetch;
  /** Where downloads are staged. Defaults to the system temp folder. */
  workDir?: string;
  /** Asks for the password and runs a script as root. Injected so tests don't prompt. */
  runAsAdmin?: RunAsAdmin;
}

const isPermission = (code: string | null) => code === 'EACCES' || code === 'EPERM';

export class MacInstaller implements Installer {
  private staged: Staged | null = null;
  private swapping = false;

  constructor(private readonly opts: MacInstallerOptions) {
    opts.onQuit(() => this.swap(false));
  }

  async blocker(): Promise<string | null> {
    const { appPath } = this.opts;
    if (!appPath.endsWith('.app')) return "Kumi isn't running from an app bundle.";
    if (appPath.includes('/AppTranslocation/')) return 'macOS is running Kumi from a temporary copy. Move Kumi to your Applications folder to update it from here.';
    const denied = await this.writeError();
    if (!denied) return null;
    if (appPath.startsWith('/Volumes/')) return 'Kumi is running from its disk image. Drag it to your Applications folder to update it from here.';
    // Missing permission is what an administrator's password gets past; a read-only disk isn't.
    return isPermission(denied) ? null : `Kumi can't write to ${dirname(appPath)}, so it can't update itself there.`;
  }

  async needsPassword(): Promise<boolean> {
    return isPermission(await this.writeError());
  }

  /** The error code from trying to replace the app as this user, or null when that's allowed. */
  private async writeError(): Promise<string | null> {
    try {
      await fs.access(dirname(this.opts.appPath), constants.W_OK);
      await fs.access(this.opts.appPath, constants.W_OK);
      return null;
    } catch (e) {
      return (e as NodeJS.ErrnoException).code ?? 'unknown';
    }
  }

  async download(release: ReleaseInfo, _channel: UpdateChannel, onProgress: (fraction: number) => void): Promise<void> {
    const fetchImpl = this.opts.fetch ?? fetch;
    const { feed, arch } = this.opts;
    const version = release.version;

    const ymlRes = await fetchImpl(releaseFileUrl(feed, version, 'latest-mac.yml'), { signal: AbortSignal.timeout(30_000) }).catch((e) => {
      throw new Error(`Couldn't read the release: ${networkReason(e)}`);
    });
    if (!ymlRes.ok) throw new Error(`Couldn't read the release's latest-mac.yml: the server answered ${ymlRes.status}`);
    const file = pickZip(await ymlRes.text(), version, arch);
    const url = releaseFileUrl(feed, version, file.url);

    await this.discard();
    const needsPassword = await this.needsPassword();
    const workDir = this.opts.workDir ?? tmpdir();
    // Until the user installs it, an update that needs a password is found again at every start,
    // so its zip stays here instead of being downloaded each time.
    const keepDir = join(workDir, 'kumi-update');
    const kept = join(keepDir, file.url);
    const dir = await fs.mkdtemp(join(workDir, 'kumi-update-'));
    try {
      const zip = join(dir, file.url);
      if (needsPassword && (await matches(kept, file))) await fs.rename(kept, zip);
      else await downloadVerified(fetchImpl, url, file, zip, onProgress);

      const out = join(dir, 'new');
      await exec('/usr/bin/ditto', ['-x', '-k', zip, out]);
      const apps = (await fs.readdir(out)).filter((n) => n.endsWith('.app'));
      if (apps.length !== 1) throw new Error('The update zip should hold exactly one app');
      const app = join(out, apps[0]!);

      // Ad-hoc signatures still seal the bundle, so this catches a damaged or tampered copy.
      await exec('/usr/bin/codesign', ['--verify', '--deep', '--strict', app]).catch(() => {
        throw new Error("The downloaded app's signature is broken");
      });
      const { stdout } = await exec('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', join(app, 'Contents/Info.plist')]);
      if (stdout.trim() !== version) throw new Error(`The downloaded app is version ${stdout.trim()}, not ${version}`);

      if (needsPassword) {
        await fs.rm(keepDir, { recursive: true, force: true });
        await fs.mkdir(keepDir, { mode: 0o700 });
        await fs.rename(zip, kept);
        await removeTree(dir);
        this.staged = { kind: 'password', zip: kept, sha512: file.sha512, version, installed: false };
        return;
      }
      await fs.rm(zip);
      await fs.writeFile(join(dir, 'swap.sh'), SWAP_SCRIPT, { mode: 0o755 });
      this.staged = { kind: 'swap', app, dir };
    } catch (e) {
      await removeTree(dir);
      throw e;
    }
  }

  /** Installs an update that needs a password. One that doesn't is swapped in after Kumi quits. */
  async prepareRestart(): Promise<void> {
    const staged = this.staged;
    if (staged?.kind !== 'password' || staged.installed) return;
    const sha512 = Buffer.from(staged.sha512, 'base64').toString('hex');
    await (this.opts.runAsAdmin ?? runAsAdmin)(
      ADMIN_SCRIPT,
      [staged.zip, sha512, this.opts.appPath],
      `Kumi needs an administrator's password to install version ${staged.version}.`,
    );
    staged.installed = true;
    await fs.rm(dirname(staged.zip), { recursive: true, force: true }).catch(() => {});
  }

  restart(): void {
    if (this.staged?.kind === 'password') {
      if (!this.staged.installed) return;
      // The new version is already in place. Opened from here, not by the root script, so it runs as this user.
      spawn('/bin/sh', ['-c', REOPEN_SCRIPT, 'kumi-reopen', String(process.pid), this.opts.appPath], { detached: true, stdio: 'ignore' }).unref();
      this.opts.quit();
      return;
    }
    if (this.swap(true)) this.opts.quit();
  }

  /** Starts the script that swaps the app once Kumi has exited. True when an update is on its way in. */
  private swap(relaunch: boolean): boolean {
    if (this.staged?.kind !== 'swap') return false;
    if (this.swapping) return true;
    this.swapping = true;
    const { app, dir } = this.staged;
    // The new bundle takes the running app's path, so it keeps its name even if the user renamed it.
    spawn('/bin/sh', [join(dir, 'swap.sh'), String(process.pid), app, this.opts.appPath, relaunch ? '1' : '0', dir], { detached: true, stdio: 'ignore' }).unref();
    return true;
  }

  private async discard() {
    if (!this.staged || this.swapping) return;
    // A kept zip is replaced once the next one is verified.
    if (this.staged.kind === 'swap') await removeTree(this.staged.dir);
    this.staged = null;
  }
}
