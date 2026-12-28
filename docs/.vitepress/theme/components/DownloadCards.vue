<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useData } from 'vitepress'

interface Asset {
  name: string
  browser_download_url: string
  size: number
}

interface AssetMatch {
  ext: string
  include?: string
  exclude?: string
}

interface PlatformConfig {
  os: string
  label: string
  iconSrc: string
  darkInvert?: boolean
  match: AssetMatch
  alt?: AssetMatch & { label: string }
}

interface PlatformDownload extends PlatformConfig {
  asset: Asset | null
  altAsset: Asset | null
}

const props = defineProps<{
  /** GitHub repository as "owner/name" */
  repo: string
  /** Release tag to read; omitted means the latest release, with a switch to the release candidate */
  tag?: string
  /** Platform cards + asset matching rules; omitted means mac/win/linux defaults */
  platforms?: PlatformConfig[]
}>()

const { isDark } = useData()

const DEVICON_CDN = 'https://cdn.jsdelivr.net/gh/devicons/devicon@v2.16.0/icons'

const defaultPlatforms: PlatformConfig[] = [
  {
    os: 'macos-arm',
    label: 'macOS (Apple Silicon)',
    iconSrc: `${DEVICON_CDN}/apple/apple-original.svg`,
    darkInvert: true,
    match: { ext: '.dmg', include: 'arm64' },
    alt: { ext: '.zip', include: 'arm64', label: '.zip' }
  },
  {
    os: 'macos-x64',
    label: 'macOS (Intel)',
    iconSrc: `${DEVICON_CDN}/apple/apple-original.svg`,
    darkInvert: true,
    match: { ext: '.dmg', exclude: 'arm64' },
    alt: { ext: '.zip', exclude: 'arm64', label: '.zip' }
  },
  {
    os: 'windows',
    label: 'Windows',
    iconSrc: `${DEVICON_CDN}/windows11/windows11-original.svg`,
    match: { ext: '.exe' }
  },
  {
    os: 'linux',
    label: 'Linux',
    iconSrc: `${DEVICON_CDN}/linux/linux-original.svg`,
    match: { ext: '.appimage' },
    alt: { ext: '.deb', label: '.deb' }
  }
]

type Channel = 'stable' | 'rc'

interface Release {
  tag_name: string
  html_url: string
  prerelease: boolean
  draft: boolean
  assets?: Asset[]
}

const api = `https://api.github.com/repos/${props.repo}/releases`

const allReleasesUrl = computed(() => `https://github.com/${props.repo}/releases`)

const channel = ref<Channel>('stable')
const stable = ref<Release | null>(null)
const candidate = ref<Release | null>(null)
const loading = ref(true)
const error = ref(false)

const release = computed(() => (channel.value === 'rc' ? candidate.value : stable.value))
const version = computed(() =>
  release.value ? extractVersion(release.value.tag_name ?? null, release.value.assets ?? []) : null
)
const releasePageUrl = computed(
  () =>
    release.value?.html_url ??
    `https://github.com/${props.repo}/releases/${props.tag ? `tag/${props.tag}` : 'latest'}`
)
const platforms = computed<PlatformDownload[]>(() => {
  const assets = release.value?.assets ?? []
  return (props.platforms ?? defaultPlatforms).map((p) => ({
    ...p,
    asset: matchAsset(assets, p.match),
    altAsset: p.alt ? matchAsset(assets, p.alt) : null
  }))
})

