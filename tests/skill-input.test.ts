import { describe, expect, it } from 'vitest';
import * as input from '../src/main/skills/input';

const id = '0b8f6d0e-6a53-4c57-9d2c-3f3c1f0f5a11';
const commit = 'a'.repeat(40);
const ok = (schema: { safeParse(v: unknown): { success: boolean } }, value: unknown) => schema.safeParse(value).success;

describe('what the window may send about skills', () => {
  it.each(['..', '../pdf', 'skills/../../pdf', 'skills/./pdf', '/etc/passwd', 'skills//pdf', 'skills/', 'a\\b', 'a\0b', 'x'.repeat(1001), 3, null])('refuses the path %j', (path) => {
    expect(ok(input.skillPath, path)).toBe(false);
    expect(ok(input.skillFile, path)).toBe(false);
  });

  it('accepts paths inside a repository', () => {
    for (const path of ['pdf', '.github/skills/a b', 'a..b/c']) expect(ok(input.skillPath, path)).toBe(true);
    expect(ok(input.skillPath, '')).toBe(true);
    expect(ok(input.skillFile, '')).toBe(false);
  });

  it('refuses bad ids and commits', () => {
    for (const bad of ['', '..', '../../x', `${id}/..`, 'x', 5]) {
      expect(ok(input.sourceId, bad)).toBe(false);
      expect(ok(input.planId, bad)).toBe(false);
      expect(ok(input.commit, bad)).toBe(false);
      expect(ok(input.removeRequest, { id: bad })).toBe(false);
      expect(ok(input.removeRequest, { id, location: bad })).toBe(false);
    }
    expect(ok(input.commit, 'main')).toBe(false);
    expect(ok(input.commit, 'a'.repeat(41))).toBe(false);
    expect(ok(input.commit, 'a'.repeat(64))).toBe(true);
    expect(ok(input.removeRequest, { id, location: '0'.repeat(32), confirmed: true })).toBe(true);
  });

  it('checks an install request', () => {
    const request = { sourceId: id, commit, path: 'pdf', availability: { kind: 'all' }, scope: { kind: 'user' } };
    expect(ok(input.installRequest, request)).toBe(true);
    expect(ok(input.installRequest, { ...request, availability: { kind: 'only', apps: ['claude-code'] } })).toBe(true);
    for (const bad of [
      { availability: { kind: 'only', apps: [] } },
      { availability: { kind: 'only', apps: ['claude-desktop'] } },
      { availability: { kind: 'only', apps: ['nope'] } },
      { availability: { kind: 'only' } },
      { scope: { kind: 'project' } },
      { scope: { kind: 'project', projectDir: 'work' } },
      { scope: { kind: 'project', projectDir: '../work' } },
      { scope: { kind: 'local' } },
      { path: '../pdf' },
    ]) {
      expect(ok(input.installRequest, { ...request, ...bad })).toBe(false);
    }
  });

  it('drops anything else, such as a path to write to', () => {
    expect(input.removeRequest.parse({ id, path: '/etc' })).toEqual({ id });
  });
});
