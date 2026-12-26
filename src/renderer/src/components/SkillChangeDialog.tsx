import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, RotateCcw, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { nameInScope, type SkillApplyResult, type SkillBackupInfo, type SkillPlan, type SkillRecord } from '@shared/skill';
import { api, errorMessage } from '../lib/api';
import { refreshInstalledSkills } from '../lib/hooks';
import { SkillFindings } from './SkillFiles';
import { AppChoice, planProblem, PlanReview, PlanResults, useAppChoice } from './SkillPlanView';
import { Button, Callout, Modal, Spinner } from './ui';

/** What to do with a skill that's installed, or was. */
export type SkillChange = { kind: 'update'; record: SkillRecord } | { kind: 'apps'; record: SkillRecord } | { kind: 'restore'; backup: SkillBackupInfo };

const WORDS = {
  update: { title: 'Update', action: 'Update', done: 'updated', busy: 'Comparing it with the latest version…', nothing: 'It already has the latest version.' },
  apps: { title: 'Change apps of', action: 'Change', done: 'ready', busy: '', nothing: 'These apps already have it, so there’s nothing to change.' },
  restore: { title: 'Restore', action: 'Restore', done: 'restored', busy: 'Comparing it with what’s there now…', nothing: 'It’s already like this, so there’s nothing to restore.' },
} as const;

const short = (commit: string) => commit.slice(0, 7);

function Intro({ change, plan }: { change: SkillChange; plan: SkillPlan }) {
  if (change.kind === 'apps') return <>The skill's files stay as they are. New copies come first, and the old places are only removed once those are there.</>;
  if (change.kind === 'update') {
    return (
      <>
        From {plan.repo}: version {plan.from && short(plan.from)} → {plan.commit && short(plan.commit)}. Read what changes, as your agents will follow it. What gets replaced is backed up first.
      </>
    );
  }
  const { createdAt } = change.backup;
  return (
    <>
      As it was on {new Date(createdAt).toLocaleString()}
      {plan.commit && `: version ${short(plan.commit)} from ${plan.repo}`}. What's there now is backed up first.
    </>
  );
}

/** Reviews a change to one skill, then makes it. Its height stays the same from the first step to the last. */
export function SkillChangeDialog({ change, onClose }: { change: SkillChange; onClose: () => void }) {
  const queryClient = useQueryClient();
  const words = WORDS[change.kind];
  const record = change.kind === 'restore' ? change.backup.record : change.record;
  const { name, scope } = change.kind === 'restore' ? change.backup : change.record;
  const choice = useAppChoice(record?.scope.kind ?? 'user', record?.availability);
  const [plan, setPlan] = useState<SkillPlan | null>(null);
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const [results, setResults] = useState<SkillApplyResult[] | null>(null);

  const review = useMutation({
    mutationFn: () =>
      change.kind === 'update' ? api.skillPlanUpdate(change.record.id) : change.kind === 'apps' ? api.skillPlanApps(change.record.id, choice.availability) : api.skillPlanRestore(change.backup.id),
    onSuccess: (p) => {
      setPlan(p);
      setConfirmed([]);
      apply.reset();
    },
  });
  const apply = useMutation({
    mutationFn: () => api.skillApply(plan!.id, agreed),
    onSuccess: setResults,
    // Also after a failure, as part of it may have been written.
    onSettled: () => refreshInstalledSkills(queryClient),
  });
  const keep = useMutation({
    mutationFn: () => api.skillKeepMine(plan!.id),
    onSuccess: () => {
      refreshInstalledSkills(queryClient);
      onClose();
    },
  });
  const { mutate: startReview } = review;
  // Only the apps have to be picked first.
  const waits = change.kind === 'apps';
  useEffect(() => {
    if (!waits) startReview();
  }, [waits, startReview]);

  // An update of an edited skill has a button for each answer, so there's nothing left to tick.
  const edited = change.kind === 'update' ? (plan?.placements.filter((p) => p.status === 'edited').map((p) => p.path) ?? []) : [];
  const agreed = [...confirmed, ...edited];
  const problem = plan && planProblem(plan, agreed);
  const busy = apply.isPending || keep.isPending;

  let footer;
  if (results) {
    footer = (
      <Button variant="primary" onClick={onClose}>
        Close
      </Button>
    );
  } else if (!plan) {
    footer = (
      <>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        {waits ? (
          <Button variant="primary" disabled={!choice.ready} loading={review.isPending} onClick={() => review.mutate()}>
            Continue
          </Button>
        ) : (
          review.error && (
            <Button icon={<RotateCcw className="size-4" />} onClick={() => review.mutate()}>
              Try again
            </Button>
          )
        )}
      </>
    );
  } else {
    footer = (
      <>
        {waits && (
          <Button variant="ghost" disabled={busy} onClick={() => setPlan(null)}>
            Back
          </Button>
        )}
        <div className="flex-1" />
        {edited.length > 0 && !apply.error ? (
          <Button disabled={busy} loading={keep.isPending} onClick={() => keep.mutate()}>
            Keep mine
          </Button>
        ) : (
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
        )}
        {apply.error ? (
          <Button variant="primary" icon={<RotateCcw className="size-4" />} loading={review.isPending} onClick={() => review.mutate()}>
            Check again
          </Button>
        ) : (
          <Button variant="primary" disabled={!!problem || busy} loading={apply.isPending} onClick={() => apply.mutate()}>
            {edited.length ? 'Replace with the new version' : words.action}
          </Button>
        )}
      </>
    );
  }

  const error = apply.error ?? keep.error ?? review.error;
  return (
    <Modal title={`${words.title} ${nameInScope(name, scope)}`} onClose={onClose} footer={footer} wide>
      <div className="min-h-96 space-y-4">
        {results ? (
          <PlanResults name={name} results={results} done={words.done} />
        ) : plan ? (
          <>
            <p className="text-sm text-muted">
              <Intro change={change} plan={plan} />
            </p>
            {problem === 'nothing' && <Callout tone="ok">{words.nothing}</Callout>}
            {edited.length > 0 && (
              <Callout tone="warn" icon={<AlertTriangle className="size-4" />}>
                This skill was edited since Kumi installed it. Kumi can't combine your edits with the new version, so choose one: keep yours, or replace it. If you replace it, your edits stay in the backup.
              </Callout>
            )}
            {plan.newFindings.length > 0 && (
              <section>
                <h3 className="mb-2 text-sm font-semibold">New in this version</h3>
                <SkillFindings findings={plan.newFindings} />
              </section>
            )}
            <PlanReview plan={plan} confirmed={confirmed} onConfirm={setConfirmed} answered={edited} />
          </>
        ) : waits ? (
          <AppChoice choice={choice} onChange={review.reset} />
        ) : (
          review.isPending && <Spinner label={words.busy} />
        )}
        {error && !results && (
          <Callout tone="danger" icon={<XCircle className="size-4" />}>
            {errorMessage(error)}
          </Callout>
        )}
      </div>
    </Modal>
  );
}
