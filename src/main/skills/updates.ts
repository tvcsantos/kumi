// Tells which installed skills have a newer version in their source. A commit that didn't touch a skill isn't news about
// it, so what's compared is the skill's own files.

import type { SkillRecord, SkillSource, SkillUpdate } from '@shared/skill';
import type { FetchedSource, SkillRepositories } from './fetch';
import { fingerprintFolder } from './folder';
import type { RepoSnapshot } from './repository';
import { readSkill } from './scan';
import type { SkillSourceStore } from './sources';
import { withSnapshotFiles } from './temp';

/** The latest version of an installed skill. */
export interface NewestVersion {
  source: SkillSource;
  snapshot: RepoSnapshot;
  fingerprint: string;
  /** Set when Kumi couldn't look for a newer one, so this is the last it knows. */
  problem?: string;
}

export type Newest = NewestVersion | { status: 'gone' | 'unknown'; message: string };

export class SkillUpdates {
  /** What each version of a skill is. A commit never changes. */
  private readonly versions = new Map<string, Promise<{ fingerprint: string } | { error: string }>>();

  constructor(
    private readonly sources: SkillSourceStore,
    private readonly repositories: SkillRepositories,
  ) {}

  /** @param get How to fetch a source, so checking several skills asks each source once. */
  async newest({ name, source: from }: SkillRecord, get = (s: SkillSource) => this.repositories.get(s)): Promise<Newest> {
    const source = await this.sources.findFor(from);
    if (!source) return { status: 'unknown', message: `Its source, ${from.repo}, isn't in your list any more. Add it again to get new versions.` };
    let fetched: FetchedSource;
    try {
      fetched = await get(source);
    } catch (e) {
      return { status: 'unknown', message: (e as Error).message };
    }
    const { snapshot, problem } = fetched;
    const real = snapshot.realPath(from.path ? `${from.path}/SKILL.md` : 'SKILL.md');
    if (real === null || !snapshot.file(real)) return { status: 'gone', message: `${source.repo} doesn't have this skill any more, at least not in ${from.path || 'its main folder'}. Your copy stays as it is.` };

    const key = JSON.stringify([source.id, snapshot.commit, from.path, name]);
    let version = this.versions.get(key);
    if (!version) {
      version = this.look(snapshot, source.repo, from.path, name);
      this.versions.set(key, version);
      // Try again next time, rather than keep a failure.
      version.catch(() => this.versions.delete(key));
    }
    const found = await version;
    if ('error' in found) return { status: 'unknown', message: found.error };
    return { source, snapshot, fingerprint: found.fingerprint, ...(problem ? { problem } : {}) };
  }

  private async look(snapshot: RepoSnapshot, repo: string, path: string, name: string): Promise<{ fingerprint: string } | { error: string }> {
    const skill = await readSkill(snapshot, repo, path);
    const reason = skill.parsed.findings.find((f) => f.level === 'error')?.message;
    if (!skill.installable) return { error: `Kumi can't install its latest version. ${reason ?? ''}`.trim() };
    // Its folder has another name then, so it's a new skill to every app.
    if (skill.name !== name) return { error: `It's called "${skill.name}" in ${repo} now. Install that one from Discover, and remove this one.` };
    return { fingerprint: await withSnapshotFiles(snapshot, path, fingerprintFolder) };
  }

  /**
   * @param skills Installed skills, with the recorded fingerprint of each copy Kumi still has in place.
   * @param refresh Look for newer versions even if Kumi did a moment ago.
   * @param catchUp Records the newest version as installed if its files are already there, and says whether they are.
   */
  async check(skills: { record: SkillRecord; copies: string[] }[], refresh: boolean, catchUp: (record: SkillRecord, newest: NewestVersion) => Promise<boolean>): Promise<SkillUpdate[]> {
    const asked = new Map<string, Promise<FetchedSource>>();
    const get = (source: SkillSource) => {
      const answer = asked.get(source.id) ?? this.repositories.get(source, { refresh });
      asked.set(source.id, answer);
      return answer;
    };
    return Promise.all(
      skills.map(async ({ record, copies }): Promise<SkillUpdate> => {
        const { id } = record;
        // Nothing is left to update.
        if (!copies.length) return { id, status: 'current' };
        try {
          const newest = await this.newest(record, get);
          if ('status' in newest) return { id, ...newest };
          const { fingerprint, snapshot, problem } = newest;
          if (copies.some((c) => c !== fingerprint)) {
            if (await catchUp(record, newest)) return { id, status: 'current', caughtUp: true };
            return { id, status: 'available', commit: snapshot.commit, ...(record.skipped === fingerprint ? { skipped: true } : {}) };
          }
          return problem ? { id, status: 'unknown', message: problem } : { id, status: 'current' };
        } catch (e) {
          return { id, status: 'unknown', message: (e as Error).message };
        }
      }),
    );
  }
}
