// Plan → preview → apply. Plans hold the exact text to write plus a hash of what they were computed from,
// so a file that changed in between is never overwritten blindly.

import { randomUUID } from 'node:crypto';
import { isAbsolute, join, sep } from 'node:path';
import type {
  ApplyResult,
  ClientId,
  InstallPlan,
  InstallRecord,
  InstallRequest,
  InstallTarget,
  InstalledView,
  PlannedChange,
  ScopeRef,
  ServerSpec,
} from '@shared/types';
import { bundleShasIn } from '@shared/mcpb';
import { maskSpec, secretValues, SERVER_NAME_PATTERN } from '@shared/variants';
import { adaptersFor, getAdapter, readBy, sharedWith } from '../clients';
import type { HostEnv } from '../clients/types';
import { lineDiff } from '../config-io/diff';
import { atomicWrite, hashText, readTextOrNull } from '../config-io/fs';
import type { BackupService } from '../state/backups';
import { recordKey, type StateStore } from '../state/store';
import type { SecretBox } from '../secrets/secrets';

const MASK = '••••••••';

/** One file write; several targets can share a file (e.g. Claude Code user + local scope in ~/.claude.json, or Claude Code and Visual Studio in .mcp.json). */
interface PendingWrite {
  targets: Pick<PlannedChange, 'clientId' | 'sharedWith' | 'scope'>[];
  configPath: string;
  beforeHash: string;
  text: string;
  /** Same edits applied with secrets masked, for chaining previews. */
  preview: string;
}

interface StoredPlan {
  request: InstallRequest;
  writes: PendingWrite[];
  createdAt: number;
}

const PLAN_TTL_MS = 30 * 60 * 1000;

function scrub(text: string, secrets: string[]): string {
  return secrets.reduce((t, s) => t.split(s).join(MASK), text);
}

function validateScope(clientId: ClientId, scope: ScopeRef) {
  const adapter = getAdapter(clientId);
  if (!adapter.scopes.includes(scope.kind)) throw new Error(`${adapter.displayName} has no "${scope.kind}" scope`);
  if (scope.kind !== 'user' && (!scope.projectDir || !isAbsolute(scope.projectDir))) {
    throw new Error('Pick a project folder for this scope');
  }
}

function resolveScope(clientId: ClientId, scope: ScopeRef): ScopeRef {
  return getAdapter(clientId).resolveScope?.(scope) ?? scope;
}

/** For a config inside the project, where Git may pick up the secrets. Claude Code's local scope isn't. */
function projectSecretsWarning(spec: ServerSpec, scope: ScopeRef, configPath: string): string[] {
  const hasSecrets = !!(spec.secretEnv?.length || spec.secretHeaders?.length || spec.secretArgs?.length);
  if (!hasSecrets || !scope.projectDir || !configPath.startsWith(join(scope.projectDir, sep))) return [];
  return [
    scope.kind === 'local'
      ? "This file is in the project folder and will hold your secrets. Kumi doesn't add it to .gitignore, so check that Git ignores it."
      : 'This file is usually shared through Git, and it will hold your secrets. To keep them on this computer, use the global scope instead.',
  ];
}

/** Whether two changes are to the same scope and list of servers of the same file. */
function samePlace(a: InstallTarget & { configPath: string }, b: InstallTarget & { configPath: string }): boolean {
  return recordKey({ ...a, name: '' }) === recordKey({ ...b, name: '' });
}

export const PROJECT_BUNDLE_ERROR =
  "Bundles can't be installed into a project config: it would point at a folder on this machine, which teammates don't have. Use the global or local scope.";

export class InstallService {
  private plans = new Map<string, StoredPlan>();

  constructor(
    private readonly env: HostEnv,
    private readonly state: StateStore,
    private readonly backups: BackupService,
    private readonly secrets: SecretBox,
  ) {}

