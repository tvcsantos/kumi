// Plan → review → apply, for skills. `InstallService` does the same for servers, but a skill is a folder and not an entry
// in a config file. A plan remembers what was at each destination, so a folder that changed in between is never
// replaced blindly. Updating, changing apps and restoring a backup are plans too: only where the files come from, and
// where they go, differs.

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import {
  availabilityOf,
  needsConfirmation,
  removalNeedsConfirmation,
  whyNotRemovedAlone,
  type InstalledSkillLocation,
  type PlannedSkillPlacement,
  type PlannedSkillRemoval,
  type SkillApplyResult,
  type SkillAvailability,
  type SkillBackupInfo,
  type SkillFileChange,
  type SkillFileDiff,
  type SkillInstallRequest,
  type SkillPlacement,
  type SkillPlan,
  type SkillRecord,
  type SkillRemoveRequest,
  type SkillReach,
  type SkillScope,
  type SkillsView,
  type SkillTargets,
  type SkillUpdate,
} from '@shared/skill';
import type { ClientId } from '@shared/types';
import { getAdapter } from '../clients';
import type { HostEnv } from '../clients/types';
import type { StateStore } from '../state/store';
import { mergeSamePlace, placementsFor, reachOf, SKILL_APP_IDS, skillAppsFor, skillFolders, whyNotAlone, type PlannedPlacement } from './apps';
import type { SkillBackupService } from './backups';
import { diffFiles } from './compare';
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
import { mapSome } from './parallel';
import { newFindings, readSkill, readSkillFolder } from './scan';
import type { SkillSourceStore } from './sources';
import { withCopyOf, withSnapshotFiles } from './temp';
import { SkillUpdates, type NewestVersion } from './updates';

const PLAN_TTL_MS = 30 * 60 * 1000;

interface StoredPlacement {
  planned: PlannedSkillPlacement;
  /** What was there when the plan was made. */
  found: Destination;
  /** Kumi's record of this folder, from an earlier install. */
  recorded?: SkillPlacement;
}

interface StoredRemoval {
  planned: PlannedSkillRemoval;
  found: Destination;
  location: InstalledSkillLocation;
}

/** Runs `use` with a skill's files in a temporary folder. */
type WithFiles = <T>(use: (folder: string) => Promise<T>) => Promise<T>;

/** What a plan is made from, whether the files come from a source, a backup, or the skill as it's installed. */
interface Wanted {
  name: string;
  scope: SkillScope;
  targets: PlannedPlacement[];
  files: WithFiles;
  /** Kumi's record of the skill now. */
  existing?: SkillRecord;
  /** The new record. Missing for a folder that isn't Kumi's. */
  record?: Pick<SkillRecord, 'id' | 'source' | 'skipped'>;
  /** Fingerprint of the version these files are of, when someone edited them since. */
  original?: string;
  /** Leave Kumi's own copies as they are: only the places change. */
  keep?: boolean;
  /** Only add the targets: the skill stays everywhere else it is. */
  adds?: boolean;
  /** The backup being restored. */
  backup?: string;
}

interface StoredPlan extends Wanted {
  /** Hash of the files, to notice when they change after the review. */
  fingerprint: string;
  placements: StoredPlacement[];
  removals: StoredRemoval[];
  createdAt: number;
}

