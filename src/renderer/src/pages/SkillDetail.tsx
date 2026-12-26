import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Code2, Download, Library } from 'lucide-react';
import { revealHidden, type SkillDetail as Skill, type SkillRecord, type SkillSummary } from '@shared/skill';
import { ClientMarks, scopeLabel } from '../components/bits';
import { SkillFiles, SkillFindings } from '../components/SkillFiles';
import { Badge, Button, Callout, Spinner } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useInstalledCopies } from '../lib/hooks';

/** "GitHub", or the host of any other. */
const siteName = (url: string) => {
  const { host } = new URL(url);
  return host === 'github.com' ? 'GitHub' : host;
};

function Installed({ record }: { record: SkillRecord }) {
  return (
    <span className="flex items-center gap-2 rounded-lg border border-line bg-panel px-2 py-1 text-xs">
      {record.availability.kind === 'all' ? 'All compatible apps' : <ClientMarks ids={record.availability.apps} size={18} />}
      <span className="text-muted">
        {scopeLabel(record.scope)} · version {record.source.commit.slice(0, 7)}
      </span>
    </span>
  );
}

export function SkillDetail({ initial, onBack, onInstall }: { initial: SkillSummary; onBack: () => void; onInstall: (skill: Skill) => void }) {
  // Not kept after leaving the page: a folder may have changed since, and Install must get what's shown.
  const full = useQuery({ gcTime: 0, staleTime: 0, queryKey: ['skills', 'get', initial.sourceId, initial.path], queryFn: () => api.skillsGet(initial.sourceId, initial.path) });
  const skill = full.data;
  const shown: SkillSummary = skill ?? initial;
  const { url } = shown;
  const installed = useInstalledCopies(shown.repo, shown.path).flatMap((s) => s.record ?? []);
  const facts = skill
    ? [
        ['License', skill.license],
        ['Works with', skill.compatibility],
        ['Asks to use without asking you', skill.allowedTools.join(', ')],
        ...Object.entries(skill.metadata),
      ].filter((f): f is [string, string] => !!f[1])
    : [];

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" icon={<ArrowLeft className="size-4" />} onClick={onBack}>
        Back
      </Button>

      <header className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight break-words">{shown.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
            <span className="flex items-center gap-1">
              <Library className="size-3.5" /> From {shown.repo}
            </span>
            <span className="font-mono">
              {shown.path && `${shown.path} · `}version {shown.commit.slice(0, 7)}
            </span>
            {shown.partOf !== undefined && <Badge>part of {shown.partOf.split('/').at(-1)}</Badge>}
          </div>
          {url && (
            <div className="mt-3">
              <Button size="sm" icon={<Code2 className="size-3.5" />} onClick={() => api.openExternal(url).catch((e) => window.alert(errorMessage(e)))}>
                View on {siteName(url)}
              </Button>
            </div>
          )}
        </div>
        <Button variant="primary" icon={<Download className="size-4" />} disabled={!skill?.installable} onClick={() => skill && onInstall(skill)}>
          {installed.length ? 'Install again' : 'Install'}
        </Button>
      </header>

      {full.error && <Callout tone="danger">Couldn't open this skill: {errorMessage(full.error)}</Callout>}
      <p className="max-w-3xl text-[15px] leading-relaxed whitespace-pre-line">{revealHidden(shown.description ?? 'No description.')}</p>
      {full.isLoading && <Spinner label="Reading its files…" />}

      {installed.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">Installed for</h2>
          <div className="flex flex-wrap gap-2">
            {installed.map((r) => (
              <Installed key={r.id} record={r} />
            ))}
          </div>
        </section>
      )}

      {skill && skill.findings.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">Before you install</h2>
          <SkillFindings findings={skill.findings} />
        </section>
      )}

      {facts.length > 0 && (
        <dl className="grid max-w-3xl grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
          {facts.map(([name, value], i) => (
            <div key={i} className="contents">
              <dt className="text-muted">{revealHidden(name)}</dt>
              <dd className="min-w-0 break-words">{revealHidden(value)}</dd>
            </div>
          ))}
        </dl>
      )}

      {skill && skill.files.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">
            Files <span className="font-normal text-muted">{skill.files.length}</span>
          </h2>
          <SkillFiles skill={skill} />
        </section>
      )}
    </div>
  );
}
