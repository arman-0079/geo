import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Lock,
  Plus,
  Shield,
  Wifi,
} from 'lucide-react';
import { useGeoStore } from '../../stores/useGeoStore';
import { STARTER_TEMPLATES } from '../../data/starterTemplates';
import { getCountryByIso } from '../../data/countries';
import { ACCENT_META, getSpaceIcon } from '../../lib/visuals';
import { estimateBrowserStorage } from '../../db/database';
import { formatBytes, formatDateInZone, formatRelativeTime, useGlobalClock } from '../../lib/intl';
import { LiveClock } from '../ui/LiveClock';

export function OverviewPage() {
  const spaces = useGeoStore((s) => s.spaces);
  const apps = useGeoStore((s) => s.apps);
  const appSlots = useGeoStore((s) => s.appSlots);
  const vpnProfiles = useGeoStore((s) => s.vpnProfiles);
  const activities = useGeoStore((s) => s.activities);
  const preferences = useGeoStore((s) => s.preferences);
  const navigate = useGeoStore((s) => s.navigate);
  const openCreateWizard = useGeoStore((s) => s.openCreateWizard);
  const createSpace = useGeoStore((s) => s.createSpace);
  const now = useGlobalClock();

  const [storageEst, setStorageEst] = useState<{ usage: number; supported: boolean }>({
    usage: 0,
    supported: false,
  });
  const [creatingTemplate, setCreatingTemplate] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    estimateBrowserStorage().then((est) => {
      if (alive) setStorageEst({ usage: est.usageBytes, supported: est.supported });
    });
    return () => {
      alive = false;
    };
  }, [spaces.length, apps.length, activities.length]);

  const metrics = useMemo(() => {
    const active = spaces.filter((s) => s.status === 'active').length;
    const paused = spaces.filter((s) => s.status === 'paused').length;
    const locked = spaces.filter((s) => Boolean(s.lock?.enabled)).length;
    const primarySpace = spaces[0];
    const defaultCountry = getCountryByIso(preferences.defaultCountryIso);
    return {
      totalSpaces: spaces.length,
      active,
      paused,
      locked,
      totalApps: apps.length,
      totalSlots: appSlots.length,
      vpnCount: vpnProfiles.length,
      regionLabel: primarySpace ? `${primarySpace.flag} ${primarySpace.countryName}` : `${defaultCountry.flag} ${defaultCountry.name}`,
      timeZone: primarySpace ? primarySpace.timeZone : defaultCountry.defaultTimeZone,
      locale: primarySpace ? primarySpace.locale : defaultCountry.locale,
    };
  }, [spaces, apps.length, appSlots.length, vpnProfiles.length, preferences.defaultCountryIso]);

  const handleQuickTemplate = async (templateId: string) => {
    const tpl = STARTER_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl || creatingTemplate) return;
    setCreatingTemplate(templateId);
    try {
      const space = await createSpace({
        name: tpl.name,
        description: tpl.description,
        icon: tpl.icon,
        accentColor: tpl.accentColor,
        isoCode: tpl.countryIso,
        locale: tpl.locale,
        appCatalogIds: tpl.appCatalogIds,
        templateId: tpl.id,
      });
      navigate('space-detail', space.id);
    } finally {
      setCreatingTemplate(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Intro hero bar */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)] text-balance">
            Your browser workspaces, organized locally.
          </h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            Create independent Spaces with dedicated app launchers, dual slot metadata, regional clocks, virtual GPS profiles, and encrypted backups—persisted right in your browser.
          </p>
        </div>
        <div className="flex items-center gap-5 shrink-0 gs-surface rounded-xl px-4 py-3">
          <div>
            <div className="text-[11px] text-[var(--text-muted)]">Selected region</div>
            <div className="text-sm font-medium text-[var(--text-primary)] whitespace-nowrap mt-0.5">
              {metrics.regionLabel}
            </div>
          </div>
          <div className="w-px h-8 bg-[var(--border-subtle)]" />
          <div>
            <div className="text-[11px] text-[var(--text-muted)]">Local time</div>
            <div className="text-sm font-medium text-[var(--text-primary)] whitespace-nowrap mt-0.5">
              <LiveClock timeZone={metrics.timeZone} locale={metrics.locale} />
            </div>
          </div>
        </div>
      </section>

      {/* Persisted KPI Strip */}
      <section
        aria-label="Workspace metrics"
        className="grid grid-cols-2 md:grid-cols-4 gap-px bg-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-2xl overflow-hidden"
      >
        {[
          { label: 'Total Spaces', value: metrics.totalSpaces, sub: `${metrics.active} active · ${metrics.paused} paused` },
          { label: 'Locked Spaces', value: metrics.locked, sub: 'PBKDF2 PIN protected' },
          { label: 'Saved Apps & Slots', value: metrics.totalApps, sub: `${metrics.totalSlots} configurable slots` },
          {
            label: 'IndexedDB Storage',
            value: storageEst.supported ? formatBytes(storageEst.usage) : 'Local',
            sub: `${metrics.vpnCount} VPN profile${metrics.vpnCount === 1 ? '' : 's'}`,
          },
        ].map((item) => (
          <div key={item.label} className="bg-[var(--bg-surface)] px-5 py-4">
            <div className="text-xs text-[var(--text-muted)]">{item.label}</div>
            <div className="font-display text-2xl font-semibold text-[var(--text-primary)] tabular-nums mt-1">
              {item.value}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)] mt-1 tabular-nums truncate">
              {item.sub}
            </div>
          </div>
        ))}
      </section>

      {/* Starter Templates (prominent on first launch, accessible anytime) */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              {spaces.length === 0 ? 'Start with a Space template' : 'Starter templates'}
            </h3>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Region presets configure GEO SPACE&apos;s own clocks and locale only—they do not alter your IP address or browser identity.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openCreateWizard(null)}
            className="text-xs font-medium text-[var(--accent-blue)] hover:underline whitespace-nowrap shrink-0"
          >
            Custom wizard
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {STARTER_TEMPLATES.map((tpl) => {
            const country = getCountryByIso(tpl.countryIso);
            const accent = ACCENT_META[tpl.accentColor];
            const Icon = getSpaceIcon(tpl.icon);
            const isBusy = creatingTemplate === tpl.id;
            return (
              <div
                key={tpl.id}
                className="gs-surface rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-[var(--border-strong)] transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className={`w-9 h-9 rounded-xl ${accent.bgSoft} ${accent.text} flex items-center justify-center shrink-0`}>
                      <Icon className="w-4.5 h-4.5" />
                    </div>
                    <span className="text-xs text-[var(--text-muted)] whitespace-nowrap">
                      {country.flag} {country.isoCode}
                    </span>
                  </div>
                  <div>
                    <h4 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                      {tpl.name}
                    </h4>
                    <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                      {tpl.description}
                    </p>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {country.name} · {tpl.locale} · {tpl.appCatalogIds.length} apps
                  </div>
                </div>
                <button
                  type="button"
                  disabled={Boolean(creatingTemplate)}
                  onClick={() => void handleQuickTemplate(tpl.id)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] transition-colors disabled:opacity-60"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {isBusy ? 'Creating...' : `Create ${tpl.name}`}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Main split: Spaces list + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <section className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Your Spaces
            </h3>
            {spaces.length > 0 && (
              <button
                type="button"
                onClick={() => navigate('spaces')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-blue)] hover:underline"
              >
                View all
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {spaces.length === 0 ? (
            <div className="gs-surface rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No Spaces created yet
              </p>
              <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto leading-relaxed">
                Pick one of the starter templates above or open the wizard to configure your first independent workspace.
              </p>
              <button
                type="button"
                onClick={() => openCreateWizard(null)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 transition-opacity"
              >
                <Plus className="w-3.5 h-3.5" />
                Create your first Space
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {spaces.slice(0, 6).map((space) => {
                const Icon = getSpaceIcon(space.icon);
                const accent = ACCENT_META[space.accentColor];
                const spaceAppCount = apps.filter((a) => a.spaceId === space.id).length;
                const slotCount = appSlots.filter((sl) => sl.spaceId === space.id).length;
                return (
                  <button
                    key={space.id}
                    type="button"
                    onClick={() => navigate('space-detail', space.id)}
                    className="text-left gs-surface rounded-2xl p-4 hover:border-[var(--border-strong)] transition-colors space-y-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-9 h-9 rounded-xl ${accent.bgSoft} ${accent.text} flex items-center justify-center shrink-0`}>
                          <Icon className="w-4.5 h-4.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-sm font-semibold text-[var(--text-primary)] truncate">
                            {space.name}
                          </div>
                          <div className="text-xs text-[var(--text-muted)] truncate">
                            {space.flag} {space.countryName} · {space.status}
                          </div>
                        </div>
                      </div>
                      {space.lock?.enabled && (
                        <Lock className="w-3.5 h-3.5 text-[var(--accent-amber)] shrink-0 mt-1" aria-label="PIN locked" />
                      )}
                    </div>
                    <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] pt-2 border-t border-[var(--border-subtle)] tabular-nums">
                      <span>{spaceAppCount} apps · {slotCount} slots</span>
                      <LiveClock timeZone={space.timeZone} locale={space.locale} withSeconds={false} className="text-[var(--text-primary)]" />
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {formatDateInZone(now, space.timeZone, space.locale)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Quick links row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('network')}
              className="gs-surface rounded-xl px-4 py-3 text-left hover:border-[var(--border-strong)] transition-colors flex items-center gap-3"
            >
              <Wifi className="w-4 h-4 text-[var(--accent-cyan)] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-[var(--text-primary)]">VPN & Diagnostics</div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">{vpnProfiles.length} saved profiles</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => navigate('security')}
              className="gs-surface rounded-xl px-4 py-3 text-left hover:border-[var(--border-strong)] transition-colors flex items-center gap-3"
            >
              <Shield className="w-4 h-4 text-[var(--accent-violet)] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-[var(--text-primary)]">Security Center</div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  {preferences.globalPin?.enabled ? 'App PIN enabled' : 'Configure PIN lock'}
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => navigate('storage')}
              className="gs-surface rounded-xl px-4 py-3 text-left hover:border-[var(--border-strong)] transition-colors flex items-center gap-3"
            >
              <Clock className="w-4 h-4 text-[var(--accent-amber)] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-[var(--text-primary)]">Backups & Restore</div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">AES-256-GCM exports</div>
              </div>
            </button>
          </div>
        </section>

        {/* Recent activity timeline */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Recent activity
            </h3>
            <span className="text-xs text-[var(--text-muted)] tabular-nums">
              {activities.length} logged
            </span>
          </div>
          <div className="gs-surface rounded-2xl overflow-hidden">
            {activities.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-[var(--text-secondary)]">
                Actions such as creating Spaces, adding apps, cloning slots, or running backups appear here.
              </div>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)] max-h-[420px] overflow-y-auto">
                {activities.slice(0, 12).map((act) => (
                  <li key={act.id} className="px-4 py-3 hover:bg-[var(--bg-hover)]/60 transition-colors">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-medium text-[var(--text-primary)] leading-snug">
                        {act.title}
                      </p>
                      <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap shrink-0 tabular-nums">
                        {formatRelativeTime(act.timestamp, now)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                      {act.detail}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
