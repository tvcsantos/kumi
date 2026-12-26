// Lists, searches and reads the skills of every source the user added.

import { promises as fs } from 'node:fs';
import type { SkillDetail, SkillFileContent, SkillPage, SkillSource, SkillSourceProblem, SkillSummary } from '@shared/skill';
import type { FetchedSource, SkillRepositories } from './fetch';
import { readSkill, scanSkills, type ScannedSkill } from './scan';
import { skillPage, type SkillSourceStore } from './sources';

/** The largest text file Kumi shows. */
const MAX_SHOWN_FILE = 1024 * 1024;

interface Listing extends FetchedSource {
  skills: ScannedSkill[];
}

const words = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean);

/** How well a skill matches, lower is better, or null when a word of the query is nowhere in it. */
function rank(skill: SkillSummary, query: string[]): number | null {
  const name = skill.name.toLowerCase();
  const all = `${name}\n${skill.description ?? ''}\n${skill.repo}`.toLowerCase();
  if (!query.every((w) => all.includes(w))) return null;
  const wanted = query.join('-');
  if (name === wanted) return 0;
  if (name.startsWith(wanted)) return 1;
  return query.every((w) => name.includes(w)) ? 2 : 3;
}

function summarize(source: SkillSource, commit: string, s: Pick<ScannedSkill, 'path' | 'name' | 'parsed' | 'installable' | 'partOf'>): SkillSummary {
  const url = skillPage(source, commit, s.path);
  return {
    sourceId: source.id,
    repo: source.repo,
    commit,
    ...(url ? { url } : {}),
    path: s.path,
    name: s.name,
    description: s.parsed.description,
    installable: s.installable,
    ...(s.partOf !== undefined ? { partOf: s.partOf } : {}),
  };
}

export class SkillCatalog {
  /** The last scan of each source. A commit never changes, so it stays valid for as long as the commit is the latest. */
  private readonly scans = new Map<string, { key: string; skills: Promise<ScannedSkill[]> }>();

  constructor(
    private readonly sources: SkillSourceStore,
    private readonly repositories: SkillRepositories,
  ) {}

  /** @param refresh Look for a newer version even if Kumi did a moment ago. */
  private async listing(source: SkillSource, refresh = false): Promise<Listing> {
    const fetched = await this.repositories.get(source, { refresh });
    const key = `${fetched.snapshot.commit}/${fetched.path}`;
    let scan = this.scans.get(source.id);
    if (scan?.key !== key) {
      scan = { key, skills: scanSkills(fetched.snapshot, source.repo, fetched.path) };
      this.scans.set(source.id, scan);
      // Try again next time, rather than keep a failure.
      scan.skills.catch(() => this.scans.delete(source.id));
    }
    return { ...fetched, skills: await scan.skills };
  }

  /**
   * Skills whose name, description or repository has every word of the query, best match first. A source that can't be
   * read is reported next to the results of the others.
   */
  async search(query: string, sourceId?: string): Promise<SkillPage> {
    const sources = (await this.sources.list()).filter((s) => !sourceId || s.id === sourceId);
    const results = await Promise.allSettled(sources.map((s) => this.listing(s)));
    const wanted = words(query);
    const found: { skill: SkillSummary; rank: number }[] = [];
    const problems: SkillSourceProblem[] = [];
    results.forEach((result, i) => {
      const source = sources[i];
      const about = { sourceId: source.id, repo: source.repo };
      if (result.status === 'rejected') {
        problems.push({ ...about, message: (result.reason as Error).message, outdated: false });
        return;
      }
      const { snapshot, skills, problem } = result.value;
      if (problem) problems.push({ ...about, message: problem, outdated: true });
      for (const s of skills) {
        const skill = summarize(source, snapshot.commit, s);
        const r = rank(skill, wanted);
        if (r !== null) found.push({ skill, rank: wanted.length ? r : 0 });
      }
    });
    found.sort((a, b) => a.rank - b.rank || a.skill.name.localeCompare(b.skill.name) || a.skill.repo.localeCompare(b.skill.repo) || a.skill.path.localeCompare(b.skill.path));
    return { skills: found.map((f) => f.skill), problems };
  }

  /** Adds a repository or folder, once Kumi has read it and found skills in it. */
  async addSource(location: string): Promise<SkillSource> {
    const source = await this.sources.prepare(location);
    try {
      const { skills, path } = await this.listing(source);
      if (!skills.length) throw new Error(`Kumi found no skills in ${path ? `the folder "${path}" of ${source.repo}` : source.repo}. A skill is a folder with a SKILL.md file.`);
      return await this.sources.add(source);
    } catch (e) {
      await this.drop(source.id);
      throw e;
    }
  }

  /** Skills installed from it stay installed. */
  async removeSource(id: string): Promise<void> {
    await this.sources.remove(id);
    await this.drop(id);
  }

  private async drop(id: string): Promise<void> {
    this.scans.delete(id);
    // Only wasted space: Kumi tries again when it starts.
    await this.repositories.forget(id).catch(() => undefined);
  }

  /** Gets the latest version of a source. Throws when that fails, even if an older version is still there. */
  async refresh(sourceId: string): Promise<void> {
    const { problem } = await this.listing(await this.source(sourceId), true);
    if (problem) throw new Error(problem);
  }

  /** Everything about one skill, for review. `path` must be one that `search` returned. */
  async get(sourceId: string, path: string): Promise<SkillDetail> {
    const source = await this.source(sourceId);
    const { snapshot, skills } = await this.listing(source);
    const listed = skills.find((s) => s.path === path);
    if (!listed) throw new Error(`This skill is no longer in ${source.repo}.`);
    const { files, ...skill } = await readSkill(snapshot, source.repo, path);
    const { installName: _name, description: _description, ...parsed } = skill.parsed;
    return { ...parsed, ...summarize(source, snapshot.commit, { ...skill, partOf: listed.partOf }), files };
  }

  /** One file of a skill, as text. `commit` is the version being reviewed, which may not be the latest any more. */
  async file(sourceId: string, commit: string, path: string, file: string): Promise<SkillFileContent> {
    const source = await this.source(sourceId);
    const snapshot = await this.repositories.open(source.id, commit);
    if (!snapshot) throw new Error('This version of the skill is no longer on this computer. Open the skill again.');
    const files = snapshot.list(path);
    // Files are looked up in the skill's own list, so a path can't lead anywhere else.
    const found = files.find((f) => f.path === file);
    if (!found || !files.some((f) => f.path === 'SKILL.md')) throw new Error("This file isn't part of the skill.");
    const { size } = found;
    if (size > MAX_SHOWN_FILE) return { path: file, size, problem: 'This file is too large to show.' };
    const data = await fs.readFile(snapshot.diskPath(found.from));
    if (data.subarray(0, 8000).includes(0)) return { path: file, size, problem: "This isn't a text file." };
    return { path: file, size, text: data.toString('utf8') };
  }

  private async source(id: string): Promise<SkillSource> {
    const source = await this.sources.find(id);
    if (!source) throw new Error('This source is no longer in your list.');
    return source;
  }
}
