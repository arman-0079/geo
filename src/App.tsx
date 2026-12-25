import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import { useGeoStore } from './stores/useGeoStore';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { ToastContainer } from './components/ui/ToastContainer';
import { AppShell } from './components/layout/AppShell';
import { CommandPalette } from './components/layout/CommandPalette';
import { OverviewPage } from './components/dashboard/OverviewPage';
import { SpacesPage } from './components/spaces/SpacesPage';
import { SpaceDetailPage } from './components/spaces/SpaceDetailPage';
import { SpaceCreationWizard } from './components/spaces/SpaceCreationWizard';
import { AppLibraryPage } from './components/apps/AppLibraryPage';
import { BuiltInBrowserPage } from './components/apps/BuiltInBrowserPage';
import { ImmersiveAppWindow } from './components/apps/ImmersiveAppWindow';
import { RegionGeoPage } from './components/region/RegionGeoPage';
import { NetworkVpnPage } from './components/network/NetworkVpnPage';
import { SecurityCenterPage } from './components/security/SecurityCenterPage';
import { StorageBackupsPage } from './components/storage/StorageBackupsPage';
import { SettingsPage } from './components/settings/SettingsPage';

function GlobalLockGate() {
  const verifyAndUnlockGlobal = useGeoStore((s) => s.verifyAndUnlockGlobal);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await verifyAndUnlockGlobal(pin);
      if (!res.ok) {
        setError(res.message);
        setPin('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen gs-canvas-bg flex items-center justify-center p-6">
      <div className="max-w-sm w-full gs-surface rounded-2xl p-8 text-center space-y-5">
        <div className="mx-auto w-12 h-12 rounded-2xl bg-[var(--accent-blue)]/14 text-[var(--accent-blue)] flex items-center justify-center">
          <Lock className="w-5 h-5" />
        </div>
        <div>
          <h1 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            GEO SPACE is locked
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
            Enter your application PIN to access your local workspaces.
          </p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="password"
            inputMode="numeric"
            maxLength={8}
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            placeholder="••••"
            className="w-full gs-input rounded-xl px-4 py-2.5 text-center font-mono text-lg tracking-[0.4em] tabular-nums"
          />
          {error && <p className="text-xs text-[var(--accent-rose)] font-medium">{error}</p>}
          <button
            type="submit"
            disabled={busy || pin.length < 4}
            className="w-full py-2.5 rounded-xl text-sm font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Verifying...' : 'Unlock GEO SPACE'}
          </button>
        </form>
      </div>
    </div>
  );
}

function GeoSpaceApp() {
  const hydrated = useGeoStore((s) => s.hydrated);
  const loading = useGeoStore((s) => s.loading);
  const error = useGeoStore((s) => s.error);
  const hydrate = useGeoStore((s) => s.hydrate);
  const route = useGeoStore((s) => s.route);
  const globalUnlocked = useGeoStore((s) => s.globalUnlocked);
  const autoLockMinutes = useGeoStore((s) => s.preferences.autoLockMinutes);
  const lockAllSpaces = useGeoStore((s) => s.lockAllSpaces);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // Idle auto-lock timer when enabled
  useEffect(() => {
    if (!hydrated || !autoLockMinutes || autoLockMinutes <= 0) return;
    let timer: ReturnType<typeof setTimeout>;
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        lockAllSpaces();
      }, autoLockMinutes * 60 * 1000);
    };
    const events = ['mousemove', 'keydown', 'pointerdown', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();
    return () => {
      clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [hydrated, autoLockMinutes, lockAllSpaces]);

  if (loading || !hydrated) {
    return (
      <div className="min-h-screen gs-canvas-bg flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-9 h-9 mx-auto rounded-xl bg-[#438BFF]/15 border border-[#438BFF]/35 flex items-center justify-center">
            <div className="w-4 h-4 rounded-full border-2 border-[#438BFF] border-t-transparent animate-spin" />
          </div>
          <p className="text-xs text-[var(--text-secondary)]">Loading GEO SPACE from IndexedDB...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen gs-canvas-bg flex items-center justify-center p-6">
        <div className="max-w-md w-full gs-surface rounded-2xl p-6 text-center space-y-3">
          <h1 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Storage unavailable
          </h1>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{error}</p>
        </div>
      </div>
    );
  }

  if (!globalUnlocked) {
    return (
      <>
        <GlobalLockGate />
        <ToastContainer />
      </>
    );
  }

  const renderPage = () => {
    switch (route) {
      case 'overview':
        return <OverviewPage />;
      case 'browser':
        return <BuiltInBrowserPage />;
      case 'spaces':
        return <SpacesPage />;
      case 'space-detail':
        return <SpaceDetailPage />;
      case 'apps':
        return <AppLibraryPage />;
      case 'region':
        return <RegionGeoPage />;
      case 'network':
        return <NetworkVpnPage />;
      case 'security':
        return <SecurityCenterPage />;
      case 'storage':
        return <StorageBackupsPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <OverviewPage />;
    }
  };

  return (
    <>
      <AppShell>{renderPage()}</AppShell>
      <CommandPalette />
      <SpaceCreationWizard />
      <ImmersiveAppWindow />
      <ToastContainer />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <GeoSpaceApp />
    </ErrorBoundary>
  );
}
