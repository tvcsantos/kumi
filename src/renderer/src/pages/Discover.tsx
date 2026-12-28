import { useInfiniteQuery, useQueries } from '@tanstack/react-query';
import { BookOpen, Library, Search, Server, Sparkles, TriangleAlert, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { FEATURED } from '@shared/featured';
import { registryOfPackage } from '@shared/package-registry';
import { privateNetworkFor, registryPrivateNetwork } from '@shared/private-network';
import { OFFICIAL_REGISTRY_ID, type CatalogItem, type RegistryInfo } from '@shared/registry';
import type { SkillSummary } from '@shared/skill';
import { ClientMarks, displayName, PrivateNetworkBadge, PrivateRegistryBadge, ServerIcon } from '../components/bits';
import { Badge, Button, Callout, Chips, cx, Empty, Input, PageHeader, Segmented, Spinner } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAppNames, useDebounced, useInstalledByServer, useRegistries, useSettings } from '../lib/hooks';
import { SkillList } from './SkillList';

/** Short name for chips and badges. */
const registryLabel = (r: RegistryInfo) => (r.builtIn ? 'Official' : r.name);

function ServerCard({ item, onOpen, category, registry }: { item: CatalogItem; onOpen: () => void; category?: string; registry?: string }) {
  const { server } = item;
  const installed = useInstalledByServer(item.registryId, server.name);
  const { appsOf } = useAppNames();
  const local = !!server.packages?.length;
  const hosted = !!server.remotes?.length;
  const settings = useSettings();
  const privateNetwork = privateNetworkFor(registryPrivateNetwork(server), server.remotes?.map((r) => r.url) ?? [], settings.data);
  const privateRegistry = server.packages?.map((p) => registryOfPackage(p).registry).find(Boolean);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex h-full flex-col gap-3 rounded-2xl border border-line bg-panel p-4 text-left transition hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-md"
    >
      <div className="flex items-start gap-3">
        <ServerIcon server={server} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold group-hover:text-spark">{displayName(server)}</div>
          <div className="truncate font-mono text-[11px] text-muted">{server.name}</div>
        </div>
      </div>
      <p className="line-clamp-2 flex-1 text-[13px] text-muted">{server.description ?? 'No description.'}</p>
      <div className="flex flex-wrap items-center gap-1">
        {category && <Badge tone="accent">{category}</Badge>}
        {registry && (
          <Badge title={`From ${registry}`}>
            <Library className="size-3" /> {registry}
          </Badge>
        )}
        {local && <Badge>local</Badge>}
        {hosted && <Badge>hosted</Badge>}
        <PrivateNetworkBadge network={privateNetwork} />
        <PrivateRegistryBadge registry={privateRegistry} />
        <Badge>v{server.version}</Badge>
        {installed.length > 0 && (
          <ClientMarks ids={[...new Set(installed.flatMap(appsOf))]} size={18} className="ml-auto" />
        )}
      </div>
    </button>
  );
}

export function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">{children}</div>;
}

