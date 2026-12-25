import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { Modal } from '../ui/Modal';

interface PinDialogProps {
  open: boolean;
  mode: 'verify' | 'set';
  title: string;
  description?: string;
  onClose: () => void;
  onSubmitPin: (pin: string) => Promise<{ ok: boolean; message: string }>;
  allowDismiss?: boolean;
}

export function PinDialog({
  open,
  mode,
  title,
  description,
  onClose,
  onSubmitPin,
  allowDismiss = true,
}: PinDialogProps) {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setPin('');
      setConfirmPin('');
      setError(null);
      setBusy(false);
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!/^\d{4,8}$/.test(pin)) {
      setError('Enter a numeric PIN between 4 and 8 digits.');
      return;
    }

    if (mode === 'set' && pin !== confirmPin) {
      setError('PIN entries do not match.');
      return;
    }

    setBusy(true);
    try {
      const res = await onSubmitPin(pin);
      if (!res.ok) {
        setError(res.message);
        setPin('');
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process PIN.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={allowDismiss ? onClose : () => {}}
      title={title}
      description={description}
      maxWidthClass="max-w-sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-center gap-3 p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
          {mode === 'set' ? (
            <ShieldCheck className="w-4 h-4 text-[var(--accent-blue)] shrink-0" />
          ) : (
            <Lock className="w-4 h-4 text-[var(--accent-violet)] shrink-0" />
          )}
          <span className="leading-relaxed">
            Derived locally with PBKDF2-SHA256 and a unique random salt. Never stored as plaintext.
          </span>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
            {mode === 'set' ? 'New PIN (4–8 digits)' : 'Enter PIN'}
          </label>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            maxLength={8}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            placeholder="••••"
            className="w-full gs-input rounded-xl px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.4em] tabular-nums"
          />
        </div>

        {mode === 'set' && (
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Confirm PIN
            </label>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              className="w-full gs-input rounded-xl px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.4em] tabular-nums"
            />
          </div>
        )}

        {error && (
          <p className="text-xs text-[var(--accent-rose)] font-medium">{error}</p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          {allowDismiss && (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={busy || pin.length < 4}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            {busy ? 'Checking...' : mode === 'set' ? 'Save PIN' : 'Unlock'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
