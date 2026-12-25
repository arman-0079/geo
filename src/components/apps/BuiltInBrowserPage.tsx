import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Compass,
  ExternalLink,
  Globe,
  Search,
  ShieldCheck,
  Tv,
} from 'lucide-react';
import { useGeoStore } from '../../stores/useGeoStore';
import { ACCENT_META, getAppIcon } from '../../lib/visuals';
import { resolveOmniboxInput } from '../../lib/browserApi';
import { validateHttpsUrl } from '../../lib/validation';
import { IpRegionBadge } from '../region/IpRegionBadge';

const POPULAR_SITES = [
  { name: 'YouTube', url: 'https://www.youtube.com/', desc: 'Regional video search & HD player', tag: 'Video' },
  { name: 'Wikipedia', url: 'https://en.wikipedia.org/', desc: 'Open encyclopedia & articles', tag: 'Live / Reader' },
  { name: 'GitHub', url: 'https://github.com/', desc: 'Code repositories & docs', tag: 'Proxy' },
  { name: 'Hacker News', url: 'https://news.ycombinator.com/', desc: 'Daily tech discussions', tag: 'Proxy' },
  { name: 'BBC News', url: 'https://www.bbc.com/news', desc: 'Global news headlines', tag: 'Proxy / Reader' },
  { name: 'MDN Docs', url: 'https://developer.mozilla.org/', desc: 'Web documentation', tag: 'Proxy / Reader' },
  { name: 'Reddit', url: 'https://www.reddit.com/', desc: 'Communities & threads', tag: 'New Tab / Proxy' },
  { name: 'Spotify', url: 'https://open.spotify.com/', desc: 'Music & podcast embeds', tag: 'Embed' },
];

