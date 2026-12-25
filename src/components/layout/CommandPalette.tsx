import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AppWindow,
  Globe,
  HardDrive,
  Layers,
  Moon,
  Plus,
  Search,
  Shield,
  Sun,
  Wifi,
} from 'lucide-react';
import { useGeoStore } from '../../stores/useGeoStore';
import { COUNTRIES } from '../../data/countries';
import { getSpaceIcon } from '../../lib/visuals';

export function CommandPalette() {
  const open = useGeoStore((s) => s.commandPaletteOpen);
  const setOpen = useGeoStore((s) => s.setCommandPaletteOpen);
  const navigate = useGeoStore((s) => s.navigate);
  const openCreateWizard = useGeoStore((s) => s.openCreateWizard);
  const setTheme = useGeoStore((s) => s.setTheme);
  const theme = useGeoStore((s) => s.preferences.theme);
  const spaces = useGeoStore((s) => s.spaces);
  const apps = useGeoStore((s) => s.apps);
  const notes = useGeoStore((s) => s.notes);
  const activities = useGeoStore((s) => s.activities);
  const openAppWindow = useGeoStore((s) => s.openAppWindow);

  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!open);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items: Array<{
      id: string;
      group: string;
      title: string;
      subtitle: string;
      icon: React.ReactNode;
      action: () => void;
    }> = [];

    const commands = [
      {
        id: 'cmd-create',
        title: 'Create new Space',
        subtitle: 'Launch Space creation wizard',
        icon: <Plus className="w-4 h-4 text-[var(--accent-blue)]" />,
        action: () => openCreateWizard(null),
      },
      {
        id: 'cmd-theme',
        title: theme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme',
        subtitle: 'Toggle interface appearance',
        icon:
          theme === 'dark' ? (
            <Sun className="w-4 h-4 text-[var(--accent-amber)]" />
          ) : (
            <Moon className="w-4 h-4 text-[var(--accent-violet)]" />
          ),
        action: () => void setTheme(theme === 'dark' ? 'light' : 'dark'),
      },
      {
        id: 'cmd-apps',
        title: 'Open App Library',
        subtitle: 'Manage apps and dual slots',
        icon: <AppWindow className="w-4 h-4 text-[var(--accent-cyan)]" />,
        action: () => navigate('apps'),
      },
      {
        id: 'cmd-region',
        title: 'Open Region & Geo',
        subtitle: 'Browse countries, clocks, and virtual GPS map',
        icon: <Globe className="w-4 h-4 text-[var(--accent-emerald)]" />,
        action: () => navigate('region'),
      },
      {
        id: 'cmd-vpn',
        title: 'Open VPN & Network',
        subtitle: 'Parse WireGuard / OpenVPN configs & run diagnostics',
        icon: <Wifi className="w-4 h-4 text-[var(--accent-blue)]" />,
        action: () => navigate('network'),
      },
      {
        id: 'cmd-sec',
        title: 'Open Security Center',
        subtitle: 'PIN locking and session protection',
        icon: <Shield className="w-4 h-4 text-[var(--accent-violet)]" />,
        action: () => navigate('security'),
      },
      {
        id: 'cmd-store',
        title: 'Open Storage & Backups',
        subtitle: 'IndexedDB usage and encrypted AES-GCM backups',
        icon: <HardDrive className="w-4 h-4 text-[var(--accent-amber)]" />,
        action: () => navigate('storage'),
      },
    ];

    commands.forEach((c) => {
      if (!q || c.title.toLowerCase().includes(q) || c.subtitle.toLowerCase().includes(q)) {
        items.push({ ...c, group: 'Actions' });
      }
    });

    spaces
      .filter(
        (sp) =>
          !q ||
          sp.name.toLowerCase().includes(q) ||
          sp.countryName.toLowerCase().includes(q) ||
          sp.description.toLowerCase().includes(q)
      )
      .slice(0, 6)
      .forEach((sp) => {
        const Icon = getSpaceIcon(sp.icon);
        items.push({
          id: `sp-${sp.id}`,
          group: 'Spaces',
          title: sp.name,
          subtitle: `${sp.flag} ${sp.countryName} · ${sp.timeZone}`,
          icon: <Icon className="w-4 h-4 text-[var(--accent-blue)]" />,
          action: () => navigate('space-detail', sp.id),
        });
      });

    if (q) {
      apps
        .filter((a) => a.name.toLowerCase().includes(q) || a.url.toLowerCase().includes(q))
        .slice(0, 5)
        .forEach((a) => {
          const parent = spaces.find((sp) => sp.id === a.spaceId);
          items.push({
            id: `app-${a.id}`,
            group: 'Apps',
            title: a.name,
            subtitle: `${parent?.name ?? 'Space'} · ${a.category}`,
            icon: <Layers className="w-4 h-4 text-[var(--accent-cyan)]" />,
            action: () => void openAppWindow(a.spaceId, a.id),
          });
        });

      notes
        .filter((n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q))
        .slice(0, 4)
        .forEach((n) => {
          items.push({
            id: `note-${n.id}`,
            group: 'Notes',
            title: n.title,
            subtitle: n.content.slice(0, 64) || 'Empty note',
            icon: <Layers className="w-4 h-4 text-[var(--text-secondary)]" />,
            action: () => navigate('space-detail', n.spaceId),
          });
        });

      COUNTRIES.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.isoCode.toLowerCase().includes(q) ||
          c.defaultTimeZone.toLowerCase().includes(q)
      )
        .slice(0, 4)
        .forEach((c) => {
          items.push({
            id: `country-${c.isoCode}`,
            group: 'Regions',
            title: `${c.flag} ${c.name}`,
            subtitle: `${c.locale} · ${c.defaultTimeZone}`,
            icon: <Globe className="w-4 h-4 text-[var(--accent-emerald)]" />,
            action: () => navigate('region'),
          });
        });

      activities
        .filter((act) => act.title.toLowerCase().includes(q) || act.detail.toLowerCase().includes(q))
        .slice(0, 3)
        .forEach((act) => {
          items.push({
            id: `act-${act.id}`,
            group: 'Activity',
            title: act.title,
            subtitle: act.detail,
            icon: <Search className="w-4 h-4 text-[var(--text-muted)]" />,
            action: () => (act.spaceId ? navigate('space-detail', act.spaceId) : navigate('overview')),
          });
        });
    }

    return items;
  }, [query, theme, spaces, apps, notes, activities, navigate, openCreateWizard, setTheme, openAppWindow]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof results>();
    results.forEach((item) => {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    });
    return Array.from(map.entries());
  }, [results]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[60] flex items-start justify-center pt-[10vh] px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Global search and command palette"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-[3px]"
          />
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-xl gs-surface rounded-2xl overflow-hidden shadow-2xl"
            style={{ boxShadow: 'var(--shadow-elevated)' }}
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--border-subtle)]">
              <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              <input
                autoFocus
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Spaces, apps, notes, regions, or run a command..."
                className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[11px] font-mono text-[var(--text-muted)] border border-[var(--border-subtle)] rounded">
                ESC
              </kbd>
            </div>
            <div className="max-h-[60vh] overflow-y-auto py-2">
              {grouped.length === 0 ? (
                <div className="px-4 py-10 text-center text-sm text-[var(--text-secondary)]">
                  No matches found for &ldquo;{query}&rdquo;
                </div>
              ) : (
                grouped.map(([group, groupItems]) => (
                  <div key={group} className="mb-1.5">
                    <div className="px-4 py-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                      {group}
                    </div>
                    {groupItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          item.action();
                          setOpen(false);
                        }}
                        className="w-full px-4 py-2.5 flex items-center gap-3 text-left hover:bg-[var(--bg-hover)] transition-colors focus-visible:outline-none focus-visible:bg-[var(--bg-hover)]"
                      >
                        <span className="w-7 h-7 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0">
                          {item.icon}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-medium text-[var(--text-primary)] truncate">
                            {item.title}
                          </span>
                          <span className="block text-xs text-[var(--text-secondary)] truncate">
                            {item.subtitle}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
