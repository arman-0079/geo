import React, { Suspense, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Copy,
  Download,
  Eraser,
  ExternalLink,
  Globe,
  Info,
  Layers,
  Lock,
  MapPin,
  Navigation,
  Pin,
  Plus,
  RotateCcw,
  Save,
  Search,
  Star,
  Trash2,
  Unlock,
  Wifi,
} from 'lucide-react';
import { useGeoStore } from '../../stores/useGeoStore';
import { ACCENT_META, getAppIcon, getSpaceIcon } from '../../lib/visuals';
import { COUNTRIES, getCountryByIso } from '../../data/countries';
import { APP_CATEGORIES } from '../../data/catalogApps';
import { AppItem } from '../../types/geospace';
import { LiveClock } from '../ui/LiveClock';
import { formatDateInZone, formatNumberForLocale, formatRelativeTime, useGlobalClock } from '../../lib/intl';
import { coordinatesSchema, extractDomain, validateHttpsUrl } from '../../lib/validation';
import { AddAppModal } from '../apps/AddAppModal';
import { DualCloneDialog } from '../apps/DualCloneDialog';
import { PinDialog } from '../security/PinDialog';
import { IpRegionBadge } from '../region/IpRegionBadge';

const MapPreview = React.lazy(() => import('../region/MapPreview'));

type SpaceTab = 'apps' | 'region_vpn' | 'notes' | 'activity' | 'settings';

