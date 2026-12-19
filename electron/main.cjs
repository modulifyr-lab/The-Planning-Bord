const { app, BrowserWindow, ipcMain, shell } = require('electron');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

let mainWindow = null;
let autoUpdater = null;

function findAvailablePort(preferredPort = 3000) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => {
      const randomServer = net.createServer();
      randomServer.listen(0, '127.0.0.1', () => {
        const addr = randomServer.address();
        const port = typeof addr === 'object' && addr ? addr.port : 3000;
        randomServer.close(() => resolve(port));
      });
    });
    tester.once('listening', () => {
      tester.close(() => resolve(preferredPort));
    });
    tester.listen(preferredPort, '127.0.0.1');
  });
}

function waitForServer(url, timeoutMs = 15000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error(`Timed out waiting for local server at ${url}`));
          return;
        }
        setTimeout(attempt, 200);
      });
    };
    attempt();
  });
}

function setupDesktopAutoUpdater() {
  try {
    const mod = require('electron-updater');
    autoUpdater = mod.autoUpdater;
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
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
    if (!autoUpdater || !app.isPackaged) {
      return { ok: false, message: 'Download the latest Windows .exe from GitHub Releases.' };
    }
    try {
      await autoUpdater.checkForUpdates();
      await autoUpdater.downloadUpdate();
      setImmediate(() => autoUpdater.quitAndInstall(false, true));
      return { ok: true, message: 'Update downloaded. Restarting application...' };
    } catch (err) {
      return { ok: false, message: err?.message || 'Failed to download and install update' };
    }
  });
}

async function createWindow(serverUrl) {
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
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  await mainWindow.loadURL(serverUrl);
}

app.whenReady().then(async () => {
  const appRoot = app.getAppPath();
  process.chdir(appRoot);

  const port = await findAvailablePort(3000);
  process.env.NODE_ENV = 'production';
  process.env.HOST = '127.0.0.1';
  process.env.PORT = String(port);
  process.env.USER_DATA_DIR = app.getPath('userData');

  try {
    const fs = require('node:fs');
    const defaultsPath = path.join(appRoot, 'resources', 'license-defaults.json');
    if (fs.existsSync(defaultsPath)) {
      const defaults = JSON.parse(fs.readFileSync(defaultsPath, 'utf-8'));
      if (defaults && typeof defaults === 'object') {
        if (defaults.serverUrl && !process.env.LICENSE_SERVER_URL) {
          process.env.LICENSE_SERVER_URL = String(defaults.serverUrl);
        }
        if (defaults.productSlug && !process.env.LICENSE_PRODUCT_SLUG) {
          process.env.LICENSE_PRODUCT_SLUG = String(defaults.productSlug);
        }
        if (defaults.ed25519PublicKeyBase64 && !process.env.LICENSE_PUBLIC_KEY_BASE64) {
          process.env.LICENSE_PUBLIC_KEY_BASE64 = String(defaults.ed25519PublicKeyBase64);
        }
      }
    }
  } catch {
    // ignore missing or unreadable license defaults
  }

  require(path.join(appRoot, 'dist-server', 'server.cjs'));

  const serverUrl = `http://127.0.0.1:${port}`;
  await waitForServer(`${serverUrl}/api/bootstrap`);

  setupDesktopAutoUpdater();
  await createWindow(serverUrl);

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createWindow(serverUrl);
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
