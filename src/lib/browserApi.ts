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
