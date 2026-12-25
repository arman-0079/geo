import React, { Suspense, useMemo, useState } from 'react';
import {
  Check,
  Info,
  MapPin,
  RotateCcw,
  Save,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import { COUNTRIES, REGION_GROUPS, getCountryByIso } from '../../data/countries';
import { useGeoStore } from '../../stores/useGeoStore';
import {
  formatDateInZone,
  formatNumberForLocale,
  getTimeZoneOffsetLabel,
  useGlobalClock,
} from '../../lib/intl';
import { LiveClock } from '../ui/LiveClock';
import { coordinatesSchema } from '../../lib/validation';

const MapPreview = React.lazy(() => import('./MapPreview'));

export function RegionGeoPage() {
  const spaces = useGeoStore((s) => s.spaces);
  const regionProfiles = useGeoStore((s) => s.regionProfiles);
  const favoriteCountries = useGeoStore((s) => s.preferences.favoriteCountries);
  const toggleFavoriteCountry = useGeoStore((s) => s.toggleFavoriteCountry);
  const applyRegionToSpace = useGeoStore((s) => s.applyRegionToSpace);
  const saveRegionProfile = useGeoStore((s) => s.saveRegionProfile);
  const deleteRegionProfile = useGeoStore((s) => s.deleteRegionProfile);
  const pushToast = useGeoStore((s) => s.pushToast);

  const now = useGlobalClock();

  const [query, setQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<string>('All');
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const [selectedIso, setSelectedIso] = useState<string>('IN');
  const selectedCountry = getCountryByIso(selectedIso);
  const [selectedTz, setSelectedTz] = useState<string>(selectedCountry.defaultTimeZone);
  const [selectedLocale, setSelectedLocale] = useState<string>(selectedCountry.locale);
  const [lat, setLat] = useState<number>(selectedCountry.coordinates.latitude);
  const [lng, setLng] = useState<number>(selectedCountry.coordinates.longitude);
  const [cityLabel, setCityLabel] = useState<string>(selectedCountry.coordinates.city);
  const [targetSpaceId, setTargetSpaceId] = useState<string>('');
  const [coordError, setCoordError] = useState<string | null>(null);
  const [profileName, setProfileName] = useState('');

  const effectiveSpaceId = targetSpaceId || spaces[0]?.id || '';

  const filteredCountries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return COUNTRIES.filter((c) => {
      if (onlyFavorites && !favoriteCountries.includes(c.isoCode)) return false;
      if (regionFilter !== 'All' && c.regionGroup !== regionFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.isoCode.toLowerCase().includes(q) ||
        c.defaultLanguage.toLowerCase().includes(q) ||
        c.defaultTimeZone.toLowerCase().includes(q) ||
        c.cities.some((city) => city.name.toLowerCase().includes(q))
      );
    });
  }, [query, regionFilter, onlyFavorites, favoriteCountries]);

  const handleSelectCountry = (isoCode: string) => {
    const c = getCountryByIso(isoCode);
    setSelectedIso(c.isoCode);
    setSelectedTz(c.defaultTimeZone);
    setSelectedLocale(c.locale);
    setLat(c.coordinates.latitude);
    setLng(c.coordinates.longitude);
    setCityLabel(c.coordinates.city);
    setCoordError(null);
  };

  const handleApplyToSpace = async () => {
    const check = coordinatesSchema.safeParse({ latitude: lat, longitude: lng });
    if (!check.success) {
      setCoordError(check.error.issues[0]?.message || 'Invalid coordinates');
      return;
    }
    setCoordError(null);
    if (!effectiveSpaceId) {
      pushToast({ title: 'Create a Space first to apply a region', variant: 'warning' });
      return;
    }
    await applyRegionToSpace(effectiveSpaceId, selectedCountry.isoCode, {
      locale: selectedLocale.trim() || selectedCountry.locale,
      timeZone: selectedTz,
      virtualGps: {
        latitude: lat,
        longitude: lng,
        city: cityLabel || selectedCountry.coordinates.city,
        label: `${cityLabel || selectedCountry.coordinates.city}, ${selectedCountry.name}`,
      },
    });
  };

  const handleSaveProfile = async () => {
    const check = coordinatesSchema.safeParse({ latitude: lat, longitude: lng });
    if (!check.success) {
      setCoordError(check.error.issues[0]?.message || 'Invalid coordinates');
      return;
    }
    setCoordError(null);
    await saveRegionProfile({
      name: profileName.trim() || `${selectedCountry.name} — ${cityLabel}`,
      isoCode: selectedCountry.isoCode,
      countryName: selectedCountry.name,
      flag: selectedCountry.flag,
      language: selectedCountry.defaultLanguage,
      locale: selectedLocale.trim() || selectedCountry.locale,
      timeZone: selectedTz,
      dateFormat: selectedCountry.dateFormat,
      numberFormat: selectedCountry.numberFormat,
      currencyCode: selectedCountry.currencyCode,
      virtualGps: {
        latitude: lat,
        longitude: lng,
        city: cityLabel,
        label: `${cityLabel}, ${selectedCountry.name}`,
      },
      isFavorite: false,
    });
    setProfileName('');
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
          Region & Virtual GPS Profiles
        </h2>
        <p className="text-xs text-[var(--text-secondary)] max-w-3xl leading-relaxed">
          Configure locale formatting, IANA time zones, and GEO SPACE virtual coordinates across {COUNTRIES.length} countries.
        </p>
      </div>

      {/* Honest limitation banner */}
      <div className="flex items-start gap-3 p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
        <Info className="w-4 h-4 text-[var(--accent-cyan)] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-[var(--text-primary)]">Virtual profile notice:</strong>{' '}
          These coordinates, locales, and clocks apply strictly inside GEO SPACE. They do not spoof your device&apos;s physical GPS, external websites&apos; geolocation API, public IP address, or network location.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Country catalog */}
        <section className="xl:col-span-2 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search country, city, language, or time zone..."
                className="w-full gs-input rounded-xl pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => setOnlyFavorites((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                onlyFavorites
                  ? 'border-[var(--accent-amber)]/40 bg-[var(--accent-amber)]/12 text-[var(--accent-amber)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              <Star className="w-3.5 h-3.5" fill={onlyFavorites ? 'currentColor' : 'none'} />
              Favorites
            </button>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-1">
            {REGION_GROUPS.map((group) => (
              <button
                key={group}
                type="button"
                onClick={() => setRegionFilter(group)}
                className={`px-2.5 py-1.5 rounded-lg text-xs whitespace-nowrap shrink-0 transition-colors ${
                  regionFilter === group
                    ? 'bg-[var(--bg-active)] text-[var(--accent-blue)] font-medium'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                {group}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredCountries.map((c) => {
              const active = c.isoCode === selectedIso;
              const isFav = favoriteCountries.includes(c.isoCode);
              return (
                <div
                  key={c.isoCode}
                  onClick={() => handleSelectCountry(c.isoCode)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') handleSelectCountry(c.isoCode);
                  }}
                  className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer space-y-2 ${
                    active
                      ? 'border-[var(--accent-blue)] bg-[var(--bg-active)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {c.flag} {c.name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                        {c.isoCode} · {c.locale} · {c.currencyCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Toggle favorite country"
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleFavoriteCountry(c.isoCode);
                      }}
                      className={`p-1 rounded ${isFav ? 'text-[var(--accent-amber)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'}`}
                    >
                      <Star className="w-3.5 h-3.5" fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-[var(--border-subtle)]">
                    <span className="text-[var(--text-muted)] text-[11px] truncate">
                      {getTimeZoneOffsetLabel(c.defaultTimeZone, now)}
                    </span>
                    <LiveClock
                      timeZone={c.defaultTimeZone}
                      locale={c.locale}
                      withSeconds={false}
                      className="text-[var(--text-primary)]"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Geo Profile Editor + Map */}
        <section className="gs-surface rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                {selectedCountry.flag} {selectedCountry.name}
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                {formatDateInZone(now, selectedTz, selectedLocale)}
              </p>
            </div>
            <LiveClock timeZone={selectedTz} locale={selectedLocale} className="text-sm font-semibold text-[var(--text-primary)]" />
          </div>

          <Suspense
            fallback={
              <div className="h-[280px] rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex items-center justify-center text-xs text-[var(--text-muted)]">
                Loading map preview...
              </div>
            }
          >
            <MapPreview
              latitude={lat}
              longitude={lng}
              label={`${cityLabel} (Virtual Profile)`}
              onSelectCoordinates={(newLat, newLng) => {
                setLat(newLat);
                setLng(newLng);
                setCityLabel('Custom Pin');
              }}
            />
          </Suspense>

          {/* City presets */}
          <div className="flex flex-wrap gap-1.5">
            {selectedCountry.cities.map((city) => (
              <button
                key={city.name}
                type="button"
                onClick={() => {
                  setLat(city.latitude);
                  setLng(city.longitude);
                  setCityLabel(city.name);
                  setCoordError(null);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <MapPin className="w-3 h-3" />
                {city.name}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleSelectCountry(selectedCountry.isoCode)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Latitude</label>
              <input
                type="number"
                step="0.0001"
                value={lat}
                onChange={(e) => setLat(Number(e.target.value))}
                className="w-full gs-input rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Longitude</label>
              <input
                type="number"
                step="0.0001"
                value={lng}
                onChange={(e) => setLng(Number(e.target.value))}
                className="w-full gs-input rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Time zone</label>
              <select
                value={selectedTz}
                onChange={(e) => setSelectedTz(e.target.value)}
                className="w-full gs-input rounded-lg px-2 py-1.5 text-xs font-mono"
              >
                {selectedCountry.timeZones.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[var(--text-muted)] mb-1">Locale</label>
              <input
                type="text"
                value={selectedLocale}
                onChange={(e) => setSelectedLocale(e.target.value)}
                className="w-full gs-input rounded-lg px-2.5 py-1.5 text-xs font-mono"
              />
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] space-y-1 tabular-nums">
            <div>Number sample: <span className="font-mono text-[var(--text-primary)]">{formatNumberForLocale(123456.78, selectedLocale)}</span></div>
            <div>Currency sample: <span className="font-mono text-[var(--text-primary)]">{formatNumberForLocale(1299.5, selectedLocale, selectedCountry.currencyCode)}</span></div>
          </div>

          {coordError && <p className="text-xs text-[var(--accent-rose)]">{coordError}</p>}

          {/* Apply to Space */}
          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2.5">
            <label className="block text-[11px] text-[var(--text-muted)]">Apply to Space</label>
            <div className="flex gap-2">
              <select
                value={effectiveSpaceId}
                onChange={(e) => setTargetSpaceId(e.target.value)}
                disabled={spaces.length === 0}
                className="flex-1 gs-input rounded-lg px-2.5 py-2 text-xs min-w-0"
              >
                {spaces.length === 0 ? (
                  <option>No Spaces created yet</option>
                ) : (
                  spaces.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.flag} {sp.name}
                    </option>
                  ))
                )}
              </select>
              <button
                type="button"
                disabled={spaces.length === 0}
                onClick={() => void handleApplyToSpace()}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                Apply
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                placeholder="Save preset name..."
                className="flex-1 gs-input rounded-lg px-2.5 py-1.5 text-xs min-w-0"
              />
              <button
                type="button"
                onClick={() => void handleSaveProfile()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] whitespace-nowrap shrink-0"
              >
                <Save className="w-3 h-3" />
                Save
              </button>
            </div>
          </div>

          {regionProfiles.length > 0 && (
            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">Saved presets</div>
              {regionProfiles.map((rp) => (
                <div key={rp.id} className="flex items-center justify-between gap-2 text-xs py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedIso(rp.isoCode);
                      setSelectedTz(rp.timeZone);
                      setSelectedLocale(rp.locale);
                      setLat(rp.virtualGps.latitude);
                      setLng(rp.virtualGps.longitude);
                      setCityLabel(rp.virtualGps.city);
                    }}
                    className="text-left text-[var(--text-primary)] hover:text-[var(--accent-blue)] truncate"
                  >
                    {rp.flag} {rp.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => void deleteRegionProfile(rp.id)}
                    aria-label="Delete saved preset"
                    className="p-1 text-[var(--text-muted)] hover:text-[var(--accent-rose)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
