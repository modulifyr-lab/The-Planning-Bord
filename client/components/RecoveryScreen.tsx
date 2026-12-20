import React, { useState } from 'react';
import { AlertTriangle, FolderOpen, RotateCcw, ShieldAlert } from 'lucide-react';
import { api } from '../lib/api';
import { getDesktopUpdater } from '../lib/desktop';
import { Button } from './ui/Primitives';
import type { RecoveryStatusResponse } from '../../server/types';

export interface RecoveryScreenProps {
  recovery: RecoveryStatusResponse;
  onRecovered: () => Promise<void> | void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const RecoveryScreen: React.FC<RecoveryScreenProps> = ({ recovery, onRecovered }) => {
  const [restoring, setRestoring] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const desktop = getDesktopUpdater();

  const handleRestore = async (filename?: string) => {
    const target = filename || recovery.backups[0]?.filename;
    if (!target) {
      setError('No automatic backup files are available to restore.');
      return;
    }
    setError('');
    setSuccess('');
    setRestoring(target);
    try {
      await api('/api/recovery/restore', {
        method: 'POST',
        body: JSON.stringify({ filename: target }),
      });
      setSuccess(`Restored from ${target}. Reloading workspace...`);
      await onRecovered();
    } catch (err: any) {
      setError(err?.message || 'Failed to restore from backup.');
    } finally {
      setRestoring(null);
    }
  };

  const handleOpenFolder = async () => {
    if (desktop?.openBackupFolder) {
      await desktop.openBackupFolder();
    }
  };

  const newestBackup = recovery.backups[0];

  return (
    <div className="min-h-screen bg-[#090B0F] flex items-center justify-center p-6">
      <div className="max-w-xl w-full glass-tier-1 rounded-[10px] overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center gap-3 bg-[rgba(239,68,68,0.08)]">
          <ShieldAlert className="w-5 h-5 text-[#F87171] shrink-0" />
          <div>
            <h1 className="text-base font-semibold text-[#F3F4F6]">
              {recovery.newerSchemaVersion
                ? 'Workspace Requires Newer App Version'
                : 'Database Recovery Required'}
            </h1>
            <p className="text-xs text-[#FCA5A5] mt-0.5">
              Your original database file was left untouched and was not deleted or overwritten.
            </p>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="rounded-lg border border-white/[0.08] bg-[#141820] p-4 text-xs text-[#D1D5DB] space-y-1.5">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
              <span>{recovery.errorMessage || 'The database failed startup integrity verification.'}</span>
            </div>
            <div className="text-[#6B7280] font-mono break-all pt-1">Database: {recovery.dbPath}</div>
            <div className="text-[#6B7280] font-mono break-all">Backups: {recovery.backupDir}</div>
          </div>

          {!recovery.newerSchemaVersion && (
            <>
              <div className="flex flex-wrap items-center gap-2.5">
                {newestBackup && (
                  <Button
                    variant="primary"
                    disabled={restoring !== null}
                    onClick={() => handleRestore(newestBackup.filename)}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {restoring === newestBackup.filename
                      ? 'Restoring...'
                      : `Restore Newest Backup (${newestBackup.filename})`}
                  </Button>
                )}
                {desktop?.openBackupFolder && (
                  <Button variant="secondary" onClick={handleOpenFolder}>
                    <FolderOpen className="w-3.5 h-3.5" />
                    Open Backup Folder
                  </Button>
                )}
              </div>

              <div className="space-y-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
                  Available Automatic Backups ({recovery.backups.length})
                </h2>
                {recovery.backups.length === 0 ? (
                  <div className="rounded-lg border border-white/[0.07] bg-[#141820] px-4 py-3 text-xs text-[#9CA3AF]">
                    No automatic backups were found in the backup folder.
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.08] bg-[#141820] max-h-56 overflow-y-auto">
                    {recovery.backups.map((b) => (
                      <div key={b.filename} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-mono text-[#F3F4F6] truncate">{b.filename}</div>
                          <div className="text-[#6B7280] mt-0.5 tabular-nums">
                            {new Date(b.createdAt).toLocaleString()} · {formatBytes(b.sizeBytes)} · {b.reason}
                          </div>
                        </div>
                        <Button
                          variant="secondary"
                          size="xs"
                          disabled={restoring !== null}
                          onClick={() => handleRestore(b.filename)}
                        >
                          {restoring === b.filename ? 'Restoring...' : 'Restore'}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {error && (
            <div className="rounded-md border border-[rgba(239,68,68,0.3)] bg-[rgba(239,68,68,0.12)] px-3 py-2 text-xs text-[#F87171]">
              {error}
            </div>
          )}
          {success && (
            <div className="rounded-md border border-[rgba(16,185,129,0.3)] bg-[rgba(16,185,129,0.12)] px-3 py-2 text-xs text-[#34D399]">
              {success}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
