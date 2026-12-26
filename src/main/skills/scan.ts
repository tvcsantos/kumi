// Finds the skills in a downloaded repository, and reads one for review.

import { promises as fs } from 'node:fs';
import { basename, join } from 'node:path';
import {
  canInstallSkill,
  HIDDEN_MESSAGE,
  hiddenCharacters,
  isScript,
  parseSkill,
  SCRIPTS_MESSAGE,
  type ParsedSkill,
  type SkillDetailFile,
  type SkillEvidence,
  type SkillFile,
  type SkillFinding,
} from '@shared/skill';
import { mapSome } from './parallel';
import type { RepoSnapshot, SnapshotFile } from './repository';

const SKILL_FILE = 'SKILL.md';
/** `microsoft/skills` has some 8 levels down. */
const MAX_DEPTH = 10;
const SKIPPED = new Set(['.git', 'node_modules']);
/** The largest in the skills Kumi was tried on is 300 KB. */
const MAX_SKILL_FILE = 2 * 1024 * 1024;
/** Text files up to this size are checked for hidden characters. */
const MAX_CHECKED_FILE = 1024 * 1024;
/** How much of a file is read to tell text from binary, as Git does. */
const HEAD = 8000;

/**
 * The real path of every folder with a `SKILL.md`, up to 10 levels below `root`. A skill reached through several links is
 * listed once, where it really is.
 */
export function findSkillFolders(snapshot: RepoSnapshot, root = ''): string[] {
  const start = snapshot.realPath(root);
  if (start === null || !snapshot.hasFolder(root)) return [];
  const found: string[] = [];
  const seen = new Set([start]);
  // Level by level, so a folder with several routes to it is reached by the shortest.
  let level = [start];
  for (let depth = 0; level.length && depth <= MAX_DEPTH; depth++) {
    const next: string[] = [];
    for (const folder of level) {
      for (const [name, kind] of snapshot.children(folder)) {
        const at = folder ? `${folder}/${name}` : name;
        // A SKILL.md that can't be read is still a skill, which then says why it can't be installed.
        if (name === SKILL_FILE && kind !== 'folder') found.push(folder);
        if (SKIPPED.has(name) || kind === 'file' || kind === 'lost') continue;
        const real = snapshot.realPath(at);
        if (real === null || seen.has(real) || !snapshot.hasFolder(real)) continue;
        seen.add(real);
        next.push(real);
      }
    }
    level = next;
  }
  return found.sort();
}

export interface ScannedSkill {
  /** The skill's folder in the repository; empty when the repository itself is the skill. */
  path: string;
  /** The name it installs under, or its folder's name when it can't be installed. */
  name: string;
  parsed: ParsedSkill;
  installable: boolean;
  /** Path of the closest folder above that is a skill too. */
  partOf?: string;
}

function withFinding(parsed: ParsedSkill, finding: SkillFinding): ParsedSkill {
  return { ...parsed, findings: [finding, ...parsed.findings] };
}

async function read(snapshot: RepoSnapshot, repo: string, path: string): Promise<{ skill: Omit<ScannedSkill, 'partOf'>; files: SnapshotFile[] }> {
  const folder = (path || repo).split(/[/\\]/).at(-1)!;
  let files: SnapshotFile[] = [];
  let problem: string | undefined;
  try {
    files = snapshot.list(path);
  } catch (e) {
    problem = (e as Error).message;
  }
  // Found even when another file of the skill is the problem, so the list can still say what the skill is.
  const real = snapshot.realPath(path ? `${path}/${SKILL_FILE}` : SKILL_FILE);
  const file = real === null ? undefined : snapshot.file(real);
  if (file && file.size > MAX_SKILL_FILE) problem ??= `Its ${SKILL_FILE} is too large to read.`;
  const text = file && file.size <= MAX_SKILL_FILE ? await fs.readFile(snapshot.diskPath(file.path), 'utf8') : null;
  let parsed = parseSkill(text, folder, files);
  if (problem) {
    // "There's no SKILL.md" would be wrong next to the real reason.
    parsed = { ...parsed, findings: parsed.findings.filter((f) => f.id !== 'missing-file') };
    parsed = withFinding(parsed, { id: 'incomplete', level: 'error', message: `Kumi can't install all of this skill. ${problem}`, evidence: [] });
  }
  return { skill: { path, name: parsed.installName ?? folder, parsed, installable: canInstallSkill(parsed) }, files };
}

/** Every skill in a repository, or in one folder of it, sorted by path. */
export async function scanSkills(snapshot: RepoSnapshot, repo: string, root = ''): Promise<ScannedSkill[]> {
  const folders = findSkillFolders(snapshot, root);
  const known = new Set(folders);
  return mapSome(folders, async (path) => {
    const { skill } = await read(snapshot, repo, path);
    const parts = path.split('/');
    let partOf: string | undefined;
    for (let n = parts.length - 1; n > 0 && partOf === undefined; n--) {
      const above = parts.slice(0, n).join('/');
      if (known.has(above)) partOf = above;
    }
    return { ...skill, partOf };
  });
}

