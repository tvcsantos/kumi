// Which app reads which skills folder. Kumi puts a skill into some folders, and from those works out every app that will
// see it, including ones the user didn't pick. docs/reference/apps.md says where each row comes from; when an app changes,
// change the table here and the one in the docs.

import { join } from 'node:path';
import type { SkillAvailability, SkillPlacement, SkillReach, SkillScope } from '@shared/skill';
import type { ClientId } from '@shared/types';
import { adaptersFor, getAdapter } from '../clients';
import { geminiDir } from '../clients/antigravity';
import { clineDir } from '../clients/cline';
import { codexHome } from '../clients/codex';
import { copilotDir } from '../clients/copilot-cli';
import { devinDir } from '../clients/devin';
import { factoryDir } from '../clients/droid';
import { gooseConfigDir } from '../clients/goose';
import { hermesHome } from '../clients/hermes';
import { junieDir } from '../clients/junie';
import { kiroDir } from '../clients/kiro';
import { openclawDir, usesDefaultDir } from '../clients/openclaw';
import { userDir as opencodeDir } from '../clients/opencode';
import { agentDir as piDir } from '../clients/pi';
import { qwenDir } from '../clients/qwen';
import type { HostEnv } from '../clients/types';

/** Finds a skills folder. `project` is the project's folder in project scope. */
type Folder = (env: HostEnv, project: string) => string;

interface FolderRead {
  folder: Folder;
  /** When only part of the app reads it, or only sometimes. Shown to the user. */
  only?: string;
}

interface AppFolders {
  /** Where Kumi puts a skill meant for this app. Missing when the app only reads the shared folder. */
  own?: Folder;
  /** Every folder the app reads, its own included. */
  reads: FolderRead[];
  /** What *All compatible apps* adds for this app on top of the shared folder. */
  withShared?: SkillPlacement['mode'];
}

interface SkillApp {
  user: AppFolders;
  project: AppFolders;
}

const sharedUser: Folder = (env) => join(env.home, '.agents', 'skills');
const sharedProject: Folder = (_env, project) => join(project, '.agents', 'skills');
const claudeUser: Folder = (env) => join(env.vars.CLAUDE_CONFIG_DIR || join(env.home, '.claude'), 'skills');
/** Where other apps look for Claude Code's skills. Their docs name this folder and don't mention `CLAUDE_CONFIG_DIR`. */
const claudeDefault: Folder = (env) => join(env.home, '.claude', 'skills');
/** Shared by Copilot CLI and VS Code. */
const copilotUser: Folder = (env) => join(copilotDir(env), 'skills');
/** Where Visual Studio and Devin look. Their docs name this folder and don't mention `COPILOT_HOME`. */
const copilotDefault: Folder = (env) => join(env.home, '.copilot', 'skills');
/** Where Grok Build and Devin look. Devin's docs say it doesn't use `CODEX_HOME`, and Grok Build's don't mention it. */
const codexDefault: Folder = (env) => join(env.home, '.codex', 'skills');
const inProject =
  (dir: string): Folder =>
  (_env, project) =>
    join(project, dir, 'skills');
const openclawSkills: Folder = (env) => join(openclawDir(env), 'skills');
const claudeProject = inProject('.claude');
const githubProject = inProject('.github');
const codexProject = inProject('.codex');

/** An app that reads these folders, its own one first. */
function app(own: Folder | undefined, others: (Folder | FolderRead)[], extra: Pick<AppFolders, 'withShared'> & { only?: string } = {}): AppFolders {
  const reads = [...(own ? [own] : []), ...others].map((f) => (typeof f === 'function' ? { folder: f, only: extra.only } : f));
  return { own, reads, withShared: extra.withShared };
}

const TRUSTED = { only: 'once you trust the project' };
/** Visual Studio has skills since 2026 (18.5). */
const VS_2026 = { only: 'version 2026' };