export function BuiltInBrowserPage() {
  const spaces = useGeoStore((s) => s.spaces);
  const apps = useGeoStore((s) => s.apps);
  const openAppWindow = useGeoStore((s) => s.openAppWindow);
  const openCustomUrlWindow = useGeoStore((s) => s.openCustomUrlWindow);
  const navigate = useGeoStore((s) => s.navigate);

  const [selectedSpaceId, setSelectedSpaceId] = useState<string>(spaces[0]?.id || '');
  const [omnibox, setOmnibox] = useState('');
  const [error, setError] = useState<string | null>(null);

  const activeSpace = spaces.find((s) => s.id === selectedSpaceId) || spaces[0];
  const spaceApps = activeSpace
    ? apps.filter((a) => a.spaceId === activeSpace.id).sort((a, b) => a.order - b.order)
    : [];

  const launchTarget = async (raw: string) => {
    if (!activeSpace) return;
    setError(null);
    const resolved = resolveOmniboxInput(raw);
    if (resolved.kind === 'empty') {
      await openCustomUrlWindow(activeSpace.id, 'https://www.youtube.com/', true);
      return;
    }
    if (resolved.kind === 'search') {
      await openCustomUrlWindow(
        activeSpace.id,
        `https://www.youtube.com/results?search_query=${encodeURIComponent(resolved.query)}`,
        true
      );
      return;
    }
    const check = validateHttpsUrl(resolved.url);
    if (!check.valid || !check.normalizedUrl) {
      setError(check.error || 'Enter a valid HTTPS website address or search term.');
      return;
    }
    await openCustomUrlWindow(activeSpace.id, check.normalizedUrl, true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void launchTarget(omnibox);
  };

  if (!activeSpace) {
    return (
      <div className="max-w-xl mx-auto gs-surface rounded-2xl p-8 text-center space-y-3 mt-10">
        <Compass className="w-8 h-8 text-[var(--accent-blue)] mx-auto" />
        <h2 className="font-display text-lg font-semibold">Create a Space first</h2>
        <p className="text-xs text-[var(--text-secondary)]">
          Add your first regional Space to launch websites inside the built-in browser.
        </p>
        <button
          type="button"
          onClick={() => navigate('spaces')}
          className="px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white"
        >
          Go to My Spaces
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-8">
      {/* Hero omnibox card */}
      <section className="gs-surface rounded-2xl p-6 sm:p-8 space-y-5 relative overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-blue)]/15 border border-[var(--accent-blue)]/30 text-[var(--accent-blue)] flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">
                Built-In Virtual Browser
              </h1>
              <p className="text-xs text-[var(--text-secondary)]">
                Multi-tab browsing, Split View, YouTube playback, Sandbox Proxy &amp; Reader Mode.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={activeSpace.id}
              onChange={(e) => setSelectedSpaceId(e.target.value)}
              aria-label="Choose region Space"
              className="gs-input rounded-lg px-3 py-1.5 text-xs font-medium"
            >
              {spaces.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.flag} {sp.name} ({sp.isoCode})
                </option>
              ))}
            </select>
            <IpRegionBadge space={activeSpace} onOpenVpnSettings={() => navigate('network')} />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={omnibox}
                onChange={(e) => {
                  setOmnibox(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Type any website (youtube, github.com, bbc.com) or search query..."
                className="w-full gs-input rounded-xl pl-10 pr-4 py-3 text-sm"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 whitespace-nowrap shrink-0"
            >
              Open Browser
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
          {error && <p className="text-xs text-[var(--accent-rose)]">{error}</p>}
        </form>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => void openCustomUrlWindow(activeSpace.id, 'https://www.youtube.com/', true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)]"
          >
            <Tv className="w-3.5 h-3.5 text-[var(--accent-rose)]" />
            Open YouTube
          </button>
          <button
            type="button"
            onClick={() => void openCustomUrlWindow(activeSpace.id, 'https://github.com/', true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)]"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-emerald)]" />
            Try Sandbox Proxy
          </button>
          <button
            type="button"
            onClick={() => void openCustomUrlWindow(activeSpace.id, 'https://en.wikipedia.org/', true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-main)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)]"
          >
            <Globe className="w-3.5 h-3.5 text-[var(--accent-cyan)]" />
            Open Wikipedia
          </button>
        </div>
      </section>

      {/* Popular websites grid */}
      <section className="space-y-3">
        <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
          Quick Launch Websites
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {POPULAR_SITES.map((site) => (
            <button
              key={site.url}
              type="button"
              onClick={() => void openCustomUrlWindow(activeSpace.id, site.url, true)}
              className="group p-4 rounded-xl gs-surface hover:border-[var(--border-strong)] text-left transition-all flex flex-col justify-between gap-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="font-display text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-blue)] transition-colors">
                  {site.name}
                </div>
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-muted)] whitespace-nowrap">
                  {site.tag}
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                {site.desc}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Saved apps in selected Space */}
      {spaceApps.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              Saved Apps in {activeSpace.flag} {activeSpace.name}
            </h2>
            <button
              type="button"
              onClick={() => navigate('space-detail', activeSpace.id)}
              className="text-xs text-[var(--accent-blue)] hover:underline"
            >
              Manage Space
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {spaceApps.map((app) => {
              const Icon = getAppIcon(app.icon);
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => void openAppWindow(activeSpace.id, app.id, undefined, true)}
                  className="p-3 rounded-xl gs-surface hover:border-[var(--border-strong)] flex items-center gap-2.5 text-left min-w-0 transition-colors"
                >
                  <div className={`w-8 h-8 rounded-lg ${ACCENT_META[app.accentColor].bgSoft} ${ACCENT_META[app.accentColor].text} flex items-center justify-center shrink-0`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                    {app.name}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Honest capabilities note */}
      <section className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 leading-relaxed">
        <p>
          <strong className="text-[var(--text-primary)]">How sites open inside GEO SPACE:</strong>{' '}
          Frame-friendly sites open live, YouTube/Vimeo/Spotify use official embeds, and sites that block iframes automatically open in the isolated <strong>Sandbox Proxy</strong> (scripts &amp; sign-in forms disabled for your safety). Inside the browser, click <strong>Split View</strong> to compare two region Spaces side by side. Sites that need personal logins, 2FA, or DRM video open cleanly in a new tab.
        </p>
        <a
          href="https://www.google.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-blue)] hover:underline whitespace-nowrap shrink-0"
        >
          External Tab
          <ExternalLink className="w-3 h-3" />
        </a>
      </section>
    </div>
  );
}
