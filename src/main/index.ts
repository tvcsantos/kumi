import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join, sep } from 'node:path';
import { app, BrowserWindow, nativeTheme, session, shell } from 'electron';
import { BundleStore } from './bundles/store';
import { Catalog } from './catalog/catalog';
import { HttpCache } from './catalog/http';
import { RegistryStore } from './catalog/sources';
import { createHostEnv, loadShellEnv } from './host';
import { InstallService } from './install/service';
import { cleanupBundles, registerIpc, type Services } from './ipc';
import { initLog, log } from './log';
import { createSafeStorageBox } from './secrets/secrets';
import { SettingsStore } from './settings';
import { SkillBackupService } from './skills/backups';
import { SkillCatalog } from './skills/catalog';
import { SkillRepositories } from './skills/fetch';
import { SkillService } from './skills/service';
import { SkillSourceStore } from './skills/sources';
import { BackupService } from './state/backups';
import { StateStore } from './state/store';
import { trustSystemCertificates } from './tls';
import { createInstaller } from './updater/create';
import { releaseFeed } from './updater/github';
import { detectInstall } from './updater/install-kind';
import { releasePlatform } from './updater/levels';
import { bundlePath } from './updater/mac-installer';
import { UpdateService } from './updater/service';

const isDev = !!process.env.ELECTRON_RENDERER_URL;
const dataDir = process.env.KUMI_DATA_DIR ?? join(homedir(), '.kumi');
const settings = new SettingsStore(dataDir);
initLog(join(dataDir, 'logs'));

// Matches the splash screen, so the window never flashes a different color while it loads or switches theme.
const windowBackground = () => (nativeTheme.shouldUseDarkColors ? '#14161c' : '#f7f2e9');
// Packaged builds get their icon from the app bundle; in dev, use ours instead of Electron's.
const devIcon = isDev ? join(__dirname, '../../build', process.platform === 'darwin' ? 'icon-mac.png' : 'icon.png') : undefined;

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'Kumi',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: windowBackground(),
    icon: devIcon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });

  win.once('ready-to-show', () => win.show());
  // Links open in the browser; the app window never navigates away.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) event.preventDefault();
  });

  if (isDev) void win.loadURL(process.env.ELECTRON_RENDERER_URL!);
  else void win.loadFile(join(__dirname, '../renderer/index.html'));
}

async function startServices(): Promise<Services> {
  await loadShellEnv();
  trustSystemCertificates();
  const env = createHostEnv();
  const state = new StateStore(dataDir);
  const backups = new BackupService(dataDir);
  const box = await createSafeStorageBox();
  const catalog = new Catalog(new RegistryStore(dataDir, box), new HttpCache(dataDir));
  const installer = new InstallService(env, state, backups, box);
  const bundles = new BundleStore({
    dataDir,
    host: () => ({
      platform: process.platform,
      home: homedir(),
      desktop: app.getPath('desktop'),
      documents: app.getPath('documents'),
      downloads: app.getPath('downloads'),
      pathSeparator: sep,
      pathDelimiter: delimiter,
    }),
  });
  // Bundles downloaded for an install that never happened, or left behind by an older Kumi.
  void cleanupBundles({ installer, bundles });
  const skillSources = new SkillSourceStore(dataDir);
  const repositories = new SkillRepositories({ dataDir });
  const skillCatalog = new SkillCatalog(skillSources, repositories);
  const skills = new SkillService(env, state, skillSources, repositories, new SkillBackupService(dataDir));
  // Old versions of repositories, and those of sources that were removed.
  void skillSources
    .list()
    .then((list) => repositories.cleanup(list.map((source) => source.id)))
    .catch((e: Error) => log('warn', 'skills', `Clean-up failed: ${e.message}`));
  const { kind: installKind, cask } = detectInstall({
    platform: process.platform,
    isPackaged: app.isPackaged,
    env: process.env,
    exists: existsSync,
    appPath: process.platform === 'darwin' ? bundlePath(process.execPath) : undefined,
    home: homedir(),
  });
  const feed = releaseFeed(process.env);
  const updates = new UpdateService({
    currentVersion: app.getVersion(),
    installKind,
    cask,
    installer: createInstaller(installKind, feed),
    platform: releasePlatform(process.platform),
    markers: { load: () => state.updateMarkers(), save: (m) => state.setUpdateMarkers(m) },
    // Dev builds only honour markers from a test feed, so the block screen can be tried out.
    ignoreMarkers: installKind === 'dev' && !feed.custom,
    releasesUrl: feed.releasesUrl,
    settings: () => settings.get(),
  });
  await updates.load();
  updates.start();
  return { env, dataDir, catalog, installer, bundles, state, backups, settings, updates, skillSources, skillCatalog, skills };
}

app.whenReady().then(async () => {
  void log('info', 'app', `Kumi ${app.getVersion()} started (${process.platform} ${process.arch}, Electron ${process.versions.electron})`);
  // Apply the saved appearance before the first window, so it opens in the right theme.
  nativeTheme.themeSource = (await settings.get()).theme;
  nativeTheme.on('updated', () => {
    for (const win of BrowserWindow.getAllWindows()) win.setBackgroundColor(windowBackground());
  });

  if (!isDev) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [CSP] } });
    });
  }
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  if (devIcon && process.platform === 'darwin') app.dock?.setIcon(devIcon);

  // Show the window (and its splash screen) right away; reading the login shell's environment can take seconds.
  registerIpc(startServices());
  createWindow();
});

// Closing the window quits the app on every platform, macOS included.
app.on('window-all-closed', () => app.quit());
