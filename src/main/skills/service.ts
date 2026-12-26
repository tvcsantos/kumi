// Plan → review → apply, for skills. `InstallService` does the same for servers, but a skill is a folder and not an entry
// in a config file. A plan remembers what was at each destination, so a folder that changed in between is never
// replaced blindly.

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import {
  needsConfirmation,
  removalNeedsConfirmation,
  whyNotRemovedAlone,
  type InstalledSkillLocation,
  type PlannedSkillPlacement,
  type SkillApplyResult,
  type SkillAvailability,
  type SkillInstallRequest,
  type SkillPlacement,
  type SkillPlan,
  type SkillRecord,
  type SkillRemoveRequest,
  type SkillReach,
  type SkillScope,
  type SkillsView,
  type SkillTargets,
} from '@shared/skill';
import type { ClientId } from '@shared/types';
import { getAdapter } from '../clients';
import type { HostEnv } from '../clients/types';
import type { StateStore } from '../state/store';
import { mergeSamePlace, placementsFor, reachOf, SKILL_APP_IDS, skillFolders, whyNotAlone, type PlannedPlacement } from './apps';
import type { SkillBackupService } from './backups';
import type { SkillRepositories } from './fetch';
import {
  compareFolders,
  describeDestination,
  fingerprintFolder,
  isInside,
  linksTo,
  placeFolder,
  placeLink,
  placeOf,
  realFolder,
  realFolders,
  removeEmptyFolders,
  removeFolder,
  removeLink,
  type Destination,
  type Placed,
} from './folder';
import { listSkills } from './installed';
import type { RepoSnapshot } from './repository';
import { readSkill } from './scan';
import type { SkillSourceStore } from './sources';

const PLAN_TTL_MS = 30 * 60 * 1000;

interface StoredPlacement {
  planned: PlannedSkillPlacement;
  /** What was there when the plan was made. */
  found: Destination;
  /** Kumi's record of this folder, from an earlier install. */
  recorded?: SkillPlacement;
}

interface StoredPlan {
  /** The new record, without its placements. */
  record: Omit<SkillRecord, 'placements' | 'installedAt' | 'updatedAt'>;
  /** Kumi's record when the plan was made. */
  existing?: SkillRecord;
  snapshot: RepoSnapshot;
  fingerprint: string;
  placements: StoredPlacement[];
  createdAt: number;
}

