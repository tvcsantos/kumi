// Agent Skills: a folder with a `SKILL.md` (YAML frontmatter, then instructions) and optional scripts and references.
// Reads a `SKILL.md`, decides the folder name to install under, and lists what a reviewer should know. Kumi installs a
// skill's files unchanged, so nothing here rewrites them. The findings help a reviewer; they aren't a malware scan.
// Spec: https://agentskills.io/specification
// Pure functions, so the renderer can use them too.

import { FAILSAFE_SCHEMA, load, YAMLException } from 'js-yaml';
import type { ClientId, DiffLine } from './types';

/** `all`: every compatible app, through the shared folder. `only`: copies in the chosen apps' own folders. */
export type SkillAvailability = { kind: 'all' } | { kind: 'only'; apps: ClientId[] };

export type SkillScope = { kind: 'user' } | { kind: 'project'; projectDir: string };

/** One folder, or one link, that Kumi created for a skill. */
export interface SkillPlacement {
  /** `<skills folder>/<skill name>`. */
  path: string;
  mode: 'copy' | 'link';
  /** Why it exists: the shared folder, or these apps' own folder. */
  for: 'shared' | ClientId[];
  /** Hash of the folder as installed, to notice later edits. */
  fingerprint: string;
  /** The topmost folder Kumi had to create to put the skill here, so removing the skill can remove it too. */
  createdFolder?: string;
}

/** A skill Kumi installed. */
export interface SkillRecord {
  id: string;
  /** The installed folder's name. */
  name: string;
  scope: SkillScope;
  availability: SkillAvailability;
  source: { sourceId: string; repo: string; path: string; ref?: string; commit: string };
  placements: SkillPlacement[];
  /** Fingerprint of a newer version the user didn't want, because it would replace their edits. */
  skipped?: string;
  installedAt: string;
  updatedAt: string;
}

/** What these places add up to: the shared copy, or a link to it, is what makes a skill one for all apps. */
export function availabilityOf(placements: SkillPlacement[]): SkillAvailability {
  if (placements.some((p) => p.for === 'shared' || p.mode === 'link')) return { kind: 'all' };
  return { kind: 'only', apps: [...new Set(placements.flatMap((p) => (p.for === 'shared' ? [] : p.for)))] };
}

/** A place Kumi looks for skills in. */
export interface SkillSource {
  id: string;
  /** `git`: any other Git host, read with the user's own Git. `folder`: on this computer. Missing: GitHub. */
  kind?: 'git' | 'folder';
  /** What it's called: `owner/repo` on GitHub, `gitlab.com/group/repo` elsewhere, or a folder such as `~/code/skills`. */
  repo: string;
  /** What Git fetches from. Only for `git`. */
  address?: string;
  /** Branch, tag or commit. Missing: the repository's default branch. */
  ref?: string;
  /** Folder to look in, with `/`. Missing: the whole repository. */
  path?: string;
  addedAt: string;
}

/** A source's name for small places. A long one keeps its end, which says the most: `…/team/skills`. */
export function shortSourceName(repo: string): string {
  const max = 32;
  if (repo.length <= max) return repo;
  const separator = repo.includes('/') ? '/' : '\\';
  const parts = repo.split(separator);
  let name = parts.pop()!;
  while (parts.length && name.length + parts.at(-1)!.length < max - 2) name = parts.pop()! + separator + name;
  return `…${separator}${name.length > max ? `${name.slice(0, max - 2)}…` : name}`;
}

/** A skill in a list. */
export interface SkillSummary {
  sourceId: string;
  /** What its source is called. */
  repo: string;
  /** The commit it was read from. For a folder, a hash of what was in it. */
  commit: string;
  /** Its page on the web, when Kumi knows it. */
  url?: string;
  /** The skill's folder in the repository; empty when the repository itself is the skill. */
  path: string;
  /** The name it installs under, or its folder's name when it can't be installed. */
  name: string;
  description?: string;
  installable: boolean;
  /** Path of the skill whose folder this one is in: usually a part of that skill. */
  partOf?: string;
}