/** One skill with all its files, each looked at for what a reviewer should know. */
export async function readSkill(snapshot: RepoSnapshot, repo: string, path: string): Promise<Omit<ScannedSkill, 'partOf'> & { files: SkillDetailFile[] }> {
  const { skill, files } = await read(snapshot, repo, path);
  return { ...skill, ...(await lookInside(skill.parsed, files.map(({ from, ...file }) => ({ file, disk: snapshot.diskPath(from) })))) };
}

/** What's in a skill's folder on this computer, such as an installed one. Links in it are left out: Kumi never makes them. */
export async function readSkillFolder(dir: string): Promise<{ parsed: ParsedSkill; files: SkillDetailFile[] }> {
  const found: { file: SkillFile; disk: string }[] = [];
  const walk = async (folder: string, prefix: string) => {
    for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
      const disk = join(folder, entry.name);
      if (entry.isDirectory()) await walk(disk, `${prefix}${entry.name}/`);
      else if (entry.isFile() && entry.name !== '.DS_Store') {
        const { size, mode } = await fs.stat(disk);
        found.push({ file: { path: prefix + entry.name, size, executable: process.platform !== 'win32' && !!(mode & 0o100) }, disk });
      }
    }
  };
  await walk(dir, '');
  const main = found.find((f) => f.file.path === SKILL_FILE);
  const text = main && main.file.size <= MAX_SKILL_FILE ? await fs.readFile(main.disk, 'utf8') : null;
  return lookInside(parseSkill(text, basename(dir), found.map((f) => f.file)), found);
}

/** Looks at every file for what a reviewer should know. */
async function lookInside(parsed: ParsedSkill, found: { file: SkillFile; disk: string }[]): Promise<{ parsed: ParsedSkill; files: SkillDetailFile[] }> {
  const sorted = [...found].sort(({ file: a }, { file: b }) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const looked = await mapSome(sorted, async ({ file, disk }) => {
    const whole = file.size <= MAX_CHECKED_FILE;
    const data = whole ? await fs.readFile(disk) : await readHead(disk);
    const binary = data.subarray(0, HEAD).includes(0);
    const detail: SkillDetailFile = { ...file, script: isScript(file) || data.subarray(0, 2).toString('latin1') === '#!', binary };
    // SKILL.md has its own finding, with line numbers.
    const check = whole && !binary && file.path !== SKILL_FILE;
    const hidden: SkillEvidence[] = check ? hiddenCharacters(data.toString('utf8')).map((h) => ({ text: `${file.path}, line ${h.line}: ${h.text}` })) : [];
    return { detail, hidden };
  });
  const details = looked.map((l) => l.detail);
  const hidden = looked.flatMap((l) => l.hidden);

  return { parsed: addFindings(parsed, details, hidden), files: details };
}

/** Adds what only the content of the files shows: hidden characters, and scripts with neither the name nor the mode of one. */
function addFindings(parsed: ParsedSkill, files: SkillDetailFile[], hidden: SkillEvidence[]): ParsedSkill {
  const findings = parsed.findings.map((f) => ({ ...f }));
  const put = (finding: SkillFinding, before: SkillFinding['level'][]) => {
    const at = findings.findIndex((f) => f.id === finding.id);
    if (at >= 0) findings[at] = finding;
    else {
      const next = findings.findIndex((f) => before.includes(f.level));
      findings.splice(next < 0 ? findings.length : next, 0, finding);
    }
  };
  if (hidden.length) {
    const own = findings.find((f) => f.id === 'hidden-characters')?.evidence ?? [];
    put({ id: 'hidden-characters', level: 'warning', message: HIDDEN_MESSAGE, evidence: [...own, ...hidden] }, ['notice', 'info']);
  }
  const scripts = files.filter((f) => f.script);
  if (scripts.length) put({ id: 'scripts', level: 'notice', message: SCRIPTS_MESSAGE, evidence: scripts.map((f) => ({ text: f.path })) }, ['info']);
  return { ...parsed, findings };
}

async function readHead(path: string): Promise<Buffer> {
  const file = await fs.open(path);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(HEAD), 0, HEAD, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

/** What `after` has that a reviewer should know and `before` didn't have, down to the single line or file. */
export function newFindings(before: SkillFinding[], after: SkillFinding[]): SkillFinding[] {
  return after.flatMap((finding) => {
    const known = before.find((f) => f.id === finding.id);
    if (!known) return [finding];
    const seen = new Set(known.evidence.map((e) => e.text));
    const evidence = finding.evidence.filter((e) => !seen.has(e.text));
    return evidence.length ? [{ ...finding, evidence }] : [];
  });
}
