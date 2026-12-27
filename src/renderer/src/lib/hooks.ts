import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { RegistryInfo } from '@shared/registry';
import type { InstalledSkill, SkillReach, SkillUpdate } from '@shared/skill';
import type { ClientId, InstalledEntry, RuntimeStatus } from '@shared/types';
import { api } from './api';

const RUNTIMES_KEY = ['runtimes'];

/** npx, uvx & co. and where they were found. */
export function useRuntimes() {
  return useQuery({ queryKey: RUNTIMES_KEY, queryFn: () => api.runtimesCheck() });
}

/** Checks the runtimes again, re-reading PATH first if one is missing, so a fresh install shows up. */
export function useRecheckRuntimes() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.runtimesCheck({ refreshPath: true }),
    onSuccess: (runtimes: RuntimeStatus[]) => queryClient.setQueryData(RUNTIMES_KEY, runtimes),
  });
}

/**
 * While `enabled`, re-checks the runtimes each time the Kumi window regains focus: the user is likely coming back
 * from an installer. Window focus, not React Query's own focus handling, which only listens to `visibilitychange`
 * and so misses switching apps in Electron.
 */
export function useRecheckRuntimesOnFocus(enabled: boolean) {
  const { mutate } = useRecheckRuntimes();
  useEffect(() => {
    if (!enabled) return;
    const onFocus = () => mutate();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [enabled, mutate]);
}

export function useInstalled() {
  return useQuery({ queryKey: ['installed'], queryFn: api.installedList, staleTime: 5_000 });
}

/** Servers in the apps' configs, counting one that's in several apps once. */
export function useServerCount(): number {
  return new Set(useInstalled().data?.entries.map((e) => e.name)).size;
}

export function useSettings() {
  return useQuery({ queryKey: ['settings'], queryFn: api.settingsGet });
}

export function useRegistries() {
  return useQuery({ queryKey: ['registries'], queryFn: api.registriesList });
}

export function useSkillSources() {
  return useQuery({ queryKey: ['skill-sources'], queryFn: api.skillSourcesList });
}

/** The main process knows when to download again, and asking it is how a change in a local folder shows up. */
const SKILLS_FRESH_MS = 5_000;

/** Skills matching a search, in one source or all of them. Kumi downloads sources it hasn't checked for ten minutes. */
export function useSkillSearch(query: string, sourceId?: string) {
  return useQuery({ staleTime: SKILLS_FRESH_MS, queryKey: ['skills', 'search', query, sourceId ?? null], queryFn: () => api.skillsSearch(query, sourceId), placeholderData: keepPreviousData });
}

/** Loads sources and their skills again, after one was added, refreshed or removed. */
export function useRefreshSkills() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    for (const key of ['skill-sources', 'skills']) void queryClient.invalidateQueries({ queryKey: [key] });
  }, [queryClient]);
}

export function useInstalledSkills() {
  return useQuery({ queryKey: ['skills-installed'], queryFn: api.skillsInstalled, staleTime: 5_000 });
}

const SKILL_UPDATES_KEY = ['skill-updates'];

/** Whether installed skills have newer versions. Kumi asks a source again after ten minutes. */
export function useSkillUpdates() {
  const queryClient = useQueryClient();
  return useQuery({ queryKey: SKILL_UPDATES_KEY, queryFn: () => checkSkillUpdates(queryClient), staleTime: SKILLS_FRESH_MS });
}

async function checkSkillUpdates(queryClient: QueryClient, refresh?: boolean): Promise<SkillUpdate[]> {
  const updates = await api.skillsCheckUpdates(refresh);
  if (updates.some((u) => u.caughtUp)) void queryClient.invalidateQueries({ queryKey: ['skills-installed'] });
  return updates;
}

/** Asks every source right away. */
export function useCheckSkillUpdates() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: () => checkSkillUpdates(queryClient, true), onSuccess: (updates: SkillUpdate[]) => queryClient.setQueryData(SKILL_UPDATES_KEY, updates) });
}

/** Loads everything about installed skills again, after one was installed, changed or removed. */
export function refreshInstalledSkills(queryClient: QueryClient): void {
  // `installed` has the project folders, and a skill may be the first thing in its project.
  for (const queryKey of [['skills-installed'], SKILL_UPDATES_KEY, ['skill-backups'], ['installed']]) void queryClient.invalidateQueries({ queryKey });
}

/** Names of the apps on this computer that see a skill, with when they do if that's not always. */
export function useAppNames() {
  const clients = useQuery({ queryKey: ['clients'], queryFn: api.clientsList });
  const nameOf = (id: ClientId) => clients.data?.find((c) => c.id === id)?.displayName ?? id;
  /** For an app that only reads the file, with which part of it does if that's not all of it. */
  const readerName = (id: ClientId) => {
    const only = clients.data?.find((c) => c.id === id)?.alsoReadsOnly;
    return nameOf(id) + (only ? ` (${only})` : '');
  };
  const isDetected = (id: ClientId) => !!clients.data?.find((c) => c.id === id)?.detected;
  const names = (reach: SkillReach[]) => reach.map((r) => nameOf(r.clientId) + (r.only ? ` (${r.only})` : ''));
  const detectedOr = (ids: ClientId[], fallback: ClientId) => {
    const found = ids.filter(isDetected);
    return found.length ? found : [fallback];
  };
  /** The apps on this computer that Kumi writes a server's config file for, or the one it was installed for when none are. */
  const writersOf = (e: Pick<InstalledEntry, 'clientId' | 'sharedWith'>) => detectedOr([e.clientId, ...e.sharedWith], e.clientId);
  /** The same, with the apps that only read the file. */
  const appsOf = (e: Pick<InstalledEntry, 'clientId' | 'sharedWith' | 'readBy'>) => detectedOr([e.clientId, ...e.sharedWith, ...e.readBy], e.clientId);
  return { clients, nameOf, readerName, isDetected, names, appsOf, writersOf };
}

/** Where Kumi installed a skill. By repository, as a source that was removed and added again has another id. */
export function useInstalledCopies(repo: string, path: string): InstalledSkill[] {
  const { data } = useInstalledSkills();
  return data?.skills.filter((s) => s.record?.source.repo.toLowerCase() === repo.toLowerCase() && s.record.source.path === path) ?? [];
}

export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Looks up a registry's display info; undefined while loading or when it was removed. */
export function useRegistry(id: string): RegistryInfo | undefined {
  return useRegistries().data?.find((r) => r.id === id);
}

/** Entries Kumi installed from a given registry server. */
export function useInstalledByServer(registryId: string, registryName: string): InstalledEntry[] {
  const { data } = useInstalled();
  return data?.entries.filter((e) => e.record?.source?.registryName === registryName && e.record.source.registryId === registryId) ?? [];
}

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

/** Whether the app is showing its dark theme. Follows the Appearance setting and, on System, the OS. */
export function useDarkMode(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      darkQuery.addEventListener('change', onChange);
      return () => darkQuery.removeEventListener('change', onChange);
    },
    () => darkQuery.matches,
  );
}
