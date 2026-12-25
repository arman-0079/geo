import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  Globe,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Tv,
} from 'lucide-react';
import { Space } from '../../types/geospace';
import { buildYouTubeEmbedUrl } from '../../lib/embedAdapter';
import { extractYouTubeIdFromInput, fetchJsonSafely } from '../../lib/browserApi';

export interface YouTubeVideoItem {
  videoId: string;
  title: string;
  channelName: string;
  duration: string;
  views: string;
  publishedText: string;
  thumbnailUrl: string;
}

interface YouTubeRegionBrowserProps {
  space: Space;
  initialQuery?: string;
  initialVideoId?: string;
  onExternalLaunch: (url: string) => void;
  onUrlChange?: (url: string) => void;
}

const QUICK_TOPICS = ['Trending', 'Music', 'News', 'Tech', 'Gaming', 'Sports'];

export function YouTubeRegionBrowser({
  space,
  initialQuery = '',
  initialVideoId,
  onExternalLaunch,
  onUrlChange,
}: YouTubeRegionBrowserProps) {
  const [queryInput, setQueryInput] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [videos, setVideos] = useState<YouTubeVideoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backendUnavailable, setBackendUnavailable] = useState(false);
  const [directInput, setDirectInput] = useState('');
  const [directError, setDirectError] = useState<string | null>(null);
  const [playingVideo, setPlayingVideo] = useState<{ videoId: string; title: string } | null>(
    initialVideoId ? { videoId: initialVideoId, title: 'YouTube Video' } : null
  );

  useEffect(() => {
    if (initialVideoId) {
      setPlayingVideo({ videoId: initialVideoId, title: 'YouTube Video' });
    } else {
      setPlayingVideo(null);
    }
  }, [initialVideoId]);

  useEffect(() => {
    setQueryInput(initialQuery);
    setActiveQuery(initialQuery);
  }, [initialQuery]);

  const fetchVideos = useCallback(
    async (query: string, signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      setBackendUnavailable(false);
      try {
        const params = new URLSearchParams({
          q: query,
          gl: space.isoCode,
          hl: space.locale,
        });
        const result = await fetchJsonSafely<{ videos?: YouTubeVideoItem[]; error?: string }>(
          `/api/browser/youtube-search?${params.toString()}`,
          signal
        );
        if (!result.ok) {
          setBackendUnavailable(result.backendUnavailable);
          throw new Error(result.error || 'Could not load YouTube videos.');
        }
        setVideos(result.data.videos || []);
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setError(err instanceof Error ? err.message : 'Unable to reach YouTube search right now.');
      } finally {
        setLoading(false);
      }
    },
    [space.isoCode, space.locale]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchVideos(activeQuery, controller.signal);
    return () => controller.abort();
  }, [activeQuery, fetchVideos]);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = queryInput.trim();
    const directId = extractYouTubeIdFromInput(trimmed);
    if (directId) {
      setPlayingVideo({ videoId: directId, title: 'YouTube Video' });
      onUrlChange?.(`https://www.youtube.com/watch?v=${directId}`);
      return;
    }
    setPlayingVideo(null);
    setActiveQuery(trimmed);
    onUrlChange?.(
      trimmed
        ? `https://www.youtube.com/results?search_query=${encodeURIComponent(trimmed)}`
        : 'https://www.youtube.com/'
    );
  };

  const handleDirectPlay = (e: FormEvent) => {
    e.preventDefault();
    setDirectError(null);
    const id = extractYouTubeIdFromInput(directInput);
    if (!id) {
      setDirectError('Paste a valid YouTube video URL (youtube.com/watch?v=..., youtu.be/...) or 11-character video ID.');
      return;
    }
    setPlayingVideo({ videoId: id, title: 'YouTube Video' });
    onUrlChange?.(`https://www.youtube.com/watch?v=${id}`);
  };

  const handleQuickTopic = (topic: string) => {
    const q = topic === 'Trending' ? '' : `${topic} ${space.countryName}`;
    setPlayingVideo(null);
    setQueryInput(q);
    setActiveQuery(q);
    onUrlChange?.(
      q
        ? `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`
        : 'https://www.youtube.com/'
    );
  };

  const handlePlay = (video: YouTubeVideoItem) => {
    setPlayingVideo({ videoId: video.videoId, title: video.title });
    onUrlChange?.(`https://www.youtube.com/watch?v=${video.videoId}`);
  };

  return (
    <div className="flex-1 flex flex-col bg-[var(--bg-main)] min-h-0">
      {/* YouTube sub-toolbar */}
      <div className="px-3 sm:px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/80 flex flex-col gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] shrink-0 pr-1">
            <Tv className="w-4 h-4 text-[var(--accent-rose)]" />
            <span>YouTube Sandbox</span>
          </div>

          <form onSubmit={handleSearch} className="flex items-center gap-2 flex-1 min-w-[200px]">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder={`Search YouTube (${space.flag} ${space.countryName} · ${space.locale})...`}
                className="w-full gs-input rounded-lg pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--accent-rose)] text-white hover:opacity-90 whitespace-nowrap shrink-0"
            >
              Search
            </button>
          </form>

          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] px-2 py-1 rounded-md whitespace-nowrap">
              <Globe className="w-3 h-3 text-[var(--accent-cyan)]" />
              {space.flag} gl={space.isoCode} · hl={space.locale}
            </span>
            <button
              type="button"
              onClick={() => void fetchVideos(activeQuery)}
              disabled={loading}
              aria-label="Refresh YouTube results"
              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          {QUICK_TOPICS.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => handleQuickTopic(topic)}
              className="px-2.5 py-1 rounded-md text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-main)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] whitespace-nowrap shrink-0 transition-colors"
            >
              {topic}
            </button>
          ))}
        </div>
      </div>

      {/* Active player view */}
      {playingVideo ? (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-3 sm:px-4 py-2 bg-[var(--bg-secondary)]/60 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setPlayingVideo(null)}
              className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)] hover:text-[var(--accent-blue)]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to results
            </button>
            <span className="truncate text-[var(--text-secondary)] max-w-md">{playingVideo.title}</span>
            <a
              href={`https://www.youtube.com/watch?v=${playingVideo.videoId}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onExternalLaunch(`https://www.youtube.com/watch?v=${playingVideo.videoId}`)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-blue)] hover:underline whitespace-nowrap"
            >
              Open on YouTube
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <div className="flex-1 bg-black min-h-[300px]">
            <iframe
              key={playingVideo.videoId}
              src={buildYouTubeEmbedUrl(playingVideo.videoId, true)}
              title={playingVideo.title}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="w-full h-full border-0"
            />
          </div>
        </div>
      ) : (
        /* Results grid */
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <p className="text-[11px] text-[var(--text-muted)] mb-4">
            Showing regional search results for <strong className="text-[var(--text-secondary)]">{space.flag} {space.countryName}</strong> ({activeQuery || 'trending'}). Playback uses YouTube&apos;s official privacy-enhanced player (<span className="font-mono">youtube-nocookie.com</span>).
          </p>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3 text-[var(--text-secondary)]">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-blue)]" />
              <span className="text-xs">Loading YouTube videos for {space.countryName}...</span>
            </div>
          ) : error ? (
            <div className="max-w-lg mx-auto gs-surface rounded-2xl p-6 text-center space-y-4 my-8">
              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {backendUnavailable ? 'Direct YouTube Player Ready' : 'Could not load video feed'}
                </p>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {backendUnavailable
                    ? 'Live search needs the app backend server. Paste any YouTube video URL or video ID below to watch it immediately inside this Space.'
                    : error}
                </p>
              </div>
              <form onSubmit={handleDirectPlay} className="flex flex-col sm:flex-row gap-2 text-left">
                <input
                  type="text"
                  value={directInput}
                  onChange={(e) => {
                    setDirectInput(e.target.value);
                    if (directError) setDirectError(null);
                  }}
                  placeholder="https://www.youtube.com/watch?v=... or video ID"
                  className="flex-1 gs-input rounded-lg px-3 py-2 text-xs font-mono"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-rose)] text-white hover:opacity-90 whitespace-nowrap"
                >
                  Play Video
                </button>
              </form>
              {directError && (
                <p className="text-[11px] text-[var(--accent-rose)]">{directError}</p>
              )}
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void fetchVideos(activeQuery)}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                >
                  Retry search
                </button>
                <a
                  href="https://www.youtube.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onExternalLaunch('https://www.youtube.com/')}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white"
                >
                  Open YouTube
                </a>
              </div>
            </div>
          ) : videos.length === 0 ? (
            <div className="text-center py-16 text-xs text-[var(--text-secondary)]">
              No videos matched your search. Try another keyword or region.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {videos.map((video) => (
                <button
                  key={video.videoId}
                  type="button"
                  onClick={() => handlePlay(video)}
                  className="group text-left gs-surface rounded-xl overflow-hidden hover:border-[var(--border-strong)] transition-all flex flex-col"
                >
                  <div className="relative aspect-video bg-[var(--bg-secondary)] overflow-hidden">
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                    />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                      <span className="w-10 h-10 rounded-full bg-black/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </span>
                    </div>
                    {video.duration && (
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono tabular-nums text-white">
                        {video.duration}
                      </span>
                    )}
                  </div>
                  <div className="p-3 space-y-1 flex-1 flex flex-col justify-between">
                    <h3 className="text-xs font-semibold text-[var(--text-primary)] line-clamp-2 leading-snug">
                      {video.title}
                    </h3>
                    <div className="text-[11px] text-[var(--text-muted)] space-y-0.5 pt-1">
                      <div className="truncate">{video.channelName}</div>
                      {(video.views || video.publishedText) && (
                        <div className="truncate">
                          {[video.views, video.publishedText].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