/** Writes a skill's files to a temporary folder for as long as `use` runs. */
async function withFiles<T>(snapshot: RepoSnapshot, path: string, use: (folder: string) => Promise<T>): Promise<T> {
  const temp = await fs.mkdtemp(join(tmpdir(), 'kumi-skill-'));
  try {
    const folder = join(temp, 'skill');
    await snapshot.export(path, folder);
    return await use(folder);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

function tidyAvailability(availability: SkillAvailability): SkillAvailability {
  if (availability.kind === 'all') return { kind: 'all' };
  return { kind: 'only', apps: [...new Set(availability.apps)].sort((a, b) => SKILL_APP_IDS.indexOf(a) - SKILL_APP_IDS.indexOf(b)) };
}

const describeAvailability = (a: SkillAvailability) => (a.kind === 'all' ? 'all compatible apps' : `only ${a.apps.map((id) => getAdapter(id).displayName).join(', ')}`);

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export class SkillService {
  private readonly plans = new Map<string, StoredPlan>();
  private last: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly env: HostEnv,
    private readonly state: StateStore,
    private readonly sources: SkillSourceStore,
    private readonly repositories: SkillRepositories,
    private readonly backups: SkillBackupService,
  ) {}

  /** Which apps can be picked, and who else sees the skill then. */
  async targets(kind: SkillScope['kind']): Promise<SkillTargets> {
    // Inside a project the folders are the same whichever project it is.
    const scope: SkillScope = kind === 'user' ? { kind } : { kind, projectDir: '' };
    const real = kind === 'user' ? await realFolders(skillFolders(this.env, scope)) : undefined;
    const reach = (availability: SkillAvailability, detected: ClientId[] = []): SkillReach[] =>
      reachOf(this.env, placementsFor(this.env, availability, scope, detected).map((p) => p.folder), scope, real);
    return {
      all: reach({ kind: 'all' }, await this.detected()),
      apps: SKILL_APP_IDS.map((clientId) => {
        const notAlone = whyNotAlone(clientId, kind);
        return notAlone ? { clientId, notAlone, also: [] } : { clientId, also: reach({ kind: 'only', apps: [clientId] }).filter((r) => r.clientId !== clientId) };
      }),
    };
  }

  /** Works out what installing a skill would do. Changes nothing. */
  async plan(request: SkillInstallRequest): Promise<SkillPlan> {
    const source = await this.sources.find(request.sourceId);
    if (!source) throw new Error('This source is no longer in your list.');
    const scope = await this.checkScope(request.scope);
    const availability = tidyAvailability(request.availability);
    const snapshot = await this.repositories.open(source.id, request.commit);
    if (!snapshot) throw new Error('This version of the skill is no longer on this computer. Open the skill again.');
    const skill = await readSkill(snapshot, source.repo, request.path);
    if (!skill.installable) throw new Error(skill.parsed.findings.find((f) => f.level === 'error')?.message ?? "This skill can't be installed.");
    const { name } = skill;

    const existing = await this.state.findSkillByName(name, scope);
    if (existing && !sameJson(existing.availability, availability)) {
      throw new Error(`"${name}" is already installed for ${describeAvailability(existing.availability)}. Remove it first to install it for ${describeAvailability(availability)}.`);
    }

    // Apps that already have a copy keep getting new versions, even when Kumi no longer finds the app.
    const served = (existing?.placements ?? []).flatMap((p) => (p.for === 'shared' ? [] : p.for));
    const wanted = placementsFor(this.env, availability, scope, [...(await this.detected()), ...served]);
    const real = await realFolders([...wanted.map((p) => p.folder), ...skillFolders(this.env, scope)]);
    const targets = mergeSamePlace(wanted, real);

    const { fingerprint, placements } = await withFiles(snapshot, request.path, async (files) => {
      const fingerprint = await fingerprintFolder(files);
      return { fingerprint, placements: await this.look(name, targets, existing, files, fingerprint) };
    });

    this.prune();
    const id = randomUUID();
    const record = {
      id: existing?.id ?? randomUUID(),
      name,
      scope,
      availability,
      source: { sourceId: source.id, repo: source.repo, path: request.path, ...(source.ref ? { ref: source.ref } : {}), commit: snapshot.commit },
    };
    this.plans.set(id, { record, existing, snapshot, fingerprint, placements, createdAt: Date.now() });
    const moved = existing && (existing.source.repo !== source.repo || existing.source.path !== request.path);
    const used = placements.filter((p) => p.planned.status !== 'blocked').map((p) => dirname(p.planned.path));
    return {
      id,
      name,
      repo: source.repo,
      commit: snapshot.commit,
      placements: placements.map((p) => p.planned),
      reach: reachOf(this.env, used, scope, real),
      ...(moved ? { replaces: { repo: existing.source.repo, path: existing.source.path } } : {}),
    };
  }

  private async checkScope(scope: SkillScope): Promise<SkillScope> {
    if (scope.kind === 'user') return { kind: 'user' };
    if (!isAbsolute(scope.projectDir)) throw new Error('Pick a project folder.');
    const projectDir = resolve(scope.projectDir);
    const isFolder = await fs.stat(projectDir).then((s) => s.isDirectory(), () => false);
    if (!isFolder) throw new Error(`The project folder ${projectDir} doesn't exist.`);
    // Its skills folders would be the global ones, with two records for the same folder.
    if ((await realFolder(projectDir)) === (await realFolder(this.env.home))) throw new Error('This is your home folder. Install the skill globally instead.');
    return { kind: 'project', projectDir };
  }

  private async detected(): Promise<ClientId[]> {
    const found = await Promise.all(SKILL_APP_IDS.map((id) => getAdapter(id).detect(this.env)));
    return SKILL_APP_IDS.filter((_, i) => found[i]);
  }

  /** Looks at each destination and decides what installing the skill in `files` means there. */
  private async look(name: string, targets: PlannedPlacement[], existing: SkillRecord | undefined, files: string, fingerprint: string): Promise<StoredPlacement[]> {
    const recorded = new Map(await Promise.all((existing?.placements ?? []).map(async (p) => [await placeOf(p.path), p] as const)));
    const sharedTarget = targets.find((t) => t.for === 'shared');
    const shared = sharedTarget && join(sharedTarget.folder, name);

    return Promise.all(
      targets.map(async (target): Promise<StoredPlacement> => {
        const path = join(target.folder, name);
        const found = await describeDestination(path);
        const own = recorded.get(await placeOf(path));
        const planned: PlannedSkillPlacement = { path, mode: target.mode, for: target.for, status: 'create' };
        const result = { planned, found, recorded: own };

        if (found.kind === 'link') {
          // Already leads to the shared copy, whoever made it, so the app gets the skill through it.
          if (shared && path !== shared && (await linksTo(path, shared))) return { ...result, planned: { ...planned, mode: 'link', status: 'same' } };
          return { ...result, planned: { ...planned, status: 'blocked', error: `${path} is a link to ${found.target} that Kumi didn't make. Remove the link first.` } };
        }
        if (found.kind === 'other') return { ...result, planned: { ...planned, status: 'blocked', error: `${path} is a file, not a folder. Move it first.` } };
        if (found.kind === 'folder') {
          // Where Kumi made a link, a folder is someone else's.
          const ours = own?.mode === 'copy';
          if (ours && found.fingerprint === fingerprint) return { ...result, planned: { ...planned, mode: 'copy', status: 'same' } };
          planned.status = !ours ? 'foreign' : found.fingerprint === own.fingerprint ? 'replace' : 'edited';
          planned.changes = await compareFolders(path, files);
        }
        return result;
      }),
    );
  }

  private prune() {
    const now = Date.now();
    for (const [id, p] of this.plans) if (now - p.createdAt > PLAN_TTL_MS) this.plans.delete(id);
  }

  /**
   * Carries out a plan. If the shared copy fails, nothing else is tried; otherwise each folder succeeds or fails on its
   * own, and what succeeded is kept and recorded.
   * @param confirmed Paths of the `edited` and `foreign` folders the user agreed to replace.
   */
  apply(planId: string, confirmed: string[] = []): Promise<SkillApplyResult[]> {
    return this.inTurn(() => this.applyNow(planId, confirmed));
  }

  /** One change at a time: two could otherwise replace the same folder, or each other's records. */
  private inTurn<T>(change: () => Promise<T>): Promise<T> {
    const run = this.last.then(change);
    this.last = run.catch(() => undefined);
    return run;
  }

  private async applyNow(planId: string, confirmed: string[]): Promise<SkillApplyResult[]> {
    this.prune();
    const plan = this.plans.get(planId);
    if (!plan) throw new Error('This review expired. Review the skill again.');
    // Before anything is written, and without using up the plan, so the user can still confirm.
    const unconfirmed = plan.placements.filter(({ planned: p }) => needsConfirmation(p.status) && !confirmed.includes(p.path));
    if (unconfirmed.length) throw new Error(`Confirm that Kumi may replace ${unconfirmed.map((p) => p.planned.path).join(' and ')}.`);
    this.plans.delete(planId);
    const { name, scope } = plan.record;
    if (!sameJson(await this.state.findSkillByName(name, scope), plan.existing)) throw new Error(`"${name}" was installed or removed since the review. Review it again.`);

    return withFiles(plan.snapshot, plan.record.source.path, async (files) => {
      if ((await fingerprintFolder(files)) !== plan.fingerprint) throw new Error("The downloaded skill changed since the review. Refresh its source, then review it again.");
      const now = new Date().toISOString();
      let placements = plan.existing?.placements ?? [];
      let shared: string | undefined;
      let sharedFailed = false;
      const results: SkillApplyResult[] = [];
      for (const item of plan.placements) {
        const { path, mode, for: why } = item.planned;
        const result: SkillApplyResult = { path, mode, for: why, ok: false };
        results.push(result);
        try {
          if (sharedFailed) throw new Error('Skipped, because the shared copy failed.');
          const placement = await this.place(item, files, plan.fingerprint, shared, result);
          placements = [...placements.filter((p) => p !== item.recorded), placement];
          // After each folder, so Kumi knows its own even if it's closed halfway.
          await this.state.upsertSkill({ ...plan.record, placements, installedAt: plan.existing?.installedAt ?? now, updatedAt: now });
          if (why === 'shared') shared = path;
          result.mode = placement.mode;
          result.ok = true;
        } catch (e) {
          if (why === 'shared') sharedFailed = true;
          result.error = (e as Error).message;
        }
      }
      return results;
    });
  }

  /** Puts the skill in one folder, and checks it's there. */
  private async place({ planned, found, recorded }: StoredPlacement, files: string, fingerprint: string, shared: string | undefined, result: SkillApplyResult): Promise<SkillPlacement> {
    const { path, mode, for: why, status } = planned;
    if (status === 'blocked') throw new Error(planned.error);
    if (!sameJson(await describeDestination(path), found)) throw new Error(`${path} changed since the review. Review the skill again.`);

    let placed: Placed = { mode, fingerprint };
    if (status !== 'same') {
      if (found.kind === 'folder') result.backupPath = (await this.backups.create(path)).backupPath;
      placed = mode === 'link' ? await placeLink(shared!, path) : await placeFolder(files, path);
    }
    const there = placed.mode === 'link' ? await linksTo(path, shared!) : true;
    // Through the link, when it is one.
    if (!there || (await fingerprintFolder(path)) !== fingerprint) throw new Error(`Kumi wrote ${path}, but what's there now isn't the skill.`);
    const createdFolder = placed.createdFolder ?? recorded?.createdFolder;
    return { path, mode: placed.mode, for: why, fingerprint, ...(createdFolder ? { createdFolder } : {}) };
  }

  /** Every skill in the skills folders of every app, globally and in the projects Kumi knows. */
  async installed(): Promise<SkillsView> {
    return listSkills(this.env, await this.state.skills(), await this.state.projects());
  }

  /** Where one place of an installed skill is, from its ids. */
  async pathOf(id: string, location: string): Promise<string> {
    const place = (await this.installed()).skills.find((s) => s.id === id)?.locations.find((l) => l.id === location);
    if (!place || place.state === 'missing') throw new Error('This folder is no longer there.');
    return place.path;
  }

  /**
   * Removes a skill everywhere, or one copy of it. Folders are backed up first. Like installing, each place succeeds or
   * fails on its own, except that links stay when the copy they lead to couldn't be removed.
   */
  remove(request: SkillRemoveRequest): Promise<SkillApplyResult[]> {
    return this.inTurn(() => this.removeNow(request));
  }

  private async removeNow({ id, location, confirmed }: SkillRemoveRequest): Promise<SkillApplyResult[]> {
    const skill = (await this.installed()).skills.find((s) => s.id === id);
    if (!skill) throw new Error('This skill is no longer installed.');
    let targets = skill.locations;
    if (location !== undefined) {
      targets = targets.filter((l) => l.id === location);
      if (!targets.length) throw new Error(`"${skill.name}" is no longer there.`);
      const reason = whyNotRemovedAlone(skill, targets[0]);
      if (reason) throw new Error(reason);
    }
    if (!confirmed && removalNeedsConfirmation(targets)) {
      const why = !skill.record ? "wasn't installed by Kumi" : targets.some((l) => l.state === 'edited') ? 'was changed since Kumi installed it' : "has a link that Kumi didn't make";
      throw new Error(`"${skill.name}" ${why}. Confirm to remove it anyway.`);
    }

    const results: SkillApplyResult[] = [];
    let copyFailed = false;
    for (const target of targets) {
      const result: SkillApplyResult = { path: target.path, mode: target.mode, for: target.for ?? [], ok: false };
      results.push(result);
      try {
        if (target.mode === 'link' && copyFailed) throw new Error('Skipped, because the copy it leads to is still there.');
        await this.takeOut(target, result);
        if (skill.record) await this.forget(skill.record.id, target.path);
        result.ok = true;
      } catch (e) {
        if (target.mode === 'copy') copyFailed = true;
        result.error = (e as Error).message;
      }
    }
    return results;
  }

  /** Removes one copy or link. */
  private async takeOut({ path, mode, state }: InstalledSkillLocation, result: SkillApplyResult): Promise<void> {
    if (state === 'missing') return;
    if (state === 'replaced') {
      result.note = `${path} isn't Kumi's any more, so Kumi left it there.`;
      return;
    }
    const found = await describeDestination(path);
    if (found.kind === 'link' && mode === 'link') return removeLink(path, found.target);
    if (found.kind !== 'folder' || mode !== 'copy') throw new Error(`${path} changed while Kumi was removing the skill. Try again.`);
    result.backupPath = (await this.backups.create(path)).backupPath;
    await removeFolder(path);
  }

  /** Takes a place out of a skill's record, and removes the folders Kumi made for it once they're empty. */
  private async forget(recordId: string, path: string): Promise<void> {
    const record = await this.state.findSkill(recordId);
    const gone = record?.placements.find((p) => p.path === path);
    if (!record || !gone) return;
    const placements = record.placements.filter((p) => p !== gone);
    const { availability } = record;
    const left: SkillAvailability =
      availability.kind === 'only' && gone.for !== 'shared' ? { kind: 'only', apps: availability.apps.filter((a) => !gone.for.includes(a)) } : availability;
    if (placements.length) await this.state.upsertSkill({ ...record, placements, availability: left, updatedAt: new Date().toISOString() });
    else await this.state.removeSkill(record.id);

    const { createdFolder } = gone;
    if (!createdFolder) return;
    await removeEmptyFolders(dirname(path), createdFolder);
    // Whatever Kumi still has in there takes over, so the folder goes when the last skill does.
    for (const other of await this.state.skills()) {
      const heir = other.placements.find((p) => isInside(createdFolder, p.path));
      if (!heir) continue;
      await this.state.upsertSkill({ ...other, placements: other.placements.map((p) => (p === heir ? { ...p, createdFolder } : p)) });
      return;
    }
  }
}