function tidyAvailability(availability: SkillAvailability): SkillAvailability {
  if (availability.kind === 'all') return { kind: 'all' };
  return { kind: 'only', apps: [...new Set(availability.apps)].sort((a, b) => SKILL_APP_IDS.indexOf(a) - SKILL_APP_IDS.indexOf(b)) };
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Backs up a folder, and returns where. `own`: it's Kumi's copy, so a restore can bring back the whole skill. */
type BackUp = (path: string, fingerprint: string, own: boolean) => Promise<string>;

/** Marks the new and changed files that can run. */
async function markScripts(changes: SkillFileChange[], files: string): Promise<SkillFileChange[]> {
  if (!changes.some((c) => c.change !== 'removed')) return changes;
  const scripts = new Set((await readSkillFolder(files)).files.filter((f) => f.script).map((f) => f.path));
  return changes.map((c) => (c.change !== 'removed' && scripts.has(c.path) ? { ...c, script: true } : c));
}

export class SkillService {
  private readonly plans = new Map<string, StoredPlan>();
  private last: Promise<unknown> = Promise.resolve();
  private readonly updates: SkillUpdates;

  constructor(
    private readonly env: HostEnv,
    private readonly state: StateStore,
    private readonly sources: SkillSourceStore,
    private readonly repositories: SkillRepositories,
    private readonly backups: SkillBackupService,
  ) {
    this.updates = new SkillUpdates(sources, repositories);
  }

  /** Which apps can be picked, and who else sees the skill then. */
  async targets(kind: SkillScope['kind']): Promise<SkillTargets> {
    // Inside a project the folders are the same whichever project it is.
    const scope: SkillScope = kind === 'user' ? { kind } : { kind, projectDir: '' };
    const real = kind === 'user' ? await realFolders(skillFolders(this.env, scope)) : undefined;
    const reach = (availability: SkillAvailability, detected: ClientId[] = []): SkillReach[] =>
      reachOf(this.env, placementsFor(this.env, availability, scope, detected).map((p) => p.folder), scope, real);
    return {
      all: reach({ kind: 'all' }, await this.detected()),
      apps: skillAppsFor(this.env).map((clientId) => {
        const notAlone = whyNotAlone(clientId, kind);
        return notAlone ? { clientId, notAlone, also: [] } : { clientId, also: reach({ kind: 'only', apps: [clientId] }).filter((r) => r.clientId !== clientId) };
      }),
    };
  }

  /** Works out what installing a skill would do. Changes nothing, like the other `plan` methods. */
  async plan(request: SkillInstallRequest): Promise<SkillPlan> {
    const source = await this.sources.find(request.sourceId);
    if (!source) throw new Error('This source is no longer in your list.');
    const { path } = request;
    const scope = await this.checkScope(request.scope);
    const snapshot = await this.repositories.open(source.id, request.commit);
    if (!snapshot) throw new Error('This version of the skill is no longer on this computer. Open the skill again.');
    const skill = await readSkill(snapshot, source.repo, path);
    if (!skill.installable) throw new Error(skill.parsed.findings.find((f) => f.level === 'error')?.message ?? "This skill can't be installed.");
    const { name } = skill;
    const existing = await this.state.findSkillByName(name, scope);
    return this.prepare({
      name,
      scope,
      existing,
      targets: await this.targetsFor(tidyAvailability(request.availability), scope, existing),
      files: (use) => withSnapshotFiles(snapshot, path, use),
      record: { id: existing?.id ?? randomUUID(), source: { sourceId: source.id, repo: source.repo, path, ...(source.ref ? { ref: source.ref } : {}), commit: snapshot.commit } },
    });
  }

  /** The latest version of an installed skill, for the apps it already has. */
  async planUpdate(id: string): Promise<SkillPlan> {
    const existing = await this.recordOf(id);
    const scope = await this.checkScope(existing.scope);
    const newest = await this.updates.newest(existing);
    if ('status' in newest) throw new Error(newest.message);
    const { source, snapshot } = newest;
    const { path } = existing.source;
    return this.prepare({
      name: existing.name,
      scope,
      existing,
      targets: await this.targetsFor(existing.availability, scope, existing),
      files: (use) => withSnapshotFiles(snapshot, path, use),
      record: { id, source: { sourceId: source.id, repo: source.repo, path, ...(source.ref ? { ref: source.ref } : {}), commit: snapshot.commit } },
    });
  }

  /** The skill as it's installed, edits included, for other apps. */
  async planApps(id: string, availability: SkillAvailability): Promise<SkillPlan> {
    const existing = await this.recordOf(id);
    const scope = await this.checkScope(existing.scope);
    const { locations } = (await this.installed()).skills.find((s) => s.id === id)!;
    const copy = locations.find((l) => l.for && l.mode === 'copy' && (l.state === 'ok' || l.state === 'edited'));
    if (!copy) throw new Error(`The files of "${existing.name}" are gone. Install it again from Discover.`);
    return this.prepare({ ...this.asInstalled(existing, copy.path), scope, targets: await this.targetsFor(tidyAvailability(availability), scope, existing) });
  }

  /**
   * One plan for each skill that's for all compatible apps and that some of them can't see, usually because the app was
   * installed later. They only add links and copies, so there's nothing in them to confirm.
   */
  async planMissing(): Promise<SkillPlan[]> {
    const [{ skills }, detected] = await Promise.all([this.installed(), this.detected()]);
    const missing = skills.flatMap(({ record, unseenBy, locations }) => {
      const apps = unseenBy?.filter((id) => detected.includes(id)) ?? [];
      return record && apps.length ? [{ record, apps, shared: locations.find((l) => l.for === 'shared')!.path }] : [];
    });
    return mapSome(missing, async ({ record, apps, shared }) => {
      const scope = await this.checkScope(record.scope);
      return this.prepare({ ...this.asInstalled(record, shared), scope, targets: placementsFor(this.env, { kind: 'all' }, scope, apps), adds: true });
    });
  }

  /** The files of an installed skill as they are in one of Kumi's copies, to put them in more places. */
  private asInstalled(existing: SkillRecord, copy: string) {
    const { id, name, source, skipped, placements } = existing;
    return {
      name,
      existing,
      files: (use) => withCopyOf(copy, use),
      record: { id, source, ...(skipped ? { skipped } : {}) },
      original: placements.find((p) => p.path === copy)!.fingerprint,
      keep: true,
    } satisfies Partial<Wanted>;
  }

  /** A skill as it was, for the apps that had it then. A folder Kumi didn't install only goes back to where it was. */
  async planRestore(backupId: string): Promise<SkillPlan> {
    const backup = await this.backups.find(backupId);
    const { name, record, originalPath } = backup;
    const scope = await this.checkScope(backup.scope);
    const wanted = { name, scope, files: (use) => withCopyOf(backup.backupPath, use), backup: backupId } satisfies Partial<Wanted>;
    if (!record) {
      const place = await placeOf(originalPath);
      for (const other of await this.state.skills()) {
        for (const p of other.placements) if ((await placeOf(p.path)) === place) throw new Error(`Kumi's own "${other.name}" is in ${originalPath} now. Remove it first, then restore this one.`);
      }
      return this.prepare({ ...wanted, targets: [{ folder: dirname(originalPath), mode: 'copy', for: [] }] });
    }
    const existing = await this.state.findSkillByName(name, scope);
    return this.prepare({
      ...wanted,
      existing,
      targets: await this.targetsFor(record.availability, scope, existing, record),
      record: { id: existing?.id ?? record.id, source: record.source },
      original: record.placements.find((p) => p.path === originalPath)?.fingerprint,
    });
  }

  private async recordOf(id: string): Promise<SkillRecord> {
    const record = await this.state.findSkill(id);
    if (!record) throw new Error('This skill is no longer installed.');
    return record;
  }

  /** @param records Apps that already have a copy keep getting one, even when Kumi no longer finds the app. */
  private async targetsFor(availability: SkillAvailability, scope: SkillScope, ...records: (SkillRecord | undefined)[]): Promise<PlannedPlacement[]> {
    const served = records.flatMap((r) => r?.placements ?? []).flatMap((p) => (p.for === 'shared' ? [] : p.for));
    return placementsFor(this.env, availability, scope, [...(await this.detected()), ...served]);
  }

  private async prepare(wanted: Wanted): Promise<SkillPlan> {
    const { name, scope, existing, record } = wanted;
    const real = await realFolders([...wanted.targets.map((t) => t.folder), ...skillFolders(this.env, scope)]);
    const targets = mergeSamePlace(wanted.targets, real);
    const { fingerprint, placements, findings } = await wanted.files(async (files) => {
      const fingerprint = await fingerprintFolder(files);
      const placements = await this.look(wanted, targets, files, fingerprint);
      // Compared with what's there, in the first place where that differs.
      const replaced = placements.find((p) => p.planned.changes?.length)?.planned.path;
      const findings = replaced ? newFindings((await readSkillFolder(replaced)).parsed.findings, (await readSkillFolder(files)).parsed.findings) : [];
      return { fingerprint, placements, findings };
    });
    const { removals, loses } = wanted.adds ? { removals: [], loses: [] } : await this.leaving(wanted, placements, fingerprint);

    this.prune();
    const id = randomUUID();
    this.plans.set(id, { ...wanted, fingerprint, placements, removals, createdAt: Date.now() });
    const moved = existing && record && (existing.source.repo !== record.source.repo || existing.source.path !== record.source.path);
    const used = placements.filter((p) => p.planned.status !== 'blocked').map((p) => dirname(p.planned.path));
    return {
      id,
      name,
      ...(record ? { repo: record.source.repo, commit: record.source.commit } : {}),
      placements: placements.map((p) => p.planned),
      // The rest is already gone, or isn't Kumi's any more. Kumi only has to forget it.
      removals: removals.filter((r) => r.location.state === 'ok' || r.location.state === 'edited').map((r) => r.planned),
      reach: reachOf(this.env, used, scope, real),
      loses,
      newFindings: findings,
      ...(existing ? { from: existing.source.commit } : {}),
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
    const apps = skillAppsFor(this.env);
    const found = await Promise.all(apps.map((id) => getAdapter(id).detect(this.env)));
    return apps.filter((_, i) => found[i]);
  }

  /** Looks at each destination and decides what putting the skill in `files` means there. */
  private async look({ name, existing, keep }: Wanted, targets: PlannedPlacement[], files: string, fingerprint: string): Promise<StoredPlacement[]> {
    const recorded = new Map(await Promise.all((existing?.placements ?? []).map(async (p) => [await placeOf(p.path), p] as const)));
    const sharedTarget = targets.find((t) => t.for === 'shared');
    const shared = sharedTarget && join(sharedTarget.folder, name);
    const sharedBefore = existing?.placements.find((p) => p.for === 'shared')?.path;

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
          // Kumi's own link to a shared copy that goes away.
          if (own?.mode === 'link' && target.mode === 'copy' && sharedBefore && (await linksTo(path, sharedBefore))) return { ...result, planned: { ...planned, status: 'switch' } };
          return { ...result, planned: { ...planned, status: 'blocked', error: `${path} is a link to ${found.target} that Kumi didn't make. Remove the link first.` } };
        }
        if (found.kind === 'other') return { ...result, planned: { ...planned, status: 'blocked', error: `${path} is a file, not a folder. Move it first.` } };
        if (found.kind === 'folder') {
          // Where Kumi made a link, a folder is someone else's.
          const ours = own?.mode === 'copy';
          // The app's own copy, which the shared one makes unnecessary. Not so when there's a copy because linking failed.
          const toLink = ours && target.mode === 'link' && existing!.availability.kind === 'only';
          const same = found.fingerprint === fingerprint;
          if (ours && !toLink && (keep || same)) return { ...result, planned: { ...planned, mode: 'copy', status: 'same' } };
          if (toLink && same) return { ...result, planned: { ...planned, status: 'switch' } };
          planned.status = !ours ? 'foreign' : found.fingerprint === own.fingerprint ? 'replace' : 'edited';
          planned.changes = await markScripts(await compareFolders(path, files), files);
          planned.current = found.fingerprint;
        }
        return result;
      }),
    );
  }

  /** Where the skill is now and shouldn't be any more, and the apps that lose it that way. */
  private async leaving({ scope, existing }: Wanted, placements: StoredPlacement[], fingerprint: string): Promise<{ removals: StoredRemoval[]; loses: SkillReach[] }> {
    const skill = existing && (await this.installed()).skills.find((s) => s.id === existing.id);
    if (!skill) return { removals: [], loses: [] };
    const staying = new Set(await Promise.all(placements.map((p) => placeOf(p.planned.path))));
    const looked = await Promise.all(skill.locations.map(async (location) => ({ location, place: await placeOf(location.path), found: await describeDestination(location.path) })));
    const own = looked.filter((l) => l.location.for && !staying.has(l.place));
    const gone = new Set(own.map((l) => l.place));
    // Links that others made lead nowhere once the copy is gone.
    const theirs: typeof looked = [];
    for (const l of looked) if (!l.location.for && l.found.kind === 'link' && gone.has(await placeOf(l.found.target))) theirs.push(l);
    const leaving = [...theirs, ...own];
    const removals = leaving
      .map(({ location, found }): StoredRemoval => {
        const { path, mode, state, for: why } = location;
        const lost = state === 'edited' && found.kind === 'folder' && found.fingerprint !== fingerprint;
        const confirm = !why ? 'theirs' : lost ? 'edited' : undefined;
        return { planned: { path, mode, ...(why ? { for: why } : {}), ...(confirm ? { confirm } : {}) }, found, location };
      })
      // Links before the copy they lead to.
      .sort((a, b) => Number(a.planned.mode === 'copy') - Number(b.planned.mode === 'copy'));

    const left = looked.filter((l) => !leaving.includes(l) && !l.location.for && l.location.state === 'ok').map((l) => l.location.path);
    const folders = [...placements.map((p) => p.planned.path), ...left].map((p) => dirname(p));
    const after = new Set(reachOf(this.env, folders, scope, await realFolders([...folders, ...skillFolders(this.env, scope)])).map((r) => r.clientId));
    return { removals, loses: skill.reach.filter((r) => !after.has(r.clientId)) };
  }

  /** What changes in one file of a folder in the plan. `path` and `file` are only compared with the plan. */
  async planDiff(planId: string, path: string, file: string): Promise<SkillFileDiff> {
    const plan = this.planOf(planId);
    const planned = plan.placements.find((p) => p.planned.path === path)?.planned;
    if (!planned?.changes?.some((c) => c.path === file)) throw new Error("This file doesn't change.");
    const parts = file.split('/');
    return plan.files((files) => diffFiles(join(path, ...parts), join(files, ...parts)));
  }

  /** Leaves an edited skill as it is, and stops offering it the version in this plan. */
  keepMine(planId: string): Promise<void> {
    return this.inTurn(async () => {
      const { existing, fingerprint } = this.planOf(planId);
      if (!existing) throw new Error('This skill is no longer installed.');
      if (!sameJson(await this.state.findSkill(existing.id), existing)) throw new Error(`"${existing.name}" changed since the review. Review it again.`);
      await this.state.upsertSkill({ ...existing, skipped: fingerprint });
      this.plans.delete(planId);
    });
  }

  private planOf(planId: string): StoredPlan {
    this.prune();
    const plan = this.plans.get(planId);
    if (!plan) throw new Error('This review expired. Review the skill again.');
    return plan;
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
    const plan = this.planOf(planId);
    // Before anything is written, and without using up the plan, so the user can still confirm.
    const ask = [...plan.placements.filter((p) => needsConfirmation(p.planned.status)), ...plan.removals.filter((r) => r.planned.confirm)].map((p) => p.planned.path);
    const unconfirmed = ask.filter((path) => !confirmed.includes(path));
    if (unconfirmed.length) throw new Error(`Confirm that Kumi may replace or remove ${unconfirmed.join(' and ')}.`);
    this.plans.delete(planId);
    const { name, scope, existing, record } = plan;
    if (!sameJson(await this.state.findSkillByName(name, scope), existing)) throw new Error(`"${name}" was installed or removed since the review. Review it again.`);

    return plan.files(async (files) => {
      if ((await fingerprintFolder(files)) !== plan.fingerprint) throw new Error('The files of this version changed since the review. Review the skill again.');
      const now = new Date().toISOString();
      const backUp = this.backUpOnce(scope, existing, plan.backup);
      let placements = existing?.placements ?? [];
      let shared: string | undefined;
      let sharedFailed = false;
      const results: SkillApplyResult[] = [];
      for (const item of plan.placements) {
        const { path, mode, for: why } = item.planned;
        const result: SkillApplyResult = { path, mode, for: why, ok: false };
        results.push(result);
        try {
          if (sharedFailed) throw new Error('Skipped, because the shared copy failed.');
          const placement = await this.place(item, files, plan, shared, backUp, result);
          placements = [...placements.filter((p) => p !== item.recorded), placement];
          // After each folder, so Kumi knows its own even if it's closed halfway.
          if (record) await this.state.upsertSkill({ ...record, name, scope, placements, availability: tidyAvailability(availabilityOf(placements)), installedAt: existing?.installedAt ?? now, updatedAt: now });
          if (why === 'shared') shared = path;
          result.mode = placement.mode;
          result.ok = true;
        } catch (e) {
          if (why === 'shared') sharedFailed = true;
          result.error = (e as Error).message;
        }
      }
      // Last, so a failure never leaves an app without the skill.
      const complete = results.every((r) => r.ok);
      for (const { planned, found, location } of plan.removals) {
        const { path, mode, for: why } = planned;
        const result: SkillApplyResult = { path, mode, for: why ?? [], ok: false, removed: true };
        results.push(result);
        try {
          if (!complete) throw new Error("Left there, because the skill couldn't be put everywhere it should go.");
          if (!sameJson(await describeDestination(path), found)) throw new Error(`${path} changed since the review. Review the skill again.`);
          await this.takeOut(location, backUp, result);
          await this.forget(record!.id, path);
          result.ok = true;
        } catch (e) {
          result.error = (e as Error).message;
        }
      }
      return results;
    });
  }

  /** Puts the skill in one folder, and checks it's there. */
  private async place({ planned, found, recorded }: StoredPlacement, files: string, plan: StoredPlan, shared: string | undefined, backUp: BackUp, result: SkillApplyResult): Promise<SkillPlacement> {
    const { path, mode, for: why, status } = planned;
    const { fingerprint } = plan;
    if (status === 'blocked') throw new Error(planned.error);
    if (!sameJson(await describeDestination(path), found)) throw new Error(`${path} changed since the review. Review the skill again.`);
    // Only its reason to be there changes, not its files.
    if (plan.keep && status === 'same' && mode === 'copy') return { ...recorded!, path, for: why };

    let placed: Placed = { mode, fingerprint };
    if (status !== 'same') {
      if (found.kind === 'folder') result.backupPath = await backUp(path, found.fingerprint, !!recorded && status !== 'foreign');
      placed = mode === 'link' ? await placeLink(shared!, path) : await placeFolder(files, path, found.kind === 'link' ? found.target : undefined);
    }
    const there = placed.mode === 'link' ? await linksTo(path, shared!) : true;
    // Through the link, when it is one.
    if (!there || (await fingerprintFolder(path)) !== fingerprint) throw new Error(`Kumi wrote ${path}, but what's there now isn't the skill.`);
    const createdFolder = placed.createdFolder ?? recorded?.createdFolder;
    return { path, mode: placed.mode, for: why, fingerprint: plan.original ?? fingerprint, ...(createdFolder ? { createdFolder } : {}) };
  }

  /** Backs up folders of one skill, but its copies with the same content only once: restoring one restores them all. */
  private backUpOnce(scope: SkillScope, record: SkillRecord | undefined, keep?: string): BackUp {
    const saved = new Map<string, string>();
    return async (path, fingerprint, own) => {
      const known = own && saved.get(fingerprint);
      if (known) return known;
      const { backupPath } = await this.backups.create(path, { scope, record: own ? record : undefined }, keep);
      if (own) saved.set(fingerprint, backupPath);
      return backupPath;
    };
  }

  /** Every backup of a skill's folder, newest first. */
  async backupsList(): Promise<SkillBackupInfo[]> {
    return (await this.backups.list()).reverse();
  }

  /** Which installed skills have a newer version. @param refresh Look again even if Kumi did a moment ago. */
  async checkUpdates(refresh = false): Promise<SkillUpdate[]> {
    const { skills } = await this.installed();
    return this.updates.check(
      skills.flatMap(({ record, locations }) => {
        if (!record) return [];
        const here = new Set(locations.filter((l) => l.state === 'ok' || l.state === 'edited').map((l) => l.path));
        return [{ record, copies: record.placements.filter((p) => p.mode === 'copy' && here.has(p.path)).map((p) => p.fingerprint) }];
      }),
      refresh,
      (record, newest) => this.catchUp(record, newest),
    );
  }

  /**
   * In a project, a teammate may have updated the skill and the user pulled that. Its files are the newest version then,
   * and only Kumi's record is behind. Writes nothing but the record.
   */
  private catchUp(record: SkillRecord, { source, snapshot, fingerprint }: NewestVersion): Promise<boolean> {
    return this.inTurn(async () => {
      if (!sameJson(await this.state.findSkill(record.id), record)) return false;
      const copies = await Promise.all(record.placements.filter((p) => p.mode === 'copy').map((p) => describeDestination(p.path)));
      const there = copies.filter((c) => c.kind !== 'missing');
      if (!there.length || !there.every((c) => c.kind === 'folder' && c.fingerprint === fingerprint)) return false;
      const { skipped: _, ...rest } = record;
      await this.state.upsertSkill({
        ...rest,
        source: { ...record.source, sourceId: source.id, commit: snapshot.commit },
        placements: record.placements.map((p) => ({ ...p, fingerprint })),
        updatedAt: new Date().toISOString(),
      });
      return true;
    });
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

    const backUp = this.backUpOnce(skill.scope, skill.record);
    const results: SkillApplyResult[] = [];
    let copyFailed = false;
    for (const target of targets) {
      const result: SkillApplyResult = { path: target.path, mode: target.mode, for: target.for ?? [], ok: false, removed: true };
      results.push(result);
      try {
        if (target.mode === 'link' && copyFailed) throw new Error('Skipped, because the copy it leads to is still there.');
        await this.takeOut(target, backUp, result);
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
  private async takeOut({ path, mode, state, for: why }: InstalledSkillLocation, backUp: BackUp, result: SkillApplyResult): Promise<void> {
    if (state === 'missing') return;
    if (state === 'replaced') {
      result.note = `${path} isn't Kumi's any more, so Kumi left it there.`;
      return;
    }
    const found = await describeDestination(path);
    if (found.kind === 'link' && mode === 'link') return removeLink(path, found.target);
    if (found.kind !== 'folder' || mode !== 'copy') throw new Error(`${path} changed while Kumi was removing the skill. Try again.`);
    result.backupPath = await backUp(path, found.fingerprint, !!why);
    await removeFolder(path);
  }

  /** Takes a place out of a skill's record, and removes the folders Kumi made for it once they're empty. */
  private async forget(recordId: string, path: string): Promise<void> {
    const record = await this.state.findSkill(recordId);
    const gone = record?.placements.find((p) => p.path === path);
    if (!record || !gone) return;
    const placements = record.placements.filter((p) => p !== gone);
    if (placements.length) await this.state.upsertSkill({ ...record, placements, availability: tidyAvailability(availabilityOf(placements)), updatedAt: new Date().toISOString() });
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
