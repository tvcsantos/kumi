// Where Kumi's releases live, and finding the newest one for a channel.

import { z } from 'zod';
import type { ReleaseInfo, UpdateChannel } from '@shared/api';
import { networkReason, type Fetch } from '../catalog/http';
import { markersIn, type ReleasePlatform, type UpdateMarker } from './levels';
import { compareVersions, parseVersion } from './version';

export const RELEASES_URL = 'https://api.github.com/repos/tvcsantos/kumi/releases?per_page=20';
export const DOWNLOAD_BASE = 'https://github.com/tvcsantos/kumi/releases/download';

export interface ReleaseFeed {
  /** A GitHub-style JSON list of releases. */
  releasesUrl: string;
  /** Release files are at `<downloadBase>/v<version>/<file>`. */
  downloadBase: string;
  /** Not GitHub: set by `KUMI_UPDATE_FEED`. */
  custom: boolean;
}

/**
 * GitHub, unless `KUMI_UPDATE_FEED` points somewhere else for testing updates end to end.
 * That server answers `<feed>/releases` like GitHub's API and serves files at `<feed>/download/v<version>/<file>`.
 */
export function releaseFeed(env: NodeJS.ProcessEnv): ReleaseFeed {
  const custom = env.KUMI_UPDATE_FEED?.replace(/\/+$/, '');
  if (custom && /^https?:\/\//.test(custom)) return { releasesUrl: `${custom}/releases`, downloadBase: `${custom}/download`, custom: true };
  return { releasesUrl: RELEASES_URL, downloadBase: DOWNLOAD_BASE, custom: false };
}

/** The URL a release's files are under. */
export function releaseBaseUrl(feed: ReleaseFeed, version: string): string {
  return `${feed.downloadBase}/v${encodeURIComponent(version)}`;
}

/** The URL of one file in a release. */
export function releaseFileUrl(feed: ReleaseFeed, version: string, file: string): string {
  if (!/^[\w.-]+$/.test(file)) throw new Error(`Unexpected file name in the release: ${file}`);
  return `${releaseBaseUrl(feed, version)}/${file}`;
}

const TIMEOUT_MS = 20_000;

const release = z.object({
  tag_name: z.string(),
  html_url: z.url({ protocol: /^https?$/ }),
  name: z.string().nullish(),
  draft: z.boolean(),
  prerelease: z.boolean(),
  published_at: z.string().nullish(),
  body: z.string().nullish(),
});

export interface ReleaseCheck {
  /** The newest release on the channel, or null when there is none. */
  latest: ReleaseInfo | null;
  /** Important and required updates the releases on the channel list for this platform. */
  markers: UpdateMarker[];
}

/**
 * The newest release on the channel, and the marked ones.
 * `stable` skips pre-releases; drafts and tags that aren't versions are always skipped.
 */
export async function checkReleases(
  fetchImpl: Fetch,
  channel: UpdateChannel,
  platform: ReleasePlatform,
  userAgent: string,
  url = RELEASES_URL,
): Promise<ReleaseCheck> {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': userAgent, 'X-GitHub-Api-Version': '2022-11-28' },
    });
  } catch (e) {
    throw new Error(`Couldn't reach GitHub: ${networkReason(e)}`);
  }
  if (!res.ok) {
    if ((res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0') {
      throw new Error("GitHub's rate limit was reached. Try again in an hour.");
    }
    throw new Error(`GitHub answered ${res.status} ${res.statusText}`.trim());
  }

  const list = z.array(z.unknown()).parse(await res.json());
  let best: { info: ReleaseInfo; version: NonNullable<ReturnType<typeof parseVersion>> } | null = null;
  const seen: { info: ReleaseInfo; body?: string | null }[] = [];
  for (const item of list) {
    const r = release.safeParse(item);
    if (!r.success || r.data.draft || (r.data.prerelease && channel === 'stable')) continue;
    const version = parseVersion(r.data.tag_name);
    if (!version) continue;
    const info: ReleaseInfo = {
      version: r.data.tag_name.replace(/^v/, ''),
      url: r.data.html_url,
      name: r.data.name ?? undefined,
      publishedAt: r.data.published_at ?? undefined,
      prerelease: r.data.prerelease,
    };
    seen.push({ info, body: r.data.body });
    if (!best || compareVersions(version, best.version) > 0) best = { version, info };
  }
  // Each release carries every requirement still in force, so the newest alone would do; reading
  // them all also picks up a line added by hand to an older release.
  const urls = new Map(seen.map((s) => [s.info.version, s.info.url]));
  const markers = seen.flatMap((s) => markersIn(s.body, platform, (v) => urls.get(v) ?? s.info.url));
  return { latest: best?.info ?? null, markers };
}
