import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, AppWindow, ArrowUpCircle, BookOpen, CheckCircle2, ChevronDown, ChevronRight, FolderOpen, RefreshCw, Trash2, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  fewApps,
  removalNeedsConfirmation,
  removalQuestion,
  revealHidden,
  whyNotRemovedAlone,
  type InstalledSkill,
  type InstalledSkillLocation,
  type SkillApplyResult,
  type SkillUpdate,
} from '@shared/skill';
import type { ClientId } from '@shared/types';
import { ClientMarks, scopeLabel } from '../components/bits';
import { ProjectFolders } from '../components/ProjectFolders';
import { SkillChangeDialog, type SkillChange } from '../components/SkillChangeDialog';
import { SkillMissingDialog } from '../components/SkillMissingDialog';
import { Badge, Button, Callout, cx, Empty, PageHeader, Spinner } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { refreshInstalledSkills, useAppNames, useCheckSkillUpdates, useInstalledSkills, useSkillUpdates } from '../lib/hooks';

const ORIGIN = { kumi: null, 'skills-cli': 'added by the skills CLI', manual: 'added manually' } as const;

const STATE: Record<InstalledSkillLocation['state'], { label: string; title: string } | null> = {
  ok: null,
  edited: { label: 'edited', title: 'Its files were changed since Kumi installed it' },
  missing: { label: 'missing', title: 'Something other than Kumi removed it' },
  replaced: { label: 'replaced', title: "Something Kumi didn't put there is in its place" },
};

interface Removal {
  skill: InstalledSkill;
  location?: InstalledSkillLocation;
}

function StateBadges({ locations }: { locations: InstalledSkillLocation[] }) {
  return [...new Set(locations.map((l) => l.state))].map((state) => {
    const s = STATE[state];
    return (
      s && (
        <Badge key={state} tone="warn" title={s.title}>
          {s.label}
        </Badge>
      )
    );
  });
}

function UpdateBadge({ update }: { update?: SkillUpdate }) {
  if (update?.status === 'gone') return <Badge title={update.message}>gone from its source</Badge>;
  if (update?.status !== 'available') return null;
  return update.skipped ? <Badge title="You kept your own version instead of the latest one">update skipped</Badge> : <Badge tone="accent">update available</Badge>;
}

/** A row's button. In a small window it's only an icon, as there's no room for the words. */
function Action({ icon, label, accent, ...rest }: { icon: ReactNode; label: string; accent?: boolean; loading?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <Button size="sm" variant="ghost" icon={icon} title={label} className={cx(accent && 'text-accent')} {...rest}>
      <span className="max-lg:sr-only">{label}</span>
    </Button>
  );
}

