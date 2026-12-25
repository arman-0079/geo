import { useEffect, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  Loader2,
  Play,
  Search,
  Tv,
} from 'lucide-react';
import { Space } from '../../types/geospace';
import { fetchJsonSafely } from '../../lib/browserApi';
import type { YouTubeVideoItem } from './YouTubeRegionBrowser';

interface WikiResultItem {
  title: string;
  snippet: string;
  url: string;
}

interface WebSearchResultsViewProps {
  query: string;
  space: Space;
  onOpenUrl: (url: string, title?: string) => void;
  onExternalLaunch: (url: string) => void;
}

export function WebSearchResultsView({
  query,
  space,
  onOpenUrl,
  onExternalLaunch,
}: WebSearchResultsViewProps) {
  const [wikiResults, setWikiResults] = useState<WikiResultItem[]>([]);
  const [videos, setVideos] = useState<YouTubeVideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [backendNotice, setBackendNotice] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const run = async () => {
      setLoading(true);
      setBackendNotice(null);
      try {
        const [wikiRes, ytRes] = await Promise.all([
          fetchJsonSafely<{ results?: WikiResultItem[]; error?: string }>(
            `/api/browser/wiki-search?q=${encodeURIComponent(query)}&hl=${encodeURIComponent(space.locale)}`,
            controller.signal
          ),
          fetchJsonSafely<{ videos?: YouTubeVideoItem[]; error?: string }>(
            `/api/browser/youtube-search?q=${encodeURIComponent(query)}&gl=${encodeURIComponent(space.isoCode)}&hl=${encodeURIComponent(space.locale)}`,
            controller.signal
          ),
        ]);

        if (wikiRes.ok) {
          setWikiResults(wikiRes.data.results || []);
        } else {
          setWikiResults([]);
        }

        if (ytRes.ok) {
          setVideos((ytRes.data.videos || []).slice(0, 8));
        } else {
          setVideos([]);
        }

        if (!wikiRes.ok && !ytRes.ok && (wikiRes.backendUnavailable || ytRes.backendUnavailable)) {
          setBackendNotice(
            'Live in-app search needs the backend server running. Use the direct search buttons below to open results in a new tab.'
          );
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setBackendNotice('Search is temporarily unavailable right now.');
      } finally {
        setLoading(false);
      }
    };

    void run();
    return () => controller.abort();
  }, [query, space.isoCode, space.locale]);

  const encoded = encodeURIComponent(query);
  const externalEngines = [
    { label: 'Google', url: `https://www.google.com/search?q=${encoded}&gl=${space.isoCode}&hl=${space.locale}` },
    { label: 'DuckDuckGo', url: `https://duckduckgo.com/?q=${encoded}` },
    { label: 'Bing', url: `https://www.bing.com/search?q=${encoded}` },
  ];

  return (
    <div className="flex-1 overflow-y-auto bg-[var(--bg-main)] p-4 sm:p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2 min-w-0">
            <Search className="w-4 h-4 text-[var(--accent-blue)] shrink-0" />
            <h2 className="font-display text-base font-semibold text-[var(--text-primary)] truncate">
              Results for &ldquo;{query}&rdquo;
            </h2>
            <span className="text-[11px] text-[var(--text-muted)] shrink-0">
              {space.flag} {space.countryName}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {externalEngines.map((eng) => (
              <a
                key={eng.label}
                href={eng.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onExternalLaunch(eng.url)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {eng.label}
                <ExternalLink className="w-3 h-3" />
              </a>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-[var(--text-secondary)]">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-blue)]" />
            <span className="text-xs">Searching across Wikipedia and YouTube ({space.countryName})...</span>
          </div>
        ) : (
          <div className="space-y-7">
            {backendNotice && (
              <div className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] leading-relaxed">
                {backendNotice}
              </div>
            )}

            {videos.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <Tv className="w-4 h-4 text-[var(--accent-rose)]" />
                  <span>YouTube Videos ({space.flag} {space.countryName})</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {videos.map((v) => (
                    <button
                      key={v.videoId}
                      type="button"
                      onClick={() => onOpenUrl(`https://www.youtube.com/watch?v=${v.videoId}`, v.title)}
                      className="group text-left gs-surface rounded-xl overflow-hidden hover:border-[var(--border-strong)] transition-all flex flex-col"
                    >
                      <div className="relative aspect-video bg-[var(--bg-secondary)] overflow-hidden">
                        <img
                          src={v.thumbnailUrl}
                          alt={v.title}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                        />
                        <span className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/30 transition-colors">
                          <span className="w-8 h-8 rounded-full bg-black/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          </span>
                        </span>
                        {v.duration && (
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono tabular-nums text-white">
                            {v.duration}
                          </span>
                        )}
                      </div>
                      <div className="p-2.5 space-y-0.5">
                        <div className="text-[11px] font-semibold text-[var(--text-primary)] line-clamp-2 leading-snug">
                          {v.title}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate">{v.channelName}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {wikiResults.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <BookOpen className="w-4 h-4 text-[var(--accent-cyan)]" />
                  <span>Wikipedia Articles</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {wikiResults.map((item) => (
                    <button
                      key={item.url}
                      type="button"
                      onClick={() => onOpenUrl(item.url, item.title)}
                      className="p-3.5 rounded-xl gs-surface hover:border-[var(--border-strong)] text-left transition-colors space-y-1"
                    >
                      <div className="text-xs font-semibold text-[var(--accent-blue)]">
                        {item.title}
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                        {item.snippet || 'Open article inside GEO SPACE virtual browser.'}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {!backendNotice && videos.length === 0 && wikiResults.length === 0 && (
              <div className="text-center py-14 text-xs text-[var(--text-secondary)]">
                No instant results found for &ldquo;{query}&rdquo;. Try one of the search engines above.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
