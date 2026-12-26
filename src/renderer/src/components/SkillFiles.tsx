// What's in a skill, for reading before installing it. Everything here comes from a repository Kumi knows nothing about,
// so it's only ever shown as plain text: no Markdown, no HTML, no links.

import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, FileText, Info, Terminal, XCircle } from 'lucide-react';
import { useState } from 'react';
import { revealHidden, type SkillDetail, type SkillDetailFile, type SkillFinding } from '@shared/skill';
import { api, errorMessage } from '../lib/api';
import { Callout, cx, Spinner } from './ui';

const LEVELS = {
  error: { tone: 'danger', icon: <XCircle className="size-4" /> },
  warning: { tone: 'warn', icon: <AlertTriangle className="size-4" /> },
  notice: { tone: 'accent', icon: <Terminal className="size-4" /> },
  info: { tone: 'neutral', icon: <Info className="size-4" /> },
} as const;

/** What a reviewer should know, most serious first, with the exact text behind each point. */
export function SkillFindings({ findings }: { findings: SkillFinding[] }) {
  return (
    <div className="space-y-2">
      {findings.map((f) => (
        <Callout key={f.id} tone={LEVELS[f.level].tone} icon={LEVELS[f.level].icon}>
          {f.message}
          {f.evidence.length > 0 && (
            <ul className="mt-1 max-h-32 space-y-0.5 overflow-y-auto font-mono text-[11px]">
              {f.evidence.map((e, i) => (
                <li key={i} className="break-all whitespace-pre-wrap">
                  {e.line !== undefined && <span className="opacity-70">line {e.line}: </span>}
                  {revealHidden(e.text)}
                </li>
              ))}
            </ul>
          )}
        </Callout>
      ))}
    </div>
  );
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return kb < 1024 ? `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB` : `${(kb / 1024).toFixed(1)} MB`;
}

/** Above this many lines, numbering each one would make the window slow. */
const MAX_NUMBERED_LINES = 5000;

function PlainText({ text }: { text: string }) {
  const lines = revealHidden(text).replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
  if (lines.length > MAX_NUMBERED_LINES) return <pre className="p-3 font-mono text-[12px] leading-5">{lines.join('\n')}</pre>;
  return (
    <div className="py-2 font-mono text-[12px] leading-5">
      {lines.map((line, i) => (
        <div key={i} className="flex gap-3 px-3">
          <span className="w-8 shrink-0 text-right text-muted/70 select-none">{i + 1}</span>
          <span className="min-w-0 flex-1 break-words whitespace-pre-wrap">{line || ' '}</span>
        </div>
      ))}
    </div>
  );
}

/** Every file of a skill, with the chosen one as plain text next to the list. */
export function SkillFiles({ skill, className }: { skill: SkillDetail; className?: string }) {
  const [picked, setPicked] = useState('SKILL.md');
  const current = skill.files.find((f) => f.path === picked) ?? skill.files[0];
  const content = useQuery({
    queryKey: ['skill-file', skill.sourceId, skill.commit, skill.path, current?.path],
    queryFn: () => api.skillsFile(skill.sourceId, skill.commit, skill.path, current!.path),
    enabled: !!current,
    // A commit never changes.
    staleTime: Infinity,
  });
  if (!current) return null;
  // The instructions first, then what can run.
  const rank = (f: SkillDetailFile) => (f.path === 'SKILL.md' ? 0 : f.script ? 1 : 2);
  const files = [...skill.files].sort((a, b) => rank(a) - rank(b));

  return (
    <div className={cx('flex overflow-hidden rounded-xl border border-line bg-panel', className ?? 'h-[28rem]')}>
      <ul className="w-60 shrink-0 overflow-y-auto border-r border-line py-1" aria-label="Files">
        {files.map((f) => (
          <li key={f.path}>
            <button
              type="button"
              aria-current={f === current}
              onClick={() => setPicked(f.path)}
              title={revealHidden(f.path)}
              className={cx('flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs', f === current ? 'bg-accent-soft text-accent' : 'hover:bg-sunken')}
            >
              {f.script ? <Terminal className="size-3.5 shrink-0 text-warn" aria-label="Script" /> : <FileText className="size-3.5 shrink-0 text-muted" />}
              <span className="min-w-0 flex-1 truncate font-mono">{revealHidden(f.path)}</span>
              <span className="shrink-0 text-[10px] text-muted">{fileSize(f.size)}</span>
            </button>
          </li>
        ))}
      </ul>
      {/* The key puts a newly picked file at its top. */}
      <div key={current.path} className="min-w-0 flex-1 overflow-auto" tabIndex={0} aria-label={`Contents of ${current.path}`}>
        {content.isLoading ? (
          <div className="p-4">
            <Spinner />
          </div>
        ) : content.error ? (
          <p className="p-4 text-sm text-danger">{errorMessage(content.error)}</p>
        ) : content.data?.text === undefined ? (
          <p className="p-4 text-sm text-muted">
            {content.data?.problem} It's installed like the others ({fileSize(current.size)}).
          </p>
        ) : content.data.text === '' ? (
          <p className="p-4 text-sm text-muted">This file is empty.</p>
        ) : (
          <PlainText text={content.data.text} />
        )}
      </div>
    </div>
  );
}
