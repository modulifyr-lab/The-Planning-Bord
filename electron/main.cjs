const { app, BrowserWindow, ipcMain, session, shell } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

let mainWindow = null;
let autoUpdater = null;
let launchSecret = '';
let localServerUrl = '';

function findRandomLoopbackPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function waitForServer(url, secret, timeoutMs = 15000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(
        url,
        {
          headers: {
            'X-TPB-Secret': secret,
            Host: new URL(url).host,
          },
        },
        (res) => {
          res.resume();
          resolve();
        }
      );
      req.on('error', () => {
        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error(`Timed out waiting for local server at ${url}`));
          return;
        }
        setTimeout(attempt, 150);
      });
    };
    attempt();
  });
}

function getServerHandle() {
  return globalThis.__TPB_HANDLE__ || null;
}

function flushDatabaseSync() {
  try {
    const handle = getServerHandle();
    if (handle && typeof handle.flushNow === 'function') {
      handle.flushNow();
    }
  } catch (err) {
    console.error('[Electron] Synchronous DB flush failed:', err);
  }
}

function getBackupDir() {
  const handle = getServerHandle();
  if (handle && handle.db && handle.db.backupDir) {
    return handle.db.backupDir;
  }
  return path.join(app.getPath('userData'), 'backups');
}

function isHttpsUrl(raw) {
  try {
    return new URL(String(raw || '').trim()).protocol === 'https:';
  } catch {
    return false;
  }
}

function loadBuildDefaults(appRoot) {
  if (app.isPackaged) {
    // Packaged builds must use only built-in values, never external env overrides.
    delete process.env.LICENSE_SERVER_URL;
    delete process.env.LICENSE_PRODUCT_SLUG;
    delete process.env.LICENSE_PUBLIC_KEY_BASE64;
    delete process.env.LICENSE_KEYRING_JSON;
  }
  try {
    const defaultsPath = path.join(appRoot, 'resources', 'license-defaults.json');
    if (fs.existsSync(defaultsPath)) {
      const defaults = JSON.parse(fs.readFileSync(defaultsPath, 'utf-8'));
      if (defaults && typeof defaults === 'object') {
        if (defaults.serverUrl && (app.isPackaged || !process.env.LICENSE_SERVER_URL)) {
          const url = String(defaults.serverUrl).trim();
          if (!app.isPackaged || isHttpsUrl(url)) {
            process.env.LICENSE_SERVER_URL = url;
          }
        }
        if (defaults.productSlug && (app.isPackaged || !process.env.LICENSE_PRODUCT_SLUG)) {
          process.env.LICENSE_PRODUCT_SLUG = String(defaults.productSlug).trim();
        }
        if (defaults.ed25519PublicKeyBase64 && (app.isPackaged || !process.env.LICENSE_PUBLIC_KEY_BASE64)) {
          process.env.LICENSE_PUBLIC_KEY_BASE64 = String(defaults.ed25519PublicKeyBase64).trim();
        }
        if (defaults.keyring && (app.isPackaged || !process.env.LICENSE_KEYRING_JSON)) {
          process.env.LICENSE_KEYRING_JSON = JSON.stringify(defaults.keyring);
        }
        if (defaults.updateFeedUrl && !process.env.UPDATE_FEED_URL) {
          process.env.UPDATE_FEED_URL = String(defaults.updateFeedUrl).trim();
        }
      }
    }
  } catch {
    // ignore missing or unreadable build defaults
  }
}