/** A source that couldn't be read, or only in an older version. */
export interface SkillSourceProblem {
  sourceId: string;
  repo: string;
  message: string;
  /** Its skills are still listed, from the last version Kumi could get. */
  outdated: boolean;
}

export interface SkillPage {
  skills: SkillSummary[];
  problems: SkillSourceProblem[];
}

export interface SkillDetailFile extends SkillFile {
  /** Something a computer or an agent can run. */
  script: boolean;
  /** Not text, so it can't be shown. */
  binary: boolean;
}

export interface SkillDetail extends SkillSummary, Omit<ParsedSkill, 'installName' | 'description'> {
  /** Sorted by path. Empty when the skill's files can't all be read. */
  files: SkillDetailFile[];
}

export interface SkillInstallRequest {
  sourceId: string;
  /** The version the user reviewed, which is the one that gets installed. */
  commit: string;
  /** The skill's folder in the repository. */
  path: string;
  availability: SkillAvailability;
  scope: SkillScope;
}

/** One file of a skill, for reading before installing it. */
export interface SkillFileContent {
  path: string;
  size: number;
  /** Missing when it can't be shown; `problem` says why. */
  text?: string;
  problem?: string;
}

/** What replacing a folder does to one of its files. */
export interface SkillFileChange {
  path: string;
  change: 'added' | 'changed' | 'removed';
  /** The new file is something a computer or an agent can run. */
  script?: boolean;
}

/** The lines that change in one file. */
export interface SkillFileDiff {
  /** Missing when they can't be shown; `problem` says why. */
  lines?: DiffLine[];
  problem?: string;
}

/**
 * What installing means for one folder.
 * - `create`: there's nothing there.
 * - `same`: it already has this version, so nothing is written.
 * - `replace`: Kumi's own copy, as Kumi left it.
 * - `switch`: Kumi's own copy becomes a link, or its link a copy. The skill stays the same.
 * - `edited`: Kumi's own copy, changed by someone since. Needs the user's OK.
 * - `foreign`: a folder Kumi didn't put there. Needs the user's OK.
 * - `blocked`: Kumi won't touch it; `error` says why.
 */
export type SkillPlacementStatus = 'create' | 'same' | 'replace' | 'switch' | 'edited' | 'foreign' | 'blocked';

export const needsConfirmation = (status: SkillPlacementStatus) => status === 'edited' || status === 'foreign';

export interface PlannedSkillPlacement extends Pick<SkillPlacement, 'path' | 'mode' | 'for'> {
  status: SkillPlacementStatus;
  /** How the files there differ from the version to install. Present for `replace`, `edited` and `foreign`. */
  changes?: SkillFileChange[];
  /** Fingerprint of the folder that's there. Places with the same one change in the same way. */
  current?: string;
  error?: string;
}

/** A place an installed skill is taken out of, as other apps should have it from now on. */
export interface PlannedSkillRemoval extends Pick<SkillPlacement, 'path' | 'mode'> {
  /** Missing for a link that Kumi didn't make. */
  for?: SkillPlacement['for'];
  /** Why the user has to agree: `edited` files would be gone, or it's a link of `theirs` that would lead nowhere. */
  confirm?: 'edited' | 'theirs';
}

/** An app that will see a skill, whether the user picked it or not. */
export interface SkillReach {
  clientId: ClientId;
  /** Set when only part of the app sees the skill, or only sometimes. */
  only?: string;
}

/** An app in the wizard's *Only these apps* list. */
export interface SkillAppOption {
  clientId: ClientId;
  /** Why it can't be picked. */
  notAlone?: string;
  /** Other apps that see a skill installed only for this one. */
  also: SkillReach[];
}

/** What the choices in the install wizard lead to. The plan has the final answer. */
export interface SkillTargets {
  /** Who sees a skill installed for all compatible apps. */
  all: SkillReach[];
  apps: SkillAppOption[];
}

