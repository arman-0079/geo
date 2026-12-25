import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eraser,
  Info,
  Lock,
  Upload,
} from 'lucide-react';
import { useGeoStore } from '../../stores/useGeoStore';
import {
  buildBackupPayload,
  estimateBrowserStorage,
  estimateJsonBytes,
  restoreBackupPayload,
} from '../../db/database';
import { decryptBackupAESGCM, encryptBackupAESGCM } from '../../lib/crypto';
import { formatBytes, formatRelativeTime } from '../../lib/intl';
import { BackupPayload, EncryptedBackupEnvelope } from '../../types/geospace';

export function StorageBackupsPage() {
  const spaces = useGeoStore((s) => s.spaces);
  const apps = useGeoStore((s) => s.apps);
  const appSlots = useGeoStore((s) => s.appSlots);
  const notes = useGeoStore((s) => s.notes);
  const activities = useGeoStore((s) => s.activities);
  const vpnProfiles = useGeoStore((s) => s.vpnProfiles);
  const backupMetadata = useGeoStore((s) => s.backupMetadata);
  const recordBackupMetadata = useGeoStore((s) => s.recordBackupMetadata);
  const clearActivityLogs = useGeoStore((s) => s.clearActivityLogs);
  const reloadFromDb = useGeoStore((s) => s.reloadFromDb);
  const logActivity = useGeoStore((s) => s.logActivity);
  const pushToast = useGeoStore((s) => s.pushToast);

  const [quotaInfo, setQuotaInfo] = useState({ usage: 0, quota: 0, supported: false });
  const [encryptExport, setEncryptExport] = useState(true);
  const [includeVpnRaw, setIncludeVpnRaw] = useState(false);
  const [exportPassword, setExportPassword] = useState('');
  const [exportPasswordConfirm, setExportPasswordConfirm] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState(false);

  // Restore wizard state
  const fileRef = useRef<HTMLInputElement>(null);
  const [restoreRawJson, setRestoreRawJson] = useState<string | null>(null);
  const [restoreFileName, setRestoreFileName] = useState('');
  const [restoreEncrypted, setRestoreEncrypted] = useState<EncryptedBackupEnvelope | null>(null);
  const [restorePreview, setRestorePreview] = useState<BackupPayload | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreSuccess, setRestoreSuccess] = useState<string | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);

  useEffect(() => {
    let active = true;
    estimateBrowserStorage().then((est) => {
      if (active) setQuotaInfo({ usage: est.usageBytes, quota: est.quotaBytes, supported: est.supported });
    });
    return () => {
      active = false;
    };
  }, [spaces.length, apps.length, notes.length, activities.length, backupMetadata.length]);

  const notesBytes = estimateJsonBytes(notes);
  const logsBytes = estimateJsonBytes(activities);
  const spacesBytes = estimateJsonBytes({ spaces, apps, appSlots });
  const vpnBytes = estimateJsonBytes(vpnProfiles);
  const totalEstimated = notesBytes + logsBytes + spacesBytes + vpnBytes;

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setExportError(null);

    if (encryptExport) {
      if (exportPassword.length < 6) {
        setExportError('Encryption password must be at least 6 characters.');
        return;
      }
      if (exportPassword !== exportPasswordConfirm) {
        setExportError('Passwords do not match.');
        return;
      }
    }

    setExportBusy(true);
    try {
      const payload = await buildBackupPayload({
        includeVpnRaw,
        includePreferences: true,
      });

      const contentObj = encryptExport
        ? await encryptBackupAESGCM(payload, exportPassword)
        : payload;

      const serialized = JSON.stringify(contentObj, null, 2);
      const sizeBytes = new Blob([serialized]).size;
      const dateSlug = new Date().toISOString().slice(0, 10);
      const fileName = encryptExport
        ? `geospace-backup-encrypted-${dateSlug}.json`
        : `geospace-backup-${dateSlug}.json`;

      const blob = new Blob([serialized], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);

      await recordBackupMetadata({
        fileName,
        encrypted: encryptExport,
        sizeBytes,
        spaceCount: payload.data.spaces.length,
        appCount: payload.data.apps.length,
        includeVpnRaw,
      });

      setExportPassword('');
      setExportPasswordConfirm('');
      pushToast({
        title: encryptExport ? 'Encrypted backup downloaded' : 'JSON backup downloaded',
        description: `${fileName} (${formatBytes(sizeBytes)})`,
        variant: 'success',
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExportBusy(false);
    }
  };

  const resetRestoreState = () => {
    setRestoreRawJson(null);
    setRestoreFileName('');
    setRestoreEncrypted(null);
    setRestorePreview(null);
    setRestorePassword('');
    setRestoreError(null);
    setRestoreSuccess(null);
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    resetRestoreState();
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setRestoreFileName(file.name);
    try {
      const text = await file.text();
      setRestoreRawJson(text);
      const parsed = JSON.parse(text);

      if (parsed && parsed.format === 'geo-space-encrypted-backup' && parsed.cipher === 'AES-256-GCM') {
        setRestoreEncrypted(parsed as EncryptedBackupEnvelope);
      } else if (parsed && parsed.app === 'GEO SPACE' && parsed.schemaVersion === 1 && parsed.data) {
        setRestorePreview(parsed as BackupPayload);
      } else {
        setRestoreError('Unsupported file format or schema version.');
      }
    } catch {
      setRestoreError('Could not parse JSON. File may be corrupted.');
    }
  };

  const handleDecryptPreview = async () => {
    if (!restoreEncrypted) return;
    setRestoreError(null);
    setRestoreBusy(true);
    try {
      const decrypted = await decryptBackupAESGCM(restoreEncrypted, restorePassword);
      setRestorePreview(decrypted);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Decryption failed.');
    } finally {
      setRestoreBusy(false);
    }
  };

  const handleCommitRestore = async () => {
    if (!restorePreview) return;
    setRestoreError(null);
    setRestoreBusy(true);
    try {
      const summary = await restoreBackupPayload(restorePreview, restoreMode);
      await reloadFromDb();
      await logActivity({
        spaceId: null,
        type: 'backup_restored',
        title: `Restored backup (${restoreMode})`,
        detail: `${summary.spacesRestored} spaces · ${summary.appsRestored} apps · ${summary.notesRestored} notes`,
        severity: 'success',
      });
      setRestoreSuccess(
        `Restored ${summary.spacesRestored} space(s), ${summary.appsRestored} app(s), ${summary.slotsRestored} slot(s), and ${summary.notesRestored} note(s) using ${restoreMode} mode.`
      );
      setRestorePreview(null);
      setRestoreEncrypted(null);
      setRestorePassword('');
      pushToast({ title: 'Backup restored successfully', variant: 'success' });
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setRestoreBusy(false);
    }
  };

  const pctUsed =
    quotaInfo.supported && quotaInfo.quota > 0
      ? Math.min(100, (quotaInfo.usage / quotaInfo.quota) * 100)
      : 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
          Storage & Encrypted Backups
        </h2>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
          Inspect IndexedDB usage and export or restore AES-256-GCM encrypted workspace snapshots.
        </p>
      </div>

      {/* Storage Overview */}
      <section className="gs-surface rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="text-xs text-[var(--text-muted)]">Browser IndexedDB estimate</div>
            <div className="font-display text-2xl font-semibold text-[var(--text-primary)] tabular-nums mt-0.5">
              {quotaInfo.supported ? formatBytes(quotaInfo.usage) : formatBytes(totalEstimated)}
              {quotaInfo.supported && quotaInfo.quota > 0 && (
                <span className="text-xs font-normal text-[var(--text-muted)] ml-2">
                  of {formatBytes(quotaInfo.quota)} quota
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void clearActivityLogs()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
          >
            <Eraser className="w-3.5 h-3.5" />
            Clear activity logs
          </button>
        </div>

        {quotaInfo.supported && quotaInfo.quota > 0 && (
          <div className="h-2 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
            <div
              className="h-full bg-[var(--accent-blue)] transition-all"
              style={{ width: `${Math.max(1, pctUsed)}%` }}
            />
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          {[
            { label: 'Spaces, apps & slots', bytes: spacesBytes, count: `${spaces.length} spaces · ${apps.length} apps` },
            { label: 'Notes', bytes: notesBytes, count: `${notes.length} notes` },
            { label: 'Activity logs', bytes: logsBytes, count: `${activities.length} entries` },
            { label: 'VPN configs', bytes: vpnBytes, count: `${vpnProfiles.length} profiles` },
          ].map((item) => (
            <div key={item.label} className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)]">
              <div className="text-[11px] text-[var(--text-muted)]">{item.label}</div>
              <div className="text-sm font-semibold font-mono tabular-nums text-[var(--text-primary)] mt-1">
                {formatBytes(item.bytes)}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 tabular-nums">
                {item.count}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-start gap-2.5 text-[11px] text-[var(--text-muted)] pt-1">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>
            Clearing storage inside GEO SPACE only removes local workspace data. Third-party website cookies and browser caches are managed by your browser outside GEO SPACE.
          </span>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* Export */}
        <form onSubmit={handleExport} className="gs-surface rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-[var(--accent-blue)]" />
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Export backup
            </h3>
          </div>

          <label className="flex items-center gap-2.5 text-xs text-[var(--text-primary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={encryptExport}
              onChange={(e) => setEncryptExport(e.target.checked)}
              className="accent-[var(--accent-blue)]"
            />
            Encrypt with AES-256-GCM (PBKDF2-SHA256, recommended)
          </label>

          <label className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeVpnRaw}
              onChange={(e) => setIncludeVpnRaw(e.target.checked)}
              className="accent-[var(--accent-blue)]"
            />
            Include raw WireGuard / OpenVPN configs (sensitive)
          </label>

          {encryptExport && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                  Backup password (min 6 chars)
                </label>
                <input
                  type="password"
                  value={exportPassword}
                  onChange={(e) => setExportPassword(e.target.value)}
                  placeholder="Strong passphrase"
                  className="w-full gs-input rounded-lg px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                  Confirm password
                </label>
                <input
                  type="password"
                  value={exportPasswordConfirm}
                  onChange={(e) => setExportPasswordConfirm(e.target.value)}
                  placeholder="Re-enter passphrase"
                  className="w-full gs-input rounded-lg px-3 py-2 text-xs"
                />
              </div>
            </div>
          )}

          {exportError && <p className="text-xs text-[var(--accent-rose)]">{exportError}</p>}

          <button
            type="submit"
            disabled={exportBusy}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {exportBusy ? 'Generating...' : encryptExport ? 'Download Encrypted Backup' : 'Download Plain JSON'}
          </button>
        </form>

        {/* Restore Wizard */}
        <div className="gs-surface rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <Upload className="w-4 h-4 text-[var(--accent-emerald)]" />
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Restore backup
            </h3>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleSelectRestoreFile(e)}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="w-full py-6 px-4 rounded-xl border border-dashed border-[var(--border-strong)] hover:border-[var(--accent-blue)] bg-[var(--bg-main)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          >
            {restoreFileName ? `Selected: ${restoreFileName}` : 'Choose a GEO SPACE backup (.json) file'}
          </button>

          {restoreEncrypted && !restorePreview && (
            <div className="space-y-3 p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)]">
              <div className="text-xs text-[var(--text-primary)] font-medium">
                Encrypted backup detected (AES-256-GCM)
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {restoreEncrypted.summary.spaceCount} spaces · {restoreEncrypted.summary.appCount} apps
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={restorePassword}
                  onChange={(e) => setRestorePassword(e.target.value)}
                  placeholder="Enter decryption password"
                  className="flex-1 gs-input rounded-lg px-3 py-2 text-xs min-w-0"
                />
                <button
                  type="button"
                  disabled={restoreBusy || !restorePassword}
                  onClick={() => void handleDecryptPreview()}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white disabled:opacity-50 shrink-0"
                >
                  {restoreBusy ? 'Unlocking...' : 'Decrypt'}
                </button>
              </div>
            </div>
          )}

          {restorePreview && (
            <div className="space-y-3 p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] text-xs">
              <div className="font-medium text-[var(--text-primary)]">Backup verified & ready</div>
              <div className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                {restorePreview.data.spaces.length} spaces · {restorePreview.data.apps.length} apps · {restorePreview.data.appSlots.length} slots · {restorePreview.data.notes.length} notes · {restorePreview.data.vpnProfiles.length} VPN profiles
              </div>
              <div className="flex items-center gap-4 pt-1">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="restoreMode"
                    checked={restoreMode === 'merge'}
                    onChange={() => setRestoreMode('merge')}
                    className="accent-[var(--accent-blue)]"
                  />
                  Merge with existing
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="restoreMode"
                    checked={restoreMode === 'replace'}
                    onChange={() => setRestoreMode('replace')}
                    className="accent-[var(--accent-rose)]"
                  />
                  Replace all data
                </label>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={restoreBusy}
                  onClick={() => void handleCommitRestore()}
                  className={`px-4 py-2 rounded-lg text-xs font-medium text-white disabled:opacity-50 ${
                    restoreMode === 'replace' ? 'bg-[var(--accent-rose)]' : 'bg-[var(--accent-emerald)]'
                  }`}
                >
                  {restoreBusy ? 'Restoring...' : restoreMode === 'replace' ? 'Confirm Replace & Restore' : 'Merge & Restore'}
                </button>
                <button
                  type="button"
                  onClick={resetRestoreState}
                  className="px-3 py-2 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {restoreError && (
            <p className="text-xs text-[var(--accent-rose)] font-medium">{restoreError}</p>
          )}

          {restoreSuccess && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-[var(--accent-emerald)]/12 border border-[var(--accent-emerald)]/30 text-xs text-[var(--text-primary)]">
              <CheckCircle2 className="w-4 h-4 text-[var(--accent-emerald)] shrink-0 mt-0.5" />
              <span>{restoreSuccess}</span>
            </div>
          )}

          {restoreRawJson && !restoreEncrypted && !restorePreview && !restoreError && (
            <p className="text-xs text-[var(--text-muted)]">Inspecting backup...</p>
          )}
        </div>
      </div>

      {/* Backup history */}
      {backupMetadata.length > 0 && (
        <section className="space-y-3">
          <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
            Recent exports
          </h3>
          <div className="gs-surface rounded-2xl overflow-hidden divide-y divide-[var(--border-subtle)]">
            {backupMetadata.map((b) => (
              <div key={b.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-[var(--text-primary)] truncate">{b.fileName}</div>
                  <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    {b.encrypted ? 'AES-256-GCM' : 'Plain JSON'} · {b.spaceCount} spaces · {b.appCount} apps · {formatBytes(b.sizeBytes)}
                  </div>
                </div>
                <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap tabular-nums">
                  {formatRelativeTime(b.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
