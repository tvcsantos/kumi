// Finds the skills that are on this computer, whoever put them there, and matches them with what Kumi installed.

import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parseSkill, type InstalledSkill, type InstalledSkillLocation, type SkillPlacement, type SkillReach, type SkillRecord, type SkillScope, type SkillsView } from '@shared/skill';
import type { ClientId } from '@shared/types';
import type { HostEnv } from '../clients/types';
import { placementsFor, reachOf, sharedFolder, SKILL_APP_IDS, skillFolders, type RealPath } from './apps';
import { describeDestination, linksTo, placeOf, realFolder, realFolders } from './folder';
import { mapSome } from './parallel';

const MAX_SKILL_FILE = 2 * 1024 * 1024;

const idOf = (...parts: unknown[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32);

/** One folder with a `SKILL.md`, and every way the apps get to it. */
interface Found {
  /** Its real path, which may be outside every skills folder. */
  real: string;
  description?: string;
  places: { path: string; link: boolean }[];
}

/** Looks directly inside each skills folder. Hermes also keeps skills in subfolders; those are its own. */
async function findIn(folders: string[], real: RealPath, errors: SkillsView['errors']): Promise<Found[]> {
  const byPlace = new Map(folders.map((f) => [real(f), f] as const).reverse());
  const found = new Map<string, Found>();
  for (const folder of folders.filter((f) => byPlace.get(real(f)) === f)) {
    let entries;
    try {
      entries = await fs.readdir(folder, { withFileTypes: true });
    } catch (e) {
      const { code, message } = e as NodeJS.ErrnoException;
      if (code !== 'ENOENT' && code !== 'ENOTDIR') errors.push({ path: folder, error: message });
      continue;
    }
    const skills = await mapSome(
      entries.filter((e) => e.isDirectory() || e.isSymbolicLink()),
      async (entry) => {
        const path = join(folder, entry.name);
        try {
          // Fails for a link that leads nowhere.
          const target = await fs.realpath(path);
          const file = join(target, 'SKILL.md');
          const { size } = await fs.stat(file);
          const text = size <= MAX_SKILL_FILE ? await fs.readFile(file, 'utf8') : null;
          return { path, link: entry.isSymbolicLink(), target, description: parseSkill(text, entry.name).description };
        } catch {
          return null;
        }
      },
    );
    for (const s of skills) {
      if (!s) continue;
      const known = found.get(s.target) ?? { real: s.target, description: s.description, places: [] };
      known.places.push({ path: s.path, link: s.link });
      found.set(s.target, known);
    }
  }
  return [...found.values()];
}

/** Skills that Vercel's `skills` command installed, by folder name, with their source. Kumi only reads its list. */
async function skillsCliList(env: HostEnv, scope: SkillScope): Promise<Map<string, string | undefined>> {
  const state = env.vars.XDG_STATE_HOME;
  const file = scope.kind === 'project' ? join(scope.projectDir, 'skills-lock.json') : state ? join(state, 'skills', '.skill-lock.json') : join(env.home, '.agents', '.skill-lock.json');
  try {
    const { skills } = JSON.parse(await fs.readFile(file, 'utf8')) as { skills?: Record<string, { source?: unknown }> };
    return new Map(
      Object.entries(skills ?? {}).map(([name, entry]) => [
        // The folder is named after the skill, with anything unusual replaced.
        name.toLowerCase().replace(/[^a-z0-9._]+/g, '-').replace(/^[.-]+|[.-]+$/g, ''),
        typeof entry?.source === 'string' ? entry.source : undefined,
      ]),
    );
  } catch {
    // Not there, or not something Kumi can read: the skills just aren't labelled.
    return new Map();
  }
}

/** What became of something Kumi installed. */
async function stateOf(placement: SkillPlacement, record: SkillRecord): Promise<InstalledSkillLocation['state']> {
  const { path, mode, fingerprint } = placement;
  const now = await describeDestination(path);
  if (now.kind === 'missing') return 'missing';
  if (mode === 'copy') return now.kind !== 'folder' ? 'replaced' : now.fingerprint === fingerprint ? 'ok' : 'edited';
  const shared = record.placements.find((p) => p.for === 'shared');
  // Also when the shared copy is gone, as the link is still Kumi's to remove.
  return shared && (await linksTo(path, shared.path)) ? 'ok' : 'replaced';
}

const copiesFirst = (a: InstalledSkillLocation, b: InstalledSkillLocation) => Number(a.mode === 'link') - Number(b.mode === 'link');

async function listScope(env: HostEnv, scope: SkillScope, records: SkillRecord[], errors: SkillsView['errors']): Promise<InstalledSkill[]> {
  const folders = skillFolders(env, scope);
  const placed = records.flatMap((r) => r.placements.map((p) => dirname(p.path)));
  const real = await realFolders([...folders, ...placed]);
  // A folder Kumi used that no app reads any more, e.g. after `CLAUDE_CONFIG_DIR` changed, isn't searched.
  const found = await findIn(folders, real, errors);
  const claimed = new Set<Found>();
  const reach = (locations: InstalledSkillLocation[]) =>
    reachOf(env, locations.filter((l) => l.state === 'ok' || l.state === 'edited').map((l) => dirname(l.path)), scope, real);

  // Most apps read the shared folder. The others were given something only if they were here when the skill was installed.
  const needMore = placementsFor(env, { kind: 'all' }, scope, SKILL_APP_IDS).flatMap(({ for: apps, folder }) => (apps === 'shared' ? [] : apps.map((app) => ({ app, folder }))));
  const missedBy = async (record: SkillRecord, locations: InstalledSkillLocation[], seenBy: SkillReach[]) => {
    const shared = locations.some((l) => l.for === 'shared' && (l.state === 'ok' || l.state === 'edited'));
    if (record.availability.kind !== 'all' || !shared) return {};
    const unseenBy: ClientId[] = [];
    for (const { app, folder } of needMore) {
      if (seenBy.some((r) => r.clientId === app)) continue;
      // An app with something else by that name isn't missing anything Kumi could simply add.
      const taken = await fs.lstat(join(folder, record.name)).then(() => true, () => false);
      if (!taken) unseenBy.push(app);
    }
    return unseenBy.length ? { unseenBy } : {};
  };

  const own = await mapSome(records, async (record): Promise<InstalledSkill> => {
    const locations: InstalledSkillLocation[] = [];
    const places = new Set<string>();
    let description: string | undefined;
    for (const placement of record.placements) {
      const { path, mode } = placement;
      const state = await stateOf(placement, record);
      locations.push({ id: idOf(path), path, mode, for: placement.for, state });
      if (state === 'ok' || state === 'edited') places.add(await placeOf(path));
    }
    for (const f of found) {
      if (!places.has(f.real)) continue;
      claimed.add(f);
      description ??= f.description;
      // Links that others made to Kumi's copy.
      for (const { path } of f.places) if (!places.has(await placeOf(path))) locations.push({ id: idOf(path), path, mode: 'link', state: 'ok' });
    }
    const seenBy = reach(locations);
    return { id: record.id, name: record.name, description, scope, origin: 'kumi', from: record.source.repo, locations: locations.sort(copiesFirst), reach: seenBy, ...(await missedBy(record, locations, seenBy)), record };
  });

  const rest = found.filter((f) => !claimed.has(f));
  const cli = await skillsCliList(env, scope);
  const shared = real(sharedFolder(env, scope));
  const inShared = new Set(rest.flatMap((f) => f.places).filter((p) => real(dirname(p.path)) === shared).map((p) => basename(p.path)));
  const others = rest.map((f): InstalledSkill => {
    const name = basename(f.places[0].path);
    const locations = f.places.map(({ path, link }): InstalledSkillLocation => ({ id: idOf(path), path, mode: link ? 'link' : 'copy', state: 'ok' })).sort(copiesFirst);
    // The command keeps its copy in the shared folder, so when there's one there, a namesake elsewhere isn't its.
    const byCli = cli.has(name) && (!inShared.has(name) || f.places.some((p) => real(dirname(p.path)) === shared));
    return { id: idOf(scope, f.real), name, description: f.description, scope, origin: byCli ? 'skills-cli' : 'manual', from: byCli ? cli.get(name) : undefined, locations, reach: reach(locations) };
  });
  return [...own, ...others].sort((a, b) => a.name.localeCompare(b.name));
}

/** Every skill in every app's skills folder: globally first, then project by project. */
export async function listSkills(env: HostEnv, records: SkillRecord[], projects: string[]): Promise<SkillsView> {
  const view: SkillsView = { skills: [], errors: [] };
  const home = await realFolder(env.home);
  const scopes: SkillScope[] = [{ kind: 'user' }];
  for (const projectDir of new Set([...projects, ...records.flatMap((r) => (r.scope.kind === 'project' ? [r.scope.projectDir] : []))])) {
    // The home folder's skills folders are the global ones.
    if ((await realFolder(projectDir)) !== home) scopes.push({ kind: 'project', projectDir });
  }
  for (const scope of scopes) {
    const here = records.filter((r) => (scope.kind === 'user' ? r.scope.kind === 'user' : r.scope.kind === 'project' && r.scope.projectDir === scope.projectDir));
    view.skills.push(...(await listScope(env, scope, here, view.errors)));
  }
  return view;
}