export interface SkillPlan {
  id: string;
  name: string;
  /** Missing for a folder Kumi didn't install, like `commit`. */
  repo?: string;
  commit?: string;
  /** The shared folder first. */
  placements: PlannedSkillPlacement[];
  /** Done last, and only when every placement worked. */
  removals: PlannedSkillRemoval[];
  reach: SkillReach[];
  /** Apps that see the skill now and won't afterwards. */
  loses: SkillReach[];
  /** What a reviewer should know about these files that wasn't so for the installed ones. Empty when none are. */
  newFindings: SkillFinding[];
  /** The installed version, when there is one. */
  from?: string;
  /** The skill Kumi installed under this name before, when it comes from somewhere else. */
  replaces?: { repo: string; path: string };
}

export interface SkillApplyResult extends Pick<SkillPlacement, 'path' | 'mode' | 'for'> {
  ok: boolean;
  /** The skill was, or should have been, taken out of this place. */
  removed?: boolean;
  error?: string;
  /** Copy of the folder that was replaced or removed. */
  backupPath?: string;
  /** Something the user should know although it worked. */
  note?: string;
}

/**
 * One place an installed skill is in.
 * - `ok`: as it was installed. Always so for a skill Kumi didn't install, as there's nothing to compare it with.
 * - `edited`: Kumi's copy, changed by someone since.
 * - `missing`: Kumi's copy or link is gone.
 * - `replaced`: something Kumi didn't put there is in its place.
 */
export interface InstalledSkillLocation {
  /** Names the place in a remove request, so the window never sends a path. */
  id: string;
  /** `<skills folder>/<folder name>`. */
  path: string;
  mode: SkillPlacement['mode'];
  state: 'ok' | 'edited' | 'missing' | 'replaced';
  /** Why Kumi put it there. Missing when it didn't. */
  for?: SkillPlacement['for'];
}

/** A skill on this computer: one that Kumi installed, or one folder it found. */
export interface InstalledSkill {
  id: string;
  name: string;
  description?: string;
  scope: SkillScope;
  /** `skills-cli`: Vercel's `skills` command. `manual`: anything else. */
  origin: 'kumi' | 'skills-cli' | 'manual';
  /** Where it came from, when that's known, usually `owner/repo`. */
  from?: string;
  /** Copies before links. */
  locations: InstalledSkillLocation[];
  reach: SkillReach[];
  /** Apps that don't see it although it's for all compatible apps, on this computer or not. They need their own link or copy, and there's room for it. */
  unseenBy?: ClientId[];
  /** Present when Kumi installed it. */
  record?: SkillRecord;
}

export interface SkillsView {
  skills: InstalledSkill[];
  /** Skills folders that couldn't be read. */
  errors: { path: string; error: string }[];
}

/**
 * Whether the source of an installed skill has a newer version of it.
 * - `current`: no. The source may have changed elsewhere.
 * - `available`: yes, in `commit`.
 * - `gone`: the source doesn't have the skill any more.
 * - `unknown`: Kumi couldn't tell; `message` says why.
 */
export interface SkillUpdate {
  /** The installed skill's id. */
  id: string;
  status: 'current' | 'available' | 'gone' | 'unknown';
  commit?: string;
  message?: string;
  /** The user kept their own version when they saw this one. */
  skipped?: boolean;
  /** The newest files were already there, so Kumi changed its record to match. The skill isn't `edited` any more. */
  caughtUp?: boolean;
}

export interface SkillRemoveRequest {
  id: string;
  /** Only this place, by its id. Everywhere when missing. */
  location?: string;
  /** The user agreed to remove edited copies, or a skill Kumi didn't install. */
  confirmed?: boolean;
}

/** Whether removing these places needs the user's OK first. */
export const removalNeedsConfirmation = (locations: InstalledSkillLocation[]) => locations.some((l) => l.state === 'edited' || (!l.for && l.state === 'ok'));

/** Why one place of a skill can't be removed on its own, or null when it can. */
export function whyNotRemovedAlone(skill: InstalledSkill, location: InstalledSkillLocation): string | null {
  if (skill.record?.availability.kind === 'all') return `"${skill.name}" is installed for all compatible apps, so it can only be removed from all of them.`;
  if (location.mode === 'copy' && skill.locations.some((l) => l.mode === 'link')) return `Other apps use this copy of "${skill.name}" through a link. Remove the skill everywhere instead.`;
  return null;
}

