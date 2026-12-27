// IPC handlers. Every argument from the renderer is validated before it reaches a service.

import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, isAbsolute } from 'node:path';
import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeTheme, shell } from 'electron';
import { z } from 'zod';
import { ALLOWED_WHILE_UPDATE_REQUIRED, API_METHODS, channel, type IpcResult, type KumiApi } from '@shared/api';
import { normalizePattern, patternError } from '@shared/private-network';
import { bundleShasIn } from '@shared/mcpb';
import { CLIENT_IDS, type ClientInfo } from '@shared/types';
import type { BundleStore } from './bundles/store';
import type { Catalog } from './catalog/catalog';
import { adaptersFor } from './clients';
import type { HostEnv } from './clients/types';
import { testServer } from './health/check';
import { logFile } from './log';
import type { InstallService } from './install/service';
import { log } from './log';
import { checkRuntimes } from './runtime/detect';
import type { SettingsStore } from './settings';
import { userSkillsFolder } from './skills/apps';
import type { SkillCatalog } from './skills/catalog';
import * as skillInput from './skills/input';
import type { SkillService } from './skills/service';
import type { SkillSourceStore } from './skills/sources';
import type { BackupService } from './state/backups';
import type { StateStore } from './state/store';
import type { UpdateService } from './updater/service';

const absPath = z.string().min(1).refine(isAbsolute, 'Must be an absolute path');
const clientId = z.enum(CLIENT_IDS);
const scope = z.object({ kind: z.enum(['user', 'project', 'local']), projectDir: absPath.optional() });
const stringMap = z.record(z.string(), z.string());
const serverSpec = z.object({
  name: z.string().min(1).max(100),
  transport: z.enum(['stdio', 'streamable-http', 'sse']),
  command: z.string().min(1).optional(),
  args: z.array(z.string()).optional(),
  env: stringMap.optional(),
  url: z.url({ protocol: /^https?$/ }).optional(),
  headers: stringMap.optional(),
  secretEnv: z.array(z.string()).optional(),
  secretHeaders: z.array(z.string()).optional(),
  secretArgs: z.array(z.number().int().nonnegative()).optional(),
}).refine((s) => (s.transport === 'stdio' ? !!s.command : !!s.url), 'stdio servers need a command; remote servers need a URL');
/** The registry's `private` flag, as the renderer passes it along. */
const privateFlag = z.object({ vpn: z.string().trim().max(100).optional() });
const healthTestOptions = z.object({ signIn: z.boolean().optional(), privateNetwork: privateFlag.optional() }).optional();
const registryId = z.string().min(1).max(100);
const variantRef = z.union([
  z.object({ kind: z.literal('package'), index: z.number().int().nonnegative() }),
  z.object({ kind: z.literal('remote'), index: z.number().int().nonnegative() }),
  z.object({ kind: z.literal('custom') }),
]);
const installTargets = z.array(z.object({ clientId, scope }));
const installRequest = z.object({
  spec: serverSpec,
  targets: installTargets.min(1),
  secretsMode: z.enum(['inline', 'client-native']),
  source: z.object({ registryId, registryName: z.string(), version: z.string(), variant: variantRef, privateNetwork: privateFlag.optional() }).optional(),
  values: stringMap.optional(),
  secretValueKeys: z.array(z.string()).optional(),
  overwriteForeign: z.boolean().optional(),
});
const uninstallTarget = z.object({ clientId, scope, name: z.string().min(1) });
const settingsPatch = z.object({
  defaultSecretsMode: z.enum(['inline', 'client-native']).optional(),
  theme: z.enum(['system', 'light', 'dark']).optional(),
  setupDone: z.boolean().optional(),
  autoCheckUpdates: z.boolean().optional(),
  updateChannel: z.enum(['stable', 'prerelease']).optional(),
  privateNetworks: z
    .array(
      z.object({
        pattern: z.string().max(300).refine((p) => !patternError(p), { error: (i) => patternError(String(i.input)) }).transform(normalizePattern),
        vpn: z.string().trim().max(100).optional().transform((v) => v || undefined),
      }),
    )
    .max(200, 'At most 200 patterns')
    .optional(),
  privateNetworkBuiltIns: z.boolean().optional(),
});
const registryDraft = z.object({
  name: z.string().trim().min(1, 'Give the registry a name').max(60),
  kind: z.enum(['api', 'file']),
  location: z.string().trim().min(1, 'Enter a URL or file path').max(2000),
  headers: z
    .array(z.object({ name: z.string().max(200), secret: z.boolean(), value: z.string().max(4000).optional() }))
    .max(20, 'At most 20 headers')
    .optional(),
});
const registryPatch = registryDraft.partial().extend({ enabled: z.boolean().optional() });