function setupIpcAndUpdater() {
  // Deliver per-launch API secret strictly to the main frame renderer
  ipcMain.on('tpb:get-launch-secret', (event) => {
    const isMainFrame = mainWindow && event.senderFrame === mainWindow.webContents.mainFrame;
    event.returnValue = isMainFrame ? launchSecret : '';
  });

  ipcMain.handle('desktop-app:open-backup-folder', async () => {
    const backupDir = getBackupDir();
    fs.mkdirSync(backupDir, { recursive: true });
    const errText = await shell.openPath(backupDir);
    return { ok: !errText, path: backupDir, error: errText || undefined };
  });

  try {
    const mod = require('electron-updater');
    autoUpdater = mod.autoUpdater;
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    if (process.env.UPDATE_FEED_URL) {
      autoUpdater.setFeedURL({
        provider: 'generic',
        url: process.env.UPDATE_FEED_URL,
      });
    }
  } catch {
    autoUpdater = null;
  }

  ipcMain.handle('desktop-updater:check', async () => {
    if (!autoUpdater || !app.isPackaged) {
      return { ok: false, message: 'Native desktop auto-updater is active in packaged builds.' };
    }
    try {
      const result = await autoUpdater.checkForUpdates();
      return { ok: true, updateInfo: result?.updateInfo || null };
    } catch (err) {
      return { ok: false, message: err?.message || 'Update check failed' };
    }
  });

  ipcMain.handle('desktop-updater:install', async () => {
    const handle = getServerHandle();
    // Block update install when license is expired, revoked, suspended, or otherwise read-only
    if (handle && handle.licenseClient) {
      const licStatus = handle.licenseClient.getStatus();
      if (licStatus.readOnly || !licStatus.valid) {
        return {
          ok: false,
          blocked: true,
          message: 'Updates require an active license or trial. Enter or renew your license key to install updates.',
        };
      }
    }

    if (!autoUpdater || !app.isPackaged) {
      return { ok: false, message: 'Installers are distributed through your configured release feed.' };
    }
    try {
      // Take automatic SQLite backup BEFORE installing any update
      if (handle && typeof handle.createPreUpdateBackup === 'function') {
        await handle.createPreUpdateBackup();
      }
      await autoUpdater.checkForUpdates();
      await autoUpdater.downloadUpdate();
      flushDatabaseSync();
      setImmediate(() => autoUpdater.quitAndInstall(false, true));
      return { ok: true, message: 'Backup saved and update downloaded. Restarting application...' };
    } catch (err) {
      return { ok: false, message: err?.message || 'Failed to download and install update' };
    }
  });

  ipcMain.handle('desktop-app:relaunch', async () => {
    flushDatabaseSync();
    app.relaunch();
    app.exit(0);
    return { ok: true };
  });
}

function installStrictCsp(originUrl) {
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${originUrl}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
        'X-Content-Type-Options': ['nosniff'],
      },
    });
  });
}

function openExternalSafely(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      void shell.openExternal(parsed.toString());
    }
  } catch {
    // ignore malformed URLs
  }
}

async function createWindow(serverUrl) {
  const expectedOrigin = new URL(serverUrl).origin;
  installStrictCsp(expectedOrigin);

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1024,
    minHeight: 700,
    title: 'The Planning Bord',
    icon: path.join(app.getAppPath(), 'resources', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      const targetOrigin = new URL(url).origin;
      if (targetOrigin !== expectedOrigin) {
        event.preventDefault();
        openExternalSafely(url);
      }
    } catch {
      event.preventDefault();
    }
  });

  await mainWindow.loadURL(serverUrl);
}

process.on('uncaughtException', (err) => {
  console.error('[Electron] Uncaught exception:', err);
  flushDatabaseSync();
});

app.on('before-quit', () => {
  flushDatabaseSync();
});

app.whenReady().then(async () => {
  const appRoot = app.getAppPath();
  process.chdir(appRoot);

  const userDataDir = app.getPath('userData');
  loadBuildDefaults(appRoot);

  const port = await findRandomLoopbackPort();
  launchSecret = crypto.randomBytes(32).toString('hex');

  process.env.NODE_ENV = 'production';
  process.env.HOST = '127.0.0.1';
  process.env.PORT = String(port);
  process.env.USER_DATA_DIR = userDataDir;
  process.env.TPB_LAUNCH_SECRET = launchSecret;

  // Run embedded server in-process so RunAsNode Electron fuse stays disabled
  require(path.join(appRoot, 'dist-server', 'server.cjs'));

  localServerUrl = `http://127.0.0.1:${port}`;
  await waitForServer(`${localServerUrl}/api/health`, launchSecret);

  setupIpcAndUpdater();
  await createWindow(localServerUrl);

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createWindow(localServerUrl);
    }
  });
});

app.on('window-all-closed', () => {
  flushDatabaseSync();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