/** Names a few apps, and counts more than that, so the text stays short however many apps Kumi supports. */
export const fewApps = (names: string[]) => (names.length > 3 ? `${names.length} apps` : names.join(', ').replace(/, ([^,]*)$/, ' and $1'));

/** The name of a skill, with the project's folder when it's in one: the same skill can also be installed globally. */
export const nameInScope = (name: string, scope: SkillScope) => (scope.kind === 'project' ? `${name} in ${scope.projectDir.split(/[\\/]/).filter(Boolean).pop()}` : name);

/** What to ask before removing a skill, or one place of it. `apps` are the names of those that see it now. */
export function removalQuestion(skill: InstalledSkill, apps: string[], location?: InstalledSkillLocation): string {
  const targets = location ? [location] : skill.locations;
  const there = targets.filter((l) => l.state === 'ok' || l.state === 'edited');
  const gone = targets.every((l) => l.state === 'missing');
  if (gone) return `Remove "${skill.name}" from Kumi's list? Its files are already gone.`;

  const text = [location ? `Remove this ${location.mode} of "${skill.name}"?\n${location.path}` : `Remove "${skill.name}"${skill.scope.kind === 'project' ? nameInScope('', skill.scope) : ''}?`];
  if (!location && there.length) {
    text.push(`This removes it from ${!apps.length ? 'every app' : apps.length > 3 ? `all ${fewApps(apps)} that see it` : fewApps(apps)}.`);
  }
  if (there.length && !skill.record) text.push("Kumi didn't install it.");
  if (there.some((l) => l.state === 'edited')) text.push('Its files were changed since Kumi installed it.');
  if (skill.record && there.some((l) => !l.for)) text.push("This includes a link that Kumi didn't make.");
  if (targets.some((l) => l.state === 'replaced')) text.push("Kumi leaves alone what others put in its place.");
  if (there.some((l) => l.mode === 'copy')) text.push('Kumi keeps a backup.');
  else if (there.length && !skill.record) text.push('Only the link goes. The files it leads to stay.');
  return text.join('\n\n');
}

/** A skill's folder as it was before Kumi replaced or removed it. */
export interface SkillBackupInfo {
  id: string;
  name: string;
  scope: SkillScope;
  /** Kumi's record of the skill then, so a restore brings it back for the same apps. Missing when Kumi didn't install it. */
  record?: SkillRecord;
  /** Where the folder was. */
  originalPath: string;
  backupPath: string;
  fingerprint: string;
  createdAt: string;
}

/** Whether a backup has changes someone made after Kumi installed the skill. */
export const backupHasEdits = ({ record, originalPath, fingerprint }: SkillBackupInfo) => !!record && record.placements.some((p) => p.path === originalPath && p.fingerprint !== fingerprint);

export interface SkillFile {
  /** Relative to the skill's folder, with `/`. */
  path: string;
  size: number;
  executable: boolean;
}

export type SkillFindingLevel = 'error' | 'warning' | 'notice' | 'info';

export type SkillFindingId =
  | 'missing-file'
  | 'incomplete'
  | 'unreadable'
  | 'no-description'
  | 'name-unusable'
  | 'name-reserved'
  | 'name-fallback'
  | 'yaml-repaired'
  | 'runs-commands'
  | 'preapproved-shell'
  | 'hidden-characters'
  | 'claude-syntax'
  | 'scripts'
  | 'extra-fields'
  | 'mentions-mcp';

/** The exact text behind a finding, never shortened. */
export interface SkillEvidence {
  text: string;
  /** Line in `SKILL.md`, from 1, when there is one to point at. */
  line?: number;
}

export interface SkillFinding {
  id: SkillFindingId;
  level: SkillFindingLevel;
  message: string;
  evidence: SkillEvidence[];
}

