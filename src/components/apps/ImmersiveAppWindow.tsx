import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookmarkPlus,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Layers,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Tv,
  Wifi,
  X,
} from 'lucide-react';
import { useGeoStore } from '../../stores/useGeoStore';
import { ACCENT_META, getAppIcon, getSpaceIcon } from '../../lib/visuals';
import { LiveClock } from '../ui/LiveClock';
import { extractDomain, isDuplicateAppUrl, validateHttpsUrl } from '../../lib/validation';
import { resolveOfficialEmbed } from '../../lib/embedAdapter';
import { fetchJsonSafely } from '../../lib/browserApi';
import { DualCloneDialog } from './DualCloneDialog';
import { YouTubeRegionBrowser } from './YouTubeRegionBrowser';
import { ReaderBrowserView } from './ReaderBrowserView';
import { ProxyBrowserView } from './ProxyBrowserView';

type BrowserViewMode = 'probing' | 'embed' | 'youtube' | 'iframe' | 'proxy' | 'reader' | 'card';

interface ProbeResult {
  frameable: boolean;
  blockReason: string | null;
  status?: number;
  finalUrl?: string;
  error?: string;
}

export function ImmersiveAppWindow() {
  const activeWindow = useGeoStore((s) => s.activeWindow);
  const spaces = useGeoStore((s) => s.spaces);
  const apps = useGeoStore((s) => s.apps);
  const appSlots = useGeoStore((s) => s.appSlots);
  const vpnProfiles = useGeoStore((s) => s.vpnProfiles);
  const openAppWindow = useGeoStore((s) => s.openAppWindow);
  const openCustomUrlWindow = useGeoStore((s) => s.openCustomUrlWindow);
  const switchActiveWindowSpace = useGeoStore((s) => s.switchActiveWindowSpace);
  const closeAppWindow = useGeoStore((s) => s.closeAppWindow);
  const recordExternalLaunch = useGeoStore((s) => s.recordExternalLaunch);
  const addAppToSpace = useGeoStore((s) => s.addAppToSpace);
  const navigate = useGeoStore((s) => s.navigate);
  const pushToast = useGeoStore((s) => s.pushToast);

  const containerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [cloneModalOpen, setCloneModalOpen] = useState(false);

  // Virtual browser navigation & history state
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [currentUrl, setCurrentUrl] = useState('');
  const [addressDraft, setAddressDraft] = useState('');
  const [addressError, setAddressError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<BrowserViewMode>('probing');
  const [probeReason, setProbeReason] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const space = activeWindow ? spaces.find((s) => s.id === activeWindow.spaceId) : undefined;
  const app = activeWindow?.appId ? apps.find((a) => a.id === activeWindow.appId) : undefined;
  const slot = activeWindow?.slotId ? appSlots.find((sl) => sl.id === activeWindow.slotId) : undefined;
  const storeTargetUrl = slot?.customUrlOverride || app?.url || activeWindow?.customUrl || '';

  const embedInfo = currentUrl ? resolveOfficialEmbed(currentUrl) : { kind: 'direct' as const };

  // Synchronize whenever the store opens a new app/slot/custom URL
  useEffect(() => {
    if (!storeTargetUrl) return;
    setCurrentUrl(storeTargetUrl);
    setAddressDraft(storeTargetUrl);
    setAddressError(null);
    setHistory([storeTargetUrl]);
    setHistoryIndex(0);
    setReloadNonce((n) => n + 1);
  }, [storeTargetUrl, activeWindow?.appId, activeWindow?.slotId, activeWindow?.customUrl]);

  // Automatically pick the best working sandbox mode for the current URL
  useEffect(() => {
    if (!currentUrl || !activeWindow) return;
    const check = validateHttpsUrl(currentUrl);
    if (!check.valid || !check.normalizedUrl) {
      setViewMode('card');
      return;
    }

    const resolved = resolveOfficialEmbed(check.normalizedUrl);
    if (resolved.kind === 'youtube-browse') {
      setProbeReason(null);
      setViewMode('youtube');
      return;
    }
    if (resolved.kind === 'embed' && resolved.embedUrl) {
      setProbeReason(resolved.note || null);
      setViewMode('embed');
      return;
    }

    // For arbitrary websites, probe framing headers before deciding iframe vs safe Reader Mode
    const controller = new AbortController();
    const runProbe = async () => {
      setViewMode('probing');
      setProbeReason(null);
      try {
        const result = await fetchJsonSafely<ProbeResult>(
          `/api/browser/probe?url=${encodeURIComponent(check.normalizedUrl!)}`,
          controller.signal
        );
        if (!result.ok) {
          if (result.backendUnavailable) {
            setProbeReason(null);
            setViewMode('card');
            return;
          }
          setProbeReason(result.error || 'Could not inspect framing policy; opening Sandbox Proxy.');
          setViewMode('proxy');
          return;
        }
        if (result.data.frameable) {
          setProbeReason(null);
          setViewMode('iframe');
        } else {
          setProbeReason(result.data.blockReason || 'Site blocks embedded frames.');
          setViewMode('proxy');
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setProbeReason('Opening in Sandbox Proxy so the site stays viewable.');
        setViewMode('proxy');
      }
    };

    void runProbe();
    return () => controller.abort();
  }, [currentUrl, reloadNonce, activeWindow?.spaceId]);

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

  const pushUrl = useCallback(
    (nextUrl: string) => {
      const check = validateHttpsUrl(nextUrl);
      if (!check.valid || !check.normalizedUrl) {
        setAddressError(check.error || 'Enter a valid HTTPS URL.');
        return;
      }
      const normalized = check.normalizedUrl;
      setAddressError(null);
      setCurrentUrl(normalized);
      setAddressDraft(normalized);
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        if (sliced[sliced.length - 1] === normalized) return sliced;
        return [...sliced, normalized].slice(-40);
      });
      setHistoryIndex((idx) => Math.min(idx + 1, 39));
    },
    [historyIndex]
  );

  if (!activeWindow || !space) return null;

  const spaceApps = apps
    .filter((a) => a.spaceId === space.id)
    .sort((a, b) => a.order - b.order);
  const slotsForApp = app
    ? appSlots.filter((sl) => sl.appId === app.id).sort((a, b) => a.slotNumber - b.slotNumber)
    : [];
  const assignedVpn = space.assignedVpnProfileId
    ? vpnProfiles.find((v) => v.id === space.assignedVpnProfileId)
    : undefined;

  const targetUrl = currentUrl || storeTargetUrl;
  const check = validateHttpsUrl(targetUrl);
  const safeUrl = check.valid && check.normalizedUrl ? check.normalizedUrl : null;
  const SpaceIcon = getSpaceIcon(space.icon);
  const AppIcon = app ? getAppIcon(app.icon) : Globe;
  const domain = extractDomain(targetUrl);
  const displayTitle = app && targetUrl === storeTargetUrl ? app.name : domain;
  const alreadySavedInSpace = safeUrl
    ? isDuplicateAppUrl(spaceApps.map((a) => a.url), safeUrl)
    : true;

  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex >= 0 && historyIndex < history.length - 1;

  const handleBack = () => {
    if (!canGoBack) return;
    const nextIdx = historyIndex - 1;
    const url = history[nextIdx];
    setHistoryIndex(nextIdx);
    setCurrentUrl(url);
    setAddressDraft(url);
    setAddressError(null);
  };

  const handleForward = () => {
    if (!canGoForward) return;
    const nextIdx = historyIndex + 1;
    const url = history[nextIdx];
    setHistoryIndex(nextIdx);
    setCurrentUrl(url);
    setAddressDraft(url);
    setAddressError(null);
  };

  const handleReload = () => {
    setReloadNonce((n) => n + 1);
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

  const handleCopy = async () => {
    if (!safeUrl) return;
    try {
      await navigator.clipboard.writeText(safeUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast({ title: 'Copy failed', description: safeUrl, variant: 'warning' });
    }
  };

  const handleMinimize = () => {
    navigate('space-detail', space.id);
    closeAppWindow();
  };

  const handleNavigateUrl = async (e: FormEvent) => {
    e.preventDefault();
    setAddressError(null);
    const trimmed = addressDraft.trim();
    if (!trimmed) return;

    // Allow bare search queries directly inside YouTube mode
    if (viewMode === 'youtube' && !trimmed.includes('.') && !/^https?:\/\//i.test(trimmed)) {
      pushUrl(`https://www.youtube.com/results?search_query=${encodeURIComponent(trimmed)}`);
      return;
    }

    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const res = validateHttpsUrl(candidate);
    if (!res.valid || !res.normalizedUrl) {
      setAddressError(res.error || 'Enter a valid HTTPS URL.');
      return;
    }
    try {
      pushUrl(res.normalizedUrl);
      await openCustomUrlWindow(space.id, res.normalizedUrl, true);
    } catch (err) {
      setAddressError(err instanceof Error ? err.message : 'Unable to open URL.');
    }
  };

  const handleSaveCurrentUrl = async () => {
    if (!safeUrl || alreadySavedInSpace) return;
    await addAppToSpace({
      spaceId: space.id,
      name: domain.split('.')[0]
        ? domain.split('.')[0].charAt(0).toUpperCase() + domain.split('.')[0].slice(1)
        : domain,
      url: safeUrl,
      description: `Saved from ${space.name} virtual browser`,
      category: 'Custom',
      icon: 'globe',
      accentColor: space.accentColor,
      pinnedToDock: false,
    });
    pushToast({ title: `Saved ${domain} to ${space.name}`, variant: 'success' });
  };

  const handleExternal = (url: string) => {
    void recordExternalLaunch(space.id, app?.id, slot?.id, url);
  };

  const handleOpenYouTubeBrowser = () => {
    setProbeReason(null);
    if (embedInfo.kind === 'youtube-browse' || embedInfo.videoId) {
      setViewMode('youtube');
    } else {
      pushUrl('https://www.youtube.com/');
    }
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 flex flex-col bg-[var(--bg-main)] text-[var(--text-primary)]"
      role="dialog"
      aria-modal="true"
      aria-label={`${displayTitle} inside ${space.name}`}
    >
      {/* Top Handle Bar */}
      <div className="h-14 px-3 sm:px-4 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] flex items-center justify-between gap-2 sm:gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className={`w-7 h-7 rounded-lg ${ACCENT_META[space.accentColor].bgSoft} ${ACCENT_META[space.accentColor].text} flex items-center justify-center shrink-0`}>
            <SpaceIcon className="w-3.5 h-3.5" />
          </div>
          <select
            value={space.id}
            onChange={(e) => switchActiveWindowSpace(e.target.value)}
            aria-label="Switch region Space"
            className="gs-input rounded-lg px-2 py-1 text-xs font-medium max-w-[160px] sm:max-w-[210px] truncate"
          >
            {spaces.map((sp) => (
              <option key={sp.id} value={sp.id}>
                {sp.flag} {sp.name} ({sp.isoCode})
              </option>
            ))}
          </select>
          <LiveClock
            timeZone={space.timeZone}
            locale={space.locale}
            withSeconds={false}
            className="hidden lg:inline text-xs text-[var(--text-secondary)] shrink-0"
          />
          <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] whitespace-nowrap shrink-0">
            <MapPin className="w-3 h-3" />
            {space.virtualGps.city}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!alreadySavedInSpace && safeUrl && (
            <button
              type="button"
              onClick={() => void handleSaveCurrentUrl()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Save to Space</span>
            </button>
          )}
          {app && (
            <button
              type="button"
              onClick={() => setCloneModalOpen(true)}
              title="Manage dual slots"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] whitespace-nowrap shrink-0"
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Slots ({slotsForApp.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            aria-label="Toggle fullscreen"
            className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleMinimize}
            aria-label="Minimize to Space"
            className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={closeAppWindow}
            aria-label="Close virtual browser"
            className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-rose)] hover:bg-[var(--bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Browser Address Bar & Navigation Controls */}
      <div className="px-3 sm:px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-main)] flex flex-col lg:flex-row lg:items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-1 min-w-0">
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={handleBack}
              disabled={!canGoBack}
              aria-label="Back"
              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:pointer-events-none"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleForward}
              disabled={!canGoForward}
              aria-label="Forward"
              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:pointer-events-none"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleReload}
              aria-label="Reload page"
              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${viewMode === 'probing' ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <form onSubmit={handleNavigateUrl} className="flex items-center gap-1.5 flex-1 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Globe className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={addressDraft}
                onChange={(e) => {
                  setAddressDraft(e.target.value);
                  if (addressError) setAddressError(null);
                }}
                placeholder="Enter any https:// website (e.g. youtube.com, wikipedia.org, github.com)..."
                className="w-full gs-input rounded-lg pl-8 pr-3 py-1.5 text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 whitespace-nowrap shrink-0"
            >
              Go
            </button>
          </form>
        </div>

        {/* Mode Switcher + VPN link */}
        <div className="flex items-center gap-2 overflow-x-auto text-[11px] shrink-0">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] shrink-0">
            <button
              type="button"
              onClick={() => {
                if (embedInfo.kind === 'embed' && embedInfo.embedUrl) {
                  setViewMode('embed');
                } else if (embedInfo.kind === 'youtube-browse') {
                  setViewMode('youtube');
                } else {
                  setViewMode('iframe');
                }
              }}
              className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                viewMode === 'embed' || viewMode === 'iframe' || viewMode === 'probing'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {embedInfo.kind === 'embed' ? embedInfo.platformName || 'Embed' : 'Live Frame'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('proxy')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                viewMode === 'proxy'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ShieldCheck className="w-3 h-3" />
              Proxy
            </button>
            <button
              type="button"
              onClick={handleOpenYouTubeBrowser}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                viewMode === 'youtube'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Tv className="w-3 h-3" />
              YouTube
            </button>
            <button
              type="button"
              onClick={() => setViewMode('reader')}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                viewMode === 'reader'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <BookOpen className="w-3 h-3" />
              Reader
            </button>
            <button
              type="button"
              onClick={() => setViewMode('card')}
              className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                viewMode === 'card'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Info
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              closeAppWindow();
              navigate('network');
            }}
            className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 pl-1"
            title="Manage VPN profiles for this region"
          >
            <Wifi className="w-3.5 h-3.5 text-[var(--accent-cyan)]" />
            <span>
              {assignedVpn ? `VPN: ${assignedVpn.name}` : 'No VPN'}
            </span>
          </button>
        </div>
      </div>

      {addressError && (
        <div className="px-4 py-1.5 bg-[var(--accent-rose)]/10 border-b border-[var(--accent-rose)]/25 text-[11px] text-[var(--accent-rose)] shrink-0">
          {addressError}
        </div>
      )}

      {/* Quick app pills when Space has saved apps */}
      {(spaceApps.length > 0 || slotsForApp.length > 1) && (
        <div className="px-3 sm:px-4 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/50 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {slotsForApp.length > 1 && (
            <div className="flex items-center gap-1 pr-2 mr-1 border-r border-[var(--border-subtle)]">
              {slotsForApp.map((sl) => (
                <button
                  key={sl.id}
                  type="button"
                  onClick={() => app && void openAppWindow(space.id, app.id, sl.id, true)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    sl.id === slot?.id
                      ? 'bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {sl.label}
                </button>
              ))}
            </div>
          )}
          {spaceApps.slice(0, 8).map((item) => {
            const Icon = getAppIcon(item.icon);
            const active = item.id === app?.id && targetUrl === (slot?.customUrlOverride || item.url);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => void openAppWindow(space.id, item.id, undefined, true)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[var(--bg-active)] text-[var(--accent-blue)] font-medium'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <Icon className="w-3 h-3" />
                {item.name}
              </button>
            );
          })}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-hidden flex flex-col min-h-0">
        {!safeUrl ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-md w-full gs-surface rounded-2xl p-6 text-center space-y-3">
              <ShieldAlert className="w-8 h-8 text-[var(--accent-rose)] mx-auto" />
              <h3 className="font-display text-base font-semibold">Blocked unsafe URL</h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {check.error || 'Only verified HTTPS destinations may be opened.'}
              </p>
              <button
                type="button"
                onClick={handleMinimize}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)]"
              >
                Return to Space
              </button>
            </div>
          </div>
        ) : viewMode === 'probing' ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-[var(--text-secondary)]">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-blue)]" />
            <p className="text-xs">Checking sandbox compatibility for {domain}...</p>
          </div>
        ) : viewMode === 'youtube' ? (
          <YouTubeRegionBrowser
            space={space}
            initialQuery={embedInfo.searchQuery || ''}
            initialVideoId={embedInfo.videoId}
            onExternalLaunch={handleExternal}
            onUrlChange={(newUrl) => {
              setAddressDraft(newUrl);
            }}
          />
        ) : viewMode === 'embed' && embedInfo.embedUrl ? (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-4 py-2 bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
              <span className="text-[var(--text-secondary)]">
                {embedInfo.note || `Loaded via official ${embedInfo.platformName} embed inside ${space.flag} ${space.name}.`}
              </span>
              <div className="flex items-center gap-3 shrink-0">
                {embedInfo.platformName?.startsWith('YouTube') && (
                  <button
                    type="button"
                    onClick={() => setViewMode('youtube')}
                    className="text-[var(--accent-cyan)] hover:underline whitespace-nowrap"
                  >
                    Browse more videos
                  </button>
                )}
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleExternal(safeUrl)}
                  className="font-medium text-[var(--accent-blue)] hover:underline whitespace-nowrap"
                >
                  Open full site
                </a>
              </div>
            </div>
            <iframe
              key={`${space.id}-${embedInfo.embedUrl}-${reloadNonce}`}
              src={embedInfo.embedUrl}
              title={displayTitle}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="flex-1 w-full bg-black border-0"
            />
          </div>
        ) : viewMode === 'proxy' ? (
          <ProxyBrowserView
            url={safeUrl}
            locale={space.locale}
            blockReason={probeReason}
            reloadNonce={reloadNonce}
            onSwitchToReader={() => setViewMode('reader')}
            onSwitchToLiveFrame={() => setViewMode('iframe')}
            onExternalLaunch={handleExternal}
          />
        ) : viewMode === 'reader' ? (
          <ReaderBrowserView
            url={safeUrl}
            locale={space.locale}
            autoSwitchedReason={probeReason}
            onNavigate={pushUrl}
            onExternalLaunch={handleExternal}
            onTryDirectEmbed={() => setViewMode('iframe')}
          />
        ) : viewMode === 'iframe' ? (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-4 py-2 bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
              <span className="text-[var(--text-secondary)]">
                Live sandboxed frame inside {space.flag} {space.name}. If the page stays blank, switch to Proxy or Reader mode.
              </span>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('proxy')}
                  className="text-[var(--accent-emerald)] hover:underline whitespace-nowrap"
                >
                  Open in Proxy
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('reader')}
                  className="text-[var(--accent-cyan)] hover:underline whitespace-nowrap"
                >
                  Reader
                </button>
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleExternal(safeUrl)}
                  className="font-medium text-[var(--accent-blue)] hover:underline whitespace-nowrap"
                >
                  Open in new tab
                </a>
              </div>
            </div>
            <iframe
              key={`${space.id}-${safeUrl}-${reloadNonce}`}
              src={safeUrl}
              title={displayTitle}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
              referrerPolicy="no-referrer"
              className="flex-1 w-full bg-white border-0"
            />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto flex items-center justify-center p-6">
            <div className="max-w-xl w-full gs-surface rounded-2xl p-6 sm:p-8 space-y-5">
              <div className="flex items-center gap-4">
                <div className={`w-12 h-12 rounded-2xl ${app ? ACCENT_META[app.accentColor].bgSoft : ACCENT_META[space.accentColor].bgSoft} ${app ? ACCENT_META[app.accentColor].text : ACCENT_META[space.accentColor].text} flex items-center justify-center shrink-0`}>
                  <AppIcon className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-semibold text-[var(--text-primary)] truncate">
                    {displayTitle}
                  </h2>
                  <p className="text-xs text-[var(--text-muted)] font-mono truncate">
                    {safeUrl}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] space-y-0.5">
                  <div className="text-[11px] text-[var(--text-muted)]">Active Space Region</div>
                  <div className="font-medium text-[var(--text-primary)]">
                    {space.flag} {space.countryName} · {space.virtualGps.city}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                    {space.virtualGps.latitude.toFixed(4)}, {space.virtualGps.longitude.toFixed(4)} (virtual)
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] space-y-0.5">
                  <div className="text-[11px] text-[var(--text-muted)]">Region VPN Profile</div>
                  <div className="font-medium text-[var(--text-primary)] truncate">
                    {assignedVpn ? assignedVpn.name : 'None assigned'}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {assignedVpn ? 'Export & connect in native VPN app' : 'Not managed by browser'}
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] space-y-2 leading-relaxed">
                <p>
                  <strong className="text-[var(--text-primary)]">How the Sandboxed Virtual Browser works:</strong>{' '}
                  YouTube, Vimeo, Spotify, CodePen, Figma, and SoundCloud open using their official embed players. Other websites are checked automatically—if a site blocks frames via <span className="font-mono">X-Frame-Options</span> or CSP, GEO SPACE opens it in safe <strong className="text-[var(--text-primary)]">Sandbox Reader Mode</strong> with clickable links and zero untrusted remote scripts.
                </p>
                <p>
                  Sites that require personal login cookies, 2FA, or DRM video should be opened in a new tab. Space region tags and virtual GPS do not change your device&apos;s public IP address unless you connect a native VPN client.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setViewMode('proxy')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 transition-opacity"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Open in Sandbox Proxy
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('reader')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)]"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Reader Mode
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('iframe')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)]"
                >
                  <Globe className="w-3.5 h-3.5" />
                  Try Live Frame
                </button>
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleExternal(safeUrl)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open in New Tab
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[var(--accent-emerald)]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied URL' : 'Copy URL'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {app && (
        <DualCloneDialog
          open={cloneModalOpen}
          app={app}
          onClose={() => setCloneModalOpen(false)}
        />
      )}
    </div>
  );
}
