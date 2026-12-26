// What changes in a skill's folder, file by file. Like in `SkillFiles`, everything is plain text from a stranger.

import { useQuery } from '@tanstack/react-query';
import { FileText, Terminal } from 'lucide-react';
import { useState } from 'react';
import { revealHidden, type SkillFileChange } from '@shared/skill';
import type { DiffLine } from '@shared/types';
import { api, errorMessage } from '../lib/api';
import { cx, Spinner } from './ui';

const MARK = {
  added: { sign: '+', tone: 'text-ok' },
  changed: { sign: '~', tone: 'text-warn' },
  removed: { sign: '−', tone: 'text-danger' },
} as const;

const SIGN = { add: '+', del: '−', context: ' ', skip: ' ' } as const;

/** Above this many lines, a row for each would make the window slow, so lines of a kind share one. */
const MAX_ROWS = 3000;

function rows(lines: DiffLine[]): DiffLine[] {
  if (lines.length <= MAX_ROWS) return lines;
  const out: DiffLine[] = [];
  let texts: string[] = [];
  lines.forEach((line, i) => {
    texts.push(line.text);
    if (lines[i + 1]?.kind === line.kind) return;
    out.push({ kind: line.kind, text: texts.join('\n') });
    texts = [];
  });
  return out;
}

function Lines({ lines }: { lines: DiffLine[] }) {
  return (
    <div className="py-2 font-mono text-[12px] leading-5">
      {rows(lines).map((l, i) => (
        <div key={i} className={cx('flex gap-2 px-3', l.kind === 'add' && 'bg-add', l.kind === 'del' && 'bg-del', l.kind === 'skip' && 'text-muted italic')}>
          <span className="w-3 shrink-0 text-muted select-none">{SIGN[l.kind]}</span>
          <span className="min-w-0 flex-1 break-words whitespace-pre-wrap">{revealHidden(l.text) || ' '}</span>
        </div>
      ))}
    </div>
  );
}

/** The files that change in one place of a plan, with the lines of the chosen one. Its size never depends on them. */
export function SkillChanges({ planId, place, changes }: { planId: string; place: string; changes: SkillFileChange[] }) {
  // The instructions first, then what can run.
  const rank = (c: SkillFileChange) => (c.path === 'SKILL.md' ? 0 : c.script ? 1 : 2);
  const files = [...changes].sort((a, b) => rank(a) - rank(b));
  const [picked, setPicked] = useState(files[0]?.path);
  const current = files.find((f) => f.path === picked) ?? files[0];
  const diff = useQuery({
    queryKey: ['skill-diff', planId, place, current?.path],
    queryFn: () => api.skillPlanDiff(planId, place, current!.path),
    enabled: !!current,
    staleTime: Infinity,
  });
  if (!current) return null;

  return (
    <div className="flex h-64 overflow-hidden rounded-lg border border-line">
      <ul className="w-56 shrink-0 overflow-y-auto border-r border-line py-1" aria-label="Files that change">
        {files.map((f) => (
          <li key={f.path}>
            <button
              type="button"
              aria-current={f === current}
              onClick={() => setPicked(f.path)}
              title={`${revealHidden(f.path)}: ${f.change}`}
              className={cx('flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs', f === current ? 'bg-accent-soft text-accent' : 'hover:bg-sunken')}
            >
              <span className={cx('w-2 shrink-0 text-center font-mono font-semibold', MARK[f.change].tone)} aria-label={f.change}>
                {MARK[f.change].sign}
              </span>
              {f.script ? <Terminal className="size-3.5 shrink-0 text-warn" aria-label="Script" /> : <FileText className="size-3.5 shrink-0 text-muted" />}
              <span className="min-w-0 flex-1 break-all font-mono">{revealHidden(f.path)}</span>
            </button>
          </li>
        ))}
      </ul>
      {/* The key puts a newly picked file at its top. */}
      <div key={current.path} className="min-w-0 flex-1 overflow-auto" tabIndex={0} aria-label={`Changes in ${current.path}`}>
        {diff.isLoading ? (
          <div className="p-4">
            <Spinner />
          </div>
        ) : diff.error ? (
          <p className="p-4 text-sm text-danger">{errorMessage(diff.error)}</p>
        ) : diff.data?.lines ? (
          <Lines lines={diff.data.lines} />
        ) : (
          <p className="p-4 text-sm text-muted">{diff.data?.problem}</p>
        )}
      </div>
    </div>
  );
}
