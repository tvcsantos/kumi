import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FolderPlus, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { api, errorMessage } from '../lib/api';
import { useInstalled } from '../lib/hooks';
import { Button } from './ui';

/** The projects whose own servers and skills are listed. `children` says what Kumi reads in them. */
export function ProjectFolders({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const projects = useInstalled().data?.projects ?? [];
  const onSuccess = () => {
    for (const key of ['installed', 'skills-installed']) void queryClient.invalidateQueries({ queryKey: [key] });
  };
  const add = useMutation({
    mutationFn: async () => {
      const dir = await api.pickDirectory();
      if (dir) await api.projectsAdd(dir);
    },
    onSuccess,
  });
  const remove = useMutation({ mutationFn: (dir: string) => api.projectsRemove(dir), onSuccess });
  const error = add.error ?? remove.error;

  return (
    <section className="mt-10">
      <div className="mb-2 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold">Project folders</h2>
          <p className="text-xs text-muted">{children}</p>
        </div>
        <Button size="sm" icon={<FolderPlus className="size-3.5" />} onClick={() => add.mutate()} className="shrink-0">
          Add folder
        </Button>
      </div>
      {projects.length ? (
        <ul className="divide-y divide-line rounded-xl border border-line bg-panel">
          {projects.map((p) => (
            <li key={p} className="flex items-center justify-between px-3 py-2 font-mono text-xs">
              {p}
              <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={() => remove.mutate(p)} aria-label={`Stop tracking ${p}`} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted">No project folders yet.</p>
      )}
      {error && <p className="mt-2 text-xs text-danger">{errorMessage(error)}</p>}
    </section>
  );
}
