import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, FolderOpen, RotateCcw, ShieldAlert, XCircle } from 'lucide-react';
import { useState } from 'react';
import {
  needsConfirmation,
  type PlannedSkillPlacement,
  type SkillAppOption,
  type SkillApplyResult,
  type SkillAvailability,
  type SkillDetail,
  type SkillPlacement,
  type SkillPlan,
  type SkillReach,
  type SkillScope,
} from '@shared/skill';
import type { ClientId } from '@shared/types';
import { api, errorMessage } from '../lib/api';
import { useAppNames, useInstalledCopies } from '../lib/hooks';
import { ClientMark, scopeLabel } from './bits';
import { SkillFiles, SkillFindings } from './SkillFiles';
import { Badge, Button, Callout, cx, Modal, Segmented, Spinner, Steps } from './ui';

type Step = 'review' | 'where' | 'confirm' | 'done';
const STEPS: { id: Step; label: string }[] = [
  { id: 'review', label: 'Review' },
  { id: 'where', label: 'Where' },
  { id: 'confirm', label: 'Confirm' },
  { id: 'done', label: 'Done' },
];

/** The app list can be longer than the window, so a message under it is brought to the reader. */
const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const STATUS: Record<PlannedSkillPlacement['status'], { label: string; tone?: 'ok' | 'warn' | 'danger' }> = {
  create: { label: 'new' },
  same: { label: 'already there', tone: 'ok' },
  replace: { label: 'replaces the installed version' },
  edited: { label: 'edited since Kumi installed it', tone: 'warn' },
  foreign: { label: 'not installed by Kumi', tone: 'warn' },
  blocked: { label: "can't be used", tone: 'danger' },
};

