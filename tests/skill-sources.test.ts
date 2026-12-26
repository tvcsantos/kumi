import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseSourceLocation, skillPage, SkillSourceStore } from '../src/main/skills/sources';

describe('parseSourceLocation', () => {
  it.each([
    ['anthropics/skills', { repo: 'anthropics/skills' }],
    ['  anthropics/skills  ', { repo: 'anthropics/skills' }],
    ['acme_corp/my.skills-v2', { repo: 'acme_corp/my.skills-v2' }],
    ['anthropics/skills.git', { repo: 'anthropics/skills' }],
    ['https://github.com/anthropics/skills', { repo: 'anthropics/skills' }],
    ['https://github.com/anthropics/skills/', { repo: 'anthropics/skills' }],
    ['https://github.com/anthropics/skills.git', { repo: 'anthropics/skills' }],
    ['http://www.GitHub.com/anthropics/skills?tab=readme-ov-file#skills', { repo: 'anthropics/skills' }],
    ['github.com/anthropics/skills', { repo: 'anthropics/skills' }],
    ['git@github.com:anthropics/skills.git', { repo: 'anthropics/skills' }],
    ['ssh://git@github.com/anthropics/skills.git', { repo: 'anthropics/skills' }],
    ['https://github.com/anthropics/skills/tree/main', { repo: 'anthropics/skills', ref: 'main' }],
    ['https://github.com/anthropics/skills/tree/main/skills/pdf', { repo: 'anthropics/skills', ref: 'main', path: 'skills/pdf' }],
    ['https://github.com/anthropics/skills/blob/main/skills/pdf/SKILL.md', { repo: 'anthropics/skills', ref: 'main', path: 'skills/pdf' }],
    ['https://github.com/acme/tool/blob/main/SKILL.md', { repo: 'acme/tool', ref: 'main' }],
    ['https://github.com/acme/tool/tree/v1%2B2/My%20Skills', { repo: 'acme/tool', ref: 'v1+2', path: 'My Skills' }],
  ])('reads %s', (input, expected) => {
    expect(parseSourceLocation(input)).toEqual(expected);
  });

  it.each([
    ['https://gitlab.com/acme/tool', 'gitlab.com/acme/tool', 'https://gitlab.com/acme/tool'],
    ['gitlab.com/acme/tool.git', 'gitlab.com/acme/tool', 'https://gitlab.com/acme/tool.git'],
    ['https://gitlab.com/acme/team/web/tool/', 'gitlab.com/acme/team/web/tool', 'https://gitlab.com/acme/team/web/tool'],
    ['https://gitlab.acme.com/a/b/tool/-/tree/main/skills/pdf?ref_type=heads', 'gitlab.acme.com/a/b/tool', 'https://gitlab.acme.com/a/b/tool', 'main', 'skills/pdf'],
    ['https://gitlab.com/a/tool/-/blob/main/pdf/SKILL.md', 'gitlab.com/a/tool', 'https://gitlab.com/a/tool', 'main', 'pdf'],
    ['https://github.acme.com:8443/a/tool/tree/v2/skills', 'github.acme.com:8443/a/tool', 'https://github.acme.com:8443/a/tool', 'v2', 'skills'],
    ['https://acme.ghe.com/a/tool/tree/main/skills', 'acme.ghe.com/a/tool', 'https://acme.ghe.com/a/tool', 'main', 'skills'],
    ['acme@acme.ghe.com:a/tool.git', 'acme.ghe.com/a/tool', 'acme@acme.ghe.com:a/tool.git'],
    ['https://me@bitbucket.org/acme/tool.git', 'bitbucket.org/acme/tool', 'https://bitbucket.org/acme/tool.git'],
    ['https://bitbucket.org/acme/tool/src/main/skills/', 'bitbucket.org/acme/tool', 'https://bitbucket.org/acme/tool', 'main', 'skills'],
    ['https://codeberg.org/acme/tool/src/branch/main/skills/pdf/SKILL.md', 'codeberg.org/acme/tool', 'https://codeberg.org/acme/tool', 'main', 'skills/pdf'],
    ['https://org@dev.azure.com/org/My%20Project/_git/tool', 'dev.azure.com/org/My Project/_git/tool', 'https://dev.azure.com/org/My%20Project/_git/tool'],
    ['https://dev.azure.com/org/p/_git/tool?path=/skills/pdf&version=GBfeat/x', 'dev.azure.com/org/p/_git/tool', 'https://dev.azure.com/org/p/_git/tool', 'feat/x', 'skills/pdf'],
    ['git@gitlab.com:acme/team/tool.git', 'gitlab.com/acme/team/tool', 'git@gitlab.com:acme/team/tool.git'],
    ['git@github.com-work:acme/tool.git', 'github.com-work/acme/tool', 'git@github.com-work:acme/tool.git'],
    ['ssh://git@git.acme.com:7999/web/tool.git', 'git.acme.com:7999/web/tool', 'ssh://git@git.acme.com:7999/web/tool.git'],
  ])('reads %s, on another host', (input, repo, address, ref?: string, path?: string) => {
    expect(parseSourceLocation(input)).toEqual({ kind: 'git', repo, address, ...(ref ? { ref } : {}), ...(path ? { path } : {}) });
  });

  it('reads a folder, and shortens the home folder', () => {
    const home = resolve('/Users/me');
    const short = { kind: 'folder', repo: join('~', 'code', 'my skills') };
    for (const input of ['~/code/my skills', '~/code/my skills/', join(home, 'code', 'my skills'), `"${join(home, 'code', 'my skills')}"`]) expect(parseSourceLocation(input, home)).toEqual(short);
    expect(parseSourceLocation('/srv/skills', home)).toEqual({ kind: 'folder', repo: resolve('/srv/skills') });
    expect(parseSourceLocation('~', home)).toEqual({ kind: 'folder', repo: home });
  });

  it.each([
    ['', /Enter owner\/repo/],
    ['skills', /can't read "skills"/],
    ['a/b/c', /can't read/],
    ['-acme/skills', /isn't a GitHub repository name/],
    ['acme/..', /isn't a GitHub repository name/],
    ['acme/my skills', /can't read/],
    ['./skills', /can't read/],
    ['file:///Users/me/skills', /can't read/],
    ['https://github.com/anthropics', /isn't to a repository/],
    ['https://github.com/acme/tool/issues/3', /another page/],
    ['https://github.com/acme/tool/tree', /another page/],
    ['https://github.com/acme/tool/blob/main/README.md', /another page/],
    ['http://gitlab.com/acme/tool', /secure connection/],
    ['git://git.acme.com/tool', /can't read/],
    ['ext::sh -c touch% /tmp/x', /can't read/],
    ['https://gitlab.com/', /isn't to a repository/],
    ['https://gitlab.com/acme/tool/-/issues/3', /another page/],
    ['https://gitlab.com/acme/tool/-/blob/main/README.md', /another page/],
    ['https://dev.azure.com/org/p/_git', /isn't to a repository/],
    ['git@-oProxyCommand=x:acme/tool', /can't read/],
    ['ssh://-oProxyCommand=x/acme/tool', /can't read/],
    ['-x@git.acme.com:acme/tool', /can't read/],
    ['git@gitlab.com:../../etc', /can't read/],
    ['https://oauth2:token@gitlab.com/acme/tool', /password or token/],
    ['https://token@github.com/acme/tool', /password or token/],
    ['https://me:token@github.com/acme/tool', /password or token/],
    ['https://github.com/acme/tool/tree/main/..%2F..%2Fetc', /can't read/],
    ['https://github.com/acme/tool/tree/main/a%5Cb', /can't read/],
    ['https://github.com/acme/tool/tree/main/%00', /can't read/],
    ['https://github.com/acme/tool/tree/main/%E0%A4%A', /can't read/],
  ])('refuses %j', (input, message) => {
    expect(() => parseSourceLocation(input)).toThrow(message);
  });

  it("doesn't repeat a token in its message", () => {
    let message = '';
    try {
      parseSourceLocation('https://me:s3cret@github.com/acme/tool');
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toMatch(/password or token/);
    expect(message).not.toContain('s3cret');
  });
});

describe('skillPage', () => {
  it.each([
    ['anthropics/skills', 'https://github.com/anthropics/skills/tree/abc/a%20b/pdf'],
    ['git@gitlab.com:a/b/c.git', 'https://gitlab.com/a/b/c/-/tree/abc/a%20b/pdf'],
    ['https://acme.ghe.com/a/b.git', 'https://acme.ghe.com/a/b/tree/abc/a%20b/pdf'],
    ['acme@acme.ghe.com:a/b.git', 'https://acme.ghe.com/a/b/tree/abc/a%20b/pdf'],
    ['https://ghe.com.evil.example/a/b', 'https://ghe.com.evil.example/a/b'],
    ['https://bitbucket.org/a/b', 'https://bitbucket.org/a/b/src/abc/a%20b/pdf'],
    ['https://codeberg.org/a/b', 'https://codeberg.org/a/b/src/commit/abc/a%20b/pdf'],
    ['https://git.acme.com/a/b.git', 'https://git.acme.com/a/b'],
    ['git@github.com-work:a/b.git', undefined],
    ['/srv/skills', undefined],
  ])('links to a skill in %s', (input, url) => {
    expect(skillPage(parseSourceLocation(input), 'abc', 'a b/pdf')).toBe(url);
  });
});

describe('SkillSourceStore', () => {
  let dataDir: string;
  let store: SkillSourceStore;
  const again = () => new SkillSourceStore(dataDir).list();

  beforeEach(async () => {
    dataDir = await fs.mkdtemp(join(tmpdir(), 'kumi-skill-sources-'));
    store = new SkillSourceStore(dataDir);
  });
  afterEach(async () => {
    await fs.rm(dataDir, { recursive: true, force: true });
  });

  it('starts empty, and keeps what is added, in order', async () => {
    expect(await store.list()).toEqual([]);
    const a = await store.add('anthropics/skills');
    const b = await store.add('https://github.com/acme/tool/tree/main/skills');
    expect(b).toMatchObject({ repo: 'acme/tool', ref: 'main', path: 'skills' });
    expect(await again()).toEqual([a, b]);
    expect(await store.find(b.id)).toEqual(b);
  });

  it('refuses the same source twice, however it is written', async () => {
    await store.add('anthropics/skills');
    await expect(store.add('https://github.com/Anthropics/Skills.git')).rejects.toThrow('already in your list');
    // Another branch or folder is another source.
    await store.add('https://github.com/anthropics/skills/tree/main');
    await store.add('https://github.com/anthropics/skills/tree/main/skills');
    await expect(store.add('https://github.com/anthropics/skills/tree/main/skills/')).rejects.toThrow('already in your list');
    expect(await again()).toHaveLength(3);
  });

  it('keeps every change when several are made at once', async () => {
    const first = await store.add('acme/first');
    const results = await Promise.allSettled([store.add('acme/a'), store.add('acme/b'), store.remove(first.id), store.add('acme/a'), store.add('acme/c')]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled', 'rejected', 'fulfilled']);
    expect((await again()).map((s) => s.repo)).toEqual(['acme/a', 'acme/b', 'acme/c']);
  });

  it('removes one, and only that one', async () => {
    const a = await store.add('anthropics/skills');
    const b = await store.add('openai/skills');
    await store.remove(a.id);
    expect(await again()).toEqual([b]);
    expect(await store.find(a.id)).toBeUndefined();
  });

  it('saves nothing for a location it refuses', async () => {
    await expect(store.add('http://gitlab.com/acme/tool')).rejects.toThrow();
    expect(await fs.readdir(dataDir)).toEqual([]);
  });
});
