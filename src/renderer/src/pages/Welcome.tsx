// First-run screen: choose where Kumi looks for servers and skills before showing the app. Nothing here is required.

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, FileJson, Folder, FolderGit2, Globe, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { Settings } from '@shared/api';
import type { RegistryInfo } from '@shared/registry';
import type { SkillSource } from '@shared/skill';
import { AddSkillSource, isSuggested, SuggestedSources } from '../components/AddSkillSource';
import { AppIcon } from '../components/bits';
import { RegistryDialog } from '../components/RegistryDialog';
import { Badge, Button, Callout, Spinner } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useRefreshSkills, useRegistries, useSkillSources } from '../lib/hooks';

function RegistryRow({ registry: r, onEdit, onRemove, removing }: { registry: RegistryInfo; onEdit: () => void; onRemove: () => void; removing: boolean }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      {r.kind === 'api' ? <Globe className="size-4 shrink-0 text-muted" /> : <FileJson className="size-4 shrink-0 text-muted" />}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium">{r.name}</span>
          {r.kind === 'file' && <Badge>file</Badge>}
          {r.headers.length > 0 && (
            <Badge title={`Sends ${r.headers.map((h) => (h.secret ? `${h.name} (secret)` : h.name)).join(', ')}`}>
              {r.headers.some((h) => h.secret) && <Lock className="size-3" />} {r.headers.length === 1 ? '1 header' : `${r.headers.length} headers`}
            </Badge>
          )}
        </div>
        <div className="truncate font-mono text-[11px] text-muted" title={r.location}>
          {r.location}
        </div>
      </div>
      <Button size="sm" variant="ghost" aria-label={`Edit ${r.name}`} icon={<Pencil className="size-3.5" />} onClick={onEdit} />
      <Button size="sm" variant="ghost" aria-label={`Remove ${r.name}`} icon={<Trash2 className="size-3.5" />} loading={removing} onClick={onRemove} />
    </li>
  );
}

/** A source the user typed or picked. The suggested ones show it in their own row. */
function SourceRow({ source }: { source: SkillSource }) {
  const refresh = useRefreshSkills();
  const remove = useMutation({ mutationFn: api.skillSourcesRemove, onSuccess: refresh });
  const part = [source.ref, source.path].filter(Boolean).join(' · ');
  return (
    <li className="flex min-h-14 items-center gap-3 py-2">
      {source.kind === 'folder' ? <Folder className="size-4 shrink-0 text-muted" /> : <FolderGit2 className="size-4 shrink-0 text-muted" />}
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium" title={source.repo}>
          {source.repo}
        </div>
        {(part || remove.error) && <div className={remove.error ? 'text-xs text-danger' : 'truncate text-xs text-muted'}>{remove.error ? errorMessage(remove.error) : part}</div>}
      </div>
      <Button size="sm" variant="ghost" aria-label={`Remove ${source.repo}`} icon={<Trash2 className="size-3.5" />} loading={remove.isPending} onClick={() => remove.mutate(source.id)} />
    </li>
  );
}

function Card({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-line bg-panel p-5">
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-0.5 mb-2 text-sm text-muted">{description}</p>
      {children}
    </section>
  );
}