export interface ParsedSkill {
  /** Folder name to install under. Missing when the skill has no usable name. */
  installName?: string;
  /** `name` as written in `SKILL.md`, valid or not. */
  declaredName?: string;
  description?: string;
  license?: string;
  compatibility?: string;
  allowedTools: string[];
  metadata: Record<string, string>;
  /** The instructions, without the frontmatter. */
  body: string;
  /** Most serious first. */
  findings: SkillFinding[];
}

// ---------------------------------------------------------------------------------------------------------------------
// Names

export const SKILL_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_NAME = 64;
const WINDOWS_RESERVED = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/;
/** Claude Code keeps the skills it syncs from claude.ai in a folder with this name. */
const CLAUDE_RESERVED = 'synced';

export function isValidSkillName(name: string): boolean {
  return name.length <= MAX_NAME && SKILL_NAME_PATTERN.test(name);
}

/** Why a valid name still can't be used as a folder, or null when it can. */
export function reservedNameReason(name: string): string | null {
  if (WINDOWS_RESERVED.test(name)) return `Windows doesn't allow a folder called "${name}".`;
  if (name === CLAUDE_RESERVED) return `Claude Code uses the "${name}" folder for its own skills.`;
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Frontmatter

type Frontmatter = Record<string, unknown>;

interface SplitFile {
  yaml: string;
  body: string;
  /** Lines before the body, so findings can point at the right line of the file. */
  bodyOffset: number;
}

function splitFrontmatter(text: string): SplitFile | null {
  const lines = text.split('\n');
  if (lines[0].trimEnd() !== '---') return null;
  const end = lines.findIndex((l, i) => i > 0 && l.trimEnd() === '---');
  if (end < 0) return null;
  return { yaml: lines.slice(1, end).join('\n'), body: lines.slice(end + 1).join('\n'), bodyOffset: end + 1 };
}

/** Every value stays text (`version: 1.0` is "1.0"), and only plain maps, lists and strings are accepted. */
function loadYaml(yaml: string): Frontmatter {
  const root: unknown = load(yaml, { schema: FAILSAFE_SCHEMA });
  if (!root || typeof root !== 'object' || Array.isArray(root)) throw new Error("it isn't a list of fields");
  return root as Frontmatter;
}

/**
 * Quotes top-level values that YAML can't read bare, the common mistake being `description: Use when: …`.
 * Indented lines that follow belong to the same value.
 */
function quoteValues(yaml: string): string {
  const lines = yaml.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Za-z0-9_-]+):[ \t]+(\S.*)$/.exec(lines[i]);
    // Already quoted, or a list, map, block text, anchor, alias, tag or comment.
    if (!m || /^["'[{|>&*!#]/.test(m[2])) {
      out.push(lines[i]);
      continue;
    }
    const value = [m[2].trim()];
    while (i + 1 < lines.length && /^[ \t]+\S/.test(lines[i + 1])) value.push(lines[++i].trim());
    out.push(`${m[1]}: ${JSON.stringify(value.join(' '))}`);
  }
  return out.join('\n');
}

function parseFrontmatter(yaml: string): { fields: Frontmatter; repaired: boolean } {
  try {
    return { fields: loadYaml(yaml), repaired: false };
  } catch (e) {
    try {
      return { fields: loadYaml(quoteValues(yaml)), repaired: true };
    } catch {
      // The first error describes the file as the author wrote it.
      throw e;
    }
  }
}

function yamlProblem(e: unknown): string {
  // The frontmatter starts on the file's second line, and `mark.line` counts from 0.
  if (e instanceof YAMLException) return e.mark ? `line ${e.mark.line + 2}: ${e.reason}` : e.reason;
  return (e as Error).message;
}

/** A field's text, or undefined when it's empty, null or not text. */
function textField(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t && t !== '~' && t !== 'null' ? t : undefined;
}

function textMap(v: unknown): Record<string, string> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string'));
}

/** Splits `Bash(git add *), Read` on spaces and commas, keeping what's in parentheses together. Also takes a list. */
export function parseAllowedTools(v: unknown): string[] {
  if (Array.isArray(v)) return v.flatMap((x) => textField(x) ?? []);
  const text = textField(v);
  if (!text) return [];
  const tools: string[] = [];
  let depth = 0;
  let current = '';
  for (const c of text) {
    if (depth === 0 && /[\s,]/.test(c)) {
      if (current) tools.push(current);
      current = '';
      continue;
    }
    if (c === '(') depth += 1;
    else if (c === ')') depth = Math.max(0, depth - 1);
    current += c;
  }
  if (current) tools.push(current);
  return tools;
}

