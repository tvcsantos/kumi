import { BookOpen, Check, CircleSlash, Library, Search, Settings, TriangleAlert, WifiOff } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { shortSourceName, type SkillSource, type SkillSummary } from '@shared/skill';
import { AddSkillSource, SuggestedSources } from '../components/AddSkillSource';
import { Badge, Button, Callout, Chips, Empty, Input, PageHeader, Spinner } from '../components/ui';
import { errorMessage } from '../lib/api';
import { useDebounced, useInstalledCopies, useSkillSearch, useSkillSources } from '../lib/hooks';
import { Grid } from './Discover';

/** Cards drawn at a time: a source can have hundreds of skills. */
const PAGE = 60;

function SkillCard({ skill, showSource, onOpen }: { skill: SkillSummary; showSource: boolean; onOpen: () => void }) {
  const installed = useInstalledCopies(skill.repo, skill.path).length > 0;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex h-full flex-col gap-3 rounded-2xl border border-line bg-panel p-4 text-left transition hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-md"
    >
      <div className="min-w-0">
        <div className="truncate font-semibold group-hover:text-spark">{skill.name}</div>
        <div className="truncate font-mono text-[11px] text-muted" title={skill.path || skill.repo}>
          {skill.path || skill.repo}
        </div>
      </div>
      <p className="line-clamp-3 flex-1 text-[13px] text-muted">{skill.description ?? 'No description.'}</p>
      <div className="flex flex-wrap items-center gap-1 empty:hidden">
        {showSource && (
          <Badge title={`From ${skill.repo}`}>
            <Library className="size-3" /> {shortSourceName(skill.repo)}
          </Badge>
        )}
        {skill.partOf !== undefined && <Badge title={`Its folder is inside ${skill.partOf}, which is a skill too`}>part of {skill.partOf.split('/').at(-1)}</Badge>}
        {!skill.installable && (
          <Badge tone="warn">
            <CircleSlash className="size-3" /> can't be installed
          </Badge>
        )}
        {installed && (
          <Badge tone="ok">
            <Check className="size-3" /> installed
          </Badge>
        )}
      </div>
    </button>
  );
}

/** The repository, with the branch or folder when the same repository was added more than once. */
const sourceLabel = (s: SkillSource, all: SkillSource[]) =>
  all.some((o) => o.id !== s.id && o.repo === s.repo) ? [shortSourceName(s.repo), s.ref, s.path].filter(Boolean).join(' · ') : shortSourceName(s.repo);

export function SkillList({ onOpen, onOpenSettings, sides }: { onOpen: (skill: SkillSummary) => void; onOpenSettings: () => void; sides: ReactNode }) {
  const sources = useSkillSources();
  const list = sources.data ?? [];
  const [query, setQuery] = useState('');
  const q = useDebounced(query.trim(), 150);
  const [filter, setFilter] = useState<string | undefined>();
  // Forget a filter whose source was removed.
  const activeFilter = list.some((s) => s.id === filter) ? filter : undefined;
  const [shown, setShown] = useState({ for: '', count: PAGE });
  const results = useSkillSearch(q, activeFilter);
  const skills = results.data?.skills ?? [];
  const key = `${activeFilter ?? ''}\n${q}`;
  const count = shown.for === key ? shown.count : PAGE;
  const header = (
    <PageHeader
      title="Discover"
      subtitle="Skills teach your agents how to do a task. Pick one, read it, and install it into your apps."
      actions={sides}
    />
  );

  if (sources.data?.length === 0) {
    return (
      <div>
        {header}
        <div className="mx-auto max-w-xl">
          <Empty icon={<BookOpen className="size-8" />} title="Add a place to look for skills">
            Skills come from Git repositories, or a folder on this computer. Start with one of these, or add your own. They're suggestions, not recommendations: read a skill before you install it.
          </Empty>
          <SuggestedSources className="mb-4 rounded-2xl border border-line bg-panel px-4" />
          <AddSkillSource />
        </div>
      </div>
    );
  }

  return (
    <div>
      {header}
      <div className="mb-4 flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search skills — pdf, testing, design…" aria-label="Search skills" maxLength={200} className="h-11 pl-9 text-[15px]" />
        </div>
        <Button className="h-11" icon={<Settings className="size-4" />} onClick={onOpenSettings}>
          Sources
        </Button>
      </div>
      {list.length > 1 && <Chips label="Source" value={activeFilter} onChange={setFilter} options={[{ value: undefined, label: 'All' }, ...list.map((s) => ({ value: s.id, label: sourceLabel(s, list), title: s.repo }))]} />}

      <h2 className="mt-2 mb-3 text-sm font-semibold">
        {q ? `Results for “${q}”` : 'All skills'}
        {results.data && <span className="ml-2 font-normal text-muted">{skills.length}</span>}
      </h2>
      {!!results.data?.problems.length && (
        <div className="mb-3">
          <Callout tone="warn" icon={<TriangleAlert className="size-4" />}>
            {results.data.problems.map((p) => (
              <div key={p.sourceId}>
                {p.outdated ? `Showing an older version of ${p.repo}` : `Couldn't read ${p.repo}`}: {p.message}
              </div>
            ))}
          </Callout>
        </div>
      )}
      {results.isLoading || sources.isLoading ? (
        <Spinner label="Getting the latest skills…" />
      ) : results.error || sources.error ? (
        <Callout tone="danger" icon={<WifiOff className="size-4" />}>
          Couldn't list skills: {errorMessage(results.error ?? sources.error)}
          <div className="mt-2">
            <Button size="sm" onClick={() => void (sources.error ? sources : results).refetch()}>
              Try again
            </Button>
          </div>
        </Callout>
      ) : skills.length === 0 ? (
        <Empty icon={<Search className="size-8" />} title="No skills found">
          {q ? 'Try a different search, or add another source in Settings.' : 'None of your sources could be read. Check them in Settings.'}
        </Empty>
      ) : (
        <>
          <Grid>
            {skills.slice(0, count).map((s) => (
              <SkillCard key={`${s.sourceId}\n${s.path}`} skill={s} showSource={list.length > 1 && !activeFilter} onOpen={() => onOpen(s)} />
            ))}
          </Grid>
          {skills.length > count && (
            <div className="mt-6 flex justify-center">
              <Button onClick={() => setShown({ for: key, count: count + PAGE })}>Show more</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
