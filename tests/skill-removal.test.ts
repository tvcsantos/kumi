import { describe, expect, it } from 'vitest';
import { removalQuestion, whyNotRemovedAlone, type InstalledSkill, type InstalledSkillLocation, type SkillAvailability, type SkillRecord } from '@shared/skill';

const copy = (over: Partial<InstalledSkillLocation> = {}): InstalledSkillLocation => ({ id: 'a', path: '/home/.claude/skills/pdf', mode: 'copy', state: 'ok', for: ['claude-code'], ...over });
const link = (over: Partial<InstalledSkillLocation> = {}) => copy({ id: 'b', path: '/home/.cursor/skills/pdf', mode: 'link', ...over });
const skill = (availability: SkillAvailability | null, ...locations: InstalledSkillLocation[]): InstalledSkill => ({
  id: 'x',
  name: 'pdf',
  scope: { kind: 'user' },
  origin: availability ? 'kumi' : 'manual',
  locations,
  reach: [],
  record: availability ? ({ availability } as SkillRecord) : undefined,
});
const all: SkillAvailability = { kind: 'all' };
const only: SkillAvailability = { kind: 'only', apps: ['claude-code'] };
const ask = (s: InstalledSkill, location?: InstalledSkillLocation) => removalQuestion(s, ['Claude Code', 'Zed'], location).split('\n\n');

describe('what to ask before removing a skill', () => {
  it('names the apps that lose it, or counts them when there are many', () => {
    expect(ask(skill(all, copy(), link()))).toEqual(['Remove "pdf"?', 'This removes it from Claude Code and Zed.', 'Kumi keeps a backup.']);
    expect(removalQuestion(skill(all, copy()), ['A', 'B', 'C'])).toContain('This removes it from A, B and C.');
    expect(removalQuestion(skill(only, copy()), ['A', 'B', 'C', 'D'])).toContain('This removes it from all 4 apps that see it.');
    expect(removalQuestion(skill(all, copy()), [])).toContain('This removes it from every app.');
  });

  it('says which project it is in', () => {
    expect(ask({ ...skill(all, copy()), scope: { kind: 'project', projectDir: '/work/webshop' } })[0]).toBe('Remove "pdf" in webshop?');
  });

  it('says what makes it need more care', () => {
    expect(ask(skill(only, copy({ state: 'edited' })))).toContain('Its files were changed since Kumi installed it.');
    expect(ask(skill(null, copy({ for: undefined })))).toContain("Kumi didn't install it.");
    expect(ask(skill(only, copy(), link({ for: undefined })))).toContain("This includes a link that Kumi didn't make.");
    expect(ask(skill(only, copy({ state: 'replaced' })))).toEqual(['Remove "pdf"?', 'Kumi leaves alone what others put in its place.']);
  });

  it("doesn't promise a backup when only a link goes", () => {
    expect(ask(skill(null, link({ for: undefined })))).toEqual([
      'Remove "pdf"?',
      'This removes it from Claude Code and Zed.',
      "Kumi didn't install it.",
      'Only the link goes. The files it leads to stay.',
    ]);
  });

  it('only mentions one place when removing one', () => {
    const one = copy();
    expect(ask(skill(only, one, copy({ id: 'c', state: 'edited' })), one)).toEqual(['Remove this copy of "pdf"?\n/home/.claude/skills/pdf', 'Kumi keeps a backup.']);
  });

  it("doesn't talk about apps when the files are gone", () => {
    expect(ask(skill(all, copy({ state: 'missing' })))).toEqual([`Remove "pdf" from Kumi's list? Its files are already gone.`]);
  });
});

describe('removing one place', () => {
  it("isn't possible for all apps, or while a link needs the copy", () => {
    expect(whyNotRemovedAlone(skill(all, copy(), link()), link())).toContain('only be removed from all');
    expect(whyNotRemovedAlone(skill(null, copy(), link()), copy())).toContain('through a link');
    expect(whyNotRemovedAlone(skill(null, copy(), link()), link())).toBeNull();
    expect(whyNotRemovedAlone(skill(only, copy(), copy({ id: 'c' })), copy())).toBeNull();
  });
});
