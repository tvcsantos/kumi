// What Kumi installed, where. Lets us update/uninstall our entries without touching ones users added by hand.

import { join } from 'node:path';
import type { SkillRecord, SkillScope } from '@shared/skill';
import type { ClientId, InstallRecord, ScopeRef } from '@shared/types';
import { serverListOf } from '../clients';
import { atomicWrite, readTextOrNull } from '../config-io/fs';
import type { UpdateMarker } from '../updater/levels';

interface StateFile {
  version: 1;
  records: InstallRecord[];
  skills: SkillRecord[];
  /** Project folders the user has worked with, scanned for project-scoped configs. */
  projects: string[];
  /** Releases marked important or required, so they apply from startup, offline included. */
  updateMarkers: UpdateMarker[];
}

/** The place a server is in: a list of servers in a file. Not the app, as several can use the same list. */
export function recordKey(r: { clientId: ClientId; configPath: string; scope: ScopeRef; name: string }): string {
  return [r.configPath, serverListOf(r.clientId), r.scope.kind, r.scope.projectDir ?? '', r.name].join('|');
}

const sameScope = (a: SkillScope, b: SkillScope) => (a.kind === 'project' ? b.kind === 'project' && a.projectDir === b.projectDir : b.kind === 'user');

export class StateStore {
  private state: StateFile = { version: 1, records: [], skills: [], projects: [], updateMarkers: [] };
  private readonly path: string;
  private loaded = false;

  constructor(dataDir: string) {
    this.path = join(dataDir, 'state.json');
  }

  private async load(): Promise<StateFile> {
    if (!this.loaded) {
      const text = await readTextOrNull(this.path);
      if (text) {
        const parsed = JSON.parse(text) as Partial<StateFile>;
        this.state = { version: 1, records: parsed.records ?? [], skills: parsed.skills ?? [], projects: parsed.projects ?? [], updateMarkers: parsed.updateMarkers ?? [] };
      }
      this.loaded = true;
    }
    return this.state;
  }

  private async save(): Promise<void> {
    await atomicWrite(this.path, JSON.stringify(this.state, null, 2) + '\n');
  }

  async records(): Promise<InstallRecord[]> {
    return [...(await this.load()).records];
  }

  async find(key: string): Promise<InstallRecord | undefined> {
    return (await this.load()).records.find((r) => recordKey(r) === key);
  }

  async findById(id: string): Promise<InstallRecord | undefined> {
    return (await this.load()).records.find((r) => r.id === id);
  }

  async upsert(record: InstallRecord): Promise<void> {
    const state = await this.load();
    const key = recordKey(record);
    state.records = [...state.records.filter((r) => recordKey(r) !== key), record];
    if (record.scope.projectDir && !state.projects.includes(record.scope.projectDir)) state.projects.push(record.scope.projectDir);
    await this.save();
  }

  async remove(key: string): Promise<void> {
    const state = await this.load();
    state.records = state.records.filter((r) => recordKey(r) !== key);
    await this.save();
  }

  async skills(): Promise<SkillRecord[]> {
    return [...(await this.load()).skills];
  }

  async findSkill(id: string): Promise<SkillRecord | undefined> {
    return (await this.load()).skills.find((s) => s.id === id);
  }

  /** Two skills can't share a name in one scope: they'd be the same folder. */
  async findSkillByName(name: string, scope: SkillScope): Promise<SkillRecord | undefined> {
    return (await this.load()).skills.find((s) => s.name === name && sameScope(s.scope, scope));
  }

  /** Adds a skill, or replaces the one with its id, or with its name in the same scope. */
  async upsertSkill(record: SkillRecord): Promise<void> {
    const state = await this.load();
    state.skills = [...state.skills.filter((s) => s.id !== record.id && !(s.name === record.name && sameScope(s.scope, record.scope))), record];
    if (record.scope.kind === 'project' && !state.projects.includes(record.scope.projectDir)) state.projects.push(record.scope.projectDir);
    await this.save();
  }

  async removeSkill(id: string): Promise<void> {
    const state = await this.load();
    state.skills = state.skills.filter((s) => s.id !== id);
    await this.save();
  }

  async projects(): Promise<string[]> {
    return [...(await this.load()).projects];
  }

  async addProject(dir: string): Promise<void> {
    const state = await this.load();
    if (!state.projects.includes(dir)) {
      state.projects.push(dir);
      await this.save();
    }
  }

  async updateMarkers(): Promise<UpdateMarker[]> {
    return [...(await this.load()).updateMarkers];
  }

  async setUpdateMarkers(markers: UpdateMarker[]): Promise<void> {
    (await this.load()).updateMarkers = markers;
    await this.save();
  }

  async removeProject(dir: string): Promise<void> {
    const state = await this.load();
    state.projects = state.projects.filter((p) => p !== dir);
    await this.save();
  }
}
