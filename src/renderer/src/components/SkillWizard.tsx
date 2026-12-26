import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FolderOpen, RotateCcw, ShieldAlert, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { SkillApplyResult, SkillDetail, SkillPlan, SkillScope } from '@shared/skill';
import { api, errorMessage } from '../lib/api';
import { refreshInstalledSkills, useInstalledCopies } from '../lib/hooks';
import { scopeLabel } from './bits';
import { SkillFiles, SkillFindings } from './SkillFiles';
import { AppChoice, planProblem, PlanReview, PlanResults, useAppChoice } from './SkillPlanView';
import { Button, Callout, cx, Modal, Segmented, Steps } from './ui';

type Step = 'review' | 'where' | 'confirm' | 'done';
const STEPS: { id: Step; label: string }[] = [
  { id: 'review', label: 'Review' },
  { id: 'where', label: 'Where' },
  { id: 'confirm', label: 'Confirm' },
  { id: 'done', label: 'Done' },
];

/** The app list can be longer than the window, so a message under it is brought to the reader. */
const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

export function SkillWizard({ skill, onClose, onViewInstalled }: { skill: SkillDetail; onClose: () => void; onViewInstalled: () => void }) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>('review');

  const [kind, setKind] = useState<SkillScope['kind']>('user');
  const [projectDir, setProjectDir] = useState<string>();
  // An installed skill starts with the choice it has.
  const existing = useInstalledCopies(skill.repo, skill.path).find((s) => (kind === 'user' ? s.scope.kind === 'user' : s.scope.kind === 'project' && s.scope.projectDir === projectDir))?.record?.availability;
  const choice = useAppChoice(kind, existing);

  const [plan, setPlan] = useState<SkillPlan | null>(null);
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const [results, setResults] = useState<SkillApplyResult[] | null>(null);

  const planMutation = useMutation({
    mutationFn: () => {
      const scope: SkillScope = kind === 'user' ? { kind } : { kind, projectDir: projectDir! };
      return api.skillPlan({ sourceId: skill.sourceId, commit: skill.commit, path: skill.path, availability: choice.availability, scope });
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
    onSettled: () => refreshInstalledSkills(queryClient),
  });

  const problem = plan && planProblem(plan, confirmed);
  const incomplete = kind === 'project' && !projectDir;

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
        <Button variant="primary" disabled={incomplete || !choice.ready} loading={planMutation.isPending} onClick={() => planMutation.mutate()}>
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
          <Button variant="primary" disabled={problem === 'blocked' || problem === 'unconfirmed'} loading={applyMutation.isPending} onClick={() => applyMutation.mutate()}>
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

          <AppChoice choice={choice} onChange={planMutation.reset} />
          {(planMutation.error || choice.targets.error) && (
            <div key={planMutation.submittedAt} ref={intoView} role="alert">
              <Callout tone="danger" icon={<XCircle className="size-4" />}>
                {errorMessage(planMutation.error ?? choice.targets.error)}
              </Callout>
            </div>
          )}
        </div>
      )}

      {step === 'confirm' && plan && (
        <div className="space-y-4">
          <p className="text-sm text-muted">This is everything Kumi will change. A folder that gets replaced or removed is backed up first.</p>
          <PlanReview plan={plan} confirmed={confirmed} onConfirm={setConfirmed} />
          {(applyMutation.error || planMutation.error) && (
            <Callout tone="danger" icon={<XCircle className="size-4" />}>
              {errorMessage(applyMutation.error ?? planMutation.error)}
            </Callout>
          )}
        </div>
      )}

      {step === 'done' && results && <PlanResults name={plan?.name ?? skill.name} results={results} done="installed" />}
    </Modal>
  );
}
