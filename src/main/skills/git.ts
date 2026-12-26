// Runs the user's own Git, for repositories Kumi can't download itself: private ones, and every host but GitHub. Git
// signs in the way it does in a terminal, so Kumi never sees a password. The address may come from a stranger, so Git
// runs without hooks, only speaks https and ssh, and never asks the user anything.

import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { refreshPath, which } from '../host';

const MAX_OUTPUT_BYTES = 32 * 1024 * 1024;
const MAX_ERROR_BYTES = 64 * 1024;
const REFS_TIMEOUT_MS = 60_000;
const FETCH_TIMEOUT_MS = 5 * 60 * 1000;
/** How often the size of a download is checked. */
const WATCH_MS = 500;

/** Git isn't installed. */
export class GitMissing extends Error {
  constructor() {
    super('Kumi needs Git for this repository. Install it from https://git-scm.com, then try again.');
  }
}

/** Git ran, and failed. `output` is what it said. */
export class GitError extends Error {
  constructor(readonly output: string) {
    super(output);
  }
}

/** On a Mac without developer tools, `/usr/bin/git` only opens a window that offers to install them. */
async function isRealGit(path: string): Promise<boolean> {
  if (process.platform !== 'darwin' || path !== '/usr/bin/git') return true;
  return new Promise((resolve) => execFile('/usr/bin/xcode-select', ['-p'], { timeout: 5000 }, (e) => resolve(!e)));
}

async function findGit(): Promise<string> {
  let git = await which('git');
  if (!git) {
    // Installed since Kumi started.
    await refreshPath();
    git = await which('git');
  }
  if (!git || !(await isRealGit(git))) throw new GitMissing();
  return git;
}

/** Variables that would point Git at another repository, set when Kumi is started from one. */
const REPOSITORY_VARS = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_NAMESPACE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES'];

function gitEnv(protocols: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of REPOSITORY_VARS) delete env[name];
  return {
    ...env,
    // Its messages are read by `explainGit`.
    LC_ALL: 'C',
    GIT_ALLOW_PROTOCOL: protocols,
    // No questions, in a terminal or a window: sign-ins that Git already has still work.
    GIT_TERMINAL_PROMPT: '0',
    GIT_ASKPASS: '',
    SSH_ASKPASS_REQUIRE: 'never',
    GCM_INTERACTIVE: 'never',
  };
}

function kill(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  if (process.platform === 'win32') {
    execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => undefined);
    return;
  }
  try {
    // The whole group: Git starts other programs to download.
    process.kill(-child.pid, 'SIGKILL');
  } catch {
    // It just ended.
  }
}

export interface GitOptions {
  /** For tests: the protocols Git may use, as in `GIT_ALLOW_PROTOCOL`. */
  protocols?: string;
  /** Largest download accepted. */
  maxBytes: number;
  find?: () => Promise<string>;
}

export class Git {
  private readonly protocols: string;
  private readonly find: () => Promise<string>;

  constructor(private readonly opts: GitOptions) {
    this.protocols = opts.protocols ?? 'https:ssh';
    this.find = opts.find ?? findGit;
  }