function ServerList({ onOpen, sides }: { onOpen: (item: CatalogItem) => void; sides: React.ReactNode }) {
  const [query, setQuery] = useState('');
  const q = useDebounced(query, 300);
  const registries = useRegistries();
  const enabled = registries.data?.filter((r) => r.enabled) ?? [];
  const [filter, setFilter] = useState<string | undefined>();
  // Forget a filter whose registry was turned off or removed.
  const activeFilter = filter && enabled.some((r) => r.id === filter) ? filter : undefined;
  const officialOn = enabled.some((r) => r.id === OFFICIAL_REGISTRY_ID);
  const showFeatured = !q && officialOn && (!activeFilter || activeFilter === OFFICIAL_REGISTRY_ID);
  const nameOf = (id: string) => registries.data?.find((r) => r.id === id)?.name ?? 'a registry';
  // Badges only help when servers from several registries can show up together.
  const badgeFor = (id: string) => {
    if (enabled.length < 2) return undefined;
    const r = registries.data?.find((x) => x.id === id);
    return r && registryLabel(r);
  };

  // One query per featured server so cards appear as each arrives; the registry's tail latency is high.
  const featured = useQueries({
    queries: FEATURED.map((f) => ({
      queryKey: ['server', OFFICIAL_REGISTRY_ID, f.name],
      queryFn: () => api.catalogGet(OFFICIAL_REGISTRY_ID, f.name),
      staleTime: 10 * 60_000,
      enabled: showFeatured,
    })),
  });
  const featuredItems: CatalogItem[] = featured.flatMap((q) => (q.data ? [{ registryId: OFFICIAL_REGISTRY_ID, server: q.data }] : []));
  const featuredLoading = featured.some((q) => q.isLoading);
  const results = useInfiniteQuery({
    queryKey: ['catalog', activeFilter ?? 'all', q],
    queryFn: ({ pageParam }) => api.catalogSearch(q, pageParam, activeFilter),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor,
    enabled: enabled.length > 0,
  });
  const pages = results.data?.pages ?? [];
  const items = [...new Map(pages.flatMap((p) => p.items).map((i) => [`${i.registryId}\n${i.server.name}`, i])).values()];
  const failures = [...new Map(pages.flatMap((p) => p.failures ?? []).map((f) => [f.registryId, f])).values()];
  const tooShort = pages[0]?.tooShort ?? [];
  const tooShortNote = tooShort.map((t) => `${nameOf(t.registryId)} needs at least ${t.minLength} characters`).join(' · ');
  const categoryOf = (item: CatalogItem) => (item.registryId === OFFICIAL_REGISTRY_ID ? FEATURED.find((f) => f.name === item.server.name)?.category : undefined);
  const subtitle =
    enabled.length === 1 && officialOn
      ? 'MCP servers from the official MCP Registry. Pick one, fill in its settings, and install it into your apps.'
      : 'MCP servers from your registries. Pick one, fill in its settings, and install it into your apps.';

  if (registries.data && enabled.length === 0) {
    return (
      <div>
        <PageHeader title="Discover" actions={sides} />
        <Empty icon={<Library className="size-8" />} title="No registries are turned on">
          Turn on the official MCP Registry or add your own in Settings.
        </Empty>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Discover" subtitle={subtitle} actions={sides} />
      <div className={cx('relative', enabled.length > 1 ? 'mb-4' : 'mb-6')}>
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search servers — github, postgres, browser…" className="h-11 pl-9 text-[15px]" />
      </div>
      {enabled.length > 1 && (
        <Chips label="Registry" value={activeFilter} onChange={setFilter} options={[{ value: undefined, label: 'All' }, ...enabled.map((r) => ({ value: r.id, label: registryLabel(r) }))]} />
      )}

      {showFeatured && (
        <section className="mb-8">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="size-4 text-spark" /> Featured
          </h2>
          <Grid>
            {featuredItems.map((item) => (
              <ServerCard key={item.server.name} item={item} category={categoryOf(item)} registry={badgeFor(item.registryId)} onOpen={() => onOpen(item)} />
            ))}
          </Grid>
          {featuredLoading && (
            <div className="mt-3">
              <Spinner label={featuredItems.length ? 'Loading more…' : 'Loading…'} />
            </div>
          )}
        </section>
      )}

      <section>
        <h2 className="mb-3 text-sm font-semibold">
          {q ? `Results for “${q}”` : 'All servers'}
          {items.length > 0 && tooShort.length > 0 && <span className="ml-2 font-normal text-muted">{tooShortNote}</span>}
        </h2>
        {failures.length > 0 && !results.error && (
          <div className="mb-3">
            <Callout tone="warn" icon={<TriangleAlert className="size-4" />}>
              {failures.map((f) => (
                <div key={f.registryId}>
                  Couldn't search {nameOf(f.registryId)}: {f.error}
                </div>
              ))}
            </Callout>
          </div>
        )}
        {results.isLoading || registries.isLoading ? (
          <Spinner label={enabled.length > 1 ? 'Searching registries…' : 'Searching the registry…'} />
        ) : results.error ? (
          <Callout tone="danger" icon={<WifiOff className="size-4" />}>
            Couldn't reach {enabled.length > 1 && !activeFilter ? 'any registry' : 'the registry'}: {errorMessage(results.error)}
            <div className="mt-2">
              <Button size="sm" onClick={() => results.refetch()}>
                Try again
              </Button>
            </div>
          </Callout>
        ) : items.length === 0 && tooShort.length > 0 ? (
          <Empty icon={<Search className="size-8" />} title="Keep typing">
            {tooShortNote}.
          </Empty>
        ) : items.length === 0 ? (
          <Empty icon={<Search className="size-8" />} title="No servers found">
            Try a different search, or add a custom MCP server from the Installed page.
          </Empty>
        ) : (
          <>
            <Grid>
              {items.map((item) => (
                <ServerCard
                  key={`${item.registryId}\n${item.server.name}`}
                  item={item}
                  category={categoryOf(item)}
                  registry={badgeFor(item.registryId)}
                  onOpen={() => onOpen(item)}
                />
              ))}
            </Grid>
            {results.hasNextPage && (
              <div className="mt-6 flex justify-center">
                <Button loading={results.isFetchingNextPage} onClick={() => results.fetchNextPage()}>
                  Load more
                </Button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

export type DiscoverSide = 'servers' | 'skills';

/** Both sides stay mounted, so each keeps its search. */
export function Discover({
  side,
  onSide,
  onOpen,
  onOpenSkill,
  onOpenSettings,
}: {
  side: DiscoverSide;
  onSide: (side: DiscoverSide) => void;
  onOpen: (item: CatalogItem) => void;
  onOpenSkill: (skill: SkillSummary) => void;
  onOpenSettings: () => void;
}) {
  // Skills can mean downloading repositories, so not before they're asked for.
  const [skillsSeen, setSkillsSeen] = useState(side === 'skills');
  if (side === 'skills' && !skillsSeen) setSkillsSeen(true);
  const sides = (
    <Segmented
      label="What to look for"
      value={side}
      onChange={onSide}
      options={[
        { value: 'servers', label: 'MCP servers', icon: <Server className="size-4" /> },
        { value: 'skills', label: 'Skills', icon: <BookOpen className="size-4" /> },
      ]}
    />
  );
  return (
    <>
      <div hidden={side !== 'servers'}>
        <ServerList onOpen={onOpen} sides={sides} />
      </div>
      {skillsSeen && (
        <div hidden={side !== 'skills'}>
          <SkillList onOpen={onOpenSkill} onOpenSettings={onOpenSettings} sides={sides} />
        </div>
      )}
    </>
  );
}
