import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Columns2,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import { useGeoStore } from '../../stores/useGeoStore';
import { extractDomain, validateHttpsUrl } from '../../lib/validation';
import { DualCloneDialog } from './DualCloneDialog';
import { BrowserPane, type BrowserTabState } from './BrowserPane';

const MAX_TABS = 10;

let tabSeq = 1;
function nextTabId(): string {
  tabSeq += 1;
  return `tab-${Date.now()}-${tabSeq}`;
}

function createTab(params: {
  spaceId: string;
  url?: string;
  title?: string;
  appId?: string;
  slotId?: string;
}): BrowserTabState {
  const url = params.url?.trim() || '';
  return {
    id: nextTabId(),
    spaceId: params.spaceId,
    appId: params.appId,
    slotId: params.slotId,
    url,
    title: params.title || (url ? extractDomain(url) : 'New Tab'),
    history: url ? [url] : [],
    historyIndex: url ? 0 : -1,
    viewMode: url ? 'probing' : 'start',
    probeReason: null,
    reloadNonce: 0,
  };
}

export function ImmersiveAppWindow() {
  const activeWindow = useGeoStore((s) => s.activeWindow);
  const spaces = useGeoStore((s) => s.spaces);
  const apps = useGeoStore((s) => s.apps);
  const appSlots = useGeoStore((s) => s.appSlots);
  const vpnProfiles = useGeoStore((s) => s.vpnProfiles);
  const closeAppWindow = useGeoStore((s) => s.closeAppWindow);
  const recordExternalLaunch = useGeoStore((s) => s.recordExternalLaunch);
  const addAppToSpace = useGeoStore((s) => s.addAppToSpace);
  const navigate = useGeoStore((s) => s.navigate);
  const pushToast = useGeoStore((s) => s.pushToast);

  const containerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cloneModalOpen, setCloneModalOpen] = useState(false);

  const [tabs, setTabs] = useState<BrowserTabState[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>('');
  const [splitEnabled, setSplitEnabled] = useState(false);
  const [secondaryTabId, setSecondaryTabId] = useState<string>('');
  const lastLaunchKeyRef = useRef<string>('');

  const storeApp = activeWindow?.appId ? apps.find((a) => a.id === activeWindow.appId) : undefined;
  const storeSlot = activeWindow?.slotId ? appSlots.find((sl) => sl.id === activeWindow.slotId) : undefined;
  const storeUrl = storeSlot?.customUrlOverride || storeApp?.url || activeWindow?.customUrl || '';

  // Sync incoming openAppWindow / openCustomUrlWindow requests into multi-tab session
  useEffect(() => {
    if (!activeWindow) {
      lastLaunchKeyRef.current = '';
      return;
    }
    const launchKey = `${activeWindow.spaceId}|${activeWindow.appId ?? ''}|${activeWindow.slotId ?? ''}|${storeUrl}`;
    if (lastLaunchKeyRef.current === launchKey && tabs.length > 0) return;
    lastLaunchKeyRef.current = launchKey;

    setTabs((prev) => {
      const existing = prev.find(
        (t) =>
          t.spaceId === activeWindow.spaceId &&
          t.url === storeUrl &&
          (t.appId ?? '') === (activeWindow.appId ?? '') &&
          (t.slotId ?? '') === (activeWindow.slotId ?? '')
      );
      if (existing) {
        setActiveTabId(existing.id);
        return prev;
      }

      const fresh = createTab({
        spaceId: activeWindow.spaceId,
        url: storeUrl,
        title: storeApp?.name || (storeUrl ? extractDomain(storeUrl) : 'New Tab'),
        appId: activeWindow.appId,
        slotId: activeWindow.slotId,
      });

      const capped = prev.length >= MAX_TABS ? [...prev.slice(1), fresh] : [...prev, fresh];
      setActiveTabId(fresh.id);
      return capped;
    });
  }, [activeWindow, storeUrl, storeApp?.name, tabs.length]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!activeWindow) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !cloneModalOpen) closeAppWindow();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeWindow, closeAppWindow, cloneModalOpen]);

  const updateTabById = useCallback((tabId: string, patch: Partial<BrowserTabState>) => {
    setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, ...patch } : t)));
  }, []);

  const navigateTabById = useCallback(
    (tabId: string, nextUrl: string, opts?: { title?: string; fromProxy?: boolean }) => {
      const check = validateHttpsUrl(nextUrl);
      if (!check.valid || !check.normalizedUrl) return;
      const normalized = check.normalizedUrl;

      setTabs((prev) =>
        prev.map((t) => {
          if (t.id !== tabId) return t;
          const sliced = t.history.slice(0, t.historyIndex + 1);
          const isDuplicateTip = sliced[sliced.length - 1] === normalized;
          const nextHistory = isDuplicateTip ? sliced : [...sliced, normalized].slice(-40);
          const nextIndex = nextHistory.length - 1;

          return {
            ...t,
            url: normalized,
            title: opts?.title || extractDomain(normalized),
            history: nextHistory,
            historyIndex: nextIndex,
            viewMode: opts?.fromProxy ? 'proxy' : 'probing',
            probeReason: opts?.fromProxy ? t.probeReason : null,
          };
        })
      );
    },
    []
  );

  const handleNewTab = () => {
    if (tabs.length >= MAX_TABS) {
      pushToast({ title: `Maximum ${MAX_TABS} open tabs reached`, variant: 'warning' });
      return;
    }
    const baseSpaceId = tabs.find((t) => t.id === activeTabId)?.spaceId || activeWindow?.spaceId || spaces[0]?.id;
    if (!baseSpaceId) return;
    const fresh = createTab({ spaceId: baseSpaceId });
    setTabs((prev) => [...prev, fresh]);
    setActiveTabId(fresh.id);
  };

  const handleCloseTab = (tabId: string) => {
    setTabs((prev) => {
      if (prev.length <= 1) {
        closeAppWindow();
        return [];
      }
      const next = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        setActiveTabId(next[next.length - 1].id);
      }
      if (secondaryTabId === tabId) {
        const remaining = next.find((t) => t.id !== activeTabId) || next[0];
        setSecondaryTabId(remaining.id);
        if (next.length < 2) setSplitEnabled(false);
      }
      return next;
    });
  };

  const handleToggleSplit = () => {
    if (splitEnabled) {
      setSplitEnabled(false);
      return;
    }
    const primary = tabs.find((t) => t.id === activeTabId) || tabs[0];
    if (!primary) return;

    const existingOther = tabs.find((t) => t.id !== primary.id);
    if (existingOther) {
      setSecondaryTabId(existingOther.id);
      setSplitEnabled(true);
      return;
    }

    // Pick a different region Space automatically so users immediately compare two regions
    const otherSpace = spaces.find((s) => s.id !== primary.spaceId) || spaces[0];
    const second = createTab({
      spaceId: otherSpace.id,
      url: primary.url,
      title: primary.url ? extractDomain(primary.url) : 'New Tab',
    });
    setTabs((prev) => [...prev, second]);
    setSecondaryTabId(second.id);
    setSplitEnabled(true);
  };

  const handleMirrorUrl = (sourceTab: BrowserTabState, targetTabId: string) => {
    if (!sourceTab.url) return;
    navigateTabById(targetTabId, sourceTab.url, { title: sourceTab.title });
    const targetSpace = spaces.find((s) => s.id === tabs.find((t) => t.id === targetTabId)?.spaceId);
    pushToast({
      title: `Mirrored to ${targetSpace ? `${targetSpace.flag} ${targetSpace.name}` : 'other pane'}`,
      variant: 'info',
    });
  };

  const handleSaveUrlToSpace = async (spaceId: string, url: string) => {
    const targetSpace = spaces.find((s) => s.id === spaceId);
    if (!targetSpace) return;
    const domain = extractDomain(url);
    await addAppToSpace({
      spaceId,
      name: domain.split('.')[0]
        ? domain.split('.')[0].charAt(0).toUpperCase() + domain.split('.')[0].slice(1)
        : domain,
      url,
      description: `Saved from ${targetSpace.name} virtual browser`,
      category: 'Custom',
      icon: 'globe',
      accentColor: targetSpace.accentColor,
      pinnedToDock: false,
    });
    pushToast({ title: `Saved ${domain} to ${targetSpace.name}`, variant: 'success' });
  };

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      } else {
        pushToast({
          title: 'Fullscreen unavailable',
          description: 'Your browser blocked fullscreen mode in this view.',
          variant: 'warning',
        });
      }
    } catch {
      pushToast({
        title: 'Fullscreen unavailable',
        description: 'Press F11 or maximize your browser window instead.',
        variant: 'warning',
      });
    }
  };

  if (!activeWindow || tabs.length === 0) return null;

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const secondaryTab = splitEnabled
    ? tabs.find((t) => t.id === secondaryTabId && t.id !== activeTab.id) || tabs.find((t) => t.id !== activeTab.id)
    : undefined;
  const activeApp = activeTab.appId ? apps.find((a) => a.id === activeTab.appId) : undefined;
  const activeSlots = activeApp ? appSlots.filter((sl) => sl.appId === activeApp.id) : [];

  const handleMinimize = () => {
    navigate('space-detail', activeTab.spaceId);
    closeAppWindow();
  };

  const handleOpenVpnSettings = () => {
    closeAppWindow();
    navigate('network');
  };

  const handleExternalLaunch = (spaceId: string, url: string, appId?: string, slotId?: string) => {
    void recordExternalLaunch(spaceId, appId, slotId, url);
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 flex flex-col bg-[var(--bg-main)] text-[var(--text-primary)]"
      role="dialog"
      aria-modal="true"
      aria-label="GEO SPACE Virtual Browser"
    >
      {/* Top Multi-Tab Bar */}
      <div className="h-12 px-2 sm:px-3 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto min-w-0 flex-1 py-1">
          {tabs.map((tab) => {
            const tabSpace = spaces.find((s) => s.id === tab.spaceId);
            const isPrimary = tab.id === activeTab.id;
            const isSecondary = secondaryTab && tab.id === secondaryTab.id;
            return (
              <div
                key={tab.id}
                onClick={() => setActiveTabId(tab.id)}
                role="tab"
                aria-selected={isPrimary}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setActiveTabId(tab.id);
                }}
                className={`group flex items-center gap-1.5 pl-2.5 pr-1.5 py-1.5 rounded-lg text-xs cursor-pointer max-w-[180px] shrink-0 border transition-colors ${
                  isPrimary
                    ? 'bg-[var(--bg-main)] border-[var(--border-strong)] text-[var(--text-primary)] font-medium'
                    : isSecondary
                      ? 'bg-[var(--bg-surface)] border-[var(--accent-cyan)]/40 text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="shrink-0 text-xs">{tabSpace?.flag || '🌐'}</span>
                <span className="truncate flex-1">{tab.title || 'New Tab'}</span>
                <button
                  type="button"
                  aria-label={`Close tab ${tab.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCloseTab(tab.id);
                  }}
                  className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--accent-rose)] hover:bg-[var(--bg-hover)] opacity-70 group-hover:opacity-100"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={handleNewTab}
            aria-label="New tab"
            title="New tab"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleToggleSplit}
            title="Compare two region Spaces side by side"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors ${
              splitEnabled
                ? 'bg-[var(--accent-blue)]/15 border-[var(--accent-blue)]/40 text-[var(--accent-blue)]'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{splitEnabled ? 'Split On' : 'Split View'}</span>
          </button>

          {activeApp && (
            <button
              type="button"
              onClick={() => setCloneModalOpen(true)}
              title="Manage dual slots"
              className="hidden md:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{activeSlots.length}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            aria-label="Toggle fullscreen"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleMinimize}
            aria-label="Minimize to Space"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={closeAppWindow}
            aria-label="Close virtual browser"
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-rose)] hover:bg-[var(--bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Browser Panes (Single or Side-by-Side Split View) */}
      <div
        className={`flex-1 min-h-0 overflow-hidden ${
          splitEnabled && secondaryTab
            ? 'grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--border-subtle)]'
            : 'flex flex-col'
        }`}
      >
        <BrowserPane
          tab={activeTab}
          spaces={spaces}
          apps={apps}
          appSlots={appSlots}
          vpnProfiles={vpnProfiles}
          compact={Boolean(splitEnabled && secondaryTab)}
          syncActionLabel="Mirror this URL to right pane"
          onSyncToOther={
            splitEnabled && secondaryTab
              ? () => handleMirrorUrl(activeTab, secondaryTab.id)
              : undefined
          }
          onUpdateTab={(patch) => updateTabById(activeTab.id, patch)}
          onNavigateUrl={(url, opts) => navigateTabById(activeTab.id, url, opts)}
          onExternalLaunch={handleExternalLaunch}
          onSaveUrlToSpace={(spaceId, url) => void handleSaveUrlToSpace(spaceId, url)}
          onOpenVpnSettings={handleOpenVpnSettings}
        />

        {splitEnabled && secondaryTab && (
          <BrowserPane
            tab={secondaryTab}
            spaces={spaces}
            apps={apps}
            appSlots={appSlots}
            vpnProfiles={vpnProfiles}
            compact
            syncActionLabel="Mirror this URL to left pane"
            onSyncToOther={() => handleMirrorUrl(secondaryTab, activeTab.id)}
            onUpdateTab={(patch) => updateTabById(secondaryTab.id, patch)}
            onNavigateUrl={(url, opts) => navigateTabById(secondaryTab.id, url, opts)}
            onExternalLaunch={handleExternalLaunch}
            onSaveUrlToSpace={(spaceId, url) => void handleSaveUrlToSpace(spaceId, url)}
            onOpenVpnSettings={handleOpenVpnSettings}
          />
        )}
      </div>

      {activeApp && (
        <DualCloneDialog
          open={cloneModalOpen}
          app={activeApp}
          onClose={() => setCloneModalOpen(false)}
        />
      )}
    </div>
  );
}
