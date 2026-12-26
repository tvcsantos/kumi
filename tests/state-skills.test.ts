import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SkillRecord } from '@shared/skill';
import type { InstallRecord } from '@shared/types';
import { StateStore } from '../src/main/state/store';

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(join(tmpdir(), 'kumi-state-'));
});
afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

const skill = (id: string, over: Partial<SkillRecord> = {}): SkillRecord => ({
  id,
  name: 'pdf',
  scope: { kind: 'user' },
  availability: { kind: 'all' },
  source: { sourceId: 's', repo: 'acme/skills', path: 'pdf', commit: 'a'.repeat(40) },
  placements: [],
  installedAt: '',
  updatedAt: '',
  ...over,
});
const project = (projectDir: string) => ({ kind: 'project' as const, projectDir });
const onDisk = async () => JSON.parse(await fs.readFile(join(dir, 'state.json'), 'utf8'));

describe('skill records', () => {
  it('leaves everything else in the file alone, and reads a file without skills', async () => {
    const server = { id: 'r1', name: 'context7', clientId: 'cursor', scope: { kind: 'user' }, configPath: '/c' } as InstallRecord;
    const before = { version: 1, records: [server], projects: ['/p'], updateMarkers: [{ version: '9.0.0', level: 'important' }] };
    await fs.writeFile(join(dir, 'state.json'), JSON.stringify(before));
    const store = new StateStore(dir);
    expect(await store.skills()).toEqual([]);
    await store.upsertSkill(skill('1'));
    await store.upsertSkill(skill('1', { updatedAt: 'later' }));
    expect(await onDisk()).toEqual({ ...before, skills: [skill('1', { updatedAt: 'later' })] });
    await store.removeSkill('1');
    expect(await onDisk()).toEqual({ ...before, skills: [] });
  });

  it('keeps one skill per name and scope', async () => {
    const store = new StateStore(dir);
    await store.upsertSkill(skill('user'));
    await store.upsertSkill(skill('p1', { scope: project('/one') }));
    await store.upsertSkill(skill('p2', { scope: project('/two') }));
    await store.upsertSkill(skill('p2-new', { scope: project('/two') }));
    expect((await new StateStore(dir).skills()).map((s) => s.id)).toEqual(['user', 'p1', 'p2-new']);
    expect((await store.findSkillByName('pdf', { kind: 'user' }))?.id).toBe('user');
    expect((await store.findSkillByName('pdf', project('/one')))?.id).toBe('p1');
    expect(await store.findSkillByName('pdf', project('/three'))).toBeUndefined();
    expect(await store.findSkillByName('docx', { kind: 'user' })).toBeUndefined();
    expect((await store.findSkill('p1'))?.scope).toEqual(project('/one'));
    // So Kumi looks for skills and servers there later.
    expect(await store.projects()).toEqual(['/one', '/two']);
  });
});