export function SpaceDetailPage() {
  const spaceId = useGeoStore((s) => s.activeSpaceId);
  const spaces = useGeoStore((s) => s.spaces);
  const allApps = useGeoStore((s) => s.apps);
  const allSlots = useGeoStore((s) => s.appSlots);
  const allNotes = useGeoStore((s) => s.notes);
  const allActivities = useGeoStore((s) => s.activities);
  const vpnProfiles = useGeoStore((s) => s.vpnProfiles);
  const unlockedSpaceIds = useGeoStore((s) => s.unlockedSpaceIds);

  const navigate = useGeoStore((s) => s.navigate);
  const updateSpace = useGeoStore((s) => s.updateSpace);
  const duplicateSpace = useGeoStore((s) => s.duplicateSpace);
  const resetSpace = useGeoStore((s) => s.resetSpace);
  const clearSpaceCache = useGeoStore((s) => s.clearSpaceCache);
  const deleteSpace = useGeoStore((s) => s.deleteSpace);
  const applyRegionToSpace = useGeoStore((s) => s.applyRegionToSpace);
  const assignVpnToSpace = useGeoStore((s) => s.assignVpnToSpace);
  const setSpacePin = useGeoStore((s) => s.setSpacePin);
  const removeSpacePin = useGeoStore((s) => s.removeSpacePin);
  const verifyAndUnlockSpace = useGeoStore((s) => s.verifyAndUnlockSpace);
  const lockSpaceSession = useGeoStore((s) => s.lockSpaceSession);

  const openAppWindow = useGeoStore((s) => s.openAppWindow);
  const openCustomUrlWindow = useGeoStore((s) => s.openCustomUrlWindow);
  const updateApp = useGeoStore((s) => s.updateApp);
  const removeApp = useGeoStore((s) => s.removeApp);
  const reorderApps = useGeoStore((s) => s.reorderApps);
  const createNote = useGeoStore((s) => s.createNote);
  const updateNote = useGeoStore((s) => s.updateNote);
  const deleteNote = useGeoStore((s) => s.deleteNote);
  const pushToast = useGeoStore((s) => s.pushToast);

  const now = useGlobalClock();

  const [tab, setTab] = useState<SpaceTab>('apps');
  const [appSearch, setAppSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [cloneTarget, setCloneTarget] = useState<AppItem | null>(null);
  const [setPinOpen, setSetPinOpen] = useState(false);
  const [noteQuery, setNoteQuery] = useState('');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [activityQuery, setActivityQuery] = useState('');
  const [unlockPin, setUnlockPin] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);

  // Quick open website bar
  const [quickUrl, setQuickUrl] = useState('');
  const [quickUrlError, setQuickUrlError] = useState<string | null>(null);

  const space = spaces.find((s) => s.id === spaceId);

  // Custom geolocation editor draft state synced to active Space
  const [geoLat, setGeoLat] = useState<number>(space?.virtualGps.latitude ?? 0);
  const [geoLng, setGeoLng] = useState<number>(space?.virtualGps.longitude ?? 0);
  const [geoCity, setGeoCity] = useState<string>(space?.virtualGps.city ?? '');
  const [geoLabel, setGeoLabel] = useState<string>(space?.virtualGps.label ?? '');
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geoLocating, setGeoLocating] = useState(false);

  useEffect(() => {
    if (!space) return;
    setGeoLat(space.virtualGps.latitude);
    setGeoLng(space.virtualGps.longitude);
    setGeoCity(space.virtualGps.city);
    setGeoLabel(space.virtualGps.label);
    setGeoError(null);
  }, [space?.id, space?.virtualGps.latitude, space?.virtualGps.longitude, space?.virtualGps.city, space?.virtualGps.label]);

  const spaceApps = useMemo(() => {
    if (!space) return [];
    const q = appSearch.trim().toLowerCase();
    return allApps
      .filter((a) => a.spaceId === space.id)
      .sort((a, b) => a.order - b.order)
      .filter((a) => {
        if (categoryFilter !== 'All' && a.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          a.name.toLowerCase().includes(q) ||
          a.url.toLowerCase().includes(q) ||
          a.category.toLowerCase().includes(q)
        );
      });
  }, [allApps, space, appSearch, categoryFilter]);

  const dockedApps = useMemo(() => {
    if (!space) return [];
    return allApps
      .filter((a) => a.spaceId === space.id && a.pinnedToDock)
      .sort((a, b) => a.order - b.order);
  }, [allApps, space]);

  const spaceNotes = useMemo(() => {
    if (!space) return [];
    const q = noteQuery.trim().toLowerCase();
    return allNotes
      .filter((n) => n.spaceId === space.id)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt)
      .filter((n) => !q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q));
  }, [allNotes, space, noteQuery]);

  const spaceActivities = useMemo(() => {
    if (!space) return [];
    const q = activityQuery.trim().toLowerCase();
    return allActivities
      .filter((a) => a.spaceId === space.id)
      .filter((a) => !q || a.title.toLowerCase().includes(q) || a.detail.toLowerCase().includes(q));
  }, [allActivities, space, activityQuery]);

  if (!space) {
    return (
      <div className="gs-surface rounded-2xl p-10 text-center space-y-3">
        <p className="text-sm font-medium">Space not found</p>
        <button
          type="button"
          onClick={() => navigate('spaces')}
          className="px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white"
        >
          Back to My Spaces
        </button>
      </div>
    );
  }

  const isLocked = Boolean(space.lock?.enabled && !unlockedSpaceIds[space.id]);
  const SpaceIcon = getSpaceIcon(space.icon);
  const accent = ACCENT_META[space.accentColor];
  const selectedNote = spaceNotes.find((n) => n.id === selectedNoteId) ?? spaceNotes[0] ?? null;

  if (isLocked) {
    return (
      <div className="max-w-md mx-auto py-12">
        <div className="gs-surface rounded-2xl p-8 text-center space-y-5">
          <div className={`mx-auto w-12 h-12 rounded-2xl ${accent.bgSoft} ${accent.text} flex items-center justify-center`}>
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              {space.name} is locked
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
              Enter this Space&apos;s PIN to view apps, notes, and settings.
            </p>
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setUnlockError(null);
              const res = await verifyAndUnlockSpace(space.id, unlockPin);
              if (!res.ok) {
                setUnlockError(res.message);
                setUnlockPin('');
              }
            }}
            className="space-y-3"
          >
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              autoFocus
              value={unlockPin}
              onChange={(e) => setUnlockPin(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              className="w-full gs-input rounded-xl px-4 py-2.5 text-center font-mono text-lg tracking-[0.4em] tabular-nums"
            />
            {unlockError && (
              <p className="text-xs text-[var(--accent-rose)] font-medium">{unlockError}</p>
            )}
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => navigate('spaces')}
                className="px-4 py-2 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={unlockPin.length < 4}
                className="px-5 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 disabled:opacity-50"
              >
                Unlock Space
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const moveApp = async (appId: string, dir: -1 | 1) => {
    const ordered = allApps
      .filter((a) => a.spaceId === space.id)
      .sort((a, b) => a.order - b.order)
      .map((a) => a.id);
    const idx = ordered.indexOf(appId);
    const nextIdx = idx + dir;
    if (idx < 0 || nextIdx < 0 || nextIdx >= ordered.length) return;
    [ordered[idx], ordered[nextIdx]] = [ordered[nextIdx], ordered[idx]];
    await reorderApps(space.id, ordered);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="gs-surface rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0">
            <button
              type="button"
              onClick={() => navigate('spaces')}
              aria-label="Back to Spaces"
              className="mt-1 p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className={`w-11 h-11 rounded-xl ${accent.bgSoft} ${accent.text} flex items-center justify-center shrink-0`}>
              <SpaceIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-semibold text-[var(--text-primary)] truncate">
                {space.name}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                {space.flag} {space.countryName} · {space.locale} · {space.timeZone} · {space.status}
              </p>
              {space.description && (
                <p className="text-xs text-[var(--text-muted)] mt-1">{space.description}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="text-right pr-3 border-r border-[var(--border-subtle)] hidden sm:block">
              <LiveClock timeZone={space.timeZone} locale={space.locale} className="text-base font-semibold text-[var(--text-primary)] block" />
              <span className="text-[11px] text-[var(--text-muted)]">
                {formatDateInZone(now, space.timeZone, space.locale)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add App
            </button>
            {space.lock?.enabled && (
              <button
                type="button"
                onClick={() => lockSpaceSession(space.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
              >
                <Lock className="w-3.5 h-3.5" />
                Lock
              </button>
            )}
          </div>
        </div>

        {/* Quick Open Website inside this Space */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setQuickUrlError(null);
            const raw = quickUrl.trim();
            if (!raw) return;
            const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
            const check = validateHttpsUrl(candidate);
            if (!check.valid || !check.normalizedUrl) {
              setQuickUrlError(check.error || 'Enter a valid HTTPS URL.');
              return;
            }
            try {
              await openCustomUrlWindow(space.id, check.normalizedUrl, true);
              setQuickUrl('');
            } catch (err) {
              setQuickUrlError(err instanceof Error ? err.message : 'Unable to open URL.');
            }
          }}
          className="pt-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center gap-2.5"
        >
          <div className="relative flex-1 min-w-0">
            <Globe className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={quickUrl}
              onChange={(e) => {
                setQuickUrl(e.target.value);
                if (quickUrlError) setQuickUrlError(null);
              }}
              placeholder={`Open any website URL inside ${space.flag} ${space.name} (e.g. wikipedia.org)...`}
              className="w-full gs-input rounded-xl pl-9 pr-3 py-2 text-xs font-mono"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--accent-blue)] text-[var(--text-primary)] whitespace-nowrap shrink-0 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[var(--accent-blue)]" />
            Open Website
          </button>
        </form>
        {quickUrlError && (
          <p className="text-[11px] text-[var(--accent-rose)] -mt-3">{quickUrlError}</p>
        )}

        {/* Pinned dock */}
        {dockedApps.length > 0 && (
          <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center gap-2 overflow-x-auto">
            <span className="text-[11px] text-[var(--text-muted)] pr-2 shrink-0">Dock</span>
            {dockedApps.map((app) => {
              const Icon = getAppIcon(app.icon);
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => void openAppWindow(space.id, app.id)}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0 transition-colors"
                >
                  <Icon className={`w-3.5 h-3.5 ${ACCENT_META[app.accentColor].text}`} />
                  {app.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Section tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] w-fit overflow-x-auto max-w-full">
        {(
          [
            { id: 'apps', label: `Apps (${allApps.filter((a) => a.spaceId === space.id).length})` },
            { id: 'region_vpn', label: 'Region & VPN' },
            { id: 'notes', label: `Notes (${spaceNotes.length})` },
            { id: 'activity', label: 'Activity' },
            { id: 'settings', label: 'Space Settings' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              tab === item.id
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* REGION & VPN TAB */}
      {tab === 'region_vpn' && (() => {
        const country = getCountryByIso(space.isoCode);
        const assignedVpn = space.assignedVpnProfileId
          ? vpnProfiles.find((v) => v.id === space.assignedVpnProfileId)
          : undefined;
        const sortedVpns = [...vpnProfiles].sort((a, b) => {
          const aMatch = a.regionIsoCode === space.isoCode ? 0 : 1;
          const bMatch = b.regionIsoCode === space.isoCode ? 0 : 1;
          return aMatch - bMatch;
        });

        const handleSaveCustomGeo = async () => {
          const check = coordinatesSchema.safeParse({ latitude: geoLat, longitude: geoLng });
          if (!check.success) {
            setGeoError(check.error.issues[0]?.message || 'Enter valid latitude (-90..90) and longitude (-180..180).');
            return;
          }
          setGeoError(null);
          await updateSpace(
            space.id,
            {
              virtualGps: {
                latitude: geoLat,
                longitude: geoLng,
                city: geoCity.trim() || country.coordinates.city,
                label: geoLabel.trim() || `${geoCity.trim() || country.coordinates.city}, ${country.name}`,
              },
            },
            `Updated custom virtual geolocation to ${geoLat.toFixed(4)}, ${geoLng.toFixed(4)}`
          );
          pushToast({
            title: 'Custom virtual geolocation saved',
            description: `${geoCity || country.coordinates.city} (${geoLat.toFixed(4)}, ${geoLng.toFixed(4)})`,
            variant: 'success',
          });
        };

        const handleUseBrowserLocation = () => {
          if (typeof navigator === 'undefined' || !navigator.geolocation) {
            setGeoError('Browser geolocation API is unavailable on this device.');
            return;
          }
          setGeoLocating(true);
          setGeoError(null);
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              setGeoLat(Number(pos.coords.latitude.toFixed(4)));
              setGeoLng(Number(pos.coords.longitude.toFixed(4)));
              setGeoCity('Current Device Location');
              setGeoLabel('Detected via browser permission');
              setGeoLocating(false);
            },
            (err) => {
              setGeoError(err.message || 'Location permission denied.');
              setGeoLocating(false);
            },
            { timeout: 8000 }
          );
        };

        const handleExportAssignedVpn = () => {
          if (!assignedVpn?.rawConfig) {
            pushToast({ title: 'No raw config available to export', variant: 'warning' });
            return;
          }
          const blob = new Blob([assignedVpn.rawConfig], { type: 'text/plain;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = assignedVpn.fileName || `${assignedVpn.name}.${assignedVpn.format === 'wireguard' ? 'conf' : 'ovpn'}`;
          a.click();
          URL.revokeObjectURL(url);
          pushToast({ title: `Exported "${assignedVpn.fileName}"`, variant: 'info' });
        };

        return (
          <div className="space-y-5">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
              <Info className="w-4 h-4 text-[var(--accent-cyan)] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                <strong className="text-[var(--text-primary)]">Client-side region & VPN disclosure:</strong>{' '}
                Custom geolocation coordinates and country presets configure GEO SPACE&apos;s own clocks, map, and workspace labels. Standard browser apps cannot spoof physical GPS or start system-level WireGuard/OpenVPN tunnels—link a VPN config below and export it to your native VPN client to route traffic through that country.
              </p>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-start">
              {/* Custom Geolocation + Interactive Map */}
              <div className="xl:col-span-2 gs-surface rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                      Custom Virtual Geolocation
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      Click anywhere on the map or enter custom coordinates for {space.name}.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={geoLocating}
                    onClick={handleUseBrowserLocation}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] disabled:opacity-50"
                  >
                    <Navigation className="w-3.5 h-3.5 text-[var(--accent-blue)]" />
                    {geoLocating ? 'Locating...' : 'Use my location'}
                  </button>
                </div>

                <Suspense
                  fallback={
                    <div className="h-[280px] rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-center text-xs text-[var(--text-muted)]">
                      Loading map preview...
                    </div>
                  }
                >
                  <MapPreview
                    latitude={geoLat}
                    longitude={geoLng}
                    label={`${geoCity || country.coordinates.city} (Virtual Profile)`}
                    onSelectCoordinates={(lat, lng) => {
                      setGeoLat(lat);
                      setGeoLng(lng);
                      setGeoCity('Custom Pin');
                      setGeoLabel(`Pinned in ${country.name}`);
                      setGeoError(null);
                    }}
                  />
                </Suspense>

                <div className="flex flex-wrap gap-1.5">
                  {country.cities.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => {
                        setGeoLat(c.latitude);
                        setGeoLng(c.longitude);
                        setGeoCity(c.name);
                        setGeoLabel(`${c.name}, ${country.name}`);
                        setGeoError(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <MapPin className="w-3 h-3" />
                      {c.name}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setGeoLat(country.coordinates.latitude);
                      setGeoLng(country.coordinates.longitude);
                      setGeoCity(country.coordinates.city);
                      setGeoLabel(`${country.coordinates.city}, ${country.name}`);
                      setGeoError(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset to default
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Latitude</label>
                    <input
                      type="number"
                      step="0.0001"
                      value={geoLat}
                      onChange={(e) => setGeoLat(Number(e.target.value))}
                      className="w-full gs-input rounded-lg px-3 py-2 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Longitude</label>
                    <input
                      type="number"
                      step="0.0001"
                      value={geoLng}
                      onChange={(e) => setGeoLng(Number(e.target.value))}
                      className="w-full gs-input rounded-lg px-3 py-2 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">City / area name</label>
                    <input
                      type="text"
                      value={geoCity}
                      onChange={(e) => setGeoCity(e.target.value)}
                      placeholder="e.g. Tokyo Shibuya, Austin"
                      className="w-full gs-input rounded-lg px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Custom label</label>
                    <input
                      type="text"
                      value={geoLabel}
                      onChange={(e) => setGeoLabel(e.target.value)}
                      placeholder="Optional note for this location"
                      className="w-full gs-input rounded-lg px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                {geoError && <p className="text-xs text-[var(--accent-rose)]">{geoError}</p>}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleSaveCustomGeo()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save Custom Geolocation
                  </button>
                </div>
              </div>

              {/* Country & Assigned VPN Profile */}
              <div className="space-y-5">
                <div className="gs-surface rounded-2xl p-5 space-y-4">
                  <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    Country & locale
                  </h3>
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Region country</label>
                    <select
                      value={space.isoCode}
                      onChange={(e) => void applyRegionToSpace(space.id, e.target.value)}
                      className="w-full gs-input rounded-lg px-3 py-2 text-xs"
                    >
                      {COUNTRIES.map((c) => (
                        <option key={c.isoCode} value={c.isoCode}>
                          {c.flag} {c.name} ({c.isoCode})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 gap-3">
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">Time zone (IANA)</label>
                      <select
                        value={space.timeZone}
                        onChange={(e) =>
                          void updateSpace(space.id, { timeZone: e.target.value }, `Changed time zone to ${e.target.value}`)
                        }
                        className="w-full gs-input rounded-lg px-3 py-2 text-xs font-mono"
                      >
                        {country.timeZones.map((tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">Locale (BCP 47)</label>
                      <input
                        type="text"
                        defaultValue={space.locale}
                        key={`locale-${space.id}-${space.locale}`}
                        onBlur={(e) => {
                          const v = e.target.value.trim();
                          if (v && v !== space.locale) void updateSpace(space.id, { locale: v });
                        }}
                        className="w-full gs-input rounded-lg px-3 py-2 text-xs font-mono"
                      />
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] space-y-1 tabular-nums">
                    <div className="flex justify-between">
                      <span>Local clock</span>
                      <LiveClock timeZone={space.timeZone} locale={space.locale} className="text-[var(--text-primary)]" />
                    </div>
                    <div className="flex justify-between">
                      <span>Currency sample</span>
                      <span className="font-mono text-[var(--text-primary)]">
                        {formatNumberForLocale(1299.5, space.locale, space.currencyCode)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="gs-surface rounded-2xl p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <Wifi className="w-4 h-4 text-[var(--accent-cyan)]" />
                    <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                      Region VPN Connection Profile
                    </h3>
                  </div>

                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      Assigned VPN profile for {space.flag} {space.countryName}
                    </label>
                    <select
                      value={space.assignedVpnProfileId ?? ''}
                      onChange={(e) => void assignVpnToSpace(space.id, e.target.value || null)}
                      className="w-full gs-input rounded-lg px-3 py-2 text-xs"
                    >
                      <option value="">None assigned</option>
                      {sortedVpns.map((v) => {
                        const vc = v.regionIsoCode ? getCountryByIso(v.regionIsoCode) : null;
                        return (
                          <option key={v.id} value={v.id}>
                            {vc ? `${vc.flag} ` : ''}{v.name} ({v.format === 'wireguard' ? 'WG' : 'OVPN'})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {assignedVpn ? (
                    <div className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] space-y-2 text-xs">
                      <div className="font-medium text-[var(--text-primary)] truncate">
                        {assignedVpn.name}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--text-secondary)] truncate">
                        {assignedVpn.serverSummary}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        Status: Saved config · Connect via native {assignedVpn.format === 'wireguard' ? 'WireGuard' : 'OpenVPN'} app
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleExportAssignedVpn}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[var(--accent-blue)] text-white hover:opacity-90"
                        >
                          <Download className="w-3 h-3" />
                          Export config
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate('network')}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)]"
                        >
                          View details
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      No VPN config assigned to this Space yet. Import a WireGuard (.conf) or OpenVPN (.ovpn) config or generate a country starter template in VPN & Network.
                    </p>
                  )}

                  <IpRegionBadge
                    space={space}
                    variant="panel"
                    onOpenVpnSettings={() => navigate('network')}
                  />

                  <button
                    type="button"
                    onClick={() => navigate('network')}
                    className="w-full px-3 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] transition-colors"
                  >
                    Manage / Create VPN Profiles
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* APPS TAB */}
      {tab === 'apps' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={appSearch}
                onChange={(e) => setAppSearch(e.target.value)}
                placeholder="Search apps in this Space..."
                className="w-full gs-input rounded-xl pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <div className="flex items-center gap-1 overflow-x-auto pb-1">
              {APP_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap shrink-0 transition-colors ${
                    categoryFilter === cat
                      ? 'bg-[var(--bg-active)] text-[var(--accent-blue)] font-medium'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {spaceApps.length === 0 ? (
            <div className="gs-surface rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm font-medium text-[var(--text-primary)]">No applications here yet</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Add catalog apps or custom HTTPS bookmarks to build this Space&apos;s launcher.
              </p>
              <button
                type="button"
                onClick={() => setAddModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                Add App
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {spaceApps.map((app, index) => {
                const Icon = getAppIcon(app.icon);
                const appAccent = ACCENT_META[app.accentColor];
                const slotCount = allSlots.filter((sl) => sl.appId === app.id).length;

                return (
                  <div
                    key={app.id}
                    className="gs-surface rounded-2xl p-4 flex flex-col justify-between gap-4 hover:border-[var(--border-strong)] transition-colors"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className={`w-10 h-10 rounded-xl ${appAccent.bgSoft} ${appAccent.text} flex items-center justify-center shrink-0`}>
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                              {app.name}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] truncate">
                              {app.category} · {extractDomain(app.url)}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void updateApp(app.id, { isFavorite: !app.isFavorite })}
                          aria-label="Toggle favorite"
                          className={`p-1 rounded ${app.isFavorite ? 'text-[var(--accent-amber)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
                        >
                          <Star className="w-4 h-4" fill={app.isFavorite ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                      {app.description && (
                        <p className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                          {app.description}
                        </p>
                      )}
                      <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                        {slotCount} / 3 slots · {app.lastOpenedAt ? `Opened ${formatRelativeTime(app.lastOpenedAt, now)}` : 'Not opened yet'}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openAppWindow(space.id, app.id)}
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
                          Slots
                        </button>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          title={app.pinnedToDock ? 'Unpin from dock' : 'Pin to dock'}
                          onClick={() => void updateApp(app.id, { pinnedToDock: !app.pinnedToDock })}
                          className={`p-1.5 rounded-lg hover:bg-[var(--bg-hover)] ${app.pinnedToDock ? 'text-[var(--accent-blue)]' : 'text-[var(--text-muted)]'}`}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === 0}
                          title="Move earlier"
                          onClick={() => void moveApp(app.id, -1)}
                          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === spaceApps.length - 1}
                          title="Move later"
                          onClick={() => void moveApp(app.id, 1)}
                          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Remove app"
                          onClick={() => void removeApp(app.id)}
                          className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent-rose)] hover:bg-[var(--bg-hover)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* NOTES TAB */}
      {tab === 'notes' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-h-[420px]">
          <div className="gs-surface rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={noteQuery}
                  onChange={(e) => setNoteQuery(e.target.value)}
                  placeholder="Search notes..."
                  className="w-full gs-input rounded-lg pl-8 pr-2.5 py-1.5 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={async () => {
                  const n = await createNote(space.id, 'New Note', '');
                  setSelectedNoteId(n.id);
                }}
                className="p-2 rounded-lg bg-[var(--accent-blue)] text-white hover:opacity-90 shrink-0"
                aria-label="Create note"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-1.5 max-h-[400px]">
              {spaceNotes.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] text-center py-8">
                  No notes yet. Click + to write your first note.
                </p>
              ) : (
                spaceNotes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => setSelectedNoteId(n.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-colors ${
                      selectedNote?.id === n.id
                        ? 'border-[var(--accent-blue)] bg-[var(--bg-active)]'
                        : 'border-transparent hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {n.title || 'Untitled Note'}
                      </span>
                      {n.pinned && <Pin className="w-3 h-3 text-[var(--accent-amber)] shrink-0" />}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                      {n.content || 'Empty note'}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-2 gs-surface rounded-2xl p-5 flex flex-col gap-3">
            {selectedNote ? (
              <>
                <div className="flex items-center justify-between gap-3">
                  <input
                    key={`title-${selectedNote.id}`}
                    type="text"
                    defaultValue={selectedNote.title}
                    onBlur={(e) => void updateNote(selectedNote.id, { title: e.target.value })}
                    placeholder="Note title"
                    className="flex-1 bg-transparent font-display text-base font-semibold text-[var(--text-primary)] focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void updateNote(selectedNote.id, { pinned: !selectedNote.pinned })}
                      className={`p-1.5 rounded-lg hover:bg-[var(--bg-hover)] ${selectedNote.pinned ? 'text-[var(--accent-amber)]' : 'text-[var(--text-secondary)]'}`}
                      title={selectedNote.pinned ? 'Unpin note' : 'Pin note'}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void deleteNote(selectedNote.id);
                        setSelectedNoteId(null);
                      }}
                      className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-rose)] hover:bg-[var(--bg-hover)]"
                      title="Delete note"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <textarea
                  key={`body-${selectedNote.id}`}
                  defaultValue={selectedNote.content}
                  onChange={(e) => void updateNote(selectedNote.id, { content: e.target.value })}
                  placeholder="Write notes using plain text or Markdown syntax. Autosaves locally to IndexedDB..."
                  className="flex-1 min-h-[280px] w-full bg-[var(--bg-main)] border border-[var(--border-subtle)] rounded-xl p-3.5 text-sm leading-relaxed text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-blue)] font-mono"
                />
                <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  Autosaved locally · Updated {formatRelativeTime(selectedNote.updatedAt, now)}
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center py-14 text-center space-y-3">
                <p className="text-sm text-[var(--text-secondary)]">Select a note or create a new one.</p>
                <button
                  type="button"
                  onClick={async () => {
                    const n = await createNote(space.id, 'Workspace Notes', '');
                    setSelectedNoteId(n.id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Note
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ACTIVITY TAB */}
      {tab === 'activity' && (
        <div className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={activityQuery}
              onChange={(e) => setActivityQuery(e.target.value)}
              placeholder="Filter activity..."
              className="w-full gs-input rounded-xl pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <div className="gs-surface rounded-2xl overflow-hidden">
            {spaceActivities.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-[var(--text-secondary)]">
                No activity recorded for this Space yet.
              </div>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {spaceActivities.map((act) => (
                  <li key={act.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--text-primary)]">{act.title}</p>
                      <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{act.detail}</p>
                    </div>
                    <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap shrink-0 tabular-nums">
                      {formatRelativeTime(act.timestamp, now)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* SETTINGS TAB */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="gs-surface rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              General & region
            </h3>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Space name</label>
              <input
                type="text"
                defaultValue={space.name}
                onBlur={(e) => {
                  const v = e.target.value.trim();
                  if (v && v !== space.name) void updateSpace(space.id, { name: v });
                }}
                className="w-full gs-input rounded-xl px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Description</label>
              <input
                type="text"
                defaultValue={space.description}
                onBlur={(e) => void updateSpace(space.id, { description: e.target.value.trim() }, 'Updated description')}
                className="w-full gs-input rounded-xl px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-secondary)] mb-1">Country preset</label>
              <select
                value={space.isoCode}
                onChange={(e) => void applyRegionToSpace(space.id, e.target.value)}
                className="w-full gs-input rounded-xl px-3.5 py-2 text-sm"
              >
                {COUNTRIES.map((c) => (
                  <option key={c.isoCode} value={c.isoCode}>
                    {c.flag} {c.name} ({c.defaultTimeZone})
                  </option>
                ))}
              </select>
            </div>
            <div className="text-xs text-[var(--text-muted)] pt-1 tabular-nums">
              Formatted sample: {formatNumberForLocale(12345.67, space.locale, space.currencyCode)} · GPS {space.virtualGps.latitude.toFixed(3)}, {space.virtualGps.longitude.toFixed(3)} (virtual)
            </div>
          </div>

          <div className="gs-surface rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Security & lifecycle
            </h3>
            <div className="flex flex-wrap gap-2">
              {space.lock?.enabled ? (
                <>
                  <button
                    type="button"
                    onClick={() => setSetPinOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Change PIN
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeSpacePin(space.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Remove PIN
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setSetPinOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Enable Space PIN
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  const copy = await duplicateSpace(space.id, true);
                  if (copy) navigate('space-detail', copy.id);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
              >
                <Copy className="w-3.5 h-3.5" />
                Duplicate Space
              </button>
              <button
                type="button"
                onClick={() => void clearSpaceCache(space.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear Metadata Cache
              </button>
              <button
                type="button"
                onClick={() => {
                  void resetSpace(space.id);
                  pushToast({ title: 'Space reset complete', variant: 'info' });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--accent-amber)]/30 text-[var(--accent-amber)]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Space
              </button>
              <button
                type="button"
                onClick={() => void deleteSpace(space.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[var(--accent-rose)]/12 border border-[var(--accent-rose)]/30 text-[var(--accent-rose)]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Space
              </button>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              Browser-side locking is an in-app access barrier rather than OS-level encryption. Clearing metadata cache only clears GEO SPACE records—never external website cookies.
            </p>
          </div>
        </div>
      )}

      <AddAppModal open={addModalOpen} spaceId={space.id} onClose={() => setAddModalOpen(false)} />
      <DualCloneDialog open={Boolean(cloneTarget)} app={cloneTarget} onClose={() => setCloneTarget(null)} />
      <PinDialog
        open={setPinOpen}
        mode="set"
        title={`Set PIN for "${space.name}"`}
        onClose={() => setSetPinOpen(false)}
        onSubmitPin={async (pin) => {
          await setSpacePin(space.id, pin);
          return { ok: true, message: 'PIN saved' };
        }}
      />
    </div>
  );
}