export function SkillWizard({ skill, onClose, onViewInstalled }: { skill: SkillDetail; onClose: () => void; onViewInstalled: () => void }) {
  const queryClient = useQueryClient();
  const { clients, nameOf, isDetected, names: nameList } = useAppNames();
  const [step, setStep] = useState<Step>('review');

  const [kind, setKind] = useState<SkillScope['kind']>('user');
  const [projectDir, setProjectDir] = useState<string>();
  const [choice, setChoice] = useState<SkillAvailability['kind']>();
  const [picked, setPicked] = useState<ClientId[]>();
  // An installed skill starts with the choice it has, as changing it means removing it first.
  const existing = useInstalledCopies(skill.repo, skill.path).find((s) => (kind === 'user' ? s.scope.kind === 'user' : s.scope.kind === 'project' && s.scope.projectDir === projectDir))?.record?.availability;
  const mode = choice ?? existing?.kind ?? 'all';
  const targets = useQuery({ queryKey: ['skill-targets', kind], queryFn: () => api.skillTargets(kind), staleTime: 5_000 });
  const options = targets.data?.apps ?? [];
  const apps = (picked ?? (existing?.kind === 'only' ? existing.apps : [])).filter((id) => !options.find((o) => o.clientId === id)?.notAlone);

  const [plan, setPlan] = useState<SkillPlan | null>(null);
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const [results, setResults] = useState<SkillApplyResult[] | null>(null);

  const names = (reach: SkillReach[]) => nameList(reach).join(', ');
  const placeName = (why: SkillPlacement['for']) => (why === 'shared' ? 'Shared folder' : why.map(nameOf).join(' and '));

  const planMutation = useMutation({
    mutationFn: () => {
      const availability: SkillAvailability = mode === 'all' ? { kind: 'all' } : { kind: 'only', apps };
      const scope: SkillScope = kind === 'user' ? { kind } : { kind, projectDir: projectDir! };
      return api.skillPlan({ sourceId: skill.sourceId, commit: skill.commit, path: skill.path, availability, scope });
    },
    onSuccess: (p) => {
      setPlan(p);
      setConfirmed([]);
      applyMutation.reset();
      setStep('confirm');
    },
  });
  const applyMutation = useMutation({
    mutationFn: () => api.skillApply(plan!.id, confirmed),
    onSuccess: (r) => {
      setResults(r);
      setStep('done');
    },
    // Also after a failure, as part of it may have been written.
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['skills-installed'] }),
  });

  const usable = plan?.placements.filter((p) => p.status !== 'blocked') ?? [];
  const sharedBlocked = !!plan?.placements.some((p) => p.for === 'shared' && p.status === 'blocked');
  const unconfirmed = plan?.placements.some((p) => needsConfirmation(p.status) && !confirmed.includes(p.path));
  const incomplete = (kind === 'project' && !projectDir) || (mode === 'only' && !apps.length);

  let footer;
  if (step === 'review') {
    footer = (
      <>
        <div className="flex-1" />
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" onClick={() => setStep('where')}>
          Continue
        </Button>
      </>
    );
  } else if (step === 'where') {
    footer = (
      <>
        <Button variant="ghost" onClick={() => setStep('review')}>
          Back
        </Button>
        <div className="flex-1" />
        <Button variant="primary" disabled={incomplete || !targets.data} loading={planMutation.isPending} onClick={() => planMutation.mutate()}>
          Continue
        </Button>
      </>
    );
  } else if (step === 'confirm') {
    footer = (
      <>
        <Button variant="ghost" disabled={applyMutation.isPending} onClick={() => setStep('where')}>
          Back
        </Button>
        <div className="flex-1" />
        {applyMutation.error ? (
          <Button variant="primary" icon={<RotateCcw className="size-4" />} loading={planMutation.isPending} onClick={() => planMutation.mutate()}>
            Check again
          </Button>
        ) : (
          <Button variant="primary" disabled={!usable.length || sharedBlocked || unconfirmed} loading={applyMutation.isPending} onClick={() => applyMutation.mutate()}>
            Install
          </Button>
        )}
      </>
    );
  } else {
    footer = (
      <>
        <div className="flex-1" />
        <Button onClick={onViewInstalled}>View installed</Button>
        <Button variant="primary" onClick={onClose}>
          Close
        </Button>
      </>
    );
  }

  const reachNow = plan?.reach.filter((r) => isDetected(r.clientId)) ?? [];
  const reachLater = plan?.reach.filter((r) => !isDetected(r.clientId)) ?? [];
  /** What the app list says about an app. It's always there, so picking changes the words and never moves anything. */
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
    <Modal title={`Install ${skill.name}`} onClose={onClose} footer={footer} wide>
      <div className="mb-5">
        <Steps steps={STEPS} current={step} />
      </div>

      {step === 'review' && (
        <div className="space-y-4">
          <Callout tone="warn" icon={<ShieldAlert className="size-4" />}>
            A skill tells your agents what to do. They may follow its instructions and run its scripts with the same access to your files and accounts that they have. Kumi doesn't check whether a skill is safe,
            so read it first, and install it only if you trust {skill.repo}.
          </Callout>
          <SkillFindings findings={skill.findings} />
          <SkillFiles skill={skill} className="h-80" />
        </div>
      )}

      {step === 'where' && (
        <div className="space-y-5">
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Where should it work?</h3>
            <div className="flex flex-wrap items-center gap-3">
              <Segmented
                label="Scope"
                value={kind}
                onChange={(k) => {
                  setKind(k);
                  planMutation.reset();
                }}
                options={[
                  { value: 'user', label: 'Everywhere' },
                  { value: 'project', label: 'One project' },
                ]}
              />
              {kind === 'project' && (
                <Button
                  icon={<FolderOpen className="size-4" />}
                  className={cx(!projectDir && 'border-accent text-accent')}
                  title={projectDir}
                  onClick={async () => {
                    const dir = await api.pickDirectory();
                    if (dir) setProjectDir(dir);
                    planMutation.reset();
                  }}
                >
                  {projectDir ? scopeLabel({ kind: 'project', projectDir }).split(' · ')[1] : 'Choose folder…'}
                </Button>
              )}
            </div>
            <p className="text-xs text-muted">
              {kind === 'project' ? "The files go into the project's folder. If you commit them, your teammates get the skill too." : 'In every project, only for you.'}
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Which apps should have it?</h3>
            <Segmented
              label="Which apps"
              value={mode}
              onChange={(m) => {
                setChoice(m);
                planMutation.reset();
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
                            setPicked(e.target.checked ? [...apps, o.clientId] : apps.filter((id) => id !== o.clientId));
                            planMutation.reset();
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
          {(planMutation.error || targets.error) && (
            <div key={planMutation.submittedAt} ref={intoView} role="alert">
              <Callout tone="danger" icon={<XCircle className="size-4" />}>
                {errorMessage(planMutation.error ?? targets.error)}
              </Callout>
            </div>
          )}
        </div>
      )}

      {step === 'confirm' && plan && (
        <div className="space-y-4">
          <p className="text-sm text-muted">This is everything Kumi will write. A folder that gets replaced is backed up first.</p>
          {plan.replaces && (
            <Callout tone="warn" icon={<AlertTriangle className="size-4" />}>
              This replaces another skill called {plan.name}, installed from {plan.replaces.repo}
              {plan.replaces.repo === plan.repo && ` (${plan.replaces.path || 'the whole repository'})`}.
            </Callout>
          )}
          <ul className="space-y-2">
            {plan.placements.map((p) => (
              <li key={p.path} className="space-y-2 rounded-xl border border-line p-3">
                <div className="flex flex-wrap items-center gap-2">
                  {p.for !== 'shared' && p.for.map((id) => <ClientMark key={id} id={id} />)}
                  <span className="font-medium">{placeName(p.for)}</span>
                  <Badge>{p.mode === 'link' ? 'link to the shared folder' : 'copy'}</Badge>
                  <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
                </div>
                <div className="font-mono text-[11px] break-all text-muted">{p.path}</div>
                {p.error && (
                  <Callout tone="danger" icon={<XCircle className="size-4" />}>
                    {p.error}
                  </Callout>
                )}
                {!!p.changes?.length && (
                  <details className="text-xs" open={p.status === 'edited'}>
                    <summary className="cursor-pointer text-muted">{plural(p.changes.length, 'file')} will change</summary>
                    <ul className="mt-1 max-h-32 overflow-y-auto font-mono text-[11px]">
                      {p.changes.map((c) => (
                        <li key={c.path} className="break-all">
                          <span className="inline-block w-16 text-muted">{c.change}</span> {c.path}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {needsConfirmation(p.status) && (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-accent"
                      checked={confirmed.includes(p.path)}
                      onChange={(e) => setConfirmed(e.target.checked ? [...confirmed, p.path] : confirmed.filter((x) => x !== p.path))}
                    />
                    {p.status === 'edited' ? 'Replace it, and lose these edits (they stay in the backup)' : 'Replace it, although Kumi didn’t install it'}
                  </label>
                )}
              </li>
            ))}
          </ul>
          {sharedBlocked && <p className="text-sm text-danger">Kumi can't install the skill for all apps without the shared folder. Fix the problem above, or go back and pick only some apps.</p>}
          <section>
            <h3 className="mb-2 text-sm font-semibold">Apps that will see it</h3>
            {reachNow.length ? (
              <div className="flex flex-wrap gap-2">
                {reachNow.map((r) => (
                  <span key={r.clientId} className="flex items-center gap-2 rounded-lg border border-line px-2 py-1 text-xs">
                    <ClientMark id={r.clientId} size={18} /> {nameOf(r.clientId)}
                    {r.only && <span className="text-muted">{r.only}</span>}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted">None that Kumi found on this computer.</p>
            )}
            {reachLater.length > 0 && <p className="mt-2 text-xs text-muted">Not found on this computer, but would see it too: {names(reachLater)}.</p>}
          </section>
          {(applyMutation.error || planMutation.error) && (
            <Callout tone="danger" icon={<XCircle className="size-4" />}>
              {errorMessage(applyMutation.error ?? planMutation.error)}
            </Callout>
          )}
        </div>
      )}

      {step === 'done' && results && (
        <div className="space-y-3">
          {results.map((r) => (
            <div key={r.path} className="flex items-start gap-3 rounded-xl border border-line p-3">
              {r.ok ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-ok" /> : <XCircle className="mt-0.5 size-5 shrink-0 text-danger" />}
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {placeName(r.for)}: {r.ok ? 'installed' : 'failed'}
                </div>
                {r.error && <div className="text-sm break-words text-danger">{r.error}</div>}
                {r.note && <div className="text-sm break-words text-muted">{r.note}</div>}
                <div className="mt-1 font-mono text-[11px] break-all text-muted">{r.path}</div>
                {r.backupPath && <div className="mt-1 text-[11px] break-all text-muted">Previous version backed up to {r.backupPath}</div>}
              </div>
            </div>
          ))}
          {results.some((r) => r.ok) && (
            <Callout tone="accent" icon={<RotateCcw className="size-4" />}>
              Start a new session in your apps to use {plan?.name ?? skill.name}. If an open app doesn't show it, restart the app.
            </Callout>
          )}
        </div>
      )}
    </Modal>
  );
}
