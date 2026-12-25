import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AppWindow,
  Bell,
  ChevronLeft,
  ChevronRight,
  Compass,
  Globe,
  HardDrive,
  LayoutDashboard,
  Layers,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  Shield,
  Sun,
  Wifi,
  X,
} from 'lucide-react';
import { useGeoStore } from '../../stores/useGeoStore';
import { PageRoute } from '../../types/geospace';
import { estimateBrowserStorage } from '../../db/database';
import { formatBytes } from '../../lib/intl';

interface NavItem {
  id: PageRoute;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
  { id: 'browser', label: 'Browser', Icon: Compass },
  { id: 'spaces', label: 'My Spaces', Icon: Layers },
  { id: 'apps', label: 'App Library', Icon: AppWindow },
  { id: 'region', label: 'Region & Geo', Icon: Globe },
  { id: 'network', label: 'VPN & Network', Icon: Wifi },
  { id: 'security', label: 'Security', Icon: Shield },
  { id: 'storage', label: 'Storage & Backups', Icon: HardDrive },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

const MOBILE_BOTTOM_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
  { id: 'browser', label: 'Browser', Icon: Compass },
  { id: 'spaces', label: 'Spaces', Icon: Layers },
  { id: 'apps', label: 'Apps', Icon: AppWindow },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

const PAGE_TITLES: Record<PageRoute, string> = {
  overview: 'Overview',
  browser: 'Browser',
  spaces: 'My Spaces',
  'space-detail': 'Space Workspace',
  apps: 'App Library',
  region: 'Region & Geo',
  network: 'VPN & Network',
  security: 'Security',
  storage: 'Storage & Backups',
  settings: 'Settings',
};

function GeoLogo({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="w-8 h-8 rounded-lg bg-[#438BFF]/15 border border-[#438BFF]/35 flex items-center justify-center shrink-0">
        <svg viewBox="0 0 24 24" className="w-4.5 h-4.5 text-[var(--accent-blue)]" fill="none" stroke="currentColor" strokeWidth="1.9">
          <circle cx="12" cy="12" r="9" />
          <ellipse cx="12" cy="12" rx="4" ry="9" />
          <line x1="3.5" y1="9" x2="20.5" y2="9" />
          <line x1="3.5" y1="15" x2="20.5" y2="15" />
        </svg>
      </div>
      {!collapsed && (
        <span className="font-display font-semibold tracking-tight text-[15px] text-[var(--text-primary)] whitespace-nowrap shrink-0">
          GEO SPACE
        </span>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const route = useGeoStore((s) => s.route);
  const navigate = useGeoStore((s) => s.navigate);
  const preferences = useGeoStore((s) => s.preferences);
  const updatePreferences = useGeoStore((s) => s.updatePreferences);
  const setTheme = useGeoStore((s) => s.setTheme);
  const setCommandPaletteOpen = useGeoStore((s) => s.setCommandPaletteOpen);
  const openCreateWizard = useGeoStore((s) => s.openCreateWizard);
  const mobileDrawerOpen = useGeoStore((s) => s.mobileDrawerOpen);
  const setMobileDrawerOpen = useGeoStore((s) => s.setMobileDrawerOpen);
  const activities = useGeoStore((s) => s.activities);
  const spaces = useGeoStore((s) => s.spaces);
  const activeSpaceId = useGeoStore((s) => s.activeSpaceId);

  const [storageUsage, setStorageUsage] = useState<string>('Checking...');
  const [activityPopoverOpen, setActivityPopoverOpen] = useState(false);

  const collapsed = preferences.sidebarCollapsed;
  const activeSpace = route === 'space-detail' ? spaces.find((sp) => sp.id === activeSpaceId) : undefined;
  const pageTitle = activeSpace ? activeSpace.name : PAGE_TITLES[route];

  useEffect(() => {
    let active = true;
    estimateBrowserStorage().then((est) => {
      if (!active) return;
      if (!est.supported) {
        setStorageUsage('Local IDB');
      } else {
        setStorageUsage(formatBytes(est.usageBytes));
      }
    });
    return () => {
      active = false;
    };
  }, [spaces.length, activities.length]);

  const isDark =
    preferences.theme === 'dark' ||
    (preferences.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const handleToggleTheme = () => {
    void setTheme(isDark ? 'light' : 'dark');
  };

  const isActiveRoute = (id: PageRoute) => {
    if (id === 'spaces' && route === 'space-detail') return true;
    return route === id;
  };

  return (
    <div className="min-h-screen flex gs-canvas-bg text-[var(--text-primary)] overflow-x-hidden">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 gs-sidebar sticky top-0 h-screen transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[68px]' : 'w-[248px]'
        }`}
      >
        <div className={`h-14 flex items-center border-b border-[var(--border-subtle)] ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
          <button
            type="button"
            onClick={() => navigate('overview')}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)] rounded-lg"
            aria-label="Go to Overview"
          >
            <GeoLogo collapsed={collapsed} />
          </button>
          {!collapsed && (
            <button
              type="button"
              onClick={() => void updatePreferences({ sidebarCollapsed: true })}
              aria-label="Collapse sidebar"
              className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = isActiveRoute(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate(id)}
                title={collapsed ? label : undefined}
                className={`w-full flex items-center gap-3 rounded-lg text-sm transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)] ${
                  collapsed ? 'justify-center p-2.5' : 'px-3 py-2'
                } ${
                  active
                    ? 'bg-[var(--bg-active)] text-[var(--accent-blue)] font-medium'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[var(--border-subtle)] p-3 space-y-2.5 shrink-0">
          {collapsed ? (
            <button
              type="button"
              onClick={() => void updatePreferences({ sidebarCollapsed: false })}
              aria-label="Expand sidebar"
              className="w-full flex justify-center p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <>
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)] px-1">
                <span>IndexedDB</span>
                <span className="font-mono tabular-nums text-[var(--text-secondary)]">{storageUsage}</span>
              </div>
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-full bg-[var(--accent-violet)]/18 text-[var(--accent-violet)] flex items-center justify-center text-xs font-semibold shrink-0">
                    {preferences.profileName.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                      {preferences.profileName}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                      Version 1.0
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleToggleTheme}
                  aria-label="Toggle color theme"
                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0"
                >
                  {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              </div>
            </>
          )}
        </div>
      </aside>

      {/* Mobile navigation drawer */}
      <AnimatePresence>
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setMobileDrawerOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-72 max-w-[82vw] h-full gs-sidebar flex flex-col shadow-2xl"
            >
              <div className="h-14 flex items-center justify-between px-4 border-b border-[var(--border-subtle)]">
                <GeoLogo />
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
                {NAV_ITEMS.map(({ id, label, Icon }) => {
                  const active = isActiveRoute(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => navigate(id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                        active
                          ? 'bg-[var(--bg-active)] text-[var(--accent-blue)] font-medium'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </nav>
              <div className="p-4 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span className="tabular-nums">Storage: {storageUsage}</span>
                <button
                  type="button"
                  onClick={handleToggleTheme}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
                >
                  {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  {isDark ? 'Light' : 'Dark'}
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-main)]/85 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden p-1.5 -ml-1 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-base font-semibold text-[var(--text-primary)] truncate">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label="Search and commands"
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Search</span>
              <kbd className="hidden lg:inline font-mono text-[10px] text-[var(--text-muted)] ml-1">
                ⌘K
              </kbd>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setActivityPopoverOpen((v) => !v)}
                aria-label="Recent activity"
                className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Bell className="w-4 h-4" />
              </button>
              <AnimatePresence>
                {activityPopoverOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setActivityPopoverOpen(false)}
                    />
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 4 }}
                      transition={{ duration: 0.14 }}
                      className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] z-40 gs-surface rounded-xl shadow-xl overflow-hidden"
                      style={{ boxShadow: 'var(--shadow-elevated)' }}
                    >
                      <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
                        <span className="text-xs font-semibold text-[var(--text-primary)]">
                          Recent activity
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {activities.length} total
                        </span>
                      </div>
                      <div className="max-h-72 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                        {activities.length === 0 ? (
                          <div className="px-4 py-6 text-xs text-[var(--text-secondary)] text-center">
                            No activity logged yet.
                          </div>
                        ) : (
                          activities.slice(0, 6).map((act) => (
                            <div key={act.id} className="px-4 py-2.5">
                              <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                                {act.title}
                              </p>
                              <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                                {act.detail}
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Toggle theme"
              className="hidden sm:inline-flex p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => openCreateWizard(null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Create Space</span>
              <span className="sm:hidden">New</span>
            </button>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-15 border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)]/95 backdrop-blur-md grid grid-cols-5"
        aria-label="Mobile bottom navigation"
      >
        {MOBILE_BOTTOM_ITEMS.map(({ id, label, Icon }) => {
          const active = isActiveRoute(id);
          return (
            <button
              key={id}
              type="button"
              onClick={() => navigate(id)}
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
                active ? 'text-[var(--accent-blue)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