export interface Services {
  env: HostEnv;
  dataDir: string;
  catalog: Catalog;
  installer: InstallService;
  bundles: BundleStore;
  state: StateStore;
  backups: BackupService;
  settings: SettingsStore;
  updates: UpdateService;
  skillSources: SkillSourceStore;
  skillCatalog: SkillCatalog;
  skills: SkillService;
}

type Handlers = { [K in keyof KumiApi]: (...args: unknown[]) => ReturnType<KumiApi[K]> };

/**
 * Deletes unpacked bundles that no config points at any more: after an install replaced one, an uninstall, a restore.
 * Kumi's records alone aren't enough, since a restored backup can bring back an entry Kumi has no record of.
 */
export async function cleanupBundles(s: Pick<Services, 'installer' | 'bundles'>): Promise<void> {
  try {
    const view = await s.installer.listInstalled();
    const used = bundleShasIn(view.entries.map((e) => JSON.stringify(e.spec)).join('\n'));
    // A config Kumi couldn't read may still point at bundles; keep everything rather than guess.
    if (view.errors.length) return;
    const removed = await s.bundles.cleanup(used);
    if (removed.length) void log('info', 'bundles', `Removed ${removed.length} unused bundle folder(s)`);
  } catch (e) {
    void log('warn', 'bundles', `Bundle cleanup failed: ${(e as Error).message}`);
  }
}

