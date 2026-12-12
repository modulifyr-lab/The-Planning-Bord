const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopUpdater', {
  isDesktop: true,
  platform: process.platform,
  checkUpdates: () => ipcRenderer.invoke('desktop-updater:check'),
  downloadAndInstall: () => ipcRenderer.invoke('desktop-updater:install'),
});
