// The steps that installing, updating, restoring and changing the apps of a skill have in common.

import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { useState } from 'react';
import {
  needsConfirmation,
  type PlannedSkillPlacement,
  type PlannedSkillRemoval,
  type SkillAppOption,
  type SkillApplyResult,
  type SkillAvailability,
  type SkillPlacement,
  type SkillPlan,
  type SkillReach,
  type SkillScope,
} from '@shared/skill';
import type { ClientId } from '@shared/types';
import { api } from '../lib/api';
import { useAppNames } from '../lib/hooks';
import { ClientMark } from './bits';
import { SkillChanges } from './SkillChanges';
import { Badge, Callout, cx, Segmented, Spinner } from './ui';

// ---------------------------------------------------------------------------------------------------------------------
// Which apps

/** The choice between all compatible apps and only some, starting with what an installed skill has. */
export function useAppChoice(kind: SkillScope['kind'], existing?: SkillAvailability) {
  const [choice, setChoice] = useState<SkillAvailability['kind']>();
  const [picked, setPicked] = useState<ClientId[]>();
  const targets = useQuery({ queryKey: ['skill-targets', kind], queryFn: () => api.skillTargets(kind), staleTime: 5_000 });
  const options = targets.data?.apps ?? [];
  const mode = choice ?? existing?.kind ?? 'all';
  const apps = (picked ?? (existing?.kind === 'only' ? existing.apps : [])).filter((id) => !options.find((o) => o.clientId === id)?.notAlone);
  const availability: SkillAvailability = mode === 'all' ? { kind: 'all' } : { kind: 'only', apps };
  return { targets, options, mode, apps, availability, setChoice, setPicked, ready: !!targets.data && (mode === 'all' || apps.length > 0) };
}