  async plan(request: InstallRequest): Promise<InstallPlan> {
    const { spec } = request;
    if (!SERVER_NAME_PATTERN.test(spec.name)) throw new Error('Server name may only contain letters, digits, "-" and "_".');
    const writes = new Map<string, PendingWrite>();
    const changes: PlannedChange[] = [];
    const masked = maskSpec(spec, MASK);
    // A bundle's config points at the folder Kumi unpacked it to on this machine, which a teammate sharing a
    // project config doesn't have. PLAN.md §3 lists ways to support it later.
    const usesBundle = spec.transport === 'stdio' && bundleShasIn(JSON.stringify([spec.command, spec.args])).length > 0;
    const commandMissing =
      spec.transport === 'stdio' && spec.command && !(isAbsolute(spec.command) ? await this.env.exists(spec.command) : await this.env.which(spec.command));

    for (const target of request.targets) {
      const { clientId } = target;
      const scope = resolveScope(clientId, target.scope);
      const adapter = getAdapter(clientId);
      const change: PlannedChange = { clientId, sharedWith: [], readBy: [], scope, configPath: '', replaces: false, foreign: false, warnings: [], diff: [] };
      changes.push(change);
      try {
        validateScope(clientId, scope);
        if (usesBundle && scope.kind === 'project') throw new Error(PROJECT_BUNDLE_ERROR);
        const configPath = adapter.configPath(this.env, scope);
        // Another picked app uses this same file, so its change covers this one.
        if (changes.some((c) => c !== change && samePlace(c, { clientId, configPath, scope }))) {
          changes.pop();
          continue;
        }
        change.configPath = configPath;
        change.sharedWith = sharedWith(this.env, clientId, scope);
        change.readBy = readBy(this.env, clientId, scope);
        const pending = writes.get(configPath);
        const original = pending ? null : await readTextOrNull(configPath);
        const before = pending ? pending.text : original;
        const beforePreview = pending ? pending.preview : (original ?? '');
        const existing = adapter.readServers(before ?? '', scope);
        change.replaces = spec.name in existing;
        const owned = await this.state.find(recordKey({ clientId, configPath, scope, name: spec.name }));
        change.foreign = change.replaces && !owned;
        if (change.foreign && !request.overwriteForeign) {
          throw new Error(`"${spec.name}" already exists in this config and wasn't installed by Kumi. Pick another name, or allow replacing it.`);
        }

        const opts = { platform: this.env.platform };
        const { text, warnings } = adapter.upsert(before ?? '', spec, scope, opts);
        const preview = adapter.upsert(beforePreview, masked, scope, opts).text;
        change.diff = lineDiff(beforePreview, preview).map((l) => ({ ...l, text: scrub(l.text, secretValues(spec)) }));
        change.warnings.push(...warnings);
        // The first change to a file already said these.
        if (!pending) {
          change.warnings.push(...((await adapter.sideEffects?.(this.env, scope)) ?? []));
          change.warnings.push(...projectSecretsWarning(spec, scope, configPath));
        }
        if (commandMissing && !warnings.length) change.warnings.push(`"${spec.command}" was not found on this machine. Install it before using this server.`);
        if (adapter.needsRestart) change.warnings.push(`Restart ${adapter.displayName} to load the change.`);
        if (pending) Object.assign(pending, { text, preview, targets: [...pending.targets, change] });
        else writes.set(configPath, { targets: [change], configPath, beforeHash: hashText(original), text, preview });
      } catch (e) {
        change.error = (e as Error).message;
      }
    }

    this.prune();
    const id = randomUUID();
    this.plans.set(id, { request, writes: [...writes.values()], createdAt: Date.now() });
    return { id, serverName: spec.name, changes };
  }

  /** Apps that aren't picked but would get the server too, as they use or read the same file as one that is. */
  seenBy(targets: InstallTarget[]): ClientId[] {
    const seen = targets.flatMap(({ clientId, scope }) => {
      validateScope(clientId, scope);
      const picked = (id: ClientId) => targets.some((t) => t.clientId === id && t.scope.kind === scope.kind && t.scope.projectDir === scope.projectDir);
      return [...sharedWith(this.env, clientId, scope), ...readBy(this.env, clientId, scope)].filter((id) => !picked(id));
    });
    return [...new Set(seen)];
  }

  private prune() {
    const now = Date.now();
    for (const [id, p] of this.plans) if (now - p.createdAt > PLAN_TTL_MS) this.plans.delete(id);
  }

  async apply(planId: string): Promise<ApplyResult[]> {
    const plan = this.plans.get(planId);
    if (!plan) throw new Error('This preview expired. Review the changes again.');
    this.plans.delete(planId);
    const { request } = plan;
    const results: ApplyResult[] = [];

    for (const w of plan.writes) {
      const outcome: Pick<ApplyResult, 'ok' | 'error' | 'backupPath'> = { ok: false };
      try {
        const current = await readTextOrNull(w.configPath);
        if (hashText(current) !== w.beforeHash) throw new Error('The config file changed since the preview. Review the changes again.');
        outcome.backupPath = (await this.backups.create(w.targets[0]!.clientId, w.configPath, current)).backupPath;
        await atomicWrite(w.configPath, w.text);
        const written = (await readTextOrNull(w.configPath)) ?? '';
        for (const target of w.targets) {
          if (!(request.spec.name in getAdapter(target.clientId).readServers(written, target.scope))) throw new Error('Wrote the file, but the server is missing when read back.');
          await this.state.upsert(await this.record(request, w.configPath, target));
        }
        outcome.ok = true;
      } catch (e) {
        outcome.error = (e as Error).message;
      }
      // One result per app, even when it has two scopes in the file.
      const apps = new Map(w.targets.map((t) => [t.clientId, t.sharedWith]));
      for (const [clientId, shared] of apps) {
        results.push({ clientId, sharedWith: shared, configPath: w.configPath, needsRestart: getAdapter(clientId).needsRestart, ...outcome });
      }
    }
    return results;
  }

