import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  ExternalLink,
  Globe,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { extractDomain, validateHttpsUrl } from '../../lib/validation';
import { fetchJsonSafely } from '../../lib/browserApi';

interface ProxyBrowserViewProps {
  url: string;
  locale: string;
  blockReason?: string | null;
  reloadNonce?: number;
  onProxiedNavigate?: (nextUrl: string, title?: string) => void;
  onSwitchToReader: () => void;
  onSwitchToLiveFrame: () => void;
  onExternalLaunch: (url: string) => void;
}

function createBridgeToken(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function ProxyBrowserView({
  url,
  locale,
  blockReason,
  reloadNonce = 0,
  onProxiedNavigate,
  onSwitchToReader,
  onSwitchToLiveFrame,
  onExternalLaunch,
}: ProxyBrowserViewProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const lastNavigatedFromIframeRef = useRef<string | null>(null);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [backendStatus, setBackendStatus] = useState<'checking' | 'ready' | 'unavailable'>('checking');
  const [localReload, setLocalReload] = useState(0);
  const [activeIframeUrl, setActiveIframeUrl] = useState(url);
  const [activeReloadToken, setActiveReloadToken] = useState(reloadNonce);

  const bridgeToken = useMemo(() => createBridgeToken(), []);

  // Only swap the iframe src when navigation came from the parent (address bar/back/forward/reload),
  // NOT when the iframe itself already navigated via an in-page link click.
  useEffect(() => {
    if (lastNavigatedFromIframeRef.current === url && activeReloadToken === reloadNonce) {
      return;
    }
    lastNavigatedFromIframeRef.current = null;
    setActiveIframeUrl(url);
    setActiveReloadToken(reloadNonce);
    setIframeLoaded(false);
  }, [url, reloadNonce, activeReloadToken]);

  const domain = extractDomain(url);
  const iframeKey = `${activeIframeUrl}-${locale}-${activeReloadToken}-${localReload}`;
  const proxySrc = `/api/browser/proxy?url=${encodeURIComponent(activeIframeUrl)}&hl=${encodeURIComponent(locale)}&bt=${encodeURIComponent(bridgeToken)}&_r=${activeReloadToken + localReload}`;

  // Listen for URL/title updates from the server-nonced bridge inside the opaque sandbox iframe
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const payload = event.data as { type?: unknown; bt?: unknown; url?: unknown; title?: unknown } | null;
      if (!payload || payload.type !== 'geospace:proxy-nav') return;
      if (payload.bt !== bridgeToken) return;
      if (typeof payload.url !== 'string') return;
      const check = validateHttpsUrl(payload.url);
      if (!check.valid || !check.normalizedUrl) return;

      const title = typeof payload.title === 'string' ? payload.title.trim().slice(0, 120) : undefined;
      lastNavigatedFromIframeRef.current = check.normalizedUrl;
      setIframeLoaded(true);
      onProxiedNavigate?.(check.normalizedUrl, title);
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [bridgeToken, onProxiedNavigate]);

  useEffect(() => {
    const controller = new AbortController();
    setBackendStatus('checking');

    const checkBackend = async () => {
      try {
        const res = await fetchJsonSafely<{ ok: boolean }>('/api/browser/health', controller.signal);
        if (res.ok && res.data.ok) {
          setBackendStatus('ready');
        } else {
          setBackendStatus('unavailable');
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setBackendStatus('unavailable');
      }
    };

    void checkBackend();
    return () => controller.abort();
  }, [activeReloadToken, localReload]);

  useEffect(() => {
    if (backendStatus !== 'ready' || iframeLoaded) return;
    const timer = setTimeout(() => setIframeLoaded(true), 6000);
    return () => clearTimeout(timer);
  }, [backendStatus, iframeLoaded, iframeKey]);

  if (backendStatus === 'checking') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-[var(--text-secondary)]">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-blue)]" />
        <p className="text-xs">Preparing isolated sandbox proxy for {domain}...</p>
      </div>
    );
  }

  if (backendStatus === 'unavailable') {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md w-full gs-surface rounded-2xl p-6 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-[var(--accent-amber)] mx-auto" />
          <h3 className="font-display text-base font-semibold">
            Sandbox proxy server unavailable
          </h3>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Proxy mode needs the app backend server running to render frame-blocked websites safely. You can still try the live frame directly or open {domain} in a new tab.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={onSwitchToLiveFrame}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
            >
              <Globe className="w-3.5 h-3.5" />
              Try Live Frame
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

  return (
    <div className="flex-1 flex flex-col min-h-0 relative bg-[var(--bg-main)]">
      {/* Slim sandbox proxy banner */}
      <div className="px-3 sm:px-4 py-1.5 bg-[var(--bg-secondary)] border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="flex items-center gap-2 text-[var(--text-secondary)] min-w-0">
          <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-emerald)] shrink-0" />
          <span className="truncate">
            <strong className="text-[var(--text-primary)]">Sandbox Proxy</strong>
            {blockReason ? ` · ${blockReason}` : ''}
            {' · '}Remote scripts &amp; logins isolated
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onSwitchToReader}
            className="inline-flex items-center gap-1 text-[var(--accent-cyan)] hover:underline whitespace-nowrap"
          >
            <BookOpen className="w-3 h-3" />
            Reader
          </button>
          <button
            type="button"
            onClick={() => {
              lastNavigatedFromIframeRef.current = null;
              setActiveIframeUrl(url);
              setIframeLoaded(false);
              setLocalReload((n) => n + 1);
            }}
            className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] whitespace-nowrap"
          >
            <RefreshCw className="w-3 h-3" />
            Reload
          </button>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onExternalLaunch(url)}
            className="inline-flex items-center gap-1 font-medium text-[var(--accent-blue)] hover:underline whitespace-nowrap"
          >
            Open Full Site
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Loading overlay */}
      {!iframeLoaded && (
        <div className="absolute inset-x-0 top-9 bottom-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-[var(--bg-main)]/85 backdrop-blur-sm text-[var(--text-secondary)] pointer-events-none">
          <Loader2 className="w-5 h-5 animate-spin text-[var(--accent-blue)]" />
          <span className="text-xs">Rendering {domain} inside isolated sandbox...</span>
        </div>
      )}

      {/* Opaque null-origin sandbox: allow-scripts ONLY allows our server-nonced 1-line URL-sync bridge;
          NO allow-same-origin so the frame has zero access to GEO SPACE storage, cookies, or PINs. */}
      <iframe
        ref={iframeRef}
        key={iframeKey}
        src={proxySrc}
        title={`Sandbox proxy preview of ${domain}`}
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        onLoad={() => setIframeLoaded(true)}
        className="flex-1 w-full bg-white border-0"
      />
    </div>
  );
}