function formatSize(bytes: number): string {
  if (bytes === 0) return ''
  const units = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(1024))
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`
}

function matchAsset(assets: Asset[], { ext, include, exclude }: AssetMatch): Asset | null {
  return (
    assets.find((a) => {
      const name = a.name.toLowerCase()
      if (!name.endsWith(ext.toLowerCase())) return false
      if (include && !name.includes(include.toLowerCase())) return false
      if (exclude && name.includes(exclude.toLowerCase())) return false
      return true
    }) ?? null
  )
}

/**
 * Rolling tags like "desktop-latest" carry no version, so fall back to the
 * x.y.z embedded in an asset filename.
 */
function extractVersion(tagName: string | null, assets: Asset[]): string | null {
  const semver = /\d+\.\d+\.\d+/
  if (tagName && semver.test(tagName)) return tagName
  for (const asset of assets) {
    const m = asset.name.match(semver)
    if (m) return `v${m[0]}`
  }
  return tagName
}

/** Orders "v1.2.3" and "v1.2.3-rc.4" tags; a release comes after its candidates. */
function compareTags(a: string, b: string): number {
  const parts = (tag: string) => {
    const m = tag.match(/(\d+)\.(\d+)\.(\d+)(?:-rc\.(\d+))?/)
    return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? Infinity : +m[4]] : [0, 0, 0, 0]
  }
  const x = parts(a)
  const y = parts(b)
  const i = x.findIndex((n, j) => n !== y[j])
  return i < 0 ? 0 : x[i] - y[i]
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

onMounted(async () => {
  const latest = getJson<Release>(
    props.tag ? `${api}/tags/${encodeURIComponent(props.tag)}` : `${api}/latest`
  )
  const recent = props.tag
    ? Promise.resolve([])
    : getJson<Release[]>(`${api}?per_page=30`).catch((): Release[] => [])
  try {
    const [found, all] = await Promise.all([latest, recent])
    stable.value = found
    // Only a candidate newer than the stable release is worth offering.
    candidate.value =
      all
        .filter((r) => r.prerelease && !r.draft && compareTags(r.tag_name, found.tag_name) > 0)
        .sort((a, b) => compareTags(b.tag_name, a.tag_name))[0] ?? null
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <!-- Always in place, so nothing moves when the releases arrive -->
  <div v-if="!tag" class="dl-channels" role="group" aria-label="Release channel">
    <button
      type="button"
      class="dl-channel"
      :aria-pressed="channel === 'stable'"
      @click="channel = 'stable'"
    >
      Stable
    </button>
    <button
      type="button"
      class="dl-channel"
      :aria-pressed="channel === 'rc'"
      :disabled="!candidate"
      :title="!loading && !candidate ? 'No release candidate newer than the stable release' : undefined"
      @click="channel = 'rc'"
    >
      Release candidate
    </button>
  </div>

  <!-- Loading -->
  <div v-if="loading" class="dl-loading">Loading latest release...</div>

  <!-- Error / no release -->
  <div v-else-if="error" class="dl-fallback">
    <p>
      Could not fetch the latest release. Download directly from
      <a :href="releasePageUrl" target="_blank" rel="noopener"> GitHub Releases</a
      >.
    </p>
  </div>

  <!-- Cards -->
  <div v-else class="dl-grid">
    <div v-for="p in platforms" :key="p.os" class="dl-card">
      <div class="dl-icon">
        <img
          :src="p.iconSrc"
          :alt="p.label"
          :style="p.darkInvert && isDark ? { filter: 'invert(1)' } : undefined"
          width="36"
          height="36"
        />
      </div>
      <div class="dl-info">
        <span class="dl-label">{{ p.label }}</span>
        <span v-if="p.asset" class="dl-meta">{{ p.asset.name }} ({{ formatSize(p.asset.size) }})</span>
        <span v-else class="dl-meta dl-unavailable">Not available</span>
      </div>
      <div class="dl-actions">
        <a
          v-if="p.asset"
          :href="p.asset.browser_download_url"
          class="dl-btn dl-btn-primary"
          target="_blank"
          rel="noopener"
        >
          Download
        </a>
        <a
          v-if="p.altAsset"
          :href="p.altAsset.browser_download_url"
          class="dl-btn dl-btn-secondary"
          target="_blank"
          rel="noopener"
        >
          {{ p.alt?.label }}
        </a>
      </div>
    </div>
  </div>

  <p v-if="!loading && !error && version" class="dl-version">
    {{ channel === 'rc' ? 'Release candidate' : 'Latest' }}: <strong>{{ version }}</strong> &mdash;
    <a :href="allReleasesUrl" target="_blank" rel="noopener"> View all releases </a>
  </p>
</template>

<style scoped>
.dl-channels {
  display: flex;
  width: max-content;
  margin: 0 auto 16px;
  padding: 4px;
  gap: 4px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
}

.dl-channel {
  padding: 4px 16px;
  border-radius: 7px;
  font-size: 14px;
  font-weight: 600;
  color: var(--vp-c-text-2);
  transition: background-color 0.25s, color 0.25s;
}

.dl-channel[aria-pressed='true'] {
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
}

.dl-channel:disabled {
  opacity: 0.5;
  cursor: default;
}

.dl-loading {
  text-align: center;
  padding: 24px;
  color: var(--vp-c-text-2);
}

.dl-fallback {
  text-align: center;
  padding: 24px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
}

.dl-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
}

@media (max-width: 640px) {
  .dl-grid {
    grid-template-columns: 1fr;
  }
}

.dl-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 24px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  background: var(--vp-c-bg-soft);
  transition: border-color 0.25s, box-shadow 0.25s;
}

.dl-card:hover {
  border-color: var(--vp-c-brand-1);
  box-shadow: 0 2px 12px rgba(79, 191, 191, 0.12);
}

.dl-icon img {
  display: block;
}

.dl-info {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.dl-label {
  font-size: 16px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.dl-meta {
  font-size: 12px;
  color: var(--vp-c-text-3);
  text-align: center;
  word-break: break-all;
}

.dl-unavailable {
  font-style: italic;
}

.dl-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: center;
}

.dl-btn {
  display: inline-block;
  padding: 8px 20px;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
  transition: background-color 0.25s, color 0.25s, border-color 0.25s;
}

.dl-btn:hover {
  text-decoration: none;
}

.dl-btn-primary {
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
}

.dl-btn-primary:hover {
  background: var(--vp-button-brand-hover-bg);
  color: var(--vp-button-brand-hover-text);
}

.dl-btn-secondary {
  background: var(--vp-button-alt-bg);
  color: var(--vp-button-alt-text);
  border: 1px solid var(--vp-button-alt-border, transparent);
}

.dl-btn-secondary:hover {
  background: var(--vp-button-alt-hover-bg);
  color: var(--vp-button-alt-hover-text);
  border-color: var(--vp-button-alt-hover-border, transparent);
}

.dl-version {
  text-align: center;
  margin-top: 16px;
  font-size: 14px;
  color: var(--vp-c-text-2);
}
</style>