function createHandlers(s: Services): Handlers {
  /** Only paths Kumi manages may be opened: client configs and our backups. */
  async function assertKnownPath(path: string) {
    const known = new Set<string>();
    const view = await s.installer.listInstalled();
    for (const e of [...view.entries, ...view.errors]) known.add(e.configPath);
    for (const a of adaptersFor(s.env)) if (a.scopes.includes('user')) known.add(a.configPath(s.env, { kind: 'user' }));
    for (const b of await s.backups.list()) known.add(b.backupPath);
    if (!known.has(path)) throw new Error('Not a config file managed by Kumi');
  }

  async function pick(properties: ('openDirectory' | 'openFile')[]) {
    const win = BrowserWindow.getFocusedWindow();
    const res = win ? await dialog.showOpenDialog(win, { properties }) : await dialog.showOpenDialog({ properties });
    return res.canceled ? null : (res.filePaths[0] ?? null);
  }

  return {
    appInfo: async () => ({
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      platform: `${process.platform} ${process.arch}`,
      dataDir: s.dataDir,
      logFile: logFile(),
    }),
    catalogSearch: (q, cursor, id) =>
      s.catalog.search(z.string().max(200).parse(q), z.string().max(8000).optional().parse(cursor), registryId.optional().parse(id)),
    catalogGet: (id, name, version) => s.catalog.get(registryId.parse(id), z.string().min(1).max(300).parse(name), z.string().max(100).optional().parse(version)),
    registriesList: () => s.catalog.list(),
    registriesAdd: (draft) => s.catalog.add(registryDraft.parse(draft)),
    registriesUpdate: (id, patch) => s.catalog.update(registryId.parse(id), registryPatch.parse(patch)),
    registriesRemove: (id) => s.catalog.remove(registryId.parse(id)),
    registriesRefresh: (id) => s.catalog.refresh(registryId.parse(id)),
    clientsList: async () =>
      Promise.all(
        adaptersFor(s.env).map(
          async (a): Promise<ClientInfo> => ({
            id: a.id,
            displayName: a.displayName,
            scopes: a.scopes,
            transports: a.transports,
            bridgedTransports: a.bridgeable,
            needsRestart: a.needsRestart,
            supportsSecureSecrets: a.supportsSecureSecrets,
            detected: await a.detect(s.env),
            userConfigPath: a.scopes.includes('user') ? a.configPath(s.env, { kind: 'user' }) : '',
            userSkillsFolder: userSkillsFolder(s.env, a.id),
          }),
        ),
      ),
    runtimesCheck: (opts) => checkRuntimes(z.object({ refreshPath: z.boolean().optional() }).optional().parse(opts)),
    installPlan: async (req) => {
      const request = installRequest.parse(req);
      for (const t of request.targets) if (t.scope.projectDir) await s.state.addProject(t.scope.projectDir);
      return s.installer.plan(request);
    },
    installSeenBy: async (targets) => s.installer.seenBy(installTargets.parse(targets)),
    bundlePrepare: (url, sha256) => s.bundles.prepare(z.url({ protocol: /^https$/ }).max(4096).parse(url), z.string().regex(/^[a-fA-F0-9]{64}$/).parse(sha256)),
    installApply: async (id) => {
      const results = await s.installer.apply(z.uuid().parse(id));
      void cleanupBundles(s);
      return results;
    },
    installedList: () => s.installer.listInstalled(),
    installedValues: (id) => s.installer.recordValues(z.uuid().parse(id)),
    uninstall: async (target, force) => {
      const result = await s.installer.uninstall(uninstallTarget.parse(target), z.boolean().optional().parse(force));
      void cleanupBundles(s);
      return result;
    },
    backupsList: async () => (await s.backups.list()).reverse(),
    backupsRestore: async (id) => {
      // A bundle the backup points at may have been cleaned up since: download it again first, or don't restore.
      const info = await s.backups.restore(z.uuid().parse(id), (content) => s.bundles.ensure(bundleShasIn(content)));
      void cleanupBundles(s);
      return info;
    },
    skillSourcesList: () => s.skillSources.list(),
    skillSourcesAdd: (location) => s.skillCatalog.addSource(skillInput.sourceLocation.parse(location)),
    skillSourcesRemove: (id) => s.skillCatalog.removeSource(skillInput.sourceId.parse(id)),
    skillSourcesRefresh: (id) => s.skillCatalog.refresh(skillInput.sourceId.parse(id)),
    skillsSearch: (q, id) => s.skillCatalog.search(skillInput.searchText.parse(q), skillInput.sourceId.optional().parse(id)),
    skillsGet: (id, path) => s.skillCatalog.get(skillInput.sourceId.parse(id), skillInput.skillPath.parse(path)),
    skillsFile: (id, commit, path, file) =>
      s.skillCatalog.file(skillInput.sourceId.parse(id), skillInput.commit.parse(commit), skillInput.skillPath.parse(path), skillInput.skillFile.parse(file)),
    skillTargets: (kind) => s.skills.targets(skillInput.scopeKind.parse(kind)),
    skillPlan: (request) => s.skills.plan(skillInput.installRequest.parse(request)),
    skillPlanUpdate: (id) => s.skills.planUpdate(skillInput.installedId.parse(id)),
    skillPlanApps: (id, availability) => s.skills.planApps(skillInput.installedId.parse(id), skillInput.availability.parse(availability)),
    skillPlanMissing: () => s.skills.planMissing(),
    skillPlanRestore: (id) => s.skills.planRestore(skillInput.backupId.parse(id)),
    skillPlanDiff: (id, path, file) => s.skills.planDiff(skillInput.planId.parse(id), skillInput.plannedPath.parse(path), skillInput.plannedPath.parse(file)),
    skillKeepMine: (id) => s.skills.keepMine(skillInput.planId.parse(id)),
    skillApply: (id, confirmed) => s.skills.apply(skillInput.planId.parse(id), skillInput.confirmedPaths.parse(confirmed)),
    skillsInstalled: () => s.skills.installed(),
    skillsCheckUpdates: (refresh) => s.skills.checkUpdates(skillInput.refresh.parse(refresh)),
    skillBackupsList: () => s.skills.backupsList(),
    skillRemove: (request) => s.skills.remove(skillInput.removeRequest.parse(request)),
    skillReveal: async (id, location) => shell.showItemInFolder(await s.skills.pathOf(skillInput.installedId.parse(id), skillInput.installedId.parse(location))),
    projectsAdd: (dir) => s.state.addProject(absPath.parse(dir)),
    projectsRemove: (dir) => s.state.removeProject(absPath.parse(dir)),
    healthTest: async (spec, opts) => {
      const { privateNetworks, privateNetworkBuiltIns } = await s.settings.get();
      return testServer(serverSpec.parse(spec), { ...healthTestOptions.parse(opts), networks: { privateNetworks, privateNetworkBuiltIns } });
    },
    pickDirectory: () => pick(['openDirectory']),
    pickFile: () => pick(['openFile']),
    openConfig: async (path) => {
      const p = absPath.parse(path);
      await assertKnownPath(p);
      const err = await shell.openPath(p);
      if (err) throw new Error(err);
    },
    revealConfig: async (path) => {
      const p = absPath.parse(path);
      await assertKnownPath(p);
      shell.showItemInFolder(p);
    },
    openExternal: async (url) => {
      await shell.openExternal(z.url({ protocol: /^https?$/ }).parse(url));
    },
    settingsGet: () => s.settings.get(),
    settingsSet: async (patch) => {
      const next = await s.settings.set(settingsPatch.parse(patch));
      // The renderer's prefers-color-scheme follows this, so the CSS needs nothing else.
      nativeTheme.themeSource = next.theme;
      return next;
    },
    updateStatus: async () => s.updates.get(),
    updateCheck: () => s.updates.check(),
    updateDismiss: async (version) => s.updates.dismiss(z.string().min(1).max(100).parse(version)),
    updateDownload: () => s.updates.download(),
    updateRestart: () => s.updates.restart(),
    revealLog: async () => {
      const file = logFile();
      if (!file) throw new Error('Logging is not set up');
      if (existsSync(file)) shell.showItemInFolder(file);
      else {
        await mkdir(dirname(file), { recursive: true });
        const err = await shell.openPath(dirname(file));
        if (err) throw new Error(err);
      }
    },
    copyText: async (text) => clipboard.writeText(z.string().max(10_000).parse(text)),
    appQuit: async () => {
      // Answer the renderer first; quitting closes its window.
      setImmediate(() => app.quit());
    },
  };
}

const allowedWhileRequired = new Set<string>(ALLOWED_WHILE_UPDATE_REQUIRED);

/**
 * Registers every handler right away; calls made while services are still starting wait for them.
 * While an update is required, only the calls the block screen needs go through. A call already
 * running (an install being written, say) finishes.
 */
export function registerIpc(services: Promise<Services>) {
  const handlers = services.then(createHandlers);
  for (const method of API_METHODS) {
    ipcMain.handle(channel(method), async (_event, ...args): Promise<IpcResult<unknown>> => {
      try {
        if (!allowedWhileRequired.has(method) && (await services).updates.get().urgency?.level === 'required') {
          return { ok: false, error: 'Kumi needs to be updated before it can do this.' };
        }
        const handler = (await handlers)[method] as (...a: unknown[]) => Promise<unknown>;
        return { ok: true, value: await handler(...args) };
      } catch (e) {
        const message = e instanceof z.ZodError ? `Invalid input: ${e.issues.map((i) => i.message).join('; ')}` : e instanceof Error ? e.message : String(e);
        return { ok: false, error: message };
      }
    });
  }
}
