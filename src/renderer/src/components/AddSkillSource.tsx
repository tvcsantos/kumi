import { useMutation } from '@tanstack/react-query';
import { Check, FolderOpen, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { SkillSource } from '@shared/skill';
import { api, errorMessage } from '../lib/api';
import { useRefreshSkills, useSkillSources } from '../lib/hooks';
import { Button, cx, Input } from './ui';

/** Kumi only suggests these. It doesn't add them itself, and it hasn't checked their skills. */
const SUGGESTED = [
  { repo: 'anthropics/skills', about: 'Documents, design and development, from Anthropic' },
  { repo: 'vercel-labs/agent-skills', about: 'Web development and design, from Vercel' },
  { repo: 'mattpocock/skills', about: 'Planning, testing and code review, from Matt Pocock. Some skills need others' },
];

type Suggestion = (typeof SUGGESTED)[number];

/** The source a suggestion adds: the whole repository, on GitHub. */
const isSource = (s: SkillSource, { repo }: Suggestion) => !s.kind && !s.ref && !s.path && s.repo.toLowerCase() === repo;
export const isSuggested = (source: SkillSource) => SUGGESTED.some((s) => isSource(source, s));

/** Everything about a row changes in place, so adding one never moves the rest of the page. */
function SuggestedSource({ suggestion, source }: { suggestion: Suggestion; source?: SkillSource }) {
  const { repo, about } = suggestion;
  const refresh = useRefreshSkills();
  const add = useMutation({ mutationFn: () => api.skillSourcesAdd(repo), onSuccess: refresh });
  const remove = useMutation({ mutationFn: api.skillSourcesRemove, onSuccess: refresh });
  const error = add.error ?? remove.error;
  return (
    <li className="flex min-h-14 items-center gap-3 py-2">
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{repo}</div>
        <div className={error ? 'text-xs text-danger' : 'truncate text-xs text-muted'}>{error ? errorMessage(error) : add.isPending ? 'Looking for skills. This can take a minute.' : about}</div>
      </div>
      {source ? (
        <>
          <span className="flex items-center gap-1 text-xs font-medium text-ok">
            <Check className="size-3.5" /> Added
          </span>
          <Button size="sm" variant="ghost" aria-label={`Remove ${repo}`} icon={<Trash2 className="size-3.5" />} loading={remove.isPending} onClick={() => remove.mutate(source.id)} />
        </>
      ) : (
        <Button size="sm" icon={<Plus className="size-3.5" />} aria-label={`Add ${repo}`} loading={add.isPending} onClick={() => add.mutate()}>
          Add
        </Button>
      )}
    </li>
  );
}

/** Repositories to start with. */
export function SuggestedSources({ className }: { className?: string }) {
  const sources = useSkillSources();
  return (
    <ul className={cx('divide-y divide-line text-left', className)}>
      {SUGGESTED.map((s) => (
        <SuggestedSource key={s.repo} suggestion={s} source={sources.data?.find((source) => isSource(source, s))} />
      ))}
    </ul>
  );
}

/** Adds a repository or folder Kumi looks for skills in. */
export function AddSkillSource() {
  const refresh = useRefreshSkills();
  const [location, setLocation] = useState('');
  const add = useMutation({
    mutationFn: api.skillSourcesAdd,
    onSuccess: () => {
      setLocation('');
      refresh();
    },
  });

  const pick = async () => {
    const dir = await api.pickDirectory();
    if (!dir) return;
    setLocation(dir);
    add.mutate(dir);
  };

  return (
    <div className="text-left">
      <form
        className="flex items-start gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (location.trim() && !add.isPending) add.mutate(location.trim());
        }}
      >
        <Input
          value={location}
          onChange={(e) => {
            setLocation(e.target.value);
            if (add.error) add.reset();
          }}
          placeholder="owner/repo, Git link or folder"
          className="max-w-md font-mono"
          aria-label="Repository or folder"
          spellCheck={false}
          disabled={add.isPending}
        />
        <Button type="submit" icon={<Plus className="size-4" />} loading={add.isPending} disabled={!location.trim() || add.isPending}>
          Add source
        </Button>
        <Button type="button" variant="ghost" icon={<FolderOpen className="size-4" />} disabled={add.isPending} onClick={() => void pick()}>
          Choose folder
        </Button>
      </form>
      {/* Always there, so what it says changes without moving what's below. */}
      <p role="status" className={cx('mt-2 text-xs', add.error ? 'text-danger' : 'text-muted')}>
        {add.error ? errorMessage(add.error) : add.isPending ? 'Looking for skills. A large repository can take a minute.' : 'Private repositories work when Git on this computer can sign in to them.'}
      </p>
    </div>
  );
}
