import { useMemo, useState } from 'react';
import { ExternalLink, Layers, Plus, Search } from 'lucide-react';
import { useGeoStore } from '../../stores/useGeoStore';
import { APP_CATEGORIES, CATALOG_APPS } from '../../data/catalogApps';
import { ACCENT_META, getAppIcon } from '../../lib/visuals';
import { extractDomain, isDuplicateAppUrl } from '../../lib/validation';
import { DualCloneDialog } from './DualCloneDialog';
import { AppItem } from '../../types/geospace';

export function AppLibraryPage() {
  const spaces = useGeoStore((s) => s.spaces);
  const apps = useGeoStore((s) => s.apps);
  const appSlots = useGeoStore((s) => s.appSlots);
  const addAppToSpace = useGeoStore((s) => s.addAppToSpace);
  const openAppWindow = useGeoStore((s) => s.openAppWindow);
  const openCreateWizard = useGeoStore((s) => s.openCreateWizard);
  const pushToast = useGeoStore((s) => s.pushToast);

  const [view, setView] = useState<'saved' | 'catalog'>('saved');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [targetSpaceId, setTargetSpaceId] = useState<string>('');
  const [cloneTarget, setCloneTarget] = useState<AppItem | null>(null);

  const effectiveSpaceId = targetSpaceId || spaces[0]?.id || '';

  const filteredSaved = useMemo(() => {
    const q = query.trim().toLowerCase();
    return apps.filter((a) => {
      if (category !== 'All' && a.category !== category) return false;
      if (!q) return true;
      return a.name.toLowerCase().includes(q) || a.url.toLowerCase().includes(q);
    });
  }, [apps, query, category]);

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CATALOG_APPS.filter((c) => {
      if (category !== 'All' && c.category !== category) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q);
    });
  }, [query, category]);

  const handleQuickInstall = async (catalogId: string) => {
    if (!effectiveSpaceId) {
      openCreateWizard(null);
      return;
    }
    const cat = CATALOG_APPS.find((c) => c.id === catalogId);
    if (!cat) return;
    const existingUrls = apps.filter((a) => a.spaceId === effectiveSpaceId).map((a) => a.url);
    if (isDuplicateAppUrl(existingUrls, cat.url)) {
      pushToast({ title: `${cat.name} already exists in that Space`, variant: 'warning' });
      return;
    }
    await addAppToSpace({
      spaceId: effectiveSpaceId,
      catalogId: cat.id,
      name: cat.name,
      url: cat.url,
      description: cat.description,
      category: cat.category,
      icon: cat.icon,
      accentColor: cat.accentColor,
      pinnedToDock: false,
    });
    const sp = spaces.find((s) => s.id === effectiveSpaceId);
    pushToast({ title: `Added ${cat.name}`, description: sp ? `Inside "${sp.name}"` : undefined, variant: 'success' });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            App Library
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {apps.length} saved apps · {appSlots.length} total slots across {spaces.length} Space{spaces.length === 1 ? '' : 's'}.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] self-start">
          <button
            type="button"
            onClick={() => setView('saved')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              view === 'saved'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Saved Apps ({apps.length})
          </button>
          <button
            type="button"
            onClick={() => setView('catalog')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              view === 'catalog'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Catalog ({CATALOG_APPS.length})
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search apps..."
              className="w-full gs-input rounded-xl pl-9 pr-3 py-2 text-xs"
            />
          </div>
          {view === 'catalog' && spaces.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[var(--text-muted)] whitespace-nowrap">Add to:</span>
              <select
                value={effectiveSpaceId}
                onChange={(e) => setTargetSpaceId(e.target.value)}
                className="gs-input rounded-lg px-2.5 py-1.5 text-xs"
              >
                {spaces.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.flag} {sp.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <div className="flex items-center gap-1 overflow-x-auto pb-1">
          {APP_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap shrink-0 transition-colors ${
                category === cat
                  ? 'bg-[var(--bg-active)] text-[var(--accent-blue)] font-medium'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {view === 'saved' ? (
        filteredSaved.length === 0 ? (
          <div className="gs-surface rounded-2xl p-10 text-center space-y-3">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {apps.length === 0 ? 'No apps saved yet' : 'No matching saved apps'}
            </p>
            <button
              type="button"
              onClick={() => setView('catalog')}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white"
            >
              Browse Catalog
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredSaved.map((app) => {
              const parent = spaces.find((s) => s.id === app.spaceId);
              const Icon = getAppIcon(app.icon);
              const slotCount = appSlots.filter((sl) => sl.appId === app.id).length;
              return (
                <div key={app.id} className="gs-surface rounded-2xl p-4 flex flex-col justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className={`w-10 h-10 rounded-xl ${ACCENT_META[app.accentColor].bgSoft} ${ACCENT_META[app.accentColor].text} flex items-center justify-center shrink-0`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {app.name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {parent ? `${parent.flag} ${parent.name}` : 'Space'} · {app.category}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] font-mono truncate mt-1">
                        {extractDomain(app.url)} · {slotCount}/3 slots
                      </div>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void openAppWindow(app.spaceId, app.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => setCloneTarget(app)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                    >
                      <Layers className="w-3 h-3" />
                      Manage Slots
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredCatalog.map((cat) => {
            const Icon = getAppIcon(cat.icon);
            return (
              <div key={cat.id} className="gs-surface rounded-2xl p-4 flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-start gap-3">
                    <div className={`w-10 h-10 rounded-xl ${ACCENT_META[cat.accentColor].bgSoft} ${ACCENT_META[cat.accentColor].text} flex items-center justify-center shrink-0`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {cat.name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {cat.category} · {extractDomain(cat.url)}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {cat.description}
                  </p>
                </div>
                <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
                  <a
                    href={cat.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline"
                  >
                    Visit site
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleQuickInstall(cat.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                  >
                    <Plus className="w-3 h-3" />
                    {spaces.length === 0 ? 'Create Space' : 'Add to Space'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <DualCloneDialog open={Boolean(cloneTarget)} app={cloneTarget} onClose={() => setCloneTarget(null)} />
    </div>
  );
}
