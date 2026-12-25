import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Play,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { buildYouTubeEmbedUrl } from '../../lib/embedAdapter';
import { extractDomain } from '../../lib/validation';
import { fetchJsonSafely } from '../../lib/browserApi';

type ReaderBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string; links?: Array<{ text: string; url: string }> }
  | { type: 'quote'; text: string }
  | { type: 'listItem'; text: string }
  | { type: 'code'; text: string }
  | { type: 'image'; src: string; alt: string };

interface ReaderResponse {
  finalUrl: string;
  status: number;
  contentType: string;
  frameable: boolean;
  blockReason: string | null;
  title: string;
  siteName: string;
  description: string;
  faviconUrl: string | null;
  ogImageUrl: string | null;
  blocks: ReaderBlock[];
  navLinks: Array<{ text: string; url: string }>;
  youtubeIds: string[];
  nonHtml: boolean;
  error?: string;
}

interface ReaderBrowserViewProps {
  url: string;
  locale: string;
  autoSwitchedReason?: string | null;
  onNavigate: (url: string) => void;
  onExternalLaunch: (url: string) => void;
  onTryDirectEmbed?: () => void;
}

export function ReaderBrowserView({
  url,
  locale,
  autoSwitchedReason,
  onNavigate,
  onExternalLaunch,
  onTryDirectEmbed,
}: ReaderBrowserViewProps) {
  const [data, setData] = useState<ReaderResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [backendUnavailable, setBackendUnavailable] = useState(false);
  const [playingYtId, setPlayingYtId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setPlayingYtId(null);
    const controller = new AbortController();
    const run = async () => {
      setLoading(true);
      setError(null);
      setBackendUnavailable(false);
      try {
        const params = new URLSearchParams({ url, hl: locale });
        const result = await fetchJsonSafely<ReaderResponse>(
          `/api/browser/reader?${params.toString()}`,
          controller.signal
        );
        if (!result.ok) {
          setBackendUnavailable(result.backendUnavailable);
          throw new Error(result.error || 'Could not load sandboxed preview for this website.');
        }
        setData(result.data);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Unable to fetch this page.');
      } finally {
        setLoading(false);
      }
    };
    void run();
    return () => controller.abort();
  }, [url, locale, reloadKey]);

  const domain = extractDomain(url);

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 gap-3 text-[var(--text-secondary)]">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-blue)]" />
        <p className="text-xs">Loading safe sandboxed view of {domain}...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md w-full gs-surface rounded-2xl p-6 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-[var(--accent-amber)] mx-auto" />
          <h3 className="font-display text-base font-semibold">
            {backendUnavailable ? 'Preview backend unavailable on this URL' : 'Sandbox preview unavailable'}
          </h3>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {backendUnavailable
              ? 'Reader Mode needs the app server running. You can still try loading the live frame directly or open the full site in a new tab.'
              : error || 'This site could not be read automatically. It may require JavaScript, login cookies, or bot verification.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            {onTryDirectEmbed && (
              <button
                type="button"
                onClick={onTryDirectEmbed}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
              >
                <Globe className="w-3.5 h-3.5" />
                Try Live Frame
              </button>
            )}
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onExternalLaunch(url)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Full Site
            </a>
          </div>
        </div>
      </div>
    );
  }

  const noticeText = autoSwitchedReason || data.blockReason;

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 bg-[var(--bg-main)]">
      {/* Main readable article surface */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 min-w-0">
        <div className="max-w-3xl mx-auto space-y-6">
          {/* Status bar */}
          <div className="p-3.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 text-[var(--text-secondary)] min-w-0">
              <ShieldCheck className="w-4 h-4 text-[var(--accent-emerald)] shrink-0" />
              <span className="leading-snug">
                <strong className="text-[var(--text-primary)]">Sandbox Reader Mode</strong>
                {noticeText ? ` · ${noticeText}` : ' · Remote scripts stripped; clickable links stay inside GEO SPACE.'}
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {data.frameable && onTryDirectEmbed && (
                <button
                  type="button"
                  onClick={onTryDirectEmbed}
                  className="text-[var(--accent-cyan)] hover:underline whitespace-nowrap"
                >
                  Try Live Frame
                </button>
              )}
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
              >
                <RefreshCw className="w-3 h-3" />
                Reload
              </button>
              <a
                href={data.finalUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onExternalLaunch(data.finalUrl)}
                className="inline-flex items-center gap-1 font-medium text-[var(--accent-blue)] hover:underline whitespace-nowrap"
              >
                Open Full Site
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* Site header */}
          <header className="space-y-3">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              {data.faviconUrl ? (
                <img
                  src={data.faviconUrl}
                  alt=""
                  className="w-4 h-4 rounded-sm object-contain"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                />
              ) : (
                <Globe className="w-3.5 h-3.5" />
              )}
              <span className="font-medium text-[var(--text-secondary)]">{data.siteName}</span>
              <span>·</span>
              <span className="font-mono truncate">{data.finalUrl}</span>
            </div>

            <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--text-primary)] leading-tight">
              {data.title}
            </h1>

            {data.description && (
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {data.description}
              </p>
            )}
          </header>

          {/* Hero image */}
          {data.ogImageUrl && (
            <div className="rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
              <img
                src={data.ogImageUrl}
                alt={data.title}
                className="w-full max-h-[360px] object-cover"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            </div>
          )}

          {/* Embedded YouTube videos found on page */}
          {data.youtubeIds.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Videos on this page
              </h2>
              {playingYtId ? (
                <div className="space-y-2">
                  <div className="aspect-video rounded-xl overflow-hidden bg-black border border-[var(--border-subtle)]">
                    <iframe
                      src={buildYouTubeEmbedUrl(playingYtId, true)}
                      title="Embedded video"
                      sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                      allowFullScreen
                      referrerPolicy="strict-origin-when-cross-origin"
                      className="w-full h-full border-0"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPlayingYtId(null)}
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Close video player
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {data.youtubeIds.map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPlayingYtId(id)}
                      className="flex items-center gap-3 p-2.5 rounded-xl gs-surface hover:border-[var(--border-strong)] text-left"
                    >
                      <div className="relative w-24 h-14 rounded-lg overflow-hidden bg-black shrink-0">
                        <img
                          src={`https://i.ytimg.com/vi/${id}/mqdefault.jpg`}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute inset-0 flex items-center justify-center bg-black/30 text-white">
                          <Play className="w-4 h-4 fill-current" />
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--text-primary)]">Play video</div>
                        <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">{id}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Extracted structured body */}
          {data.blocks.length > 0 ? (
            <article className="space-y-4">
              {data.blocks.map((block, idx) => {
                if (block.type === 'heading') {
                  if (block.level === 1) {
                    return (
                      <h2 key={idx} className="font-display text-xl font-bold text-[var(--text-primary)] pt-2">
                        {block.text}
                      </h2>
                    );
                  }
                  if (block.level === 2) {
                    return (
                      <h3 key={idx} className="font-display text-lg font-semibold text-[var(--text-primary)] pt-2">
                        {block.text}
                      </h3>
                    );
                  }
                  return (
                    <h4 key={idx} className="font-display text-base font-semibold text-[var(--text-primary)] pt-1">
                      {block.text}
                    </h4>
                  );
                }
                if (block.type === 'quote') {
                  return (
                    <blockquote
                      key={idx}
                      className="pl-4 border-l-2 border-[var(--accent-blue)] text-sm italic text-[var(--text-secondary)] leading-relaxed"
                    >
                      {block.text}
                    </blockquote>
                  );
                }
                if (block.type === 'listItem') {
                  return (
                    <div key={idx} className="flex items-start gap-2.5 text-sm text-[var(--text-secondary)] leading-relaxed pl-2">
                      <span className="mt-2 w-1.5 h-1.5 rounded-full bg-[var(--accent-blue)] shrink-0" />
                      <span>{block.text}</span>
                    </div>
                  );
                }
                if (block.type === 'code') {
                  return (
                    <pre
                      key={idx}
                      className="p-3.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] overflow-x-auto leading-relaxed"
                    >
                      {block.text}
                    </pre>
                  );
                }
                if (block.type === 'image') {
                  return (
                    <figure key={idx} className="space-y-1.5">
                      <img
                        src={block.src}
                        alt={block.alt}
                        loading="lazy"
                        className="rounded-xl border border-[var(--border-subtle)] max-h-[420px] object-contain bg-[var(--bg-secondary)]"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                      {block.alt && (
                        <figcaption className="text-[11px] text-[var(--text-muted)]">{block.alt}</figcaption>
                      )}
                    </figure>
                  );
                }
                return (
                  <div key={idx} className="space-y-1.5">
                    <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                      {block.text}
                    </p>
                    {block.links && block.links.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {block.links.map((lk, li) => (
                          <button
                            key={li}
                            type="button"
                            onClick={() => onNavigate(lk.url)}
                            className="inline-flex items-center gap-1 text-[11px] text-[var(--accent-blue)] hover:underline"
                          >
                            <Link2 className="w-3 h-3" />
                            {lk.text}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </article>
          ) : (
            <div className="gs-surface rounded-2xl p-6 text-center space-y-3">
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                This site renders most of its interface dynamically with client-side JavaScript or requires sign-in cookies, so no static article text was found. Use the links panel or open the full interactive site in a new tab.
              </p>
              <a
                href={data.finalUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onExternalLaunch(data.finalUrl)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Interactive Site in New Tab
              </a>
            </div>
          )}
        </div>
      </div>

      {/* Navigable links sidebar */}
      {data.navLinks.length > 0 && (
        <aside className="lg:w-72 border-t lg:border-t-0 lg:border-l border-[var(--border-subtle)] bg-[var(--bg-secondary)]/50 overflow-y-auto p-4 shrink-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-3">
            Links on this page ({data.navLinks.length})
          </div>
          <div className="flex flex-col gap-1">
            {data.navLinks.map((link, idx) => (
              <button
                key={`${link.url}-${idx}`}
                type="button"
                onClick={() => onNavigate(link.url)}
                className="text-left px-2.5 py-2 rounded-lg hover:bg-[var(--bg-hover)] transition-colors space-y-0.5"
              >
                <div className="text-xs font-medium text-[var(--text-primary)] line-clamp-1">
                  {link.text}
                </div>
                <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">
                  {extractDomain(link.url)}
                </div>
              </button>
            ))}
          </div>
        </aside>
      )}
    </div>
  );
}
