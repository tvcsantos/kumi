import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseSourceLocation, SkillSourceStore } from '../src/main/skills/sources';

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
    ['', /Enter owner\/repo/],
    ['skills', /can't read "skills"/],
    ['a/b/c', /can't read/],
    ['-acme/skills', /isn't a GitHub repository name/],
    ['acme/..', /isn't a GitHub repository name/],
    ['acme/my skills', /can't read/],
    ['/Users/me/skills', /can't read/],
    ['file:///Users/me/skills', /can't read/],
    ['https://github.com/anthropics', /isn't to a repository/],
    ['https://github.com/acme/tool/issues/3', /another page/],
    ['https://github.com/acme/tool/tree', /another page/],
    ['https://github.com/acme/tool/blob/main/README.md', /another page/],
    ['https://gitlab.com/acme/tool', /only add repositories from github\.com for now, not gitlab\.com/],
    ['gitlab.com/acme/tool', /not gitlab\.com/],
    ['git@gitlab.com:acme/tool.git', /not gitlab\.com/],
    ['https://github.com.evil.example/acme/tool', /not github\.com\.evil\.example/],
    ['https://github.com:8443/acme/tool', /not github\.com:8443/],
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

  it('removes one, and only that one', async () => {
    const a = await store.add('anthropics/skills');
    const b = await store.add('openai/skills');
    await store.remove(a.id);
    expect(await again()).toEqual([b]);
    expect(await store.find(a.id)).toBeUndefined();
  });

  it('saves nothing for a location it refuses', async () => {
    await expect(store.add('https://gitlab.com/acme/tool')).rejects.toThrow();
    expect(await fs.readdir(dataDir)).toEqual([]);
  });
});