function SkillRow({ skill, update, removing, busy, onChange, onRemove, onError }: { skill: InstalledSkill; update?: SkillUpdate; removing: boolean; busy: boolean; onChange: (change: SkillChange) => void; onRemove: (location?: InstalledSkillLocation) => void; onError: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const { nameOf, isDetected, names } = useAppNames();
  const { record, locations } = skill;
  const reach = skill.reach.filter((r) => isDetected(r.clientId));
  const gone = locations.every((l) => l.state === 'missing');
  const seenBy = gone ? 'Its files are gone.' : reach.length ? `Seen by ${names(reach).join(', ')}.` : 'No app found on this computer sees it.';
  const someApps = (ids: ClientId[]) => fewApps(ids.map(nameOf));
  const label = !record
    ? someApps(reach.map((r) => r.clientId)) || 'No app found on this computer sees it'
    : record.availability.kind === 'all'
      ? 'All compatible apps'
      : `Only ${someApps(record.availability.apps)}`;
  const origin = ORIGIN[skill.origin];
  const present = locations.find((l) => l.state !== 'missing');
  const show = (l: InstalledSkillLocation) => api.skillReveal(skill.id, l.id).catch((e) => onError(errorMessage(e)));

  return (
    <li className="rounded-2xl border border-line bg-panel" aria-label={skill.name}>
      <div className="flex items-center gap-3 px-4 py-3">
        <button type="button" onClick={() => setOpen((o) => !o)} className="flex min-w-0 flex-1 items-center gap-3 text-left" aria-expanded={open}>
          {open ? <ChevronDown className="size-4 shrink-0 text-muted" /> : <ChevronRight className="size-4 shrink-0 text-muted" />}
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono font-semibold">{revealHidden(skill.name)}</span>
              {skill.scope.kind === 'project' && <Badge title={skill.scope.projectDir}>{scopeLabel(skill.scope)}</Badge>}
              {origin && <Badge>{origin}</Badge>}
              <StateBadges locations={locations} />
              <UpdateBadge update={update} />
            </span>
            <span className="block truncate text-xs text-muted">
              {label}
              {skill.from && ` · from ${skill.from}`}
            </span>
          </span>
        </button>
        <ClientMarks ids={reach.map((r) => r.clientId)} />
        <div className="flex shrink-0 gap-1">
          {record && update?.status === 'available' && (
            <Action icon={<ArrowUpCircle className="size-3.5" />} label="Update" disabled={busy} onClick={() => onChange({ kind: 'update', record })} accent={!update.skipped} />
          )}
          {record && <Action icon={<AppWindow className="size-3.5" />} label="Change apps" disabled={busy || gone} onClick={() => onChange({ kind: 'apps', record })} />}
          <Action icon={<FolderOpen className="size-3.5" />} label="Show files" disabled={!present} onClick={() => present && show(present)} />
          <Action icon={<Trash2 className="size-3.5" />} label="Remove" loading={removing} disabled={busy} onClick={() => onRemove()} />
        </div>
      </div>

      {open && (
        <div className="border-t border-line">
          <div className="space-y-2 px-4 py-3 text-sm">
            <p className="max-w-3xl">{revealHidden(skill.description ?? 'No description.')}</p>
            <p className="text-xs text-muted">
              {seenBy}
              {record && ` Version ${record.source.commit.slice(0, 7)}.`}
              {update?.message && ` ${update.message}`}
            </p>
          </div>
          {locations.map((l) => {
            const kept = locations.length > 1 ? whyNotRemovedAlone(skill, l) : null;
            return (
              <div key={l.id} className="flex items-center gap-3 px-4 py-2 text-sm odd:bg-sunken/40">
                <Badge>{l.mode}</Badge>
                <StateBadges locations={[l]} />
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted" title={l.path}>
                  {revealHidden(l.path)}
                </span>
                {locations.length > 1 && (
                  <>
                    <Button size="sm" variant="ghost" icon={<FolderOpen className="size-3.5" />} disabled={l.state === 'missing'} onClick={() => show(l)}>
                      Show files
                    </Button>
                    {record?.availability.kind !== 'all' && (
                      <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} disabled={busy || !!kept} title={kept ?? undefined} onClick={() => onRemove(l)}>
                        Remove
                      </Button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </li>
  );
}

/** What came of the last removal. Its row is usually gone by then, so this is above the list. */
function RemovalResult({ name, results }: { name: string; results: SkillApplyResult[] }) {
  const backups = results.flatMap((r) => r.backupPath ?? []);
  const failed = results.filter((r) => !r.ok);
  return (
    <>
      {failed.length === 0 ? `Removed "${name}".` : failed.length < results.length ? `Only part of "${name}" was removed.` : `"${name}" wasn't removed.`}
      {results.map((r) => (
        <div key={r.path} className="break-words">
          {r.error ? `${r.path}: ${r.error}` : r.note}
        </div>
      ))}
      {backups.map((path) => (
        <div key={path} className="text-xs break-all opacity-80">
          Backup: {path}
        </div>
      ))}
      {backups.length > 0 && <div className="text-xs opacity-80">You can restore it in Settings, under Skill folder backups.</div>}
    </>
  );
}

/** One line that's always there, so the list doesn't move when the answer comes. */
function UpdateSummary({ updates, checking }: { updates?: SkillUpdate[]; checking: boolean }) {
  if (!updates) return checking && 'Looking for new versions…';
  if (!updates.length) return null;
  const available = updates.filter((u) => u.status === 'available' && !u.skipped).length;
  const unknown = updates.filter((u) => u.status === 'unknown').length;
  if (available) return available === 1 ? '1 has an update.' : `${available} have updates.`;
  if (updates.every((u) => u.status === 'current')) return 'All are up to date.';
  return unknown ? `Kumi couldn't look for a new version of ${unknown === 1 ? 'one' : unknown}; open it to see why.` : 'No new updates.';
}

export function InstalledSkills({ sides }: { sides: ReactNode }) {
  const queryClient = useQueryClient();
  const installed = useInstalledSkills();
  const { clients, isDetected, nameOf } = useAppNames();
  const updates = useSkillUpdates();
  const check = useCheckSkillUpdates();
  const [change, setChange] = useState<SkillChange | null>(null);
  const [error, setError] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: ({ skill, location }: Removal) =>
      // The question the user just agreed to named whatever needs their OK.
      api.skillRemove({ id: skill.id, location: location?.id, confirmed: removalNeedsConfirmation(location ? [location] : skill.locations) }),
    onMutate: () => setError(null),
    onError: (e) => setError(errorMessage(e)),
    // Also after a failure, as part of it may be gone.
    onSettled: () => refreshInstalledSkills(queryClient),
  });
  const ask = (skill: InstalledSkill, location?: InstalledSkillLocation) => {
    const apps = skill.reach.filter((r) => isDetected(r.clientId)).map((r) => nameOf(r.clientId));
    if (window.confirm(removalQuestion(skill, apps, location))) remove.mutate({ skill, location });
  };
  const skills = installed.data?.skills ?? [];
  const missing = [...new Set(skills.flatMap((s) => s.unseenBy ?? []))].filter(isDetected);
  const [adding, setAdding] = useState(false);
  const refresh = () => {
    void installed.refetch();
    // An app may have been installed since.
    void clients.refetch();
    check.mutate();
  };
  const failed = remove.data?.some((r) => !r.ok);
  const dismiss = () => {
    setError(null);
    remove.reset();
  };

  return (
    <div>
      <PageHeader
        title="Installed"
        subtitle={
          <>
            Every skill in your apps' folders, including ones you added by hand. <UpdateSummary updates={updates.data} checking={updates.isFetching || check.isPending} />
          </>
        }
        actions={
          <>
            <Button icon={<RefreshCw className="size-4" />} loading={installed.isFetching || check.isPending} onClick={refresh} title="Look for changes and new versions">
              <span className="max-lg:sr-only">Refresh</span>
            </Button>
            {sides}
          </>
        }
      />

      {(error || remove.data) && (
        <div className="mb-3" role="status">
          <Callout tone={error || failed ? 'danger' : 'ok'} icon={error || failed ? <AlertTriangle className="size-4" /> : <CheckCircle2 className="size-4" />}>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1 break-words">{error ?? <RemovalResult name={remove.variables!.skill.name} results={remove.data!} />}</div>
              <button type="button" onClick={dismiss} aria-label="Dismiss">
                <X className="size-4" />
              </button>
            </div>
          </Callout>
        </div>
      )}
      {missing.length > 0 && (
        <div className="mb-3">
          <Callout tone="accent">
            <div className="flex items-center gap-3">
              <span className="min-w-0 flex-1">Some apps can't see all your skills.</span>
              <ClientMarks ids={missing} />
              <Button size="sm" disabled={remove.isPending} onClick={() => setAdding(true)}>
                Review
              </Button>
            </div>
          </Callout>
        </div>
      )}
      {installed.data?.errors.map((err) => (
        <div key={err.path} className="mb-3">
          <Callout tone="warn" icon={<AlertTriangle className="size-4" />}>
            Couldn't read <span className="font-mono">{err.path}</span>: {err.error}
          </Callout>
        </div>
      ))}

      {installed.isLoading || clients.isLoading ? (
        <Spinner label="Looking in your apps' folders…" />
      ) : installed.error ? (
        <Callout tone="danger" icon={<AlertTriangle className="size-4" />}>
          Couldn't list your skills: {errorMessage(installed.error)}
        </Callout>
      ) : skills.length === 0 ? (
        <Empty icon={<BookOpen className="size-8" />} title="No skills yet">
          Install one from Discover.
        </Empty>
      ) : (
        <ul className="space-y-2">
          {skills.map((s) => (
            <SkillRow
              key={s.id}
              skill={s}
              update={s.record && updates.data?.find((u) => u.id === s.id)}
              onChange={(c) => {
                dismiss();
                setChange(c);
              }}
              busy={remove.isPending}
              removing={remove.isPending && remove.variables.skill.id === s.id}
              onRemove={(location) => ask(s, location)}
              onError={(message) => {
                remove.reset();
                setError(message);
              }}
            />
          ))}
        </ul>
      )}

      {change && <SkillChangeDialog change={change} onClose={() => setChange(null)} />}
      {adding && <SkillMissingDialog onClose={() => setAdding(false)} />}
      <ProjectFolders>Kumi also looks in the skills folders of these projects, such as .agents/skills and .claude/skills.</ProjectFolders>
    </div>
  );
}
