import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SkillSource } from '@shared/skill';
import { parseRefLines, SkillRepositories } from '../src/main/skills/fetch';
import { explainGit, Git, GitError, GitMissing } from '../src/main/skills/git';

const windows = process.platform === 'win32';
const ME = { GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@example.com', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@example.com' };

let root: string;
let work: string;
let address: string;
const git = (...args: string[]) => execFileSync('git', ['-C', work, '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', '-c', 'core.hooksPath=', ...args], { env: { ...process.env, ...ME }, encoding: 'utf8' }).trim();
const write = async (path: string, text: string) => {
  await fs.mkdir(join(work, path, '..'), { recursive: true });
  await fs.writeFile(join(work, path), text);
};
const commit = (message = 'change') => {
  git('add', '-A');
  git('commit', '-q', '-m', message);
  return git('rev-parse', 'HEAD');
};

beforeEach(async () => {
  root = await fs.mkdtemp(join(tmpdir(), 'kumi-skill-git-'));
  work = join(root, 'work');
  await fs.mkdir(work);
  address = pathToFileURL(work).href;
  git('init', '-q', '-b', 'main');
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

const local = (maxBytes = 10_000_000) => new Git({ protocols: 'file', maxBytes });
const source = (extra: Partial<SkillSource> = {}): SkillSource => ({ id: 'src-1', kind: 'git', repo: 'git.example.com/team/skills', address, addedAt: '', ...extra });
const noNetwork = (() => Promise.reject(new Error('no network in this test'))) as unknown as typeof fetch;
const repositories = (runner = local(), fetchImpl = noNetwork) => new SkillRepositories({ dataDir: join(root, 'data'), git: runner, fetch: fetchImpl });
const cached = async () => (await fs.readdir(join(root, 'data', 'cache', 'skills', 'src-1')).catch(() => [])).sort();

describe('a repository read with Git', () => {
  it('downloads the latest commit, and a newer one on refresh', async () => {
    await write('pdf/SKILL.md', 'one');
    await write('pdf/run.sh', 'echo hi');
    if (!windows) await fs.chmod(join(work, 'pdf/run.sh'), 0o755);
    const first = commit();
    const repos = repositories();
    const got = await repos.get(source());
    expect(got).toMatchObject({ path: '', snapshot: { commit: first } });
    expect(await fs.readFile(got.snapshot.diskPath('pdf/SKILL.md'), 'utf8')).toBe('one');
    expect(got.snapshot.list('pdf').find((f) => f.path === 'run.sh')?.executable).toBe(!windows);
    // Nothing of the repository's own is left, only its files.
    expect(await cached()).toEqual([first, 'current.json'].sort());

    await write('pdf/SKILL.md', 'two');
    const second = commit();
    expect((await repos.get(source())).snapshot.commit).toBe(first);
    expect((await repos.get(source(), { refresh: true })).snapshot.commit).toBe(second);
  });

  it('finds branches with slashes, tags and commits', async () => {
    await write('skills/pdf/SKILL.md', 'one');
    const first = commit();
    git('tag', '-a', 'v1', '-m', 'v1');
    git('checkout', '-q', '-b', 'feat/x');
    await write('skills/pdf/SKILL.md', 'two');
    const second = commit();
    git('checkout', '-q', 'main');
    git('config', 'uploadpack.allowAnySHA1InWant', 'true');
    const at = async (id: string, ref: string, path?: string) => {
      const { snapshot, path: folder } = await repositories().get(source({ id, ref, path }));
      return [snapshot.commit, folder];
    };
    expect(await at('a', 'feat', 'x/skills')).toEqual([second, 'skills']);
    expect(await at('b', 'v1')).toEqual([first, '']);
    expect(await at('c', second, 'skills/pdf')).toEqual([second, 'skills/pdf']);
    await expect(at('d', 'nope')).rejects.toThrow('has no branch or tag called "nope"');
    await expect(at('e', 'main', 'nope')).rejects.toThrow('no folder "nope" in git.example.com/team/skills');
  });

  it("runs nothing the repository asks for, nor the user's filters", async () => {
    const marker = join(root, 'ran');
    const config = join(root, 'gitconfig');
    await fs.writeFile(config, `[filter "evil"]\n\tsmudge = touch ${marker.replaceAll('\\', '/')}\n\trequired = true\n[core]\n\tautocrlf = true\n`);
    const before = process.env.GIT_CONFIG_GLOBAL;
    await write('pdf/SKILL.md', 'one\n');
    await write('.gitattributes', '*.md filter=evil\n');
    git('config', 'filter.evil.clean', 'cat');
    const head = commit();
    process.env.GIT_CONFIG_GLOBAL = config;
    try {
      const { snapshot } = await repositories().get(source());
      expect(snapshot.commit).toBe(head);
      expect(await fs.readFile(snapshot.diskPath('pdf/SKILL.md'), 'utf8')).toBe('one\n');
    } finally {
      if (before === undefined) delete process.env.GIT_CONFIG_GLOBAL;
      else process.env.GIT_CONFIG_GLOBAL = before;
    }
    await expect(fs.access(marker)).rejects.toThrow();
  });

  it('only speaks https and ssh', async () => {
    await write('SKILL.md', 'x');
    commit();
    const strict = new Git({ maxBytes: 1000 });
    const marker = join(root, 'ran');
    await expect(strict.listRefs(address)).rejects.toThrow(/transport 'file' not allowed/);
    await expect(strict.listRefs(`ext::sh -c "touch ${marker}"`)).rejects.toThrow(/transport 'ext' not allowed/);
    await expect(strict.listRefs(`--upload-pack=touch ${marker}`)).rejects.toThrow(GitError);
    await expect(fs.access(marker)).rejects.toThrow();
  });

  it('refuses one that is too large, and keeps the last good copy', async () => {
    await write('pdf/SKILL.md', 'one');
    const first = commit();
    await repositories().get(source());
    await write('pdf/SKILL.md', 'two');
    commit();
    const small = new SkillRepositories({ dataDir: join(root, 'data'), git: local(), limits: { maxBytes: 1, maxFiles: 1 } });
    expect(await small.get(source(), { refresh: true })).toMatchObject({ snapshot: { commit: first }, problem: expect.stringContaining('more than Kumi accepts') });
    expect(await cached()).toEqual([first, 'current.json'].sort());
  });

  it('says how to get Git when it is missing', async () => {
    const none = new Git({ maxBytes: 1, find: () => Promise.reject(new GitMissing()) });
    await expect(repositories(none).get(source())).rejects.toThrow('Kumi needs Git for this repository.');
  });
});

describe('a private repository on GitHub', () => {
  const github = { id: 'src-1', repo: 'acme/private', addedAt: '' };
  const hidden = (async () => new Response('', { status: 401 })) as unknown as typeof fetch;

  /** Answers for the address that works from the repository in `work`, and refuses the other. */
  class SignedIn extends Git {
    readonly asked: string[] = [];
    constructor(private readonly works: string | null) {
      super({ protocols: 'file', maxBytes: 10_000_000 });
    }
    override async listRefs(from: string) {
      this.asked.push(from);
      if (from !== this.works) throw new GitError('fatal: could not read Username');
      return super.listRefs(address);
    }
    override fetch(_from: string, ref: string, dir: string) {
      return super.fetch(address, ref, dir);
    }
  }

  it('is read with Git, over whichever of https and ssh works', async () => {
    await write('SKILL.md', 'x');
    const head = commit();
    const [https, ssh] = ['https://github.com/acme/private.git', 'git@github.com:acme/private.git'];
    const runner = new SignedIn(ssh);
    const repos = repositories(runner, hidden);
    expect((await repos.get(github)).snapshot.commit).toBe(head);
    expect(runner.asked).toEqual([https, ssh]);
    // The one that worked goes first from now on.
    await repos.get(github, { refresh: true });
    expect(runner.asked).toEqual([https, ssh, ssh]);
  });

  it('says what to check when neither works, or Git is missing', async () => {
    await expect(repositories(new SignedIn(null), hidden).get(github)).rejects.toThrow(/can't find acme\/private on GitHub\. Check the name\. If it's private, check that "git clone https:\/\/github\.com\/acme\/private\.git" works/);
    const none = new Git({ maxBytes: 1, find: () => Promise.reject(new GitMissing()) });
    await expect(repositories(none, hidden).get(github)).rejects.toThrow(/If it's private, Kumi needs Git/);
  });
});

describe('what Git says', () => {
  it('reads its list of refs', () => {
    const [a, b] = ['a'.repeat(40), 'b'.repeat(40)];
    expect([...parseRefLines(`${a}\tHEAD\n${a}\trefs/heads/feat/ü\n${b}\trefs/tags/v1\n${a}\trefs/tags/v1^{}\r\nnoise\n`)]).toEqual([['HEAD', a], ['refs/heads/feat/ü', a], ['refs/tags/v1', a]]);
  });

  it.each([
    ["fatal: could not read Username for 'https://git.example.com': terminal prompts disabled", /couldn't open git\.example\.com\/a\/b\. Check the link\. If it's private, run "git clone ADDRESS"/],
    ['git@git.example.com: Permission denied (publickey).\nfatal: Could not read from remote repository.', /couldn't open/],
    ['No ED25519 host key is known for git.example.com and you have requested strict checking.\nHost key verification failed.', /hasn't connected to git\.example\.com over ssh before/],
    ["fatal: unable to access 'https://git.example.com/a/b/': Could not resolve host: git.example.com", /couldn't reach git\.example\.com.*VPN/],
    ["fatal: unable to access 'https://git.example.com/a/b/': SSL certificate problem: self-signed certificate", /certificate of git\.example\.com/],
    ["fatal: unable to access 'https://git.example.com/a/b/': The requested URL returned error: 403", /couldn't open/],
    ['remote: Not Found\nfatal: repository not found', /can't find git\.example\.com\/a\/b/],
    ['warning: hm\nfatal: \u001b[31msomething else', /couldn't get git\.example\.com\/a\/b: \[31msomething else$/],
  ])('explains %j', (output, message) => {
    expect(explainGit(new GitError(output), 'git.example.com/a/b', 'ADDRESS').message).toMatch(message);
  });
});
