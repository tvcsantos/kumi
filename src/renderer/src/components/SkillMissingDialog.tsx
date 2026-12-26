import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { PlannedSkillPlacement, SkillPlan } from '@shared/skill';
import type { ClientId } from '@shared/types';
import { api, errorMessage } from '../lib/api';
import { refreshInstalledSkills, useAppNames } from '../lib/hooks';
import { ClientMark } from './bits';
import { Badge, Button, Callout, Modal, Spinner } from './ui';

/** An app's skills folder, and what goes into it. One row, however many skills that is. */
interface Destination {
  folder: string;
  apps: ClientId[];
  mode: PlannedSkillPlacement['mode'];
  places: { name: string; path: string }[];
}

const isNew = (p: PlannedSkillPlacement) => p.for !== 'shared' && p.status !== 'same';

function destinationsOf(plans: SkillPlan[]): Destination[] {
  const byFolder = new Map<string, Destination>();
  for (const { name, placements } of plans) {
    for (const { path, mode, for: apps } of placements.filter(isNew)) {
      const folder = path.replace(/[\\/][^\\/]+$/, '');
      const known = byFolder.get(folder) ?? { folder, apps: apps as ClientId[], mode, places: [] };
      known.places.push({ name, path });
      byFolder.set(folder, known);
    }
  }
  return [...byFolder.values()];
}

/** What happened to each new place, by its path. */
type Outcome = Map<string, { error?: string; note?: string }>;

async function applyAll(plans: SkillPlan[]): Promise<Outcome> {
  const outcome: Outcome = new Map();
  for (const plan of plans) {
    try {
      for (const { path, error, note } of await api.skillApply(plan.id)) outcome.set(path, { error, note });
    } catch (e) {
      // One skill that changed in the meantime doesn't stop the others.
      for (const { path } of plan.placements) outcome.set(path, { error: errorMessage(e) });
    }
  }
  return outcome;
}

/** Puts the skills that are for all compatible apps where apps that were installed later can see them. */
export function SkillMissingDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const { nameOf } = useAppNames();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const review = useMutation({ mutationFn: api.skillPlanMissing });
  const add = useMutation({ mutationFn: applyAll, onSuccess: setOutcome, onSettled: () => refreshInstalledSkills(queryClient) });
  const { mutate: startReview } = review;
  useEffect(() => startReview(), [startReview]);

  const plans = review.data;
  const destinations = destinationsOf(plans ?? []);
  const failures = destinations.flatMap((d) => d.places.flatMap(({ name, path }) => (outcome?.get(path)?.error ? [{ name, path, error: outcome.get(path)!.error }] : [])));
  const notes = [...new Set([...(outcome?.values() ?? [])].flatMap((o) => o.note ?? []))];
  const worked = destinations.some((d) => d.places.some((p) => outcome && !outcome.get(p.path)?.error));

  return (
    <Modal
      title="Add your skills to more apps"
      onClose={onClose}
      wide
      footer={
        outcome || plans?.length === 0 ? (
          <Button variant="primary" onClick={onClose}>
            Close
          </Button>
        ) : (
          <>
            <Button variant="ghost" disabled={add.isPending} onClick={onClose}>
              Cancel
            </Button>
            {review.error ? (
              <Button icon={<RotateCcw className="size-4" />} onClick={() => review.mutate()}>
                Try again
              </Button>
            ) : (
              <Button variant="primary" disabled={!plans} loading={add.isPending} onClick={() => add.mutate(plans!)}>
                Add
              </Button>
            )}
          </>
        )
      }
    >
      <div className="min-h-72 space-y-4">
        {review.error ? (
          <Callout tone="danger" icon={<XCircle className="size-4" />}>
            {errorMessage(review.error)}
          </Callout>
        ) : !plans ? (
          <Spinner label="Looking at the folders…" />
        ) : !plans.length ? (
          <Callout tone="ok">Every app already sees them, so there's nothing to add.</Callout>
        ) : (
          <>
            <p className="text-sm text-muted">These apps don't read the shared folder, so they need a link to each skill, or a copy. Nothing that's already there is replaced.</p>
            <ul className="space-y-2">
              {destinations.map(({ folder, apps, mode, places }) => {
                const failed = places.filter((p) => outcome?.get(p.path)?.error).length;
                const count = outcome ? places.length - failed : places.length;
                return (
                  <li key={folder} className="flex items-center gap-3 rounded-xl border border-line p-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {apps.map((id) => (
                          <ClientMark key={id} id={id} />
                        ))}
                        <span className="font-medium">{apps.map(nameOf).join(' and ')}</span>
                        <Badge>{mode === 'link' ? 'links to the shared folder' : 'copies'}</Badge>
                      </div>
                      <div className="font-mono text-[11px] break-all text-muted">{folder}</div>
                    </div>
                    <span className="flex shrink-0 items-center gap-1.5 text-sm" title={places.map((p) => p.name).join(', ')}>
                      {outcome && (failed ? <XCircle className="size-4 text-danger" /> : <CheckCircle2 className="size-4 text-ok" />)}
                      {count === 1 ? '1 skill' : `${count} skills`}
                      {outcome && ' added'}
                    </span>
                  </li>
                );
              })}
            </ul>
            {failures.length > 0 && (
              <Callout tone="danger" icon={<XCircle className="size-4" />}>
                {failures.map((f) => (
                  <div key={f.path} className="break-words">
                    {f.name}: {f.error}
                  </div>
                ))}
              </Callout>
            )}
            {notes.map((note) => (
              <p key={note} className="text-sm text-muted">
                {note}
              </p>
            ))}
            {worked && (
              <Callout tone="accent" icon={<RotateCcw className="size-4" />}>
                Start a new session in these apps to use the skills. If an open app doesn't show them, restart it.
              </Callout>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
