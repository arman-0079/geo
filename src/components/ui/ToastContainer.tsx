import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useGeoStore } from '../../stores/useGeoStore';

export function ToastContainer() {
  const toasts = useGeoStore((s) => s.toasts);
  const dismissToast = useGeoStore((s) => s.dismissToast);

  return (
    <div
      className="fixed bottom-20 md:bottom-5 right-4 left-4 sm:left-auto sm:w-88 z-[70] flex flex-col gap-2 pointer-events-none"
      aria-live="polite"
    >
      <AnimatePresence>
        {toasts.map((toast) => {
          const Icon =
            toast.variant === 'success'
              ? CheckCircle2
              : toast.variant === 'warning'
              ? AlertTriangle
              : toast.variant === 'error'
              ? XCircle
              : Info;
          const color =
            toast.variant === 'success'
              ? 'text-[var(--accent-emerald)]'
              : toast.variant === 'warning'
              ? 'text-[var(--accent-amber)]'
              : toast.variant === 'error'
              ? 'text-[var(--accent-rose)]'
              : 'text-[var(--accent-blue)]';

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.16 }}
              className="pointer-events-auto gs-surface rounded-xl px-4 py-3 flex items-start gap-3 shadow-lg"
              style={{ boxShadow: 'var(--shadow-elevated)' }}
            >
              <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${color}`} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[var(--text-primary)] leading-snug">
                  {toast.title}
                </p>
                {toast.description && (
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 rounded shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
