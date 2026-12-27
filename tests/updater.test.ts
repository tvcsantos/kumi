import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { NsisUpdater } from 'electron-updater';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReleaseInfo, UpdateChannel } from '@shared/api';
import type { Fetch } from '../src/main/catalog/http';
import { ElectronInstaller } from '../src/main/updater/electron-installer';
import { checkReleases, DOWNLOAD_BASE, releaseFeed, releaseFileUrl, RELEASES_URL } from '../src/main/updater/github';
import { markersIn, mergeMarkers, releasePlatform, urgencyOf, type UpdateMarker } from '../src/main/updater/levels';
import { ADMIN_SCRIPT, adminCommand, adminError, InstallCancelled, type RunAsAdmin } from '../src/main/updater/admin-install';
import type { Installer } from '../src/main/updater/installer';
import { bundlePath, downloadVerified, MacInstaller, pickZip } from '../src/main/updater/mac-installer';
import { CASKROOMS, detectInstall, type Cask } from '../src/main/updater/install-kind';
import { CHECK_INTERVAL_MS, UpdateService, type MarkerStore } from '../src/main/updater/service';
import { compareVersions, isNewer, parseVersion } from '../src/main/updater/version';

const exec = promisify(execFile);

const rel = (tag: string, extra: { draft?: boolean; prerelease?: boolean; body?: string } = {}) => ({
  tag_name: tag,
  html_url: `https://github.com/tvcsantos/kumi/releases/tag/${tag}`,
  name: `Kumi ${tag.slice(1)}`,
  draft: false,
  prerelease: false,
  published_at: '2026-11-01T00:00:00Z',
  ...extra,
});

function fakeFetch(body: unknown, init: ResponseInit = { status: 200 }, calls: { url: string; headers: Record<string, string> }[] = []): Fetch {
  return (async (input: string | URL, req?: RequestInit) => {
    calls.push({ url: String(input), headers: (req?.headers ?? {}) as Record<string, string> });
    return new Response(JSON.stringify(body), init);
  }) as Fetch;
}

describe('versions', () => {
  it('parses tags with and without v', () => {
    expect(parseVersion('v1.2.3')).toEqual({ major: 1, minor: 2, patch: 3, pre: [] });
    expect(parseVersion('0.2.0-rc.1')).toEqual({ major: 0, minor: 2, patch: 0, pre: ['rc', '1'] });
    expect(parseVersion('nightly')).toBeNull();
  });

  it('orders releases the semver way', () => {
    const sorted = ['0.2.0', '0.1.10', '0.2.0-rc.2', '0.2.0-rc.10', '0.1.4', '0.2.0-beta', '0.2.0-rc.1'].sort((a, b) => compareVersions(parseVersion(a)!, parseVersion(b)!));
    expect(sorted).toEqual(['0.1.4', '0.1.10', '0.2.0-beta', '0.2.0-rc.1', '0.2.0-rc.2', '0.2.0-rc.10', '0.2.0']);
  });

  it('treats unparseable versions as never newer', () => {
    expect(isNewer('0.1.5', '0.1.4')).toBe(true);
    expect(isNewer('0.1.4', '0.1.4')).toBe(false);
    expect(isNewer('0.2.0', '0.2.0-rc.1')).toBe(true);
    expect(isNewer('garbage', '0.1.4')).toBe(false);
  });
});

describe('install kind', () => {
  const facts = (over: Partial<Parameters<typeof detectInstall>[0]>) =>
    detectInstall({ platform: 'darwin', isPackaged: true, env: {}, exists: () => false, ...over });

  it('tells Homebrew installs apart from DMG ones', () => {
    expect(facts({})).toEqual({ kind: 'mac' });
    for (const cask of ['kumi', 'kumi@rc']) {
      for (const room of CASKROOMS) expect(facts({ exists: (p) => p === `${room}/${cask}` })).toEqual({ kind: 'homebrew', cask });
      const brewed = { exists: (p: string) => p === `${CASKROOMS[0]}/${cask}`, home: '/Users/me' };
      expect(facts({ ...brewed, appPath: '/Applications/Kumi.app' })).toEqual({ kind: 'homebrew', cask });
      expect(facts({ ...brewed, appPath: '/Users/me/Applications/Kumi.app' })).toEqual({ kind: 'homebrew', cask });
      // A second copy elsewhere (say, a DMG download in Downloads) updates itself.
      expect(facts({ ...brewed, appPath: '/Users/me/Downloads/Kumi.app' })).toEqual({ kind: 'mac' });
    }
  });

  it('knows the other platforms and dev builds', () => {
    expect(facts({ isPackaged: false, exists: () => true })).toEqual({ kind: 'dev' });
    expect(facts({ platform: 'win32' })).toEqual({ kind: 'windows' });
    expect(facts({ platform: 'linux', env: { APPIMAGE: '/home/me/Kumi.AppImage' } })).toEqual({ kind: 'appimage' });
    expect(facts({ platform: 'linux' })).toEqual({ kind: 'linux-package' });
  });
});

