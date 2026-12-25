import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  BookmarkPlus,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Tv,
  Wifi,
} from 'lucide-react';
import { Space, AppItem, AppSlot, VPNProfile } from '../../types/geospace';
import { ACCENT_META, getAppIcon } from '../../lib/visuals';
import { LiveClock } from '../ui/LiveClock';
import { extractDomain, isDuplicateAppUrl, validateHttpsUrl } from '../../lib/validation';
import { resolveOfficialEmbed } from '../../lib/embedAdapter';
import { fetchJsonSafely, resolveOmniboxInput } from '../../lib/browserApi';
import { YouTubeRegionBrowser } from './YouTubeRegionBrowser';
import { ReaderBrowserView } from './ReaderBrowserView';
import { ProxyBrowserView } from './ProxyBrowserView';
import { WebSearchResultsView } from './WebSearchResultsView';
import { IpRegionBadge } from '../region/IpRegionBadge';

export type BrowserViewMode = 'start' | 'search' | 'probing' | 'embed' | 'youtube' | 'iframe' | 'proxy' | 'reader' | 'card';

export interface BrowserTabState {
  id: string;
  spaceId: string;
  appId?: string;
  slotId?: string;
  url: string;
  searchQuery?: string;
  title: string;
  history: string[];
  historyIndex: number;
  viewMode: BrowserViewMode;
  probeReason: string | null;
  reloadNonce: number;
}

interface ProbeResult {
  frameable: boolean;
  blockReason: string | null;
  status?: number;
  finalUrl?: string;
  error?: string;
}

interface BrowserPaneProps {
  tab: BrowserTabState;
  spaces: Space[];
  apps: AppItem[];
  appSlots: AppSlot[];
  vpnProfiles: VPNProfile[];
  compact?: boolean;
  syncActionLabel?: string;
  onSyncToOther?: () => void;
  onUpdateTab: (patch: Partial<BrowserTabState>) => void;
  onNavigateUrl: (url: string, opts?: { title?: string; fromProxy?: boolean }) => void;
  onExternalLaunch: (spaceId: string, url: string, appId?: string, slotId?: string) => void;
  onSaveUrlToSpace: (spaceId: string, url: string) => void;
  onOpenVpnSettings: () => void;
}

