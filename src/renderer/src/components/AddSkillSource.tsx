import { useMutation } from '@tanstack/react-query';
import { FolderOpen, Plus } from 'lucide-react';
import { useState } from 'react';
import { api, errorMessage } from '../lib/api';
import { useRefreshSkills } from '../lib/hooks';
import { Button, Input } from './ui';

/** Kumi only suggests these. It doesn't add them itself, and it hasn't checked their skills. */
const SUGGESTED = [
  { repo: 'anthropics/skills', about: 'Documents, design and development, from Anthropic' },
  { repo: 'openai/skills', about: 'Skills for Codex, from OpenAI' },
  { repo: 'vercel-labs/agent-skills', about: 'Web development and design, from Vercel' },
];

/** Adds a repository or folder Kumi looks for skills in, typed by the user or picked from the suggestions. */
export function AddSkillSource({ suggest }: { suggest?: boolean }) {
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
      {suggest && (
        <ul className="mb-4 divide-y divide-line rounded-2xl border border-line bg-panel px-4">
          {SUGGESTED.map((s) => (
            <li key={s.repo} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{s.repo}</div>
                <div className="truncate text-xs text-muted">{s.about}</div>
              </div>
              <Button size="sm" icon={<Plus className="size-3.5" />} aria-label={`Add ${s.repo}`} loading={add.isPending && add.variables === s.repo} disabled={add.isPending} onClick={() => add.mutate(s.repo)}>
                Add
              </Button>
            </li>
          ))}
        </ul>
      )}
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
          placeholder="owner/repo, a Git link or a folder"
          className="max-w-md font-mono"
          aria-label="Repository or folder"
          spellCheck={false}
          disabled={add.isPending}
        />
        <Button type="submit" icon={<Plus className="size-4" />} loading={add.isPending && add.variables === location.trim()} disabled={!location.trim() || add.isPending}>
          Add source
        </Button>
        <Button type="button" variant="ghost" icon={<FolderOpen className="size-4" />} disabled={add.isPending} onClick={() => void pick()}>
          Choose folder
        </Button>
      </form>
      {add.isPending && <p className="mt-2 text-xs text-muted">Looking for skills. A large repository can take a minute.</p>}
      {add.error && <p className="mt-2 text-xs text-danger">{errorMessage(add.error)}</p>}
    </div>
  );
}