  /** Runs Git and yields what it prints. Stops it when the caller stops reading, or it takes too long. */
  private async *stream(args: string[], opts: { timeoutMs: number; env?: NodeJS.ProcessEnv; watch?: () => Promise<Error | undefined> }): AsyncGenerator<Buffer> {
    const git = await this.find();
    const child = spawn(git, args, {
      // Not in a folder that could be a repository, whose settings Git would read.
      cwd: tmpdir(),
      env: { ...gitEnv(this.protocols), ...opts.env },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      // A session of its own, without the terminal Kumi may have been started from, where ssh would ask for a password.
      detached: process.platform !== 'win32',
    });
    const stop = () => kill(child);
    process.once('exit', stop);
    let failure: Error | undefined;
    const fail = (e: Error) => {
      failure ??= e;
      stop();
    };
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (text: string) => {
      if (stderr.length < MAX_ERROR_BYTES) stderr += text;
    });
    const closed = new Promise<number | null>((resolve) => {
      child.once('error', (e) => {
        failure ??= new GitError(e.message);
        resolve(null);
      });
      child.once('close', resolve);
    });
    const timer = setTimeout(() => fail(new GitError('operation timed out')), opts.timeoutMs);
    const { watch } = opts;
    const watcher = watch && setInterval(() => void watch().then((e) => e && fail(e)), WATCH_MS);
    try {
      for await (const chunk of child.stdout as AsyncIterable<Buffer>) yield chunk;
      const code = await closed;
      if (failure) throw failure;
      if (code !== 0) throw new GitError(stderr.trim() || `Git stopped with code ${code}`);
    } finally {
      clearTimeout(timer);
      clearInterval(watcher);
      process.off('exit', stop);
      stop();
    }
  }

  private async run(args: string[], opts: Parameters<Git['stream']>[1]): Promise<string> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of this.stream(args, opts)) {
      size += chunk.length;
      if (size > MAX_OUTPUT_BYTES) throw new Error("Git sent a list of branches Kumi can't read.");
      chunks.push(chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
  }

  /** Windows' ssh has a hidden window to ask in, so there it's told not to, unless the user chose how to run it. */
  private async sshEnv(): Promise<NodeJS.ProcessEnv> {
    if (process.platform !== 'win32' || process.env.GIT_SSH_COMMAND || process.env.GIT_SSH) return {};
    const own = await this.run(['config', '--get', 'core.sshCommand'], { timeoutMs: 5000 }).catch(() => '');
    return own.trim() ? {} : { GIT_SSH_COMMAND: 'ssh -o BatchMode=yes' };
  }

  /** The commit each branch and tag points to, as lines of `<commit>\t<name>`. */
  async listRefs(address: string): Promise<string> {
    return this.run(['ls-remote', '--', address, 'HEAD', 'refs/heads/*', 'refs/tags/*'], { timeoutMs: REFS_TIMEOUT_MS, env: await this.sshEnv() });
  }

  /**
   * Downloads one commit into a new bare repository at `dir`, without its history.
   * @param ref Full name of a branch or tag, or a commit.
   * @returns The commit that arrived, which is newer than expected when someone just pushed.
   */
  async fetch(address: string, ref: string, dir: string): Promise<string> {
    // A commit this long is only in repositories that use SHA-256, which don't mix with the others.
    const format = /^[0-9a-f]{64}$/.test(ref) ? ['--object-format=sha256'] : [];
    await this.run(['init', '--quiet', '--bare', '--template=', ...format, dir], { timeoutMs: REFS_TIMEOUT_MS });
    const settings = ['core.hooksPath=' + join(dir, 'no-hooks'), 'gc.auto=0', 'maintenance.auto=false', 'fetch.writeCommitGraph=false'];
    const args = ['--git-dir', dir, ...settings.flatMap((s) => ['-c', s]), 'fetch', '--quiet', '--depth=1', '--no-tags', '--no-recurse-submodules', '--', address, ref];
    const watch = async () => ((await sizeOf(join(dir, 'objects', 'pack'))) > this.opts.maxBytes ? new Error('The repository is larger than Kumi accepts.') : undefined);
    await this.run(args, { timeoutMs: FETCH_TIMEOUT_MS, watch, env: await this.sshEnv() });
    return (await this.run(['--git-dir', dir, 'rev-parse', '--verify', 'FETCH_HEAD^{commit}'], { timeoutMs: REFS_TIMEOUT_MS })).trim();
  }

  /** The files of a commit that `fetch` got, as a tar file with everything in one folder. */
  archive(dir: string, commit: string): AsyncIterable<Uint8Array> {
    // Away from the user's settings, where a repository's own could start a filter, or change line endings.
    const env = { HOME: dir, XDG_CONFIG_HOME: dir, GIT_CONFIG_GLOBAL: join(dir, 'no-config'), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_COUNT: '0', GIT_CONFIG_PARAMETERS: '' };
    return this.stream(['--git-dir', dir, 'archive', '--format=tar', '--prefix=repository/', commit], { timeoutMs: FETCH_TIMEOUT_MS, env });
  }
}

async function sizeOf(dir: string): Promise<number> {
  const names = await fs.readdir(dir).catch(() => [] as string[]);
  const sizes = await Promise.all(names.map((name) => fs.stat(join(dir, name)).then((s) => s.size, () => 0)));
  return sizes.reduce((sum, size) => sum + size, 0);
}

/** What Git's answer means for the user. `address` is what they can try in a terminal. */
export function explainGit(e: unknown, repo: string, address: string): Error {
  if (!(e instanceof GitError)) return e as Error;
  const host = repo.split('/')[0];
  const { output } = e;
  const has = (pattern: RegExp) => pattern.test(output);
  const tryIt = `Run "git clone ${address}" in a terminal`;
  if (has(/host key verification failed/i)) return new Error(`Your computer hasn't connected to ${host} over ssh before, or its key changed. ${tryIt} to check, then try again.`);
  if (has(/could not resolve|connection refused|timed out|failed to connect|no route to host|network is (?:unreachable|down)|couldn't connect/i)) {
    return new Error(`Kumi couldn't reach ${host}. Check your connection, and your VPN if it needs one, then try again.`);
  }
  if (has(/certificate/i)) return new Error(`Git doesn't trust the certificate of ${host}. ${tryIt} to see why.`);
  if (has(/could not read (?:username|password)|terminal prompts disabled|authentication failed|permission denied|access denied|error: 40[13]/i)) {
    // Most hosts also ask for a sign-in when a repository doesn't exist.
    return new Error(`Git couldn't open ${repo}. Check the link. If it's private, run "git clone ${address}" in a terminal to sign in, then try again.`);
  }
  if (has(/not found|does not exist|could not be found|does not appear to be a git repository|project you were looking for/i)) {
    return new Error(`Kumi can't find ${repo}. Check the link, and that your account can see it.`);
  }
  // The line that says why, without the control characters a server may have put in it.
  const lines = output.split('\n').map((l) => l.replace(/\p{Cc}/gu, '').trim()).filter(Boolean);
  const line = lines.find((l) => /^(?:fatal|error):/.test(l)) ?? lines[0] ?? '';
  return new Error(`Git couldn't get ${repo}: ${line.replace(/^(?:fatal|error): /, '').slice(0, 200)}`);
}