const SKILL_APPS: Partial<Record<ClientId, SkillApp>> = {
  'claude-code': {
    user: app(claudeUser, [], { withShared: 'link' }),
    // A copy: links in Git break on Windows checkouts without symlink support.
    project: app(claudeProject, [], { withShared: 'copy' }),
  },
  // Its docs describe the shared folder for the Local and Codex modes only; Copilot mode was seen reading it too.
  vscode: {
    user: app(copilotUser, [sharedUser, { folder: claudeDefault, only: 'Local mode' }]),
    project: app(githubProject, [sharedProject, claudeProject]),
  },
  'visual-studio': {
    user: app(copilotDefault, [sharedUser, claudeDefault], VS_2026),
    project: app(githubProject, [sharedProject, claudeProject], VS_2026),
  },
  cursor: {
    user: app((env) => join(env.home, '.cursor', 'skills'), [sharedUser, claudeDefault, codexDefault]),
    project: app(inProject('.cursor'), [sharedProject, claudeProject, codexProject]),
  },
  // Its docs only name the shared folder. Its own ones are in its source, which calls the global one deprecated but still
  // loads it. Codex 0.180 was seen reading both, the project's even before the user trusts the project.
  codex: {
    user: app((env) => join(codexHome(env), 'skills'), [sharedUser]),
    project: app(codexProject, [sharedProject]),
  },
  'copilot-cli': {
    user: app(copilotUser, [sharedUser]),
    project: app(githubProject, [sharedProject, claudeProject]),
  },
  opencode: {
    user: app((env) => join(opencodeDir(env), 'skills'), [sharedUser, claudeDefault]),
    project: app(inProject('.opencode'), [sharedProject, claudeProject]),
  },
  pi: {
    user: app((env) => join(piDir(env), 'skills'), [sharedUser]),
    project: app(inProject('.pi'), [sharedProject], TRUSTED),
  },
  junie: {
    user: app((env) => join(junieDir(env), 'skills'), [sharedUser]),
    project: app(inProject('.junie'), [sharedProject], TRUSTED),
  },
  zed: { user: app(undefined, [sharedUser]), project: app(undefined, [sharedProject]) },
  // The shared folder is in Cline's source, not in its docs.
  cline: {
    user: app((env) => join(clineDir(env), 'skills'), [sharedUser]),
    project: app(inProject('.cline'), [sharedProject, claudeProject]),
  },
  hermes: {
    // Reads the shared folder only when the user adds it to `external_dirs`.
    user: app((env) => join(hermesHome(env), 'skills'), [], { withShared: 'copy' }),
    project: app(inProject('.hermes'), [sharedProject], TRUSTED),
  },
  antigravity: {
    // The shared folder isn't in its docs, but the app, IDE and CLI were all seen reading it.
    user: app((env) => join(geminiDir(env), 'config', 'skills'), [sharedUser]),
    project: app(undefined, [sharedProject]),
  },
  goose: {
    // Its docs only hint at its own folder ("platform-specific config directories"); this and the last one are in its source.
    user: app((env) => join(gooseConfigDir(env), 'skills'), [sharedUser, claudeDefault, (env) => join(env.home, '.config', 'agents', 'skills')]),
    project: app(inProject('.goose'), [sharedProject, claudeProject]),
  },
  kiro: {
    // Only the CLI reads the shared folder. A copy: Kiro doesn't follow links in its skills folder (kirodotdev/Kiro#6401).
    user: app((env) => join(kiroDir(env), 'skills'), [{ folder: sharedUser, only: 'CLI' }], { withShared: 'copy' }),
    project: app(inProject('.kiro'), [{ folder: sharedProject, only: 'CLI' }], { withShared: 'copy' }),
  },
  devin: {
    // It imports other apps' skills too, unless `read_config_from` turns that off. Only the folders Kumi writes to are
    // here; it also reads Windsurf's. Its docs name `~/.kiro` and don't mention `KIRO_HOME`.
    user: app((env) => join(devinDir(env), 'skills'), [sharedUser, claudeDefault, copilotDefault, codexDefault, (env) => join(env.home, '.kiro', 'skills')]),
    project: app(inProject('.devin'), [sharedProject, claudeProject, githubProject, codexProject, inProject('.kiro')]),
  },
  droid: {
    user: app((env) => join(factoryDir(env), 'skills'), [sharedUser, (env) => join(env.home, '.agent', 'skills')]),
    project: app(inProject('.factory'), [sharedProject, inProject('.agent')]),
  },
  openclaw: {
    // With a profile or a moved folder, it skips the shared one.
    user: app(openclawSkills, [(env) => (usesDefaultDir(env) ? sharedUser(env, '') : openclawSkills(env, ''))]),
    // It also reads `skills` at the top of the workspace, but in other projects that folder is often something else.
    project: app(undefined, [{ folder: sharedProject, only: "when it's an agent's workspace" }]),
  },
  qwen: {
    user: app((env) => join(qwenDir(env), 'skills'), [sharedUser]),
    project: app(inProject('.qwen'), [sharedProject]),
  },
  // Its own folder is in the home folder, not next to its config. The VS Code extension reads Claude Code's only if you turn that on.
  kilo: {
    user: app((env) => join(env.home, '.kilo', 'skills'), [sharedUser, { folder: claudeDefault, only: 'CLI' }]),
    project: app(inProject('.kilo'), [sharedProject, { folder: claudeProject, only: 'CLI' }]),
  },
};

const projectOf = (scope: SkillScope) => (scope.kind === 'project' ? scope.projectDir : '');

