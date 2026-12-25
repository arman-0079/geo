import { useState } from 'react';
import { Info, Lock, Shield, ShieldCheck, Unlock } from 'lucide-react';
import { useGeoStore } from '../../stores/useGeoStore';
import { PinDialog } from './PinDialog';
import { formatRelativeTime } from '../../lib/intl';
import { ACCENT_META, getSpaceIcon } from '../../lib/visuals';

export function SecurityCenterPage() {
  const preferences = useGeoStore((s) => s.preferences);
  const spaces = useGeoStore((s) => s.spaces);
  const activities = useGeoStore((s) => s.activities);
  const updatePreferences = useGeoStore((s) => s.updatePreferences);
  const setGlobalPin = useGeoStore((s) => s.setGlobalPin);
  const removeGlobalPin = useGeoStore((s) => s.removeGlobalPin);
  const setSpacePin = useGeoStore((s) => s.setSpacePin);
  const removeSpacePin = useGeoStore((s) => s.removeSpacePin);
  const lockAllSpaces = useGeoStore((s) => s.lockAllSpaces);
  const lockGlobalApp = useGeoStore((s) => s.lockGlobalApp);
  const navigate = useGeoStore((s) => s.navigate);

  const [globalPinDialogOpen, setGlobalPinDialogOpen] = useState(false);
  const [spacePinTarget, setSpacePinTarget] = useState<{ id: string; name: string } | null>(null);

  const securityLogs = activities.filter((a) => a.severity === 'security' || a.type.includes('lock') || a.type.includes('vpn'));
  const hasGlobalPin = Boolean(preferences.globalPin?.enabled);
  const lockedSpacesCount = spaces.filter((s) => s.lock?.enabled).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            Security Center
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            PBKDF2-SHA256 PIN locking, inactivity auto-lock, and security event history.
          </p>
        </div>
        <button
          type="button"
          onClick={() => lockAllSpaces()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] self-start"
        >
          <Lock className="w-3.5 h-3.5" />
          Lock All Protected Spaces
        </button>
      </div>

      {/* Honest client-side disclaimer */}
      <div className="flex items-start gap-3 p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
        <Info className="w-4 h-4 text-[var(--accent-amber)] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-[var(--text-primary)]">Client-side security boundary:</strong>{' '}
          PIN locks and salted PBKDF2 hashes create an in-app access barrier against casual viewing, but they cannot provide OS-level encryption. Anyone with unrestricted access to this browser&apos;s developer tools or local IndexedDB files can inspect or clear stored data.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Global App Lock */}
        <section className="gs-surface rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--accent-violet)]/14 text-[var(--accent-violet)] flex items-center justify-center shrink-0">
                {hasGlobalPin ? <ShieldCheck className="w-5 h-5" /> : <Shield className="w-5 h-5" />}
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Application PIN Lock
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  {hasGlobalPin ? 'Enabled · PBKDF2-SHA256 (150,000 iterations)' : 'Not configured'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setGlobalPinDialogOpen(true)}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90"
            >
              {hasGlobalPin ? 'Change App PIN' : 'Enable App PIN'}
            </button>
            {hasGlobalPin && (
              <>
                <button
                  type="button"
                  onClick={() => lockGlobalApp()}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                >
                  Lock Now
                </button>
                <button
                  type="button"
                  onClick={() => void removeGlobalPin()}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium text-[var(--accent-rose)] bg-[var(--accent-rose)]/10 border border-[var(--accent-rose)]/25"
                >
                  Remove PIN
                </button>
              </>
            )}
          </div>

          <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[var(--text-primary)]">Auto-lock on inactivity</div>
              <div className="text-[11px] text-[var(--text-muted)]">Locks protected Spaces after idle period</div>
            </div>
            <select
              value={preferences.autoLockMinutes}
              onChange={(e) => void updatePreferences({ autoLockMinutes: Number(e.target.value) })}
              className="gs-input rounded-lg px-2.5 py-1.5 text-xs"
            >
              <option value={0}>Disabled</option>
              <option value={5}>5 minutes</option>
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={60}>1 hour</option>
            </select>
          </div>
        </section>

        {/* Encrypted Backups shortcut */}
        <section className="gs-surface rounded-2xl p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-2">
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Cryptographic Protections
            </h3>
            <ul className="text-xs text-[var(--text-secondary)] space-y-1.5 leading-relaxed">
              <li>• Per-Space PINs use unique 128-bit random salts and SHA-256 PBKDF2 derivation.</li>
              <li>• Constant-time byte comparison with 60s lockout after 5 failed attempts.</li>
              <li>• Backup encryption uses AES-256-GCM with 200,000 PBKDF2 iterations and random IVs.</li>
              <li>• Private VPN keys are masked in UI views and never transmitted off-device.</li>
            </ul>
          </div>
          <button
            type="button"
            onClick={() => navigate('storage')}
            className="self-start px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
          >
            Open Encrypted Backups
          </button>
        </section>
      </div>

      {/* Per-Space PIN list */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
            Per-Space PIN protection ({lockedSpacesCount} of {spaces.length})
          </h3>
        </div>
        <div className="gs-surface rounded-2xl overflow-hidden">
          {spaces.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-[var(--text-secondary)]">
              Create a Space to configure individual PIN protection.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {spaces.map((sp) => {
                const Icon = getSpaceIcon(sp.icon);
                const enabled = Boolean(sp.lock?.enabled);
                return (
                  <li key={sp.id} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-8 h-8 rounded-lg ${ACCENT_META[sp.accentColor].bgSoft} ${ACCENT_META[sp.accentColor].text} flex items-center justify-center shrink-0`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {sp.name}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {enabled ? 'PIN protected' : 'Unlocked'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSpacePinTarget({ id: sp.id, name: sp.name })}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                      >
                        <Lock className="w-3 h-3" />
                        {enabled ? 'Change' : 'Set PIN'}
                      </button>
                      {enabled && (
                        <button
                          type="button"
                          onClick={() => void removeSpacePin(sp.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-[var(--accent-rose)] hover:bg-[var(--bg-hover)]"
                        >
                          <Unlock className="w-3 h-3" />
                          Remove
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Security Event Log */}
      <section className="space-y-3">
        <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
          Security activity log ({securityLogs.length})
        </h3>
        <div className="gs-surface rounded-2xl overflow-hidden">
          {securityLogs.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-[var(--text-secondary)]">
              No security events recorded yet.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)] max-h-72 overflow-y-auto">
              {securityLogs.slice(0, 20).map((log) => (
                <li key={log.id} className="px-4 py-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-[var(--text-primary)]">{log.title}</p>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{log.detail}</p>
                  </div>
                  <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap tabular-nums">
                    {formatRelativeTime(log.timestamp)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <PinDialog
        open={globalPinDialogOpen}
        mode="set"
        title={hasGlobalPin ? 'Change Application PIN' : 'Set Application PIN'}
        onClose={() => setGlobalPinDialogOpen(false)}
        onSubmitPin={async (pin) => {
          await setGlobalPin(pin);
          return { ok: true, message: 'PIN saved' };
        }}
      />

      <PinDialog
        open={Boolean(spacePinTarget)}
        mode="set"
        title={`Set PIN for "${spacePinTarget?.name ?? ''}"`}
        onClose={() => setSpacePinTarget(null)}
        onSubmitPin={async (pin) => {
          if (spacePinTarget) await setSpacePin(spacePinTarget.id, pin);
          return { ok: true, message: 'PIN saved' };
        }}
      />
    </div>
  );
}