describe('latestRelease', () => {
  const list = [rel('v0.1.3'), rel('v0.3.0', { draft: true }), rel('v0.2.0-rc.1', { prerelease: true }), rel('v0.1.4'), rel('latest-docs'), { junk: true }];

  it('picks the newest stable release, skipping drafts, pre-releases and odd tags', async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    const { latest: r } = await checkReleases(fakeFetch(list, { status: 200 }, calls), 'stable', 'mac', 'Kumi/0.1.3');
    expect(r).toEqual({ version: '0.1.4', url: rel('v0.1.4').html_url, name: 'Kumi 0.1.4', publishedAt: '2026-11-01T00:00:00Z', prerelease: false });
    expect(calls[0]!.url).toBe(RELEASES_URL);
    expect(calls[0]!.headers['User-Agent']).toBe('Kumi/0.1.3');
  });

  it('includes release candidates on the prerelease channel', async () => {
    expect((await checkReleases(fakeFetch(list), 'prerelease', 'mac', 'Kumi')).latest?.version).toBe('0.2.0-rc.1');
  });

  it('returns null when nothing qualifies', async () => {
    expect((await checkReleases(fakeFetch([rel('v9.0.0', { draft: true })]), 'stable', 'mac', 'Kumi')).latest).toBeNull();
  });

  it('explains rate limits and other failures', async () => {
    await expect(checkReleases(fakeFetch({}, { status: 403, headers: { 'x-ratelimit-remaining': '0' } }), 'stable', 'mac', 'Kumi')).rejects.toThrow(/rate limit/);
    await expect(checkReleases(fakeFetch({}, { status: 500, statusText: 'Server Error' }), 'stable', 'mac', 'Kumi')).rejects.toThrow('GitHub answered 500 Server Error');
    const offline = (async () => {
      throw new TypeError('fetch failed', { cause: Object.assign(new Error('getaddrinfo ENOTFOUND api.github.com'), { code: 'ENOTFOUND' }) });
    }) as Fetch;
    await expect(checkReleases(offline, 'stable', 'mac', 'Kumi')).rejects.toThrow(/Couldn't reach GitHub: getaddrinfo ENOTFOUND/);
  });

  it('collects the requirements releases on the channel list, for this platform', async () => {
    const carried = '<!-- kumi:important 0.3.0 -->\n<!-- kumi:required 0.2.1 platforms=windows Windows only -->\n<!-- kumi:required 0.2.0 Fixes a token leak -->';
    const marked = [
      rel('v0.3.0', { body: `${carried}\n\nNotes` }),
      rel('v0.2.0', { body: '<!-- kumi:required 0.2.0 Fixes a token leak -->' }),
      rel('v0.4.0-rc.1', { prerelease: true, body: `<!-- kumi:required 0.4.0-rc.1 -->\n${carried}` }),
    ];
    const stable = await checkReleases(fakeFetch(marked), 'stable', 'mac', 'Kumi');
    expect(stable.markers).toContainEqual({ level: 'important', reason: undefined, version: '0.3.0', url: rel('v0.3.0').html_url, prerelease: false });
    // A line links to the release it names, when that's in the list.
    expect(stable.markers).toContainEqual({ level: 'required', reason: 'Fixes a token leak', version: '0.2.0', url: rel('v0.2.0').html_url, prerelease: false });
    expect(stable.markers.some((m) => m.version === '0.2.1' || m.version === '0.4.0-rc.1')).toBe(false);
    const pre = await checkReleases(fakeFetch(marked), 'prerelease', 'windows', 'Kumi');
    expect(new Set(pre.markers.map((m) => m.version))).toEqual(new Set(['0.3.0', '0.2.1', '0.2.0', '0.4.0-rc.1']));
  });
});

describe('update levels', () => {
  const marker = (level: 'important' | 'required', version: string, prerelease = false): UpdateMarker => ({
    level,
    version,
    prerelease,
    url: `https://example.com/${version}`,
  });

  it('reads the lines that apply on this platform', () => {
    const url = (v: string) => `https://example.com/${v}`;
    const body = '<!-- kumi:required 3.0.0 platforms=mac Keychain -->\n<!-- kumi:required 2.0.0 Token leak -->\n<!-- kumi:important 2.2.0-rc.1 platforms=windows -->';
    expect(markersIn(body, 'mac', url)).toEqual([
      { level: 'required', version: '3.0.0', reason: 'Keychain', url: url('3.0.0'), prerelease: false },
      { level: 'required', version: '2.0.0', reason: 'Token leak', url: url('2.0.0'), prerelease: false },
    ]);
    expect(markersIn(body, 'windows', url).map((m) => [m.version, m.prerelease])).toEqual([
      ['2.0.0', false],
      ['2.2.0-rc.1', true],
    ]);
    expect(markersIn(null, 'mac', url)).toEqual([]);
  });

  it('maps Node platforms to marker platforms', () => {
    expect([releasePlatform('darwin'), releasePlatform('win32'), releasePlatform('linux')]).toEqual(['mac', 'windows', 'linux']);
  });

  it('keeps the newest marker per level and channel, dropping what this version satisfies', () => {
    const merged = mergeMarkers([marker('required', '0.2.0'), marker('important', '0.1.0')], [marker('required', '0.3.0'), marker('required', '0.3.0-rc.1', true)], '0.1.5');
    expect(merged).toEqual([marker('required', '0.3.0'), marker('required', '0.3.0-rc.1', true)]);
    // No withdrawals: a marker missing from a later check stays.
    expect(mergeMarkers(merged, [], '0.1.5')).toEqual(merged);
    expect(mergeMarkers(merged, [], '0.3.0')).toEqual([]);
  });

  it('applies the highest level a newer release carries, on the right channel', () => {
    const markers = [marker('important', '0.4.0'), marker('required', '0.3.0'), marker('required', '0.5.0-rc.1', true)];
    expect(urgencyOf(markers, '0.2.0', 'stable')).toEqual({ level: 'required', version: '0.3.0', url: 'https://example.com/0.3.0', reason: undefined });
    // Past the required release, the important one still applies.
    expect(urgencyOf(markers, '0.3.0', 'stable')?.level).toBe('important');
    expect(urgencyOf(markers, '0.4.0', 'stable')).toBeUndefined();
    // A marked release candidate only applies on the prerelease channel.
    expect(urgencyOf(markers, '0.4.0', 'prerelease')).toMatchObject({ level: 'required', version: '0.5.0-rc.1' });
  });
});

