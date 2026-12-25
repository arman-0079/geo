export type SafeApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; backendUnavailable: boolean; error: string };

export async function fetchJsonSafely<T>(
  url: string,
  signal?: AbortSignal
): Promise<SafeApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      signal,
      headers: { Accept: 'application/json' },
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      throw err;
    }
    return {
      ok: false,
      status: 0,
      backendUnavailable: true,
      error: 'Could not reach the sandbox preview service.',
    };
  }

  const rawText = await res.text();
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const trimmed = rawText.trim();

  const looksLikeHtmlOrMissingPage =
    contentType.includes('text/html') ||
    trimmed.toLowerCase().startsWith('<!doctype') ||
    trimmed.toLowerCase().startsWith('<html') ||
    /^the page could not be found/i.test(trimmed);

  let parsed: unknown = null;
  if (trimmed && (contentType.includes('application/json') || trimmed.startsWith('{') || trimmed.startsWith('['))) {
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      parsed = null;
    }
  }

  if (parsed === null) {
    return {
      ok: false,
      status: res.status,
      backendUnavailable: res.status === 404 || looksLikeHtmlOrMissingPage || res.status === 502 || res.status === 503,
      error: looksLikeHtmlOrMissingPage || res.status === 404
        ? 'The sandbox preview server is unavailable on this deployment URL.'
        : 'Received an unexpected response from the preview server.',
    };
  }

  if (!res.ok) {
    const errMessage =
      typeof parsed === 'object' &&
      parsed !== null &&
      'error' in parsed &&
      typeof (parsed as { error: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `Preview request failed (${res.status}).`;

    return {
      ok: false,
      status: res.status,
      backendUnavailable: res.status === 404,
      error: errMessage,
    };
  }

  return { ok: true, status: res.status, data: parsed as T };
}

export function extractYouTubeIdFromInput(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(candidate);
    const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      return id && /^[a-zA-Z0-9_-]{6,15}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') {
        const v = u.searchParams.get('v');
        return v && /^[a-zA-Z0-9_-]{6,15}$/.test(v) ? v : null;
      }
      const m = u.pathname.match(/^\/(embed|shorts|live)\/([a-zA-Z0-9_-]{6,15})/);
      return m ? m[2] : null;
    }
  } catch {
    return null;
  }
  return null;
}

const SITE_SHORTCUTS: Record<string, { url: string; title: string }> = {
  youtube: { url: 'https://www.youtube.com/', title: 'YouTube' },
  yt: { url: 'https://www.youtube.com/', title: 'YouTube' },
  google: { url: 'https://www.google.com/', title: 'Google' },
  wiki: { url: 'https://en.wikipedia.org/', title: 'Wikipedia' },
  wikipedia: { url: 'https://en.wikipedia.org/', title: 'Wikipedia' },
  github: { url: 'https://github.com/', title: 'GitHub' },
  gh: { url: 'https://github.com/', title: 'GitHub' },
  hn: { url: 'https://news.ycombinator.com/', title: 'Hacker News' },
  hackernews: { url: 'https://news.ycombinator.com/', title: 'Hacker News' },
  bbc: { url: 'https://www.bbc.com/news', title: 'BBC News' },
  reddit: { url: 'https://www.reddit.com/', title: 'Reddit' },
  spotify: { url: 'https://open.spotify.com/', title: 'Spotify' },
  mdn: { url: 'https://developer.mozilla.org/', title: 'MDN Web Docs' },
  stackoverflow: { url: 'https://stackoverflow.com/', title: 'Stack Overflow' },
  amazon: { url: 'https://www.amazon.com/', title: 'Amazon' },
  instagram: { url: 'https://www.instagram.com/', title: 'Instagram' },
  facebook: { url: 'https://www.facebook.com/', title: 'Facebook' },
  linkedin: { url: 'https://www.linkedin.com/', title: 'LinkedIn' },
  x: { url: 'https://x.com/', title: 'X' },
  twitter: { url: 'https://x.com/', title: 'X' },
  netflix: { url: 'https://www.netflix.com/', title: 'Netflix' },
};

export type OmniboxResolution =
  | { kind: 'url'; url: string; title?: string }
  | { kind: 'search'; query: string }
  | { kind: 'empty' };

export function resolveOmniboxInput(raw: string): OmniboxResolution {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: 'empty' };

  const lower = trimmed.toLowerCase();
  if (SITE_SHORTCUTS[lower]) {
    return {
      kind: 'url',
      url: SITE_SHORTCUTS[lower].url,
      title: SITE_SHORTCUTS[lower].title,
    };
  }

  // Explicit scheme (let validateHttpsUrl handle blocking unsafe schemes)
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) || /^(javascript|data|file|vbscript):/i.test(trimmed)) {
    return { kind: 'url', url: trimmed };
  }

  // Bare domain (e.g. bbc.com, en.wikipedia.org/wiki/India) without spaces
  if (!/\s/.test(trimmed) && /^[a-z0-9-]+(\.[a-z0-9-]+)+([/:?#].*)?$/i.test(trimmed)) {
    return { kind: 'url', url: `https://${trimmed}` };
  }

  // Otherwise treat as a search query
  return { kind: 'search', query: trimmed };
}