/** @param onChange Called after every change, as a plan made before no longer fits. */
export function AppChoice({ choice, onChange }: { choice: ReturnType<typeof useAppChoice>; onChange: () => void }) {
  const { targets, options, mode, apps } = choice;
  const { clients, nameOf, isDetected } = useAppNames();
  /** What the list says about an app. It's always there, so picking changes the words and never moves anything. */
  const appRow = (o: SkillAppOption): { checked: boolean; locked: boolean; note?: { text: string; title?: string; tone?: 'accent' } } => {
    const detected = isDetected(o.clientId);
    if (mode === 'all') {
      const seen = targets.data?.all.find((r) => r.clientId === o.clientId);
      return { checked: !!seen && detected, locked: true, note: detected && seen?.only ? { text: seen.only } : undefined };
    }
    if (o.notAlone) return { checked: false, locked: true, note: { text: "can't be picked alone", title: o.notAlone } };
    if (apps.includes(o.clientId)) return { checked: true, locked: false };
    // Seen through the folder of an app that is picked.
    const through = options.filter((x) => apps.includes(x.clientId)).flatMap((x) => x.also.filter((r) => r.clientId === o.clientId));
    if (!detected || !through.length) return { checked: false, locked: false };
    const only = through.every((r) => r.only) ? through[0]!.only : undefined;
    return { checked: false, locked: false, note: { text: `will see it too${only ? ` (${only})` : ''}`, title: 'It reads the folder of an app you picked', tone: 'accent' } };
  };

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">Which apps should have it?</h3>
      <Segmented
        label="Which apps"
        value={mode}
        onChange={(m) => {
          choice.setChoice(m);
          onChange();
        }}
        options={[
          { value: 'all', label: 'All compatible apps' },
          { value: 'only', label: 'Only these apps' },
        ]}
      />
      <p className="text-xs text-muted">
        {mode === 'all'
          ? 'Recommended. One shared copy, which most apps you install later will read too.'
          : "A copy in each app's own folder. Some apps read each other's folders, so others may see it too."}
      </p>
      {targets.isLoading || clients.isLoading ? (
        <Spinner label="Looking for installed apps…" />
      ) : (
        <ul className="grid grid-cols-2 gap-x-2 rounded-xl border border-line p-1.5" aria-label="Apps">
          {options.map((o) => {
            const { checked, locked, note } = appRow(o);
            return (
              <li key={o.clientId}>
                <label className={cx('flex h-10 items-center gap-3 rounded-lg px-2.5', !locked && 'cursor-pointer hover:bg-sunken')}>
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-accent"
                    checked={checked}
                    disabled={locked}
                    onChange={(e) => {
                      choice.setPicked(e.target.checked ? [...apps, o.clientId] : apps.filter((id) => id !== o.clientId));
                      onChange();
                    }}
                  />
                  <span className={cx('flex min-w-0 items-center gap-3', locked && !checked && 'opacity-60')}>
                    <ClientMark id={o.clientId} />
                    <span className="truncate text-sm font-medium">{nameOf(o.clientId)}</span>
                    {/* One badge, as two don't fit in a small window. */}
                    {note ? (
                      <Badge tone={note.tone} title={note.title}>
                        {note.text}
                      </Badge>
                    ) : (
                      !isDetected(o.clientId) && <Badge>not detected</Badge>
                    )}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Review

const STATUS: Record<PlannedSkillPlacement['status'], { label: string; tone?: 'ok' | 'warn' | 'danger' }> = {
  create: { label: 'new' },
  same: { label: 'already there', tone: 'ok' },
  replace: { label: 'replaces the installed version' },
  switch: { label: 'takes the place of the link' },
  edited: { label: 'edited since Kumi installed it', tone: 'warn' },
  foreign: { label: 'not installed by Kumi', tone: 'warn' },
  blocked: { label: "can't be used", tone: 'danger' },
};

/** Shared by the shared folder, an app's own, and a folder Kumi didn't install, which belongs to neither. */
function PlaceName({ why }: { why?: SkillPlacement['for'] }) {
  const { nameOf } = useAppNames();
  const name = why === 'shared' ? 'Shared folder' : why?.length ? why.map(nameOf).join(' and ') : 'Skills folder';
  return (
    <>
      {why && why !== 'shared' && why.map((id) => <ClientMark key={id} id={id} />)}
      <span className="font-medium">{name}</span>
    </>
  );
}

/** Whether the plan can go ahead: something in it can be done, and the user agreed to what needs it. */
export function planProblem(plan: SkillPlan, confirmed: string[]): 'nothing' | 'blocked' | 'unconfirmed' | null {
  if (plan.placements.some((p) => p.for === 'shared' && p.status === 'blocked') || plan.placements.every((p) => p.status === 'blocked')) return 'blocked';
  const ask = [...plan.placements.filter((p) => needsConfirmation(p.status)), ...plan.removals.filter((r) => r.confirm)];
  if (ask.some((p) => !confirmed.includes(p.path))) return 'unconfirmed';
  return plan.placements.every((p) => p.status === 'same') && !plan.removals.length ? 'nothing' : null;
}

function Agree({ path, confirmed, onConfirm, children }: { path: string; confirmed: string[]; onConfirm: (paths: string[]) => void; children: string }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" className="size-4 accent-accent" checked={confirmed.includes(path)} onChange={(e) => onConfirm(e.target.checked ? [...confirmed, path] : confirmed.filter((x) => x !== path))} />
      {children}
    </label>
  );
}

function Placement({ plan, place, answered, confirmed, onConfirm }: { plan: SkillPlan; place: PlannedSkillPlacement; answered: boolean; confirmed: string[]; onConfirm: (paths: string[]) => void }) {
  const { path, status, changes, current } = place;
  const shown = plan.placements.find((p) => p.changes?.length && p.current === current);
  return (
    <li className="space-y-2 rounded-xl border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <PlaceName why={place.for} />
        <Badge>{place.mode === 'link' ? 'link to the shared folder' : 'copy'}</Badge>
        <Badge tone={STATUS[status].tone}>{status === 'switch' && place.mode === 'link' ? 'takes the place of its copy' : STATUS[status].label}</Badge>
      </div>
      <div className="font-mono text-[11px] break-all text-muted">{path}</div>
      {place.error && (
        <Callout tone="danger" icon={<XCircle className="size-4" />}>
          {place.error}
        </Callout>
      )}
      {!!changes?.length && (shown === place ? <SkillChanges planId={plan.id} place={path} changes={changes} /> : <p className="text-xs text-muted">The same files change as above.</p>)}
      {needsConfirmation(status) && !answered && (
        <Agree path={path} confirmed={confirmed} onConfirm={onConfirm}>
          {status === 'edited' ? 'Replace it, and lose these edits (they stay in the backup)' : 'Replace it, although Kumi didn’t install it'}
        </Agree>
      )}
    </li>
  );
}

function Removal({ place, confirmed, onConfirm }: { place: PlannedSkillRemoval; confirmed: string[]; onConfirm: (paths: string[]) => void }) {
  return (
    <li className="space-y-2 rounded-xl border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <PlaceName why={place.for} />
        <Badge>{place.mode}</Badge>
        <Badge tone="warn">will be removed</Badge>
      </div>
      <div className="font-mono text-[11px] break-all text-muted">{place.path}</div>
      {place.confirm && (
        <Agree path={place.path} confirmed={confirmed} onConfirm={onConfirm}>
          {place.confirm === 'edited' ? 'Remove it, and lose its edits (they stay in the backup)' : 'Remove this link, which Kumi didn’t make, as it would lead nowhere'}
        </Agree>
      )}
    </li>
  );
}

/**
 * Everything a plan does: each folder with the lines that change, and the apps that see or lose the skill.
 * @param answered Places that need no box to tick, as the dialog asks about them in another way.
 */
export function PlanReview({ plan, answered = [], confirmed, onConfirm }: { plan: SkillPlan; answered?: string[]; confirmed: string[]; onConfirm: (paths: string[]) => void }) {
  const { isDetected, nameOf, names } = useAppNames();
  const now = plan.reach.filter((r) => isDetected(r.clientId));
  const later = plan.reach.filter((r) => !isDetected(r.clientId));
  const loses = plan.loses.filter((r) => isDetected(r.clientId));
  const chips = (reach: SkillReach[]) => (
    <div className="flex flex-wrap gap-2">
      {reach.map((r) => (
        <span key={r.clientId} className="flex items-center gap-2 rounded-lg border border-line px-2 py-1 text-xs">
          <ClientMark id={r.clientId} size={18} /> {nameOf(r.clientId)}
          {r.only && <span className="text-muted">{r.only}</span>}
        </span>
      ))}
    </div>
  );
  return (
    <>
      {plan.replaces && (
        <Callout tone="warn" icon={<AlertTriangle className="size-4" />}>
          This replaces another skill called {plan.name}, installed from {plan.replaces.repo}
          {plan.replaces.repo === plan.repo && ` (${plan.replaces.path || 'the whole repository'})`}.
        </Callout>
      )}
      <ul className="space-y-2">
        {plan.placements.map((p) => (
          <Placement key={p.path} plan={plan} place={p} answered={answered.includes(p.path)} confirmed={confirmed} onConfirm={onConfirm} />
        ))}
        {plan.removals.map((p) => (
          <Removal key={p.path} place={p} confirmed={confirmed} onConfirm={onConfirm} />
        ))}
      </ul>
      {plan.placements.some((p) => p.for === 'shared' && p.status === 'blocked') && (
        <p className="text-sm text-danger">Kumi can't install the skill for all apps without the shared folder. Fix the problem above, or pick only some apps.</p>
      )}
      <section>
        <h3 className="mb-2 text-sm font-semibold">Apps that will see it</h3>
        {now.length ? chips(now) : <p className="text-sm text-muted">None that Kumi found on this computer.</p>}
        {later.length > 0 && <p className="mt-2 text-xs text-muted">Not found on this computer, but would see it too: {names(later).join(', ')}.</p>}
      </section>
      {loses.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Apps that won't see it any more</h3>
          {chips(loses)}
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Results

/** @param done What happened to a place that worked, such as "installed". */
export function PlanResults({ name, results, done }: { name: string; results: SkillApplyResult[]; done: string }) {
  return (
    <div className="space-y-3">
      {results.map((r) => (
        <div key={r.path} className="flex items-start gap-3 rounded-xl border border-line p-3">
          {r.ok ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-ok" /> : <XCircle className="mt-0.5 size-5 shrink-0 text-danger" />}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 font-medium">
              <PlaceName why={r.for} /> {r.ok ? (r.removed ? 'removed' : done) : r.removed ? 'not removed' : 'failed'}
            </div>
            {r.error && <div className="text-sm break-words text-danger">{r.error}</div>}
            {r.note && <div className="text-sm break-words text-muted">{r.note}</div>}
            <div className="mt-1 font-mono text-[11px] break-all text-muted">{r.path}</div>
            {r.backupPath && <div className="mt-1 text-[11px] break-all text-muted">Backed up to {r.backupPath}. You can restore it in Settings.</div>}
          </div>
        </div>
      ))}
      {results.some((r) => r.ok) && (
        <Callout tone="accent" icon={<RotateCcw className="size-4" />}>
          Start a new session in your apps for this to take effect. If an open app still shows {name} as it was, restart the app.
        </Callout>
      )}
    </div>
  );
}
