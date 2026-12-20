const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopUpdater', {
  isDesktop: true,
  platform: process.platform,
  getLaunchSecret: () => ipcRenderer.sendSync('tpb:get-launch-secret') || '',
  openBackupFolder: () => ipcRenderer.invoke('desktop-app:open-backup-folder'),
  checkUpdates: () => ipcRenderer.invoke('desktop-updater:check'),
  downloadAndInstall: () => ipcRenderer.invoke('desktop-updater:install'),
  relaunch: () => ipcRenderer.invoke('desktop-app:relaunch'),
});
