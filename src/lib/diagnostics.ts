import { NetworkTestResult } from '../types/geospace';
import { generateId } from './crypto';
import { validateHttpsUrl } from './validation';

export async function runHttpsEndpointDiagnostic(options: {
  url: string;
  label: string;
  endpointId?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<NetworkTestResult> {
  const { url, label, endpointId, timeoutMs = 7000, signal } = options;
  const check = validateHttpsUrl(url);
  if (!check.valid || !check.normalizedUrl) {
    return {
      id: generateId('diag'),
      endpointId,
      label,
      url,
      outcome: 'invalid_url',
      durationMs: 0,
      message: check.error || 'Invalid HTTPS URL.',
      timestamp: Date.now(),
    };
  }

  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timer);
      return {
        id: generateId('diag'),
        endpointId,
        label,
        url: check.normalizedUrl,
        outcome: 'aborted',
        durationMs: 0,
        message: 'Diagnostic cancelled before request started.',
        timestamp: Date.now(),
      };
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const startedAt = performance.now();

  try {
    const response = await fetch(check.normalizedUrl, {
      method: 'GET',
      mode: 'cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    const durationMs = Math.max(1, Math.round(performance.now() - startedAt));

    if (response.ok) {
      return {
        id: generateId('diag'),
        endpointId,
        label,
        url: check.normalizedUrl,
        outcome: 'success',
        statusCode: response.status,
        statusText: response.statusText || 'OK',
        durationMs,
        message: `HTTP ${response.status} received (CORS-readable browser fetch timing only).`,
        timestamp: Date.now(),
      };
    }

    return {
      id: generateId('diag'),
      endpointId,
      label,
      url: check.normalizedUrl,
      outcome: 'http_error',
      statusCode: response.status,
      statusText: response.statusText || 'Error',
      durationMs,
      message: `Server responded with HTTP ${response.status}.`,
      timestamp: Date.now(),
    };
  } catch (err) {
    const durationMs = Math.max(1, Math.round(performance.now() - startedAt));
    if (timedOut) {
      return {
        id: generateId('diag'),
        endpointId,
        label,
        url: check.normalizedUrl,
        outcome: 'timeout',
        durationMs,
        message: `Timed out after ${timeoutMs} ms.`,
        timestamp: Date.now(),
      };
    }
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      return {
        id: generateId('diag'),
        endpointId,
        label,
        url: check.normalizedUrl,
        outcome: 'aborted',
        durationMs,
        message: 'Request cancelled by user.',
        timestamp: Date.now(),
      };
    }
    return {
      id: generateId('diag'),
      endpointId,
      label,
      url: check.normalizedUrl,
      outcome: 'cors_or_network',
      durationMs,
      message:
        'Blocked by CORS policy, DNS failure, TLS error, or unreachable host. Browser fetch cannot distinguish CORS blocks from low-level network errors.',
      timestamp: Date.now(),
    };
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}
