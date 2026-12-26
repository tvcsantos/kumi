import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { Header } from 'tar';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SkillSource } from '@shared/skill';
import { SkillCatalog } from '../src/main/skills/catalog';
import type { FetchedSource, SkillRepositories } from '../src/main/skills/fetch';
import { RepoSnapshot, unpackRepository } from '../src/main/skills/repository';
import { findSkillFolders, readSkill, scanSkills } from '../src/main/skills/scan';
import { SkillSourceStore } from '../src/main/skills/sources';

type Entry = { path: string; text?: string | Buffer; mode?: number; link?: string };

let root: string;
let count = 0;
beforeEach(async () => {
  root = await fs.mkdtemp(join(tmpdir(), 'kumi-skill-scan-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

async function repo(entries: Entry[], commit = 'a'.repeat(40)): Promise<RepoSnapshot> {
  const parts: Uint8Array[] = [];
  for (const e of entries) {
    const body = Buffer.from(e.text ?? '');
    const block = new Uint8Array(512);
    new Header({ path: `r/${e.path}`, mode: e.mode ?? 0o644, size: body.length, type: e.link === undefined ? 'File' : 'SymbolicLink', linkpath: e.link, mtime: new Date(0) }).encode(block, 0);
    parts.push(block, body, new Uint8Array((512 - (body.length % 512)) % 512));
  }
  const dir = join(root, String(count++));
  await unpackRepository(gzipSync(Buffer.concat([...parts, new Uint8Array(1024)])), dir, { maxBytes: 20_000_000, maxFiles: 500 });
  return (await RepoSnapshot.open(dir, commit))!;
}
const skill = (name: string, description = `About ${name}.`, body = '') => `---\nname: ${name}\ndescription: ${description}\n---\n${body}`;
const at = (path: string, description?: string): Entry => ({ path: `${path}/SKILL.md`, text: skill(path.split('/').at(-1)!, description) });

describe('findSkillFolders', () => {
  it('finds skills at any level down to the limit, except in .git and node_modules', async () => {
    const deep = (n: number) => Array.from({ length: n }, (_, i) => `d${i}`).join('/');
    const r = await repo([at('pdf'), at('.github/skills/docs'), at('node_modules/pkg/skill'), at('.git/skill'), at(deep(10)), at(`x/${deep(10)}`), { path: 'README.md', text: 'x' }, { path: 'other/skill.md', text: 'x' }]);
    expect(findSkillFolders(r)).toEqual(['.github/skills/docs', deep(10), 'pdf']);
  });

  it('lists each skill once when folders are links to it', async () => {
    // The shape of microsoft/skills: a flat folder of links to skills kept in plugins.
    const r = await repo([
      at('.github/plugins/azure/skills/blob'),
      at('.github/plugins/azure/skills/cosmos'),
      { path: 'skills/python/blob', link: '../../.github/plugins/azure/skills/blob' },
      { path: 'skills/python/cosmos', link: '../../.github/plugins/azure/skills/cosmos' },
      { path: 'all', link: 'skills/python' },
      { path: 'gone', link: 'nowhere' },
      { path: 'out', link: '../../etc' },
      { path: 'loop', link: '.' },
    ]);
    const both = ['.github/plugins/azure/skills/blob', '.github/plugins/azure/skills/cosmos'];
    expect(findSkillFolders(r)).toEqual(both);
    // Also when a source asks only for the folder of links.
    expect(findSkillFolders(r, 'skills/python')).toEqual(both);
    expect(findSkillFolders(r, 'all')).toEqual(both);
  });

  it('looks only in the folder a source asks for', async () => {
    const r = await repo([at('a/pdf'), at('b/docx')]);
    expect(findSkillFolders(r, 'b')).toEqual(['b/docx']);
    expect(findSkillFolders(r, 'b/docx')).toEqual(['b/docx']);
    expect(findSkillFolders(r, 'c')).toEqual([]);
  });
});

describe('scanSkills', () => {
  it('names a skill after its repository when it is the whole repository', async () => {
    const [found] = await scanSkills(await repo([{ path: 'SKILL.md', text: skill('my-skill') }]), 'acme/my-skill');
    expect(found).toMatchObject({ path: '', name: 'my-skill', installable: true });
    expect(found.parsed.findings).toEqual([]);
  });

  it('says which skill another one is part of', async () => {
    const found = await scanSkills(await repo([at('qdrant'), at('qdrant/scaling/qps'), at('qdrant/scaling'), at('qdrant-other')]), 'a/b');
    expect(found.map((s) => [s.path, s.partOf])).toEqual([
      ['qdrant', undefined],
      ['qdrant-other', undefined],
      ['qdrant/scaling', 'qdrant'],
      ['qdrant/scaling/qps', 'qdrant/scaling'],
    ]);
  });

  it('lists a skill with a file it cannot have, but not as installable', async () => {
    const found = await scanSkills(await repo([at('leaky'), { path: 'leaky/secrets', link: '../../../etc' }, at('fine')]), 'a/b');
    expect(found.map((s) => [s.name, s.installable])).toEqual([['fine', true], ['leaky', false]]);
    expect(found[1].parsed).toMatchObject({ description: 'About leaky.', findings: [{ id: 'incomplete', level: 'error', message: expect.stringContaining('leads outside the repository') }] });
  });

  it('gives one reason when SKILL.md itself is unreadable', async () => {
    const found = await scanSkills(await repo([{ path: 'broken/SKILL.md', link: 'gone.md' }, { path: 'huge/SKILL.md', text: skill('huge', 'd', 'x'.repeat(2 * 1024 * 1024)) }]), 'a/b');
    expect(found.map((s) => [s.name, s.installable, s.parsed.findings.filter((f) => f.level === 'error').map((f) => f.id)])).toEqual([
      ['broken', false, ['incomplete']],
      ['huge', false, ['incomplete']],
    ]);
  });
});

describe('readSkill', () => {
  it('describes every file, sorted', async () => {
    const r = await repo([
      at('pdf'),
      { path: 'pdf/scripts/run.py', text: 'print()' },
      { path: 'pdf/helper', text: '#!/bin/sh\necho hi' },
      { path: 'pdf/logo.png', text: Buffer.from([0x89, 0x50, 0, 1]) },
      { path: 'pdf/notes.md', link: '../shared/notes.md' },
      { path: 'shared/notes.md', text: 'notes' },
    ]);
    const { files, parsed } = await readSkill(r, 'a/b', 'pdf');
    expect(files.map((f) => [f.path, f.size, f.script, f.binary])).toEqual([
      ['SKILL.md', skill('pdf').length, false, false],
      ['helper', 17, true, false],
      ['logo.png', 4, false, true],
      ['notes.md', 5, false, false],
      ['scripts/run.py', 7, true, false],
    ]);
    expect(files.every((f) => !('from' in f))).toBe(true);
    // `helper` shows it's a script only by its first line.
    expect(parsed.findings.filter((f) => f.id === 'scripts')).toMatchObject([{ evidence: [{ text: 'helper' }, { text: 'scripts/run.py' }] }]);
  });

  it('finds hidden characters in any text file, before the milder findings', async () => {
    const r = await repo([
      { path: 'x/SKILL.md', text: skill('x', 'd', 'a\u202Eb') },
      { path: 'x/more.md', text: 'fine\nbad\u202E' },
      { path: 'x/bom.md', text: '\uFEFFfine' },
      { path: 'x/run.sh', text: 'x' },
      { path: 'x/data.bin', text: Buffer.from('\0\u202E') },
    ]);
    const { findings } = (await readSkill(r, 'a/b', 'x')).parsed;
    const hidden = findings.filter((f) => f.id === 'hidden-characters');
    expect(hidden).toHaveLength(1);
    expect(hidden[0].evidence.map((e) => e.text.split(':')[0]).slice(1)).toEqual(['more.md, line 2']);
    expect(findings.map((f) => f.id)).toEqual(['hidden-characters', 'scripts']);
  });

  it('reads only the start of a large file', async () => {
    const r = await repo([at('x'), { path: 'x/big.txt', text: 'x'.repeat(2 * 1024 * 1024) }, { path: 'x/big.bin', text: Buffer.alloc(2 * 1024 * 1024) }]);
    const { files } = await readSkill(r, 'a/b', 'x');
    expect(files.map((f) => [f.path, f.binary])).toEqual([['SKILL.md', false], ['big.bin', true], ['big.txt', false]]);
  });
});

describe('SkillCatalog', () => {
  const source = (id: string): SkillSource => ({ id, repo: `acme/${id}`, addedAt: '' });
  const make = (results: Record<string, () => FetchedSource>) => {
    const sources = Object.keys(results).map(source);
    const get = vi.fn(async (s: SkillSource, _opts?: { refresh?: boolean }) => results[s.id]());
    const catalog = new SkillCatalog(
      { list: async () => sources, find: async (id: string) => sources.find((s) => s.id === id) } as unknown as SkillSourceStore,
      {
        get,
        open: async (id: string, commit: string) => {
          const { snapshot } = results[id]();
          return snapshot.commit === commit ? snapshot : null;
        },
      } as unknown as SkillRepositories,
    );
    return { catalog, get };
  };

  it('searches names, descriptions and repositories, best match first', async () => {
    const one = await repo([at('pdf-forms'), at('pdf'), at('fill-pdf'), at('docx', 'Works with Word, not PDF files.'), at('art')]);
    const two = await repo([at('charts')]);
    const { catalog } = make({ one: () => ({ snapshot: one, path: '' }), two: () => ({ snapshot: two, path: '' }) });
    const names = async (q: string, id?: string) => (await catalog.search(q, id)).skills.map((s) => s.name);
    expect(await names('PDF')).toEqual(['pdf', 'pdf-forms', 'fill-pdf', 'docx']);
    expect(await names('pdf forms')).toEqual(['pdf-forms']);
    expect(await names('word docx')).toEqual(['docx']);
    expect(await names('acme/two')).toEqual(['charts']);
    expect(await names('nothing like it')).toEqual([]);
    expect(await names('  ')).toEqual(['art', 'charts', 'docx', 'fill-pdf', 'pdf', 'pdf-forms']);
    expect(await names('', 'two')).toEqual(['charts']);
  });

  it("reports a failing source next to the others' skills", async () => {
    const good = await repo([at('pdf')]);
    const { catalog } = make({
      good: () => ({ snapshot: good, path: '' }),
      bad: () => {
        throw new Error('No network.');
      },
      old: () => ({ snapshot: good, path: '', problem: 'GitHub is down.' }),
    });
    const page = await catalog.search('');
    expect(page.skills.map((s) => s.repo)).toEqual(['acme/good', 'acme/old']);
    expect(page.problems).toEqual([
      { sourceId: 'bad', repo: 'acme/bad', message: 'No network.', outdated: false },
      { sourceId: 'old', repo: 'acme/old', message: 'GitHub is down.', outdated: true },
    ]);
    await expect(catalog.refresh('old')).rejects.toThrow('GitHub is down.');
  });

  it('shows a new commit once it is fetched', async () => {
    let current = await repo([at('pdf')], '1'.repeat(40));
    const { catalog, get } = make({ one: () => ({ snapshot: current, path: '' }) });
    expect((await catalog.search('')).skills.map((s) => s.name)).toEqual(['pdf']);
    current = await repo([at('docx')], '2'.repeat(40));
    await catalog.refresh('one');
    expect(get.mock.lastCall![1]).toEqual({ refresh: true });
    expect((await catalog.search('')).skills).toMatchObject([{ name: 'docx', commit: '2'.repeat(40) }]);
  });

  it('reads one skill, and only one that is listed', async () => {
    const one = await repo([at('pdf'), at('pdf/part'), { path: 'private/notes.md', text: 'x' }]);
    const { catalog } = make({ one: () => ({ snapshot: one, path: '' }) });
    expect(await catalog.get('one', 'pdf/part')).toMatchObject({ sourceId: 'one', repo: 'acme/one', name: 'part', description: 'About part.', partOf: 'pdf', installable: true, files: [{ path: 'SKILL.md' }] });
    await expect(catalog.get('one', 'private')).rejects.toThrow('no longer in acme/one');
    await expect(catalog.get('one', '../..')).rejects.toThrow('no longer in acme/one');
    await expect(catalog.get('gone', 'pdf')).rejects.toThrow('no longer in your list');
  });

  it('reads one file of a skill, and nothing outside it', async () => {
    const one = await repo([at('pdf'), { path: 'pdf/logo.png', text: Buffer.from([0x89, 0, 1]) }, { path: 'pdf/big.txt', text: 'x'.repeat(1024 * 1024 + 1) }, { path: 'pdf/notes.md', link: '../shared.md' }, { path: 'shared.md', text: '<b>shared</b>' }, { path: 'docs/x.md', text: 'x' }]);
    const { catalog } = make({ one: () => ({ snapshot: one, path: '' }) });
    const c = 'a'.repeat(40);
    expect(await catalog.file('one', c, 'pdf', 'SKILL.md')).toEqual({ path: 'SKILL.md', size: skill('pdf').length, text: skill('pdf') });
    expect(await catalog.file('one', c, 'pdf', 'notes.md')).toMatchObject({ text: '<b>shared</b>' });
    expect(await catalog.file('one', c, 'pdf', 'logo.png')).toEqual({ path: 'logo.png', size: 3, problem: "This isn't a text file." });
    expect(await catalog.file('one', c, 'pdf', 'big.txt')).toMatchObject({ problem: 'This file is too large to show.' });
    for (const file of ['../shared.md', '../../snapshot.json', '/etc/passwd', 'gone.md', '']) await expect(catalog.file('one', c, 'pdf', file)).rejects.toThrow("isn't part of the skill");
    await expect(catalog.file('one', c, 'docs', 'x.md')).rejects.toThrow("isn't part of the skill");
    await expect(catalog.file('one', c, '..', 'x.md')).rejects.toThrow();
    await expect(catalog.file('one', 'b'.repeat(40), 'pdf', 'SKILL.md')).rejects.toThrow('no longer on this computer');
  });

  it('adds a source only when it has skills, and cleans up after itself', async () => {
    const good = await repo([at('pdf')]);
    const empty = await repo([{ path: 'README.md', text: 'x' }]);
    const store = new SkillSourceStore(root);
    const forget = vi.fn(async (_id: string) => undefined);
    const get = async (s: SkillSource): Promise<FetchedSource> => {
      if (s.repo === 'acme/gone') throw new Error("Kumi can't find acme/gone on GitHub.");
      return { snapshot: s.repo === 'acme/good' ? good : empty, path: s.path ?? '' };
    };
    const catalog = new SkillCatalog(store, { get, forget } as unknown as SkillRepositories);
    const source = await catalog.addSource('acme/good');
    expect(await store.list()).toEqual([source]);
    expect(forget).not.toHaveBeenCalled();
    await expect(catalog.addSource('acme/empty')).rejects.toThrow('no skills in acme/empty');
    await expect(catalog.addSource('https://github.com/acme/empty/tree/main/docs')).rejects.toThrow('the folder "docs" of acme/empty');
    await expect(catalog.addSource('acme/gone')).rejects.toThrow("can't find");
    await expect(catalog.addSource('Acme/Good')).rejects.toThrow('already in your list');
    expect(await store.list()).toEqual([source]);
    expect(forget).toHaveBeenCalledTimes(3);
    await catalog.removeSource(source.id);
    expect(await store.list()).toEqual([]);
    expect(forget).toHaveBeenLastCalledWith(source.id);
  });
});