// ---------------------------------------------------------------------------------------------------------------------
// Findings

const STANDARD_FIELDS = new Set(['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools']);

/** Tools that run commands, by the names apps give them. `*` allows every tool. */
const SHELL_TOOLS = new Set(['bash', 'shell', 'powershell', 'terminal', 'execute', 'run_in_terminal', 'run_shell_command', '*']);

const SCRIPT_FILE = /\.(?:sh|bash|zsh|fish|command|ps1|psm1|bat|cmd|vbs|wsf|applescript|scpt|py|rb|pl|php|lua|js|mjs|cjs|jsx|ts|mts|cts|tsx|go|jar|exe|com|msi|dll|so|dylib|wasm)$/i;

export function isScript(file: Pick<SkillFile, 'path' | 'executable'>): boolean {
  return file.executable || SCRIPT_FILE.test(file.path);
}

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let i = text.indexOf('\n'); i >= 0 && i < index; i = text.indexOf('\n', i + 1)) line += 1;
  return line;
}

/** Each distinct match once, with the line it first appears on. */
function matches(text: string, pattern: RegExp, offset: number): SkillEvidence[] {
  const seen = new Map<string, number>();
  for (const m of text.matchAll(pattern)) if (!seen.has(m[0])) seen.set(m[0], m.index);
  return [...seen].map(([found, index]) => ({ text: found, line: lineAt(text, index) + offset }));
}

/**
 * Commands Claude Code runs before the agent reads the skill: `` !`command` `` at the start of a line or after a space,
 * and blocks opened with ` ```! `. It looks for them everywhere, code samples included, so this does too.
 */
function loadCommands(body: string, offset: number): SkillEvidence[] {
  const found: SkillEvidence[] = [];
  const lines = body.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*```!/.test(lines[i])) {
      const start = i + 1;
      const inside = [lines[i].replace(/^\s*```!/, '')];
      while (++i < lines.length && !/^\s*```/.test(lines[i])) inside.push(lines[i]);
      const command = inside.join('\n').trim();
      if (command) found.push({ text: command, line: start + offset });
      continue;
    }
    for (const m of lines[i].matchAll(/(?<=^|\s)!`([^`]+)`/g)) found.push({ text: m[1], line: i + 1 + offset });
  }
  return found;
}

/** What the `hooks` field runs or calls. Hooks Kumi can't read are shown whole rather than left out. */
function hookCommands(hooks: unknown): SkillEvidence[] {
  const found: string[] = [];
  const visited = new Set<object>();
  const walk = (v: unknown) => {
    // YAML aliases can point back at a parent.
    if (!v || typeof v !== 'object' || visited.has(v)) return;
    visited.add(v);
    for (const [key, value] of Object.entries(v)) {
      const text = key === 'command' || key === 'url' ? textField(value) : undefined;
      if (text) found.push(text);
      else walk(value);
    }
  };
  walk(hooks);
  if (found.length) return [...new Set(found)].map((text) => ({ text }));
  const text = textField(hooks);
  return [{ text: text ?? 'hooks' }];
}

// Characters that show nothing or reorder text: soft hyphen, fillers, zero-width, direction controls, variation
// selectors and the invisible "tag" copies of ASCII.
const HIDDEN = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;
/** The England, Scotland and Wales flags, the only emoji spelled with tag characters. */
const TAG_FLAGS = /\u{1F3F4}\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}/gu;
/** Scripts that need joiners to spell words correctly. */
const JOINING_LETTER = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Mongolian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Khmer}]$/u;
const EMOJI_BEFORE = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F]$/u;
const EMOJI_AFTER = /^\p{Extended_Pictographic}/u;
/** What a "show as emoji" or "show as text" selector may follow: a symbol, digit or punctuation, as in ⚠️ and 1️⃣. */
const SELECTOR_BASE = /[\p{Emoji}\p{S}\p{P}]$/u;