describe('UpdateService', () => {
  afterEach(() => vi.useRealTimers());

  const service = (fetch: Fetch, over: { channel?: UpdateChannel; auto?: boolean; kind?: 'mac' | 'dev'; cask?: Cask; version?: string } = {}) =>
    new UpdateService({
      currentVersion: over.version ?? '0.1.3',
      installKind: over.cask ? 'homebrew' : (over.kind ?? 'mac'),
      cask: over.cask,
      platform: 'mac',
      settings: async () => ({ autoCheckUpdates: over.auto ?? true, updateChannel: over.channel ?? 'stable' }),
      fetch,
      now: () => 1000,
    });

  it('reports an available update, and the brew command for Homebrew installs', async () => {
    const s = service(fakeFetch([rel('v0.1.4')]), { cask: 'kumi' });
    expect(s.get()).toMatchObject({ state: 'idle', installKind: 'homebrew', command: 'brew upgrade --cask kumi' });
    expect(await s.check()).toMatchObject({ state: 'available', latest: { version: '0.1.4' }, checkedAt: 1000, dismissed: false });
  });

  it('follows the Homebrew cask, whatever the channel setting says', async () => {
    const releases = fakeFetch([rel('v0.2.0-rc.1', { prerelease: true }), rel('v0.1.4')]);
    for (const channel of ['stable', 'prerelease'] as const) {
      const stable = service(releases, { cask: 'kumi', channel });
      expect(await stable.check()).toMatchObject({ latest: { version: '0.1.4' }, fixedChannel: 'stable', command: 'brew upgrade --cask kumi' });
      const rc = service(releases, { cask: 'kumi@rc', channel });
      expect(await rc.check()).toMatchObject({ latest: { version: '0.2.0-rc.1' }, fixedChannel: 'prerelease', command: 'brew upgrade --cask kumi@rc' });
    }
    expect(service(releases).get().fixedChannel).toBeUndefined();
  });

  it('moves kumi@rc on to the stable release', async () => {
    const releases = fakeFetch([rel('v0.2.0'), rel('v0.2.0-rc.1', { prerelease: true })]);
    expect(await service(releases, { cask: 'kumi@rc', version: '0.2.0-rc.1' }).check()).toMatchObject({ state: 'available', latest: { version: '0.2.0' } });
  });

  it('says up to date when the newest release is this one, or older', async () => {
    expect((await service(fakeFetch([rel('v0.1.3')])).check()).state).toBe('up-to-date');
    expect((await service(fakeFetch([rel('v0.1.4')]), { version: '0.2.0-rc.1' }).check()).state).toBe('up-to-date');
    expect((await service(fakeFetch([]), {}).check()).state).toBe('up-to-date');
  });

  it("keeps a found update when a later check fails, but reports the failure", async () => {
    let fail = false;
    const fetch = (async () => (fail ? new Response('{}', { status: 502 }) : new Response(JSON.stringify([rel('v0.1.4')])))) as Fetch;
    const s = service(fetch);
    await s.check();
    fail = true;
    expect(await s.check()).toMatchObject({ state: 'available', latest: { version: '0.1.4' }, error: 'GitHub answered 502' });
    expect((await service(fetch).check()).state).toBe('error');
  });

  it('shares one request between overlapping checks', async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    const s = service(fakeFetch([rel('v0.1.4')], { status: 200 }, calls));
    await Promise.all([s.check(), s.check()]);
    expect(calls).toHaveLength(1);
  });

  it('hides the banner for a dismissed version only', async () => {
    let tag = 'v0.1.4';
    const s = service((async () => new Response(JSON.stringify([rel(tag)]))) as Fetch);
    await s.check();
    expect(s.dismiss('0.1.4').dismissed).toBe(true);
    tag = 'v0.1.5';
    expect((await s.check()).dismissed).toBe(false);
  });

  it('checks at startup and on a timer, whatever the setting, and never in dev builds', async () => {
    vi.useFakeTimers();
    const calls: { url: string; headers: Record<string, string> }[] = [];
    const on = service(fakeFetch([rel('v0.1.4')], { status: 200 }, calls));
    const off = service(fakeFetch([rel('v0.1.4')], { status: 200 }, calls), { auto: false });
    const dev = service(fakeFetch([rel('v0.1.4')], { status: 200 }, calls), { kind: 'dev' });
    for (const s of [on, off, dev]) s.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS);
    expect(calls).toHaveLength(4);
    for (const s of [on, off, dev]) s.stop();
    await vi.advanceTimersByTimeAsync(CHECK_INTERVAL_MS);
    expect(calls).toHaveLength(4);
  });

  it('stays silent about ordinary releases when automatic checks are off, unless asked', async () => {
    const s = service(fakeFetch([rel('v0.1.4')]), { auto: false });
    const quiet = await s.check(true);
    expect(quiet.state).toBe('idle');
    expect(quiet.latest).toBeUndefined();
    expect(await s.check()).toMatchObject({ state: 'available', latest: { version: '0.1.4' } });
    // A failed quiet check doesn't show either.
    const offline = service((async () => new Response('{}', { status: 502 })) as Fetch, { auto: false });
    const failed = await offline.check(true);
    expect(failed.state).toBe('idle');
    expect(failed.error).toBeUndefined();
  });

  it('acts on marked releases even when automatic checks are off', async () => {
    const s = service(fakeFetch([rel('v0.1.5', { body: '<!-- kumi:required 0.1.4 Fixes a token leak -->' })]), { auto: false });
    expect(await s.check(true)).toMatchObject({
      state: 'available',
      latest: { version: '0.1.5' },
      urgency: { level: 'required', version: '0.1.4', reason: 'Fixes a token leak' },
    });
  });

  it('forces an update past a required release that is no longer listed, from what a newer one carries', async () => {
    // On 1.0.0; 2.0.0 was required and has dropped off the list; 3.0.0 is an ordinary release that carries it.
    const s = service(fakeFetch([rel('v3.0.0', { body: '<!-- kumi:required 2.0.0 Fixes a token leak -->\n\nNotes' })]), { version: '1.0.0' });
    expect(await s.check()).toMatchObject({
      state: 'available',
      latest: { version: '3.0.0' },
      urgency: { level: 'required', version: '2.0.0', reason: 'Fixes a token leak', url: rel('v3.0.0').html_url },
    });
    // Past 2.0.0, the same notes ask for nothing.
    const later = service(fakeFetch([rel('v3.0.0', { body: '<!-- kumi:required 2.0.0 Fixes a token leak -->' })]), { version: '2.5.0' });
    expect((await later.check()).urgency).toBeUndefined();
  });

  it("can't dismiss an important update", async () => {
    const s = service(fakeFetch([rel('v0.1.4', { body: '<!-- kumi:important 0.1.4 -->' })]));
    await s.check();
    expect(s.dismiss('0.1.4')).toMatchObject({ dismissed: false, urgency: { level: 'important' } });
  });

  it('remembers markers, so they apply from startup and after the release drops off the list', async () => {
    let saved: UpdateMarker[] = [];
    const store: MarkerStore = { load: async () => saved, save: async (m) => void (saved = m) };
    const make = (fetch: Fetch, version = '0.1.3') =>
      new UpdateService({ currentVersion: version, installKind: 'mac', platform: 'mac', markers: store, settings: async () => ({ autoCheckUpdates: true, updateChannel: 'stable' }), fetch });

    await make(fakeFetch([rel('v0.1.4', { body: '<!-- kumi:required 0.1.4 -->' })])).check();
    expect(saved).toMatchObject([{ level: 'required', version: '0.1.4' }]);

    const next = make(fakeFetch([]));
    await next.load();
    expect(next.get().urgency).toMatchObject({ level: 'required', version: '0.1.4' });
    // The release is gone from the feed; the requirement isn't.
    await next.check();
    expect(next.get().urgency?.level).toBe('required');

    // Once on the marked version, it no longer applies.
    const updated = make(fakeFetch([]), '0.1.4');
    await updated.load();
    expect(updated.get().urgency).toBeUndefined();
  });

  it('ignores markers when told to (dev builds)', async () => {
    const s = new UpdateService({
      currentVersion: '0.1.3',
      installKind: 'dev',
      platform: 'mac',
      ignoreMarkers: true,
      settings: async () => ({ autoCheckUpdates: true, updateChannel: 'stable' }),
      fetch: fakeFetch([rel('v0.1.4', { body: '<!-- kumi:required 0.1.4 -->' })]),
    });
    expect((await s.check()).urgency).toBeUndefined();
  });
});

