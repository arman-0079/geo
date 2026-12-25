import { useState } from 'react';
import {
  ExternalLink,
  Info,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useGeoStore } from '../../stores/useGeoStore';
import { AppItem } from '../../types/geospace';
import { formatRelativeTime } from '../../lib/intl';
import { validateHttpsUrl } from '../../lib/validation';

interface DualCloneDialogProps {
  open: boolean;
  app: AppItem | null;
  onClose: () => void;
}

export function DualCloneDialog({ open, app, onClose }: DualCloneDialogProps) {
  const allSlots = useGeoStore((s) => s.appSlots);
  const createAppSlot = useGeoStore((s) => s.createAppSlot);
  const updateAppSlot = useGeoStore((s) => s.updateAppSlot);
  const resetAppSlotMetadata = useGeoStore((s) => s.resetAppSlotMetadata);
  const deleteAppSlot = useGeoStore((s) => s.deleteAppSlot);
  const openAppWindow = useGeoStore((s) => s.openAppWindow);
  const pushToast = useGeoStore((s) => s.pushToast);

  const [urlErrors, setUrlErrors] = useState<Record<string, string>>({});

  if (!app) return null;

  const slots = allSlots
    .filter((sl) => sl.appId === app.id)
    .sort((a, b) => a.slotNumber - b.slotNumber);

  const existingNumbers = new Set(slots.map((s) => s.slotNumber));

  const handleSaveOverride = async (slotId: string, rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      await updateAppSlot(slotId, { customUrlOverride: undefined });
      setUrlErrors((prev) => ({ ...prev, [slotId]: '' }));
      return;
    }
    const check = validateHttpsUrl(trimmed);
    if (!check.valid) {
      setUrlErrors((prev) => ({ ...prev, [slotId]: check.error || 'Invalid HTTPS URL.' }));
      return;
    }
    setUrlErrors((prev) => ({ ...prev, [slotId]: '' }));
    await updateAppSlot(slotId, { customUrlOverride: check.normalizedUrl });
    pushToast({ title: 'Slot launch URL updated', variant: 'success' });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Dual App Slots · ${app.name}`}
      description="Configure up to three independent metadata slots (Primary, Dual #2, Dual #3)."
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Honest browser limitation disclosure */}
        <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
          <Info className="w-4 h-4 text-[var(--accent-cyan)] shrink-0 mt-0.5" />
          <div className="space-y-1 leading-relaxed">
            <p className="font-medium text-[var(--text-primary)]">
              About browser session isolation
            </p>
            <p>
              Each slot stores its own label, notes, launch URL, and metadata in GEO SPACE. However, web browsers share cookies and login sessions per domain within the same browser profile—JavaScript cannot create separate cookie jars. For simultaneous logins to different accounts, open the site in a separate browser profile or private window.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {([2, 3] as const).map((num) => {
            const exists = existingNumbers.has(num);
            return (
              <button
                key={num}
                type="button"
                disabled={exists}
                onClick={() => void createAppSlot(app.id, num, `Dual #${num}`)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)] disabled:opacity-45 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                {exists ? `Dual #${num} created` : `Add Dual #${num}`}
              </button>
            );
          })}
        </div>

        <div className="space-y-3">
          {slots.map((slot) => (
            <div
              key={slot.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
                    #{slot.slotNumber}
                  </span>
                  <input
                    type="text"
                    defaultValue={slot.label}
                    onBlur={(e) => {
                      const val = e.target.value.trim();
                      if (val && val !== slot.label) {
                        void updateAppSlot(slot.id, { label: val });
                      }
                    }}
                    className="gs-input rounded-lg px-2.5 py-1 text-xs font-semibold w-40"
                    aria-label="Slot label"
                  />
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                    {slot.lastOpenedAt ? `Opened ${formatRelativeTime(slot.lastOpenedAt)}` : 'Never opened'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void updateAppSlot(slot.id, { enabled: !slot.enabled })}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                      slot.enabled
                        ? 'border-[var(--accent-emerald)]/30 bg-[var(--accent-emerald)]/12 text-[var(--accent-emerald)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-muted)]'
                    }`}
                  >
                    {slot.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void openAppWindow(app.spaceId, app.id, slot.id);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--accent-blue)] text-white hover:opacity-90"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Open
                  </button>
                  <button
                    type="button"
                    title="Reset slot metadata"
                    onClick={() => void resetAppSlotMetadata(slot.id)}
                    className="p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  {slot.slotNumber !== 1 && (
                    <button
                      type="button"
                      title="Delete clone slot"
                      onClick={() => void deleteAppSlot(slot.id)}
                      className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--accent-rose)] hover:bg-[var(--bg-hover)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                    Custom launch URL override (optional HTTPS)
                  </label>
                  <input
                    type="url"
                    defaultValue={slot.customUrlOverride ?? ''}
                    placeholder={app.url}
                    onBlur={(e) => void handleSaveOverride(slot.id, e.target.value)}
                    className="w-full gs-input rounded-lg px-2.5 py-1.5 text-xs font-mono"
                  />
                  {urlErrors[slot.id] && (
                    <p className="text-[11px] text-[var(--accent-rose)] mt-1">{urlErrors[slot.id]}</p>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                    Slot notes
                  </label>
                  <input
                    type="text"
                    defaultValue={slot.notes}
                    placeholder="e.g. Work inbox account reminder"
                    onBlur={(e) => void updateAppSlot(slot.id, { notes: e.target.value })}
                    className="w-full gs-input rounded-lg px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