  private async record(request: InstallRequest, configPath: string, { clientId, scope }: InstallTarget): Promise<InstallRecord> {
    const key = recordKey({ clientId, configPath, scope, name: request.spec.name });
    const existing = await this.state.find(key);
    const now = new Date().toISOString();
    const values = { ...(request.values ?? {}) };
    const secret: Record<string, string> = {};
    for (const k of request.secretValueKeys ?? []) {
      if (k in values) {
        secret[k] = values[k];
        delete values[k];
      }
    }
    return {
      id: existing?.id ?? randomUUID(),
      name: request.spec.name,
      clientId,
      scope,
      configPath,
      source: request.source,
      values,
      encryptedSecrets: await this.encryptSecrets(secret),
      installedAt: existing?.installedAt ?? now,
      updatedAt: now,
    };
  }

  /**
   * The secret form values, encrypted. Undefined when there are none or the keychain can't be used:
   * the config is already written, so the install still counts; editing it later just asks for them again.
   * The keychain can report itself available and still fail to encrypt, so a failure is treated the same way.
   */
  private async encryptSecrets(secret: Record<string, string>): Promise<string | undefined> {
    if (Object.keys(secret).length === 0) return undefined;
    try {
      return (await this.secrets.available()) ? await this.secrets.encrypt(JSON.stringify(secret)) : undefined;
    } catch {
      return undefined;
    }
  }

  /** Form values of an install, secrets included, for editing it. */
  async recordValues(recordId: string): Promise<Record<string, string>> {
    const record = await this.state.findById(recordId);
    if (!record) throw new Error('Install record not found');
    let secret: Record<string, string> = {};
    if (record.encryptedSecrets && (await this.secrets.available())) {
      try {
        secret = JSON.parse(await this.secrets.decrypt(record.encryptedSecrets));
      } catch {
        secret = {};
      }
    }
    return { ...record.values, ...secret };
  }

  async uninstall(request: { clientId: ClientId; scope: ScopeRef; name: string }, force = false): Promise<ApplyResult> {
    const target = { ...request, scope: resolveScope(request.clientId, request.scope) };
    const adapter = getAdapter(target.clientId);
    validateScope(target.clientId, target.scope);
    const configPath = adapter.configPath(this.env, target.scope);
    const result: ApplyResult = { clientId: target.clientId, sharedWith: sharedWith(this.env, target.clientId, target.scope), configPath, ok: false, needsRestart: adapter.needsRestart };
    try {
      const key = recordKey({ ...target, configPath });
      const owned = await this.state.find(key);
      if (!owned && !force) throw new Error(`"${target.name}" wasn't installed by Kumi. Confirm to remove it anyway.`);
      const before = await readTextOrNull(configPath);
      if (before !== null && target.name in adapter.readServers(before, target.scope)) {
        const after = adapter.remove(before, target.name, target.scope);
        result.backupPath = (await this.backups.create(target.clientId, configPath, before)).backupPath;
        await atomicWrite(configPath, after);
      }
      await this.state.remove(key);
      result.ok = true;
    } catch (e) {
      result.error = (e as Error).message;
    }
    return result;
  }

  /** Every server in every known config, marked with Kumi's record when we own it. */
  async listInstalled(): Promise<InstalledView> {
    const records = await this.state.records();
    const projects = await this.state.projects();
    const view: InstalledView = { entries: [], errors: [], projects };
    const byKey = new Map(records.map((r) => [recordKey(r), r]));
    /** Places read so far, as apps can share one. */
    const read = new Set<string>();

    for (const adapter of adaptersFor(this.env)) {
      const scopes: ScopeRef[] = [];
      if (adapter.scopes.includes('user')) scopes.push({ kind: 'user' });
      for (const dir of projects) {
        if (adapter.scopes.includes('project')) scopes.push({ kind: 'project', projectDir: dir });
        if (adapter.scopes.includes('local')) scopes.push(resolveScope(adapter.id, { kind: 'local', projectDir: dir }));
      }
      for (const scope of scopes) {
        const configPath = adapter.configPath(this.env, scope);
        const place = recordKey({ clientId: adapter.id, configPath, scope, name: '' });
        if (read.has(place)) continue;
        read.add(place);
        const apps = [adapter.id, ...sharedWith(this.env, adapter.id, scope)];
        try {
          const text = await readTextOrNull(configPath);
          if (text === null) continue;
          for (const [name, spec] of Object.entries(adapter.readServers(text, scope))) {
            const record = byKey.get(recordKey({ clientId: adapter.id, configPath, scope, name }));
            const clientId = record?.clientId ?? adapter.id;
            view.entries.push({ clientId, sharedWith: apps.filter((id) => id !== clientId), readBy: readBy(this.env, adapter.id, scope), scope, configPath, name, spec, record });
          }
        } catch (e) {
          // A file with two lists is broken for both.
          const known = view.errors.some((x) => x.configPath === configPath && x.scope.kind === scope.kind);
          if (!known) view.errors.push({ clientId: adapter.id, scope, configPath, error: (e as Error).message });
        }
      }
    }
    return view;
  }
}