describe('release feed', () => {
  it('is GitHub unless KUMI_UPDATE_FEED says otherwise', () => {
    expect(releaseFeed({})).toEqual({ releasesUrl: RELEASES_URL, downloadBase: DOWNLOAD_BASE, custom: false });
    expect(releaseFeed({ KUMI_UPDATE_FEED: 'http://127.0.0.1:8080/' })).toEqual({
      releasesUrl: 'http://127.0.0.1:8080/releases',
      downloadBase: 'http://127.0.0.1:8080/download',
      custom: true,
    });
    expect(releaseFeed({ KUMI_UPDATE_FEED: 'file:///tmp' }).custom).toBe(false);
  });

  it('only builds URLs for plain file names', () => {
    const feed = releaseFeed({});
    expect(releaseFileUrl(feed, '0.2.0', 'Kumi-0.2.0-arm64.zip')).toBe(`${DOWNLOAD_BASE}/v0.2.0/Kumi-0.2.0-arm64.zip`);
    expect(() => releaseFileUrl(feed, '0.2.0', '../evil.zip')).toThrow(/Unexpected file name/);
    expect(() => releaseFileUrl(feed, '0.2.0', 'https://evil.example/x.zip')).toThrow(/Unexpected file name/);
  });
});

describe('macOS updater', () => {
  const yml = `version: 0.2.0
files:
  - url: Kumi-0.2.0-x64.zip
    sha512: aaa
    size: 10
  - url: Kumi-0.2.0-arm64.zip
    sha512: bbb
    size: 20
  - url: Kumi-0.2.0-arm64.dmg
    sha512: ccc
    size: 30
path: Kumi-0.2.0-x64.zip
sha512: aaa
releaseDate: '2026-11-12T14:20:09.149Z'
`;

  it('finds the bundle of the running executable', () => {
    expect(bundlePath('/Applications/Kumi.app/Contents/MacOS/Kumi')).toBe('/Applications/Kumi.app');
  });

  it('picks the zip for this CPU', () => {
    expect(pickZip(yml, '0.2.0', 'arm64')).toEqual({ url: 'Kumi-0.2.0-arm64.zip', sha512: 'bbb', size: 20 });
    expect(pickZip(yml, '0.2.0', 'x64').url).toBe('Kumi-0.2.0-x64.zip');
    expect(() => pickZip(yml, '0.2.0', 'ppc')).toThrow(/no download for ppc/);
    expect(() => pickZip(yml, '0.3.0', 'arm64')).toThrow(/is for 0.2.0, not 0.3.0/);
  });

  describe('downloadVerified', () => {
    const body = Buffer.from('the new kumi app, zipped');
    const file = { url: 'Kumi.zip', size: body.length, sha512: createHash('sha512').update(body).digest('base64') };
    const serve = (bytes: Buffer, status = 200) => (async () => new Response(new Uint8Array(bytes), { status })) as Fetch;
    let dir: string;
    const dest = () => join(dir, 'Kumi.zip');

    afterEach(() => fs.rm(dir, { recursive: true, force: true }));
    const setup = async () => (dir = await fs.mkdtemp(join(tmpdir(), 'kumi-dl-')));

    it('saves a file that matches, reporting progress', async () => {
      await setup();
      const progress: number[] = [];
      await downloadVerified(serve(body), 'https://x/Kumi.zip', file, dest(), (p) => progress.push(p));
      expect(await fs.readFile(dest())).toEqual(body);
      expect(progress.at(-1)).toBe(1);
    });

    it('rejects a wrong checksum, size or status', async () => {
      await setup();
      const tampered = Buffer.from(body);
      tampered[0] = 0;
      await expect(downloadVerified(serve(tampered), 'u', file, dest(), () => {})).rejects.toThrow(/checksum/);
      await expect(downloadVerified(serve(body.subarray(1)), 'u', file, dest(), () => {})).rejects.toThrow(/bytes, but the release says/);
      await expect(downloadVerified(serve(Buffer.concat([body, body])), 'u', file, dest(), () => {})).rejects.toThrow(/larger than the release says/);
      await expect(downloadVerified(serve(body, 404), 'u', file, dest(), () => {})).rejects.toThrow(/answered 404/);
    });
  });

  // Write permission works differently on Windows, and this only runs on macOS.
  describe.skipIf(process.platform === 'win32')('blocker', () => {
    const installer = (appPath: string) =>
      new MacInstaller({ appPath, arch: 'arm64', feed: releaseFeed({}), quit: () => {}, onQuit: () => {} });
    let dir: string;
    afterEach(async () => {
      await fs.chmod(dir, 0o755).catch(() => {});
      await fs.rm(dir, { recursive: true, force: true });
    });

    it('allows an app in a folder Kumi can write to', async () => {
      dir = await fs.mkdtemp(join(tmpdir(), 'kumi-apps-'));
      await fs.mkdir(join(dir, 'Kumi.app'));
      expect(await installer(join(dir, 'Kumi.app')).blocker()).toBeNull();
      expect(await installer(join(dir, 'Kumi.app')).needsPassword()).toBe(false);
    });

    it.skipIf(process.getuid?.() === 0)('needs a password where this account has no permission', async () => {
      dir = await fs.mkdtemp(join(tmpdir(), 'kumi-apps-'));
      await fs.mkdir(join(dir, 'Kumi.app'));
      await fs.chmod(dir, 0o555);
      expect(await installer(join(dir, 'Kumi.app')).blocker()).toBeNull();
      expect(await installer(join(dir, 'Kumi.app')).needsPassword()).toBe(true);
    });

    it('explains why it cannot update in place', async () => {
      dir = await fs.mkdtemp(join(tmpdir(), 'kumi-apps-'));
      expect(await installer('/private/var/folders/x/AppTranslocation/ABC/d/Kumi.app').blocker()).toMatch(/temporary copy/);
      expect(await installer('/usr/local/bin/kumi').blocker()).toMatch(/app bundle/);
      expect(await installer('/Volumes/Kumi 0.1.5/Kumi.app').blocker()).toMatch(/disk image/);
      expect(await installer(join(dir, 'Missing.app')).blocker()).toMatch(/can't write to/);
    });
  });

  describe('administrator prompt', () => {
    it('quotes every argument and drops the environment', () => {
      expect(adminCommand('echo "$1"', ["/Apps/It's $(me)/Kumi.app"])).toBe(
        `'/usr/bin/env' '-i' 'PATH=/usr/bin:/bin:/usr/sbin:/sbin' '/bin/sh' '-c' 'echo "$1"' 'kumi-update' '/Apps/It'\\''s $(me)/Kumi.app'`,
      );
    });

    it('tells a cancelled prompt from a failure', () => {
      expect(adminError('35:120: execution error: O utilizador cancelou. (-128)\n')).toBeInstanceOf(InstallCancelled);
      const failed = adminError("35:120: execution error: Couldn't unpack the update (1)\n");
      expect(failed).not.toBeInstanceOf(InstallCancelled);
      expect(failed.message).toBe("Couldn't unpack the update");
      expect(adminError('').message).toMatch(/didn't run/);
    });
  });

  // The real script and downloads, minus root: the test gives the "administrator" write access instead.
  describe.skipIf(process.platform !== 'darwin' || process.getuid?.() === 0)('installing with a password', () => {
    let dir: string;
    const apps = () => join(dir, 'Applications');
    const dest = () => join(apps(), 'Kumi.app');
    const work = () => join(dir, 'work');
    const versionOf = async (app: string) => (await exec('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', join(app, 'Contents/Info.plist')])).stdout.trim();

    async function makeApp(path: string, version: string) {
      await fs.mkdir(join(path, 'Contents/MacOS'), { recursive: true });
      await fs.copyFile('/usr/bin/true', join(path, 'Contents/MacOS/Kumi'));
      await fs.writeFile(
        join(path, 'Contents/Info.plist'),
        `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleExecutable</key><string>Kumi</string><key>CFBundleIdentifier</key><string>test.kumi</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>`,
      );
      await exec('/usr/bin/codesign', ['--force', '--sign', '-', path]);
    }

    const asAdmin: RunAsAdmin = async (script, args) => {
      await fs.chmod(apps(), 0o755);
      try {
        await exec('/bin/sh', ['-c', adminCommand(script, args)]);
      } catch (e) {
        throw adminError((e as { stderr: string }).stderr);
      } finally {
        await fs.chmod(apps(), 0o555);
      }
    };

    async function setup(runAsAdmin: RunAsAdmin = asAdmin) {
      dir = await fs.mkdtemp(join(tmpdir(), 'kumi-admin-'));
      await fs.mkdir(work());
      await makeApp(dest(), '0.1.0');
      await fs.chmod(apps(), 0o555);
      await makeApp(join(dir, 'new/Kumi.app'), '0.2.0');
      const zip = join(dir, 'Kumi-0.2.0-arm64.zip');
      await exec('/usr/bin/ditto', ['-c', '-k', '--keepParent', join(dir, 'new/Kumi.app'), zip]);
      const bytes = await fs.readFile(zip);
      const yml = `version: 0.2.0\nfiles:\n  - url: Kumi-0.2.0-arm64.zip\n    sha512: ${createHash('sha512').update(bytes).digest('base64')}\n    size: ${bytes.length}\n`;
      const requests: string[] = [];
      const fetch = (async (url: string | URL) => {
        requests.push(String(url).split('/').at(-1)!);
        return new Response(String(url).endsWith('.yml') ? yml : new Uint8Array(bytes));
      }) as Fetch;
      const quit = vi.fn();
      const onQuit: (() => void)[] = [];
      const make = () => new MacInstaller({ appPath: dest(), arch: 'arm64', feed: releaseFeed({}), quit, onQuit: (cb) => onQuit.push(cb), fetch, workDir: work(), runAsAdmin });
      return { make, requests, quit, onQuit };
    }
    const release: ReleaseInfo = { version: '0.2.0', url: 'https://x', prerelease: false };
    const kept = () => join(work(), 'kumi-update/Kumi-0.2.0-arm64.zip');

    afterEach(async () => {
      await fs.chmod(apps(), 0o755).catch(() => {});
      await fs.rm(dir, { recursive: true, force: true });
    });

    it('swaps the app and leaves nothing behind', async () => {
      const { make } = await setup();
      const inst = make();
      await inst.download(release, () => {});
      expect(await versionOf(dest())).toBe('0.1.0');
      await inst.prepareRestart();
      expect(await versionOf(dest())).toBe('0.2.0');
      await exec('/usr/bin/codesign', ['--verify', '--deep', '--strict', dest()]);
      expect(await fs.readdir(apps())).toEqual(['Kumi.app']);
      expect(await fs.readdir(work())).toEqual([]);
    });

    it('keeps the current app when the prompt is cancelled, and can ask again', async () => {
      let cancel = true;
      const { make, quit, onQuit } = await setup(async (...a) => {
        if (cancel) throw new InstallCancelled();
        await asAdmin(...a);
      });
      const inst = make();
      await inst.download(release, () => {});
      await expect(inst.prepareRestart()).rejects.toBeInstanceOf(InstallCancelled);
      // Neither quitting nor a stray restart installs it.
      onQuit.forEach((cb) => cb());
      inst.restart();
      expect(quit).not.toHaveBeenCalled();
      expect(await versionOf(dest())).toBe('0.1.0');
      cancel = false;
      await inst.prepareRestart();
      expect(await versionOf(dest())).toBe('0.2.0');
    });

    it('refuses a download that changed after it was checked', async () => {
      const { make } = await setup();
      const inst = make();
      await inst.download(release, () => {});
      await fs.appendFile(kept(), 'x');
      await expect(inst.prepareRestart()).rejects.toThrow(/was changed after Kumi checked it/);
      expect(await versionOf(dest())).toBe('0.1.0');
      expect(await fs.readdir(apps())).toEqual(['Kumi.app']);
    });

    it('puts the current app back when the new one cannot take its place', async () => {
      // The second move is the one that brings in the new app.
      const { make } = await setup((script, args, prompt) => {
        const broken = script.replace('if ! /bin/mv "$1" "$dest"', 'if ! /usr/bin/false');
        expect(broken).not.toBe(ADMIN_SCRIPT);
        return asAdmin(broken, args, prompt);
      });
      const inst = make();
      await inst.download(release, () => {});
      await expect(inst.prepareRestart()).rejects.toThrow(/Couldn't move the new app into place/);
      expect(await versionOf(dest())).toBe('0.1.0');
      expect(await fs.readdir(apps())).toEqual(['Kumi.app']);
    });

    it('downloads once, unless the kept copy is damaged', async () => {
      const { make, requests } = await setup();
      const zips = () => requests.filter((r) => r.endsWith('.zip')).length;
      await make().download(release, () => {});
      await make().download(release, () => {});
      expect(zips()).toBe(1);
      await fs.appendFile(kept(), 'x');
      await make().download(release, () => {});
      expect(zips()).toBe(2);
    });
  });
});

describe('Windows and AppImage updater', () => {
  /** The real electron-updater, running as `current`, with every request answered by a latest.yml for `offered`. */
  const setup = (current: string, offered: string, env: NodeJS.ProcessEnv = {}) => {
    const app = {
      version: current,
      name: 'Kumi',
      isPackaged: true,
      appUpdateConfigPath: join(tmpdir(), 'kumi-no-app-update.yml'),
      userDataPath: join(tmpdir(), 'kumi-no-user-data'),
      baseCachePath: tmpdir(),
      whenReady: async () => {},
      relaunch: () => {},
      quit: () => {},
      onQuit: () => {},
    };
    const updater = new NsisUpdater(null, app);
    const requests: string[] = [];
    const file = `Kumi-Setup-${offered}.exe`;
    Object.assign(updater, {
      _testOnlyOptions: { platform: 'win32' },
      stagingUserIdPromise: { value: Promise.resolve('test') },
      httpExecutor: {
        request: async (o: { protocol: string; hostname: string; port?: string; path: string }) => {
          requests.push(`${o.protocol}//${o.hostname}${o.port ? `:${o.port}` : ''}${o.path.replace(/\?.*/, '')}`);
          return `version: ${offered}\nfiles:\n  - url: ${file}\n    sha512: abc\n    size: 1\npath: ${file}\nsha512: abc\n`;
        },
      },
    });
    const downloadUpdate = vi.spyOn(updater, 'downloadUpdate').mockResolvedValue([]);
    const setFeedURL = vi.spyOn(updater, 'setFeedURL');
    return { installer: new ElectronInstaller('windows', releaseFeed(env), updater), requests, downloadUpdate, setFeedURL };
  };
  const info = (version: string): ReleaseInfo => ({ version, url: 'https://example.com', prerelease: version.includes('-') });

  it.each([
    ['a release candidate to the stable release', '0.14.0-rc.0', '0.14.0'],
    ['a release candidate to the next one', '0.14.0-rc.0', '0.14.0-rc.1'],
    ['a stable release to a release candidate', '0.13.0', '0.14.0-rc.0'],
    ['a stable release to the next one', '0.13.0', '0.14.0'],
  ])('updates from %s', async (_name, current, next) => {
    const { installer, requests, downloadUpdate } = setup(current, next);
    await installer.download(info(next), () => {});
    expect(requests).toEqual([`${DOWNLOAD_BASE}/v${next}/latest.yml`]);
    expect(downloadUpdate).toHaveBeenCalledTimes(1);
  });

  it('never asks GitHub for several ranges in one request', async () => {
    const { installer, setFeedURL } = setup('0.13.0', '0.14.0');
    await installer.download(info('0.14.0'), () => {});
    expect(setFeedURL).toHaveBeenCalledWith(expect.objectContaining({ useMultipleRangeRequest: false }));
  });

  it('reads from KUMI_UPDATE_FEED when set', async () => {
    const { installer, requests } = setup('0.13.0', '0.14.0', { KUMI_UPDATE_FEED: 'http://127.0.0.1:8080' });
    await installer.download(info('0.14.0'), () => {});
    expect(requests).toEqual(['http://127.0.0.1:8080/download/v0.14.0/latest.yml']);
  });

  it('refuses a release that is not newer', async () => {
    const { installer, downloadUpdate } = setup('0.14.0', '0.14.0-rc.0');
    await expect(installer.download(info('0.14.0-rc.0'), () => {})).rejects.toThrow(/has no download for this system/);
    expect(downloadUpdate).not.toHaveBeenCalled();
  });
});

describe('UpdateService with an installer', () => {
  class FakeInstaller implements Installer {
    downloads: string[] = [];
    restarts = 0;
    fail: string | null = null;
    reason: string | null = null;
    async blocker() {
      return this.reason;
    }
    async download(release: ReleaseInfo, onProgress: (f: number) => void) {
      this.downloads.push(release.version);
      onProgress(0.5);
      if (this.fail) throw new Error(this.fail);
    }
    password = false;
    async needsPassword() {
      return this.password;
    }
    prepare = async () => {};
    prepareRestart() {
      return this.prepare();
    }
    restart() {
      this.restarts++;
    }
  }

  const feedOf = (tags: () => string[]) => (async () => new Response(JSON.stringify(tags().map((t) => rel(t))))) as Fetch;
  const service = (installer: Installer, tags: () => string[]) =>
    new UpdateService({
      currentVersion: '0.1.5',
      installKind: 'mac',
      platform: 'mac',
      installer,
      settings: async () => ({ autoCheckUpdates: true, updateChannel: 'stable' }),
      fetch: feedOf(tags),
    });

  it('downloads a newer release, then restarts into it on request', async () => {
    const inst = new FakeInstaller();
    const s = service(inst, () => ['v0.2.0']);
    expect(s.get().inApp).toBe(true);
    expect((await s.check()).state).toMatch(/downloading|ready/);
    expect(await s.settled()).toMatchObject({ state: 'ready', latest: { version: '0.2.0' } });
    expect(inst.downloads).toEqual(['0.2.0']);

    // Later checks leave the ready update alone, and don't download it again.
    expect((await s.check()).state).toBe('ready');
    expect(inst.downloads).toEqual(['0.2.0']);

    await s.restart();
    await vi.waitFor(() => expect(inst.restarts).toBe(1));
  });

  it('stays open when the password prompt is cancelled or the install fails', async () => {
    const inst = new FakeInstaller();
    inst.password = true;
    const s = service(inst, () => ['v0.2.0']);
    await s.check();
    expect(await s.settled()).toMatchObject({ state: 'ready', inApp: true, needsPassword: true });

    inst.prepare = async () => Promise.reject(new InstallCancelled());
    expect(await s.restart()).toMatchObject({ state: 'ready', error: undefined });
    inst.prepare = async () => Promise.reject(new Error('disk full'));
    await expect(s.restart()).rejects.toThrow("Couldn't install the update: disk full");
    await new Promise((r) => setImmediate(r));
    expect(inst.restarts).toBe(0);
    expect(s.get().state).toBe('ready');
  });

  it('asks once, and leaves the download alone while the prompt is open', async () => {
    const inst = new FakeInstaller();
    let tags = ['v0.2.0'];
    const s = service(inst, () => tags);
    await s.check();
    await s.settled();
    let answer = () => {};
    const prompt = vi.fn(() => new Promise<void>((r) => (answer = r)));
    inst.prepare = prompt;
    const both = [s.restart(), s.restart()];
    tags = ['v0.2.1', 'v0.2.0'];
    expect(await s.check()).toMatchObject({ state: 'ready', latest: { version: '0.2.0' } });
    expect(inst.downloads).toEqual(['0.2.0']);
    answer();
    await Promise.all(both);
    expect(prompt).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(inst.restarts).toBe(1));
  });

  it('downloads again when an even newer release comes out', async () => {
    const inst = new FakeInstaller();
    let tags = ['v0.2.0'];
    const s = service(inst, () => tags);
    await s.check();
    await s.settled();
    tags = ['v0.2.1', 'v0.2.0'];
    await s.check();
    expect(await s.settled()).toMatchObject({ state: 'ready', latest: { version: '0.2.1' } });
    expect(inst.downloads).toEqual(['0.2.0', '0.2.1']);
  });

  it('falls back to a manual download when the download fails, and can retry', async () => {
    const inst = new FakeInstaller();
    inst.fail = 'checksum mismatch';
    const s = service(inst, () => ['v0.2.0']);
    await s.check();
    expect(await s.settled()).toMatchObject({ state: 'available', inApp: true, error: "Couldn't download the update: checksum mismatch" });
    await expect(s.restart()).rejects.toThrow(/No update is ready/);

    inst.fail = null;
    await s.download();
    expect(await s.settled()).toMatchObject({ state: 'ready', error: undefined });
  });

  it('becomes notify-only when this copy cannot replace itself', async () => {
    const inst = new FakeInstaller();
    inst.reason = 'Kumi is running from its disk image.';
    const s = service(inst, () => ['v0.2.0']);
    expect(await s.check()).toMatchObject({ state: 'available', inApp: false, manualReason: 'Kumi is running from its disk image.' });
    expect(inst.downloads).toEqual([]);
  });
});