/** Apps Kumi can install skills for, in the order Kumi lists apps. */
export const SKILL_APP_IDS = Object.keys(SKILL_APPS) as ClientId[];

/** The ones that exist on this system. */
export function skillAppsFor(env: HostEnv): ClientId[] {
  const here = new Set(adaptersFor(env).map((a) => a.id));
  return SKILL_APP_IDS.filter((id) => here.has(id));
}

export function sharedFolder(env: HostEnv, scope: SkillScope): string {
  return (scope.kind === 'project' ? sharedProject : sharedUser)(env, projectOf(scope));
}

/** Every skills folder of every app for a scope, each once, the shared one first. */
export function skillFolders(env: HostEnv, scope: SkillScope): string[] {
  const reads = SKILL_APP_IDS.flatMap((id) => SKILL_APPS[id]![scope.kind].reads);
  return [...new Set([sharedFolder(env, scope), ...reads.map((r) => r.folder(env, projectOf(scope)))])];
}

/** The skills folder to show for an app: its own, or the shared one. Undefined when Kumi can't install skills into it. */
export function userSkillsFolder(env: HostEnv, id: ClientId): string | undefined {
  const folders = SKILL_APPS[id]?.user;
  return folders && (folders.own ?? sharedUser)(env, '');
}

/** Why an app can't be picked under *Only these apps*, or null when it can. */
export function whyNotAlone(id: ClientId, kind: SkillScope['kind']): string | null {
  const name = getAdapter(id).displayName;
  const folders = SKILL_APPS[id]?.[kind];
  if (!folders) return `Kumi can't install skills into ${name}.`;
  if (!folders.own) return `${name} only reads the shared folder${kind === 'project' ? ' in projects' : ''}. Use "All compatible apps".`;
  return null;
}

/** A skills folder a skill goes into. The skill's own folder is `<folder>/<skill name>`. */
export type PlannedPlacement = Pick<SkillPlacement, 'mode' | 'for'> & { folder: string };

/**
 * Where a skill goes. The shared folder always comes first, since links point at it.
 * @param detected Apps found on this machine; *All compatible apps* adds nothing for the others.
 */
export function placementsFor(env: HostEnv, availability: SkillAvailability, scope: SkillScope, detected: ClientId[]): PlannedPlacement[] {
  const project = projectOf(scope);
  if (availability.kind === 'all') {
    const extra = SKILL_APP_IDS.flatMap((id): PlannedPlacement[] => {
      const { own, withShared } = SKILL_APPS[id]![scope.kind];
      return own && withShared && detected.includes(id) ? [{ folder: own(env, project), mode: withShared, for: [id] }] : [];
    });
    return [{ folder: sharedFolder(env, scope), mode: 'copy', for: 'shared' }, ...extra];
  }

  if (!availability.apps.length) throw new Error('Pick at least one app.');
  const byFolder = new Map<string, ClientId[]>();
  for (const id of new Set(availability.apps)) {
    const reason = whyNotAlone(id, scope.kind);
    if (reason) throw new Error(reason);
    const folder = SKILL_APPS[id]![scope.kind].own!(env, project);
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), id]);
  }
  return [...byFolder].map(([folder, apps]) => ({ folder, mode: 'copy', for: apps }));
}

/** Tells which folder a path really is, for skills folders that link to each other. */
export type RealPath = (path: string) => string;

/** Keeps one placement per real folder: when `~/.claude/skills` is a link to the shared folder, one copy serves both. */
export function mergeSamePlace(placements: PlannedPlacement[], real: RealPath): PlannedPlacement[] {
  const byPlace = new Map<string, PlannedPlacement>();
  for (const p of placements) {
    const place = real(p.folder);
    const first = byPlace.get(place);
    if (!first) byPlace.set(place, { ...p });
    else if (first.for !== 'shared' && p.for !== 'shared') first.for = [...first.for, ...p.for];
    // The shared folder already covers every app that reads it.
    else first.for = 'shared';
  }
  return [...byPlace.values()];
}

/** Every app for this system that reads any of these skills folders, picked or not, installed or not. */
export function reachOf(env: HostEnv, folders: string[], scope: SkillScope, real: RealPath = (p) => p): SkillReach[] {
  const places = new Set(folders.map(real));
  return skillAppsFor(env).flatMap((clientId): SkillReach[] => {
    const hits = SKILL_APPS[clientId]![scope.kind].reads.filter((r) => places.has(real(r.folder(env, projectOf(scope)))));
    if (!hits.length) return [];
    // One folder the whole app reads is enough.
    if (hits.some((h) => !h.only)) return [{ clientId }];
    return [{ clientId, only: [...new Set(hits.map((h) => h.only))].join(', ') }];
  });
}
