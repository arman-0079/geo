import { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Layers,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  ShieldAlert,
  Wifi,
  X,
} from 'lucide-react';
import { useGeoStore } from '../../stores/useGeoStore';
import { ACCENT_META, getAppIcon, getSpaceIcon } from '../../lib/visuals';
import { LiveClock } from '../ui/LiveClock';
import { extractDomain, isDuplicateAppUrl, validateHttpsUrl } from '../../lib/validation';
import { DualCloneDialog } from './DualCloneDialog';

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
  const [attemptEmbed, setAttemptEmbed] = useState(false);
  const [embedBlockedNotice, setEmbedBlockedNotice] = useState(false);
  const [copied, setCopied] = useState(false);
  const [cloneModalOpen, setCloneModalOpen] = useState(false);
  const [addressDraft, setAddressDraft] = useState('');
  const [addressError, setAddressError] = useState<string | null>(null);

  const space = activeWindow ? spaces.find((s) => s.id === activeWindow.spaceId) : undefined;
  const app = activeWindow?.appId ? apps.find((a) => a.id === activeWindow.appId) : undefined;
  const slot = activeWindow?.slotId ? appSlots.find((sl) => sl.id === activeWindow.slotId) : undefined;
  const targetUrl = slot?.customUrlOverride || app?.url || activeWindow?.customUrl || '';

  useEffect(() => {
    setAttemptEmbed(Boolean(activeWindow?.autoEmbed));
    setEmbedBlockedNotice(false);
    setAddressDraft(targetUrl);
    setAddressError(null);
  }, [activeWindow?.spaceId, activeWindow?.appId, activeWindow?.slotId, activeWindow?.customUrl, activeWindow?.autoEmbed, targetUrl]);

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

  const check = validateHttpsUrl(targetUrl);
  const safeUrl = check.valid && check.normalizedUrl ? check.normalizedUrl : null;
  const SpaceIcon = getSpaceIcon(space.icon);
  const AppIcon = app ? getAppIcon(app.icon) : Globe;
  const domain = extractDomain(targetUrl);
  const displayTitle = app?.name ?? domain;
  const alreadySavedInSpace = safeUrl
    ? isDuplicateAppUrl(spaceApps.map((a) => a.url), safeUrl)
    : true;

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

  const handleNavigateUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddressError(null);
    const trimmed = addressDraft.trim();
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const res = validateHttpsUrl(candidate);
    if (!res.valid || !res.normalizedUrl) {
      setAddressError(res.error || 'Enter a valid HTTPS URL.');
      return;
    }
    try {
      await openCustomUrlWindow(space.id, res.normalizedUrl, attemptEmbed);
    } catch (err) {
      setAddressError(err instanceof Error ? err.message : 'Unable to open URL.');
    }
  };

  const handleSaveCurrentUrl = async () => {
    if (!safeUrl || alreadySavedInSpace) return;
    await addAppToSpace({
      spaceId: space.id,
      name: domain.split('.')[0] ? domain.split('.')[0].charAt(0).toUpperCase() + domain.split('.')[0].slice(1) : domain,
      url: safeUrl,
      description: `Saved from ${space.name} browser window`,
      category: 'Custom',
      icon: 'globe',
      accentColor: space.accentColor,
      pinnedToDock: false,
    });
    pushToast({ title: `Saved ${domain} to ${space.name}`, variant: 'success' });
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
          {/* Live region Space switcher */}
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
            aria-label="Close app window"
            className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-rose)] hover:bg-[var(--bg-hover)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Address Bar & Slot / VPN strip */}
      <div className="px-3 sm:px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-main)] flex flex-col lg:flex-row lg:items-center justify-between gap-2 shrink-0">
        <form onSubmit={handleNavigateUrl} className="flex items-center gap-2 flex-1 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Globe className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={addressDraft}
              onChange={(e) => {
                setAddressDraft(e.target.value);
                if (addressError) setAddressError(null);
              }}
              placeholder="Enter any https:// website URL to open inside this Space..."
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

        <div className="flex items-center gap-3 overflow-x-auto text-[11px] shrink-0">
          {slotsForApp.length > 0 && (
            <div className="flex items-center gap-1">
              {slotsForApp.map((sl) => (
                <button
                  key={sl.id}
                  type="button"
                  onClick={() => app && void openAppWindow(space.id, app.id, sl.id, attemptEmbed)}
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

          <button
            type="button"
            onClick={() => {
              closeAppWindow();
              navigate('network');
            }}
            className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
            title="Manage VPN profiles for this region"
          >
            <Wifi className="w-3.5 h-3.5 text-[var(--accent-cyan)]" />
            <span>
              {assignedVpn
                ? `VPN: ${assignedVpn.name} (native app)`
                : 'No VPN assigned'}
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
      {spaceApps.length > 0 && (
        <div className="px-3 sm:px-4 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/50 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {spaceApps.slice(0, 8).map((item) => {
            const Icon = getAppIcon(item.icon);
            const active = item.id === app?.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => void openAppWindow(space.id, item.id, undefined, attemptEmbed)}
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
      <div className="flex-1 overflow-y-auto flex flex-col">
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
        ) : attemptEmbed ? (
          <div className="flex-1 flex flex-col relative">
            <div className="px-4 py-2 bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-[var(--text-secondary)]">
                {embedBlockedNotice
                  ? `If ${domain} refuses to connect or stays blank, the site blocks embedded frames via X-Frame-Options or CSP.`
                  : `Embedded preview inside ${space.flag} ${space.name} · Virtual GPS (${space.virtualGps.latitude.toFixed(2)}, ${space.virtualGps.longitude.toFixed(2)}) does not spoof the site's IP or GPS.`}
              </span>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setAttemptEmbed(false)}
                  className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
                >
                  Show launch card
                </button>
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void recordExternalLaunch(space.id, app?.id, slot?.id, safeUrl)}
                  className="font-medium text-[var(--accent-blue)] hover:underline whitespace-nowrap"
                >
                  Open in new tab
                </a>
              </div>
            </div>
            <iframe
              key={`${space.id}-${safeUrl}`}
              src={safeUrl}
              title={displayTitle}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              referrerPolicy="no-referrer"
              className="flex-1 w-full bg-white"
              onLoad={() => setEmbedBlockedNotice(true)}
              onError={() => setEmbedBlockedNotice(true)}
            />
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center p-6">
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
                  <strong className="text-[var(--text-primary)]">Honest browser limits:</strong>{' '}
                  Many websites ({domain}) block iframe embedding using <span className="font-mono">X-Frame-Options</span> or CSP headers. GEO SPACE&apos;s region, virtual GPS, and VPN profile tags do not automatically change your public IP address, browser geolocation API, or cookies for external sites.
                </p>
                <p>
                  To browse a site from another country&apos;s IP, export and activate that region&apos;s WireGuard/OpenVPN config in your native VPN client first, then open the website below.
                </p>
              </div>

              {slot?.notes && (
                <div className="text-xs text-[var(--text-secondary)]">
                  <span className="text-[var(--text-muted)]">Slot note: </span>
                  {slot.notes}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setAttemptEmbed(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 transition-opacity"
                >
                  <Globe className="w-3.5 h-3.5" />
                  Open Inside Window
                </button>
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void recordExternalLaunch(space.id, app?.id, slot?.id, safeUrl)}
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

              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleMinimize}
                  className="text-xs text-[var(--accent-blue)] hover:underline"
                >
                  Return to {space.name}
                </button>
                <span className="text-[11px] text-[var(--text-muted)]">
                  rel=&quot;noopener noreferrer&quot;
                </span>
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
