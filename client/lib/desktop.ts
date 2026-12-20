export interface DesktopUpdaterBridge {
  isDesktop: boolean;
  platform?: string;
  getLaunchSecret?: () => string;
  openBackupFolder?: () => Promise<{ ok: boolean; path?: string; error?: string }>;
  checkUpdates?: () => Promise<{ ok: boolean; message?: string }>;
  downloadAndInstall?: () => Promise<{ ok: boolean; blocked?: boolean; message?: string }>;
  relaunch?: () => Promise<{ ok: boolean }>;
}

declare global {
  interface Window {
    desktopUpdater?: DesktopUpdaterBridge;
  }
}

export function getDesktopUpdater(): DesktopUpdaterBridge | null {
  if (typeof window !== 'undefined' && window.desktopUpdater?.isDesktop) {
    return window.desktopUpdater;
  }
  return null;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}