const QUICK_SITES = [
  { name: 'YouTube', url: 'https://www.youtube.com/', desc: 'Regional video browser' },
  { name: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/World_Wide_Web', desc: 'Open encyclopedia' },
  { name: 'GitHub', url: 'https://github.com/', desc: 'Sandbox proxy demo' },
  { name: 'Hacker News', url: 'https://news.ycombinator.com/', desc: 'Tech headlines' },
];

export function BrowserPane({
  tab,
  spaces,
  apps,
  appSlots,
  vpnProfiles,
  compact = false,
  syncActionLabel,
  onSyncToOther,
  onUpdateTab,
  onNavigateUrl,
  onExternalLaunch,
  onSaveUrlToSpace,
  onOpenVpnSettings,
}: BrowserPaneProps) {
  const [addressDraft, setAddressDraft] = useState(tab.url);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const space = spaces.find((s) => s.id === tab.spaceId) || spaces[0];
  const app = tab.appId ? apps.find((a) => a.id === tab.appId) : undefined;
  const slot = tab.slotId ? appSlots.find((sl) => sl.id === tab.slotId) : undefined;
  const spaceApps = space
    ? apps.filter((a) => a.spaceId === space.id).sort((a, b) => a.order - b.order)
    : [];
  const slotsForApp = app
    ? appSlots.filter((sl) => sl.appId === app.id).sort((a, b) => a.slotNumber - b.slotNumber)
    : [];
  const assignedVpn = space?.assignedVpnProfileId
    ? vpnProfiles.find((v) => v.id === space.assignedVpnProfileId)
    : undefined;

  useEffect(() => {
    setAddressDraft(tab.url);
    setAddressError(null);
  }, [tab.id, tab.url]);

  // Automatically detect best sandbox mode when tab is in 'probing'
  useEffect(() => {
    if (!tab.url || tab.viewMode !== 'probing') return;
    const check = validateHttpsUrl(tab.url);
    if (!check.valid || !check.normalizedUrl) {
      onUpdateTab({ viewMode: 'card' });
      return;
    }

    const resolved = resolveOfficialEmbed(check.normalizedUrl);
    if (resolved.kind === 'youtube-browse') {
      onUpdateTab({
        viewMode: 'youtube',
        probeReason: null,
        title: resolved.searchQuery ? `YouTube: ${resolved.searchQuery}` : 'YouTube',
      });
      return;
    }
    if (resolved.kind === 'embed' && resolved.embedUrl) {
      onUpdateTab({
        viewMode: 'embed',
        probeReason: resolved.note || null,
        title: resolved.platformName || extractDomain(check.normalizedUrl),
      });
      return;
    }

    const controller = new AbortController();
    const runProbe = async () => {
      try {
        const result = await fetchJsonSafely<ProbeResult>(
          `/api/browser/probe?url=${encodeURIComponent(check.normalizedUrl!)}`,
          controller.signal
        );
        if (!result.ok) {
          if (result.backendUnavailable) {
            onUpdateTab({ viewMode: 'card', probeReason: null });
            return;
          }
          onUpdateTab({
            viewMode: 'proxy',
            probeReason: result.error || 'Opening in Sandbox Proxy.',
          });
          return;
        }
        if (result.data.frameable) {
          onUpdateTab({ viewMode: 'iframe', probeReason: null });
        } else {
          onUpdateTab({
            viewMode: 'proxy',
            probeReason: result.data.blockReason || 'Site blocks embedded frames.',
          });
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        onUpdateTab({ viewMode: 'proxy', probeReason: 'Opening in Sandbox Proxy.' });
      }
    };

    void runProbe();
    return () => controller.abort();
  }, [tab.id, tab.url, tab.viewMode, tab.reloadNonce, onUpdateTab]);

  const handleProxiedNavigate = useCallback(
    (nextUrl: string, title?: string) => {
      onNavigateUrl(nextUrl, { title, fromProxy: true });
    },
    [onNavigateUrl]
  );

  if (!space) return null;

  const check = tab.url ? validateHttpsUrl(tab.url) : { valid: true, warnings: [] };
  const safeUrl = tab.url && check.valid && check.normalizedUrl ? check.normalizedUrl : null;
  const embedInfo = safeUrl ? resolveOfficialEmbed(safeUrl) : { kind: 'direct' as const };
  const domain = safeUrl ? extractDomain(safeUrl) : '';
  const alreadySavedInSpace = safeUrl
    ? isDuplicateAppUrl(spaceApps.map((a) => a.url), safeUrl)
    : true;
  const AppIcon = app ? getAppIcon(app.icon) : Globe;

  const canGoBack = tab.historyIndex > 0;
  const canGoForward = tab.historyIndex >= 0 && tab.historyIndex < tab.history.length - 1;

  const handleBack = () => {
    if (!canGoBack) return;
    const nextIdx = tab.historyIndex - 1;
    const nextUrl = tab.history[nextIdx];
    onUpdateTab({
      historyIndex: nextIdx,
      url: nextUrl,
      title: extractDomain(nextUrl),
      viewMode: 'probing',
      probeReason: null,
    });
  };

  const handleForward = () => {
    if (!canGoForward) return;
    const nextIdx = tab.historyIndex + 1;
    const nextUrl = tab.history[nextIdx];
    onUpdateTab({
      historyIndex: nextIdx,
      url: nextUrl,
      title: extractDomain(nextUrl),
      viewMode: 'probing',
      probeReason: null,
    });
  };

  const handleReload = () => {
    if (!safeUrl) return;
    const nextMode =
      tab.viewMode === 'proxy' || tab.viewMode === 'reader' || tab.viewMode === 'youtube' || tab.viewMode === 'embed' || tab.viewMode === 'iframe'
        ? tab.viewMode
        : 'probing';
    onUpdateTab({ reloadNonce: tab.reloadNonce + 1, viewMode: nextMode });
  };

  const handleSubmitUrl = (e: FormEvent) => {
    e.preventDefault();
    setAddressError(null);
    const resolved = resolveOmniboxInput(addressDraft);
    if (resolved.kind === 'empty') return;

    if (resolved.kind === 'search') {
      if (tab.viewMode === 'youtube') {
        onNavigateUrl(`https://www.youtube.com/results?search_query=${encodeURIComponent(resolved.query)}`, {
          title: `YouTube: ${resolved.query}`,
        });
      } else {
        onUpdateTab({
          viewMode: 'search',
          searchQuery: resolved.query,
          title: `Search: ${resolved.query}`,
          probeReason: null,
        });
      }
      return;
    }

    const res = validateHttpsUrl(resolved.url);
    if (!res.valid || !res.normalizedUrl) {
      setAddressError(res.error || 'Enter a valid HTTPS URL or search query.');
      return;
    }
    onNavigateUrl(res.normalizedUrl, { title: resolved.title });
  };

  const handleCopy = async () => {
    if (!safeUrl) return;
    try {
      await navigator.clipboard.writeText(safeUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard errors in restricted frames
    }
  };

  const handleOpenYouTube = () => {
    if (embedInfo.kind === 'youtube-browse' || embedInfo.videoId) {
      onUpdateTab({ viewMode: 'youtube', probeReason: null });
    } else {
      onNavigateUrl('https://www.youtube.com/', { title: 'YouTube' });
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[var(--bg-main)]">
      {/* Pane Space & Region strip */}
      <div className="px-2.5 sm:px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/80 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <select
            value={space.id}
            onChange={(e) => {
              const nextSpaceId = e.target.value;
              onUpdateTab({
                spaceId: nextSpaceId,
                reloadNonce: tab.url ? tab.reloadNonce + 1 : tab.reloadNonce,
              });
            }}
            aria-label="Region Space for this pane"
            className="gs-input rounded-md px-2 py-1 text-[11px] font-medium max-w-[170px] truncate"
          >
            {spaces.map((sp) => (
              <option key={sp.id} value={sp.id}>
                {sp.flag} {sp.name} ({sp.isoCode})
              </option>
            ))}
          </select>
          {!compact && (
            <LiveClock
              timeZone={space.timeZone}
              locale={space.locale}
              withSeconds={false}
              className="hidden lg:inline text-[11px] text-[var(--text-secondary)] shrink-0"
            />
          )}
          <span className="hidden xl:inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] whitespace-nowrap shrink-0">
            <MapPin className="w-3 h-3" />
            {space.virtualGps.city}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <IpRegionBadge space={space} onOpenVpnSettings={onOpenVpnSettings} />

          {onSyncToOther && safeUrl && (
            <button
              type="button"
              onClick={onSyncToOther}
              title={syncActionLabel || 'Open this URL in the other pane'}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] whitespace-nowrap"
            >
              <ArrowRightLeft className="w-3 h-3" />
              <span className="hidden sm:inline">Mirror URL</span>
            </button>
          )}

          {!alreadySavedInSpace && safeUrl && (
            <button
              type="button"
              onClick={() => onSaveUrlToSpace(space.id, safeUrl)}
              title={`Save ${domain} to ${space.name}`}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] whitespace-nowrap"
            >
              <BookmarkPlus className="w-3 h-3" />
              {!compact && <span className="hidden sm:inline">Save</span>}
            </button>
          )}
        </div>
      </div>

      {/* Address bar & mode switcher */}
      <div className="px-2.5 sm:px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-main)] flex flex-col xl:flex-row xl:items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1 flex-1 min-w-0">
          <button
            type="button"
            onClick={handleBack}
            disabled={!canGoBack}
            aria-label="Back"
            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:pointer-events-none shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleForward}
            disabled={!canGoForward}
            aria-label="Forward"
            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:pointer-events-none shrink-0"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleReload}
            disabled={!safeUrl}
            aria-label="Reload"
            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${tab.viewMode === 'probing' ? 'animate-spin' : ''}`} />
          </button>

          <form onSubmit={handleSubmitUrl} className="flex items-center gap-1.5 flex-1 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Globe className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={addressDraft}
                onChange={(e) => {
                  setAddressDraft(e.target.value);
                  if (addressError) setAddressError(null);
                }}
                placeholder="Enter https:// URL (youtube.com, github.com, wikipedia.org)..."
                className="w-full gs-input rounded-lg pl-8 pr-2.5 py-1.5 text-[11px] font-mono"
              />
            </div>
            <button
              type="submit"
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 whitespace-nowrap shrink-0"
            >
              Go
            </button>
          </form>
        </div>

        {/* Mode bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto text-[11px] shrink-0">
          {safeUrl && (
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (embedInfo.kind === 'embed' && embedInfo.embedUrl) {
                    onUpdateTab({ viewMode: 'embed' });
                  } else if (embedInfo.kind === 'youtube-browse') {
                    onUpdateTab({ viewMode: 'youtube' });
                  } else {
                    onUpdateTab({ viewMode: 'iframe' });
                  }
                }}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                  tab.viewMode === 'embed' || tab.viewMode === 'iframe' || tab.viewMode === 'probing'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {embedInfo.kind === 'embed' ? embedInfo.platformName || 'Embed' : 'Live'}
              </button>
              <button
                type="button"
                onClick={() => onUpdateTab({ viewMode: 'proxy' })}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                  tab.viewMode === 'proxy'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <ShieldCheck className="w-3 h-3" />
                Proxy
              </button>
              <button
                type="button"
                onClick={handleOpenYouTube}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                  tab.viewMode === 'youtube'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Tv className="w-3 h-3" />
                YT
              </button>
              <button
                type="button"
                onClick={() => onUpdateTab({ viewMode: 'reader' })}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                  tab.viewMode === 'reader'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <BookOpen className="w-3 h-3" />
                Reader
              </button>
              <button
                type="button"
                onClick={() => onUpdateTab({ viewMode: 'card' })}
                className={`px-2 py-0.5 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors ${
                  tab.viewMode === 'card'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Info
              </button>
            </div>
          )}

          {!compact && (
            <button
              type="button"
              onClick={onOpenVpnSettings}
              className="hidden sm:inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0 pl-1"
              title="Manage VPN profiles"
            >
              <Wifi className="w-3 h-3 text-[var(--accent-cyan)]" />
              <span>{assignedVpn ? assignedVpn.name : 'No VPN'}</span>
            </button>
          )}
        </div>
      </div>

      {addressError && (
        <div className="px-3 py-1 bg-[var(--accent-rose)]/10 border-b border-[var(--accent-rose)]/25 text-[11px] text-[var(--accent-rose)] shrink-0">
          {addressError}
        </div>
      )}

      {/* Dual slots strip when active app has cloned slots */}
      {slotsForApp.length > 1 && app && (
        <div className="px-3 py-1 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/40 flex items-center gap-1 overflow-x-auto shrink-0">
          {slotsForApp.map((sl) => (
            <button
              key={sl.id}
              type="button"
              onClick={() => {
                const slotUrl = sl.customUrlOverride || app.url;
                onUpdateTab({ slotId: sl.id });
                onNavigateUrl(slotUrl, { title: `${app.name} (${sl.label})` });
              }}
              className={`px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap ${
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

      {/* Pane body */}
      <div className="flex-1 overflow-hidden flex flex-col min-h-0">
        {tab.viewMode === 'search' && tab.searchQuery ? (
          <WebSearchResultsView
            query={tab.searchQuery}
            space={space}
            onOpenUrl={(targetUrl, title) => onNavigateUrl(targetUrl, { title })}
            onExternalLaunch={(extUrl) => onExternalLaunch(space.id, extUrl, tab.appId, tab.slotId)}
          />
        ) : !tab.url || tab.viewMode === 'start' ? (
          <div className="flex-1 overflow-y-auto p-5 sm:p-8">
            <div className="max-w-2xl mx-auto space-y-6">
              <div className="text-center space-y-1.5">
                <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  {space.flag} {space.name} New Tab
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Enter any HTTPS URL above or pick a site below to browse inside this isolated Space.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {QUICK_SITES.map((item) => (
                  <button
                    key={item.url}
                    type="button"
                    onClick={() => onNavigateUrl(item.url, { title: item.name })}
                    className="p-3.5 rounded-xl gs-surface hover:border-[var(--border-strong)] text-left transition-colors space-y-0.5"
                  >
                    <div className="text-xs font-semibold text-[var(--text-primary)]">{item.name}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{item.desc}</div>
                  </button>
                ))}
              </div>

              {spaceApps.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Saved in {space.name}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {spaceApps.map((item) => {
                      const Icon = getAppIcon(item.icon);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            onUpdateTab({ appId: item.id, slotId: undefined });
                            onNavigateUrl(item.url, { title: item.name });
                          }}
                          className="flex items-center gap-2.5 p-2.5 rounded-xl gs-surface hover:border-[var(--border-strong)] text-left min-w-0"
                        >
                          <div className={`w-7 h-7 rounded-lg ${ACCENT_META[item.accentColor].bgSoft} ${ACCENT_META[item.accentColor].text} flex items-center justify-center shrink-0`}>
                            <Icon className="w-3.5 h-3.5" />
                          </div>
                          <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                            {item.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : !safeUrl ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="max-w-md w-full gs-surface rounded-2xl p-6 text-center space-y-3">
              <ShieldAlert className="w-8 h-8 text-[var(--accent-rose)] mx-auto" />
              <h3 className="font-display text-base font-semibold">Blocked unsafe URL</h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                {check.error || 'Only verified HTTPS destinations may be opened.'}
              </p>
            </div>
          </div>
        ) : tab.viewMode === 'probing' ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-[var(--text-secondary)]">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-blue)]" />
            <p className="text-xs">Checking sandbox compatibility for {domain}...</p>
          </div>
        ) : tab.viewMode === 'youtube' ? (
          <YouTubeRegionBrowser
            space={space}
            initialQuery={embedInfo.searchQuery || ''}
            initialVideoId={embedInfo.videoId}
            onExternalLaunch={(extUrl) => onExternalLaunch(space.id, extUrl, tab.appId, tab.slotId)}
            onUrlChange={(newUrl) => {
              setAddressDraft(newUrl);
              onUpdateTab({ url: newUrl, title: newUrl.includes('watch?v=') ? 'YouTube Video' : 'YouTube' });
            }}
          />
        ) : tab.viewMode === 'embed' && embedInfo.embedUrl ? (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-3 py-1.5 bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
              <span className="text-[var(--text-secondary)] truncate">
                {embedInfo.note || `Official ${embedInfo.platformName} embed`}
              </span>
              <div className="flex items-center gap-3 shrink-0">
                {embedInfo.platformName?.startsWith('YouTube') && (
                  <button
                    type="button"
                    onClick={() => onUpdateTab({ viewMode: 'youtube' })}
                    className="text-[var(--accent-cyan)] hover:underline whitespace-nowrap"
                  >
                    Browse videos
                  </button>
                )}
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onExternalLaunch(space.id, safeUrl, tab.appId, tab.slotId)}
                  className="font-medium text-[var(--accent-blue)] hover:underline whitespace-nowrap"
                >
                  Open full site
                </a>
              </div>
            </div>
            <iframe
              key={`${space.id}-${embedInfo.embedUrl}-${tab.reloadNonce}`}
              src={embedInfo.embedUrl}
              title={tab.title || domain}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="flex-1 w-full bg-black border-0"
            />
          </div>
        ) : tab.viewMode === 'proxy' ? (
          <ProxyBrowserView
            url={safeUrl}
            locale={space.locale}
            blockReason={tab.probeReason}
            reloadNonce={tab.reloadNonce}
            onProxiedNavigate={handleProxiedNavigate}
            onSwitchToReader={() => onUpdateTab({ viewMode: 'reader' })}
            onSwitchToLiveFrame={() => onUpdateTab({ viewMode: 'iframe' })}
            onExternalLaunch={(extUrl) => onExternalLaunch(space.id, extUrl, tab.appId, tab.slotId)}
          />
        ) : tab.viewMode === 'reader' ? (
          <ReaderBrowserView
            url={safeUrl}
            locale={space.locale}
            autoSwitchedReason={tab.probeReason}
            onNavigate={(nextUrl) => onNavigateUrl(nextUrl)}
            onExternalLaunch={(extUrl) => onExternalLaunch(space.id, extUrl, tab.appId, tab.slotId)}
            onTryDirectEmbed={() => onUpdateTab({ viewMode: 'iframe' })}
          />
        ) : tab.viewMode === 'iframe' ? (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-3 py-1.5 bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
              <span className="text-[var(--text-secondary)] truncate">
                Live frame · If blank, switch to Proxy or Reader.
              </span>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => onUpdateTab({ viewMode: 'proxy' })}
                  className="text-[var(--accent-emerald)] hover:underline whitespace-nowrap"
                >
                  Proxy
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTab({ viewMode: 'reader' })}
                  className="text-[var(--accent-cyan)] hover:underline whitespace-nowrap"
                >
                  Reader
                </button>
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onExternalLaunch(space.id, safeUrl, tab.appId, tab.slotId)}
                  className="font-medium text-[var(--accent-blue)] hover:underline whitespace-nowrap"
                >
                  New tab
                </a>
              </div>
            </div>
            <iframe
              key={`${space.id}-${safeUrl}-${tab.reloadNonce}`}
              src={safeUrl}
              title={tab.title || domain}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
              referrerPolicy="no-referrer"
              className="flex-1 w-full bg-white border-0"
            />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto flex items-center justify-center p-5">
            <div className="max-w-lg w-full gs-surface rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-3.5">
                <div className={`w-11 h-11 rounded-xl ${app ? ACCENT_META[app.accentColor].bgSoft : ACCENT_META[space.accentColor].bgSoft} ${app ? ACCENT_META[app.accentColor].text : ACCENT_META[space.accentColor].text} flex items-center justify-center shrink-0`}>
                  <AppIcon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-base font-semibold text-[var(--text-primary)] truncate">
                    {tab.title || domain}
                  </h2>
                  <p className="text-[11px] text-[var(--text-muted)] font-mono truncate">{safeUrl}</p>
                </div>
              </div>

              <IpRegionBadge space={space} variant="panel" onOpenVpnSettings={onOpenVpnSettings} />

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onUpdateTab({ viewMode: 'proxy' })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Sandbox Proxy
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTab({ viewMode: 'reader' })}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Reader
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateTab({ viewMode: 'iframe' })}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                >
                  <Globe className="w-3.5 h-3.5" />
                  Live Frame
                </button>
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onExternalLaunch(space.id, safeUrl, tab.appId, tab.slotId)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  New Tab
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[var(--accent-emerald)]" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
