import { useState } from 'react';
import { Download, Monitor, Moon, Sun, Trash2 } from 'lucide-react';
import { useGeoStore } from '../../stores/useGeoStore';
import { COUNTRIES } from '../../data/countries';
import { SPACE_ICONS } from '../../lib/visuals';
import { SpaceIconName, ThemeMode } from '../../types/geospace';
import { Modal } from '../ui/Modal';

export function SettingsPage() {
  const preferences = useGeoStore((s) => s.preferences);
  const spaces = useGeoStore((s) => s.spaces);
  const apps = useGeoStore((s) => s.apps);
  const updatePreferences = useGeoStore((s) => s.updatePreferences);
  const setTheme = useGeoStore((s) => s.setTheme);
  const wipeAllData = useGeoStore((s) => s.wipeAllData);
  const navigate = useGeoStore((s) => s.navigate);
  const pushToast = useGeoStore((s) => s.pushToast);

  const [wipeConfirmOpen, setWipeConfirmOpen] = useState(false);

  const compat = {
    indexedDB: typeof indexedDB !== 'undefined',
    webCrypto: typeof crypto !== 'undefined' && Boolean(crypto.subtle),
    storageEstimate: typeof navigator !== 'undefined' && Boolean(navigator.storage?.estimate),
    fullscreen: typeof document !== 'undefined' && Boolean(document.fullscreenEnabled),
    clipboard: typeof navigator !== 'undefined' && Boolean(navigator.clipboard),
  };

  const handleDownloadDiagnosticReport = () => {
    const report = {
      app: 'GEO SPACE',
      version: '1.0.0',
      generatedAt: new Date().toISOString(),
      browserCompatibility: compat,
      counts: { spaces: spaces.length, apps: apps.length },
      theme: preferences.theme,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'geospace-diagnostic-report.json';
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ title: 'Diagnostic report downloaded', variant: 'info' });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
          Settings
        </h2>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
          Personalize appearance, Space defaults, and inspect browser compatibility.
        </p>
      </div>

      {/* Appearance */}
      <section className="gs-surface rounded-2xl p-5 space-y-5">
        <div>
          <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
            Appearance
          </h3>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            Dedicated light and dark palettes—no color inversion hacks.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 max-w-md">
          {(
            [
              { id: 'dark', label: 'Dark', Icon: Moon },
              { id: 'light', label: 'Light', Icon: Sun },
              { id: 'system', label: 'System', Icon: Monitor },
            ] as Array<{ id: ThemeMode; label: string; Icon: React.ComponentType<{ className?: string }> }>
          ).map(({ id, label, Icon }) => {
            const active = preferences.theme === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => void setTheme(id)}
                className={`flex flex-col items-center gap-2 py-3 px-4 rounded-xl border text-xs font-medium transition-colors ${
                  active
                    ? 'border-[var(--accent-blue)] bg-[var(--bg-active)] text-[var(--accent-blue)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-main)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-6 pt-1">
          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={preferences.reduceMotion}
              onChange={(e) => void updatePreferences({ reduceMotion: e.target.checked })}
              className="accent-[var(--accent-blue)]"
            />
            Reduce animations
          </label>
          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={preferences.compactMode}
              onChange={(e) => void updatePreferences({ compactMode: e.target.checked })}
              className="accent-[var(--accent-blue)]"
            />
            Compact spacing
          </label>
        </div>
      </section>

      {/* Profile & Space Defaults */}
      <section className="gs-surface rounded-2xl p-5 space-y-4">
        <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
          Profile & defaults
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">Display name</label>
            <input
              type="text"
              defaultValue={preferences.profileName}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v) void updatePreferences({ profileName: v });
              }}
              className="w-full gs-input rounded-xl px-3.5 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">Default country</label>
            <select
              value={preferences.defaultCountryIso}
              onChange={(e) => void updatePreferences({ defaultCountryIso: e.target.value })}
              className="w-full gs-input rounded-xl px-3.5 py-2 text-sm"
            >
              {COUNTRIES.map((c) => (
                <option key={c.isoCode} value={c.isoCode}>
                  {c.flag} {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">Default Space icon</label>
            <select
              value={preferences.defaultIcon}
              onChange={(e) => void updatePreferences({ defaultIcon: e.target.value as SpaceIconName })}
              className="w-full gs-input rounded-xl px-3.5 py-2 text-sm"
            >
              {(Object.keys(SPACE_ICONS) as SpaceIconName[]).map((key) => (
                <option key={key} value={key}>
                  {SPACE_ICONS[key].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[var(--text-secondary)] mb-1.5">Default app behavior</label>
            <select
              value={preferences.defaultOpenBehavior}
              onChange={(e) =>
                void updatePreferences({ defaultOpenBehavior: e.target.value as 'window' | 'new_tab' })
              }
              className="w-full gs-input rounded-xl px-3.5 py-2 text-sm"
            >
              <option value="window">Open immersive GEO SPACE window</option>
              <option value="new_tab">Open in new tab directly</option>
            </select>
          </div>
        </div>
      </section>

      {/* Browser Compatibility & Data */}
      <section className="gs-surface rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
            Browser compatibility
          </h3>
          <button
            type="button"
            onClick={handleDownloadDiagnosticReport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
          >
            <Download className="w-3.5 h-3.5" />
            Export diagnostic report
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
          {[
            { label: 'IndexedDB', ok: compat.indexedDB },
            { label: 'Web Crypto API', ok: compat.webCrypto },
            { label: 'Storage Estimate', ok: compat.storageEstimate },
            { label: 'Fullscreen API', ok: compat.fullscreen },
            { label: 'Clipboard API', ok: compat.clipboard },
          ].map((item) => (
            <div key={item.label} className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <span className="text-[var(--text-secondary)]">{item.label}</span>
              <span className={item.ok ? 'text-[var(--accent-emerald)] font-medium' : 'text-[var(--accent-amber)] font-medium'}>
                {item.ok ? 'Supported' : 'Limited'}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Danger zone */}
      <section className="gs-surface rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-[var(--accent-rose)]/25">
        <div>
          <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
            Clear all local application data
          </h3>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Permanently deletes all Spaces, apps, slots, notes, logs, and VPN configs stored in IndexedDB.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate('storage')}
            className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)]"
          >
            Back up first
          </button>
          <button
            type="button"
            onClick={() => setWipeConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--accent-rose)] text-white hover:opacity-90"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear all data
          </button>
        </div>
      </section>

      <Modal
        open={wipeConfirmOpen}
        onClose={() => setWipeConfirmOpen(false)}
        title="Clear all GEO SPACE data?"
        description="This action cannot be undone unless you have downloaded a backup file."
        maxWidthClass="max-w-sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setWipeConfirmOpen(false)}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                await wipeAllData();
                setWipeConfirmOpen(false);
              }}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--accent-rose)] text-white"
            >
              Yes, clear everything
            </button>
          </>
        }
      >
        <p className="text-xs text-[var(--text-secondary)]">
          {spaces.length} Space(s) and {apps.length} app configuration(s) will be removed from this browser.
        </p>
      </Modal>
    </div>
  );
}