function isOrdinaryUse(char: string, before: string, after: string): boolean {
  if (char === '\u200D' && EMOJI_BEFORE.test(before) && EMOJI_AFTER.test(after)) return true;
  if (char === '\u200C' || char === '\u200D') return JOINING_LETTER.test(before);
  if (char === '\uFE0E' || char === '\uFE0F') return SELECTOR_BASE.test(before);
  return false;
}

/** Invisible or text-direction characters that can hide instructions from a reviewer, one entry per character. */
export function hiddenCharacters(text: string): SkillEvidence[] {
  // A byte order mark at the very start is only an encoding detail. Flags keep their length, so lines still match.
  const clean = text.replace(/^\uFEFF/, ' ').replace(TAG_FLAGS, (m) => ' '.repeat(m.length));
  const seen = new Map<string, { count: number; index: number }>();
  for (const m of clean.matchAll(HIDDEN)) {
    const end = m.index + m[0].length;
    if (isOrdinaryUse(m[0], clean.slice(Math.max(0, m.index - 2), m.index), clean.slice(end, end + 2))) continue;
    const code = `U+${m[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`;
    const entry = seen.get(code);
    if (entry) entry.count += 1;
    else seen.set(code, { count: 1, index: m.index });
  }
  return [...seen].map(([code, { count, index }]) => ({ text: count > 1 ? `${code} (${count} times)` : code, line: lineAt(clean, index) }));
}

/** The text with every character `hiddenCharacters` reports written out, as in `‹U+202E›`, so a reviewer can see it. */
export function revealHidden(text: string): string {
  // Same length as `text`, so positions match.
  const clean = text.replace(/^\uFEFF/, ' ').replace(TAG_FLAGS, (m) => ' '.repeat(m.length));
  let shown = '';
  let last = text.startsWith('\uFEFF') ? 1 : 0;
  for (const m of clean.matchAll(HIDDEN)) {
    const end = m.index + m[0].length;
    if (isOrdinaryUse(m[0], clean.slice(Math.max(0, m.index - 2), m.index), clean.slice(end, end + 2))) continue;
    shown += `${text.slice(last, m.index)}‹U+${m[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}›`;
    last = end;
  }
  return shown + text.slice(last);
}

export const HIDDEN_MESSAGE = 'Contains invisible or text-direction characters, which can hide instructions from you.';
export const SCRIPTS_MESSAGE = 'Contains scripts or programs the agent may run.';

const LEVEL_ORDER: SkillFindingLevel[] = ['error', 'warning', 'notice', 'info'];

/** Whether Kumi can install the skill: it has a name to install under and no errors. */
export function canInstallSkill(skill: ParsedSkill): boolean {
  return !!skill.installName && !skill.findings.some((f) => f.level === 'error');
}

/**
 * Reads a skill.
 * @param text `SKILL.md`, or null when the folder has none.
 * @param folder The folder's name in its source, used when `name` can't be.
 * @param files Everything in the folder, to point out scripts.
 */
export function parseSkill(text: string | null, folder: string, files: SkillFile[] = []): ParsedSkill {
  const skill: ParsedSkill = { allowedTools: [], metadata: {}, body: '', findings: [] };
  const add = (id: SkillFindingId, level: SkillFindingLevel, message: string, evidence: SkillEvidence[] = []) => {
    skill.findings.push({ id, level, message, evidence });
  };

  if (text === null) {
    add('missing-file', 'error', 'This folder has no SKILL.md, so it isn\'t a skill.');
    return skill;
  }

  // Found in any file, readable or not.
  const hidden = hiddenCharacters(text);
  if (hidden.length) add('hidden-characters', 'warning', HIDDEN_MESSAGE, hidden);
  const scripts = files.filter(isScript);
  if (scripts.length) add('scripts', 'notice', SCRIPTS_MESSAGE, scripts.map((f) => ({ text: f.path })));

  const split = splitFrontmatter(text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'));
  let fields: Frontmatter = {};
  if (!split) {
    add('unreadable', 'error', 'SKILL.md must start with its details between two "---" lines.');
  } else {
    skill.body = split.body;
    try {
      const parsed = parseFrontmatter(split.yaml);
      fields = parsed.fields;
      if (parsed.repaired) add('yaml-repaired', 'warning', "The details at the top of SKILL.md aren't valid YAML. Kumi could still read them, but some apps may not load this skill.");
      readFields(skill, fields, folder, add);
    } catch (e) {
      add('unreadable', 'error', `The details at the top of SKILL.md can't be read (${yamlProblem(e)}).`);
    }
    checkBody(skill, fields, split, add);
  }

  skill.findings.sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level));
  return skill;
}