export function Welcome() {
  const queryClient = useQueryClient();
  const registries = useRegistries();
  const sources = useSkillSources();
  const [dialog, setDialog] = useState<{ registry?: RegistryInfo } | null>(null);

  const official = registries.data?.find((r) => r.builtIn);
  const added = registries.data?.filter((r) => !r.builtIn) ?? [];
  const ownSources = sources.data?.filter((s) => !isSuggested(s)) ?? [];
  const refresh = () => {
    for (const key of ['registries', 'catalog']) void queryClient.invalidateQueries({ queryKey: [key] });
  };

  const toggleOfficial = useMutation({
    mutationFn: (enabled: boolean) => api.registriesUpdate(official!.id, { enabled }),
    onSettled: refresh,
  });
  // Nothing has been installed yet, so removing needs no confirmation.
  const remove = useMutation({ mutationFn: api.registriesRemove, onSuccess: refresh });

  const finish = useMutation({
    mutationFn: async () => {
      // With no registries of its own, Kumi needs the official one.
      if (added.length === 0 && official && !official.enabled) await api.registriesUpdate(official.id, { enabled: true });
      return api.settingsSet({ setupDone: true });
    },
    onSuccess: (s: Settings) => {
      queryClient.setQueryData(['settings'], s);
      refresh();
    },
  });

  const error = registries.error ?? sources.error ?? toggleOfficial.error ?? remove.error ?? finish.error;

  return (
    <div className="flex h-full flex-col">
      <div className="drag h-10 shrink-0" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-2xl px-6 pb-6">
          <div className="flex flex-col items-center text-center">
            <AppIcon size={56} />
            <h1 className="mt-3 text-2xl font-semibold tracking-tight">Welcome to Kumi</h1>
            <p className="mt-1.5 text-muted">Choose where Kumi should look for MCP servers and skills to install into your apps.</p>
          </div>

          <div className="mt-6 space-y-4">
            <Card title="MCP servers" description="Tools and data your agents connect to, from public or company registries.">
              {registries.isLoading && <Spinner />}
              <ul className="divide-y divide-line">
                {official && (
                  <li className="flex items-center gap-3 py-2.5">
                    <Globe className="size-4 shrink-0 text-muted" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{official.name}</div>
                      <div className="truncate text-xs text-muted">Public servers from {new URL(official.location).host}</div>
                    </div>
                    <label className="flex items-center gap-1.5 text-xs text-muted" title={added.length === 0 ? 'Kumi needs at least one registry. Add your own to turn this one off.' : undefined}>
                      <input
                        type="checkbox"
                        className="size-4 accent-accent"
                        aria-label={`Search the ${official.name}`}
                        checked={official.enabled || added.length === 0}
                        disabled={added.length === 0 || toggleOfficial.isPending}
                        onChange={(e) => toggleOfficial.mutate(e.target.checked)}
                      />
                      On
                    </label>
                  </li>
                )}
                {added.map((r) => (
                  <RegistryRow
                    key={r.id}
                    registry={r}
                    onEdit={() => setDialog({ registry: r })}
                    onRemove={() => remove.mutate(r.id)}
                    removing={remove.isPending && remove.variables === r.id}
                  />
                ))}
              </ul>
              <div className="mt-2">
                <Button icon={<Plus className="size-4" />} onClick={() => setDialog({})}>
                  Add a registry
                </Button>
              </div>
            </Card>

            <Card title="Skills" description="Instructions that teach your agents a task. Kumi hasn't checked these sources.">
              <SuggestedSources />
              {ownSources.length > 0 && (
                <ul className="divide-y divide-line border-t border-line">
                  {ownSources.map((s) => (
                    <SourceRow key={s.id} source={s} />
                  ))}
                </ul>
              )}
              <div className="mt-2">
                <AddSkillSource />
              </div>
            </Card>
          </div>

          {error && (
            <div className="mt-4">
              <Callout tone="danger">{errorMessage(error)}</Callout>
            </div>
          )}
        </div>
      </div>

      {/* Outside the part that scrolls, so there's always a way on. */}
      <div className="shrink-0 border-t border-line">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-4 px-6 py-4">
          <p className="text-xs text-muted">All of this is optional. You can change it any time in Settings.</p>
          <Button variant="primary" loading={finish.isPending} disabled={registries.isLoading} onClick={() => finish.mutate()}>
            Start
            <ArrowRight className="size-4" />
          </Button>
        </div>
      </div>

      {dialog && (
        <RegistryDialog
          registry={dialog.registry}
          onClose={() => setDialog(null)}
          // Adding your own registry means you no longer rely on the official one, so it starts unticked.
          onAdded={() => {
            if (added.length === 0 && official?.enabled) toggleOfficial.mutate(false);
          }}
        />
      )}
    </div>
  );
}