type AddFinding = (id: SkillFindingId, level: SkillFindingLevel, message: string, evidence?: SkillEvidence[]) => void;

function readFields(skill: ParsedSkill, fields: Frontmatter, folder: string, add: AddFinding) {
  skill.declaredName = textField(fields.name);
  skill.description = textField(fields.description);
  skill.license = textField(fields.license);
  skill.compatibility = textField(fields.compatibility);
  skill.metadata = textMap(fields.metadata);
  skill.allowedTools = parseAllowedTools(fields['allowed-tools']);

  if (!skill.description) add('no-description', 'error', 'SKILL.md has no description, so an agent can\'t tell when to use this skill.');

  const { declaredName } = skill;
  const declaredOk = !!declaredName && isValidSkillName(declaredName);
  const name = declaredOk ? declaredName : folder;
  const problem = declaredName ? `The name "${declaredName}" in SKILL.md isn't valid` : 'SKILL.md has no name';
  if (!isValidSkillName(name)) {
    add('name-unusable', 'error', `${problem}, and the folder name "${folder}" can't be used instead. Names use lowercase letters, digits and single hyphens, up to ${MAX_NAME} characters.`);
  } else {
    const reserved = reservedNameReason(name);
    if (reserved) add('name-reserved', 'error', reserved);
    else {
      skill.installName = name;
      if (!declaredOk) add('name-fallback', 'warning', `${problem}, so Kumi uses the folder name "${name}". Some apps may not load this skill.`);
    }
  }

  const shells = skill.allowedTools.filter((t) => SHELL_TOOLS.has(t.split('(')[0].trim().toLowerCase()));
  if (shells.length) add('preapproved-shell', 'warning', 'Lets the agent run these commands without asking you, in apps that support it.', shells.map((t) => ({ text: t })));

  const extra = Object.keys(fields).filter((k) => !STANDARD_FIELDS.has(k));
  if (extra.length) add('extra-fields', 'info', "Uses fields outside the Agent Skills standard. Some apps ignore these.", extra.map((k) => ({ text: k })));
}

function checkBody(skill: ParsedSkill, fields: Frontmatter, { body, bodyOffset }: SplitFile, add: AddFinding) {
  const commands = loadCommands(body, bodyOffset);
  const hooks = fields.hooks == null ? [] : hookCommands(fields.hooks);
  if (commands.length || hooks.length) {
    add('runs-commands', 'warning', 'Runs these by itself when the skill is used in Claude Code, not only when the agent decides to.', [...commands, ...hooks]);
  }

  // `$1` is left out: in published skills it's nearly always a price.
  const syntax = matches(body, /\$ARGUMENTS(?:\[\d+\])?|\$\{CLAUDE_[A-Z_]+\}/g, bodyOffset);
  if (syntax.length || commands.length) {
    add('claude-syntax', 'warning', 'Written for Claude Code. Parts of it may not work in other apps.', [...syntax, ...commands]);
  }

  const servers = [...new Set([...body.matchAll(/\bmcp__([A-Za-z0-9-]+(?:_[A-Za-z0-9-]+)*)__/g)].map((m) => m[1]))];
  if (servers.length || /\bMCP\b/i.test([skill.description, skill.compatibility, body].join('\n'))) {
    add('mentions-mcp', 'info', 'Mentions MCP servers. It may need some installed to work.', servers.map((s) => ({ text: s })));
  }
}
