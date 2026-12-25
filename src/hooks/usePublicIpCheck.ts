import { useCallback, useEffect, useState } from 'react';

export interface PublicIpInfo {
  ip: string;
  countryCode: string;
  countryName: string;
  city: string;
  timeZone: string;
  org: string;
  checkedAt: number;
}

export interface PublicIpState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  info: PublicIpInfo | null;
  error: string | null;
}

// Keep detected IP strictly in memory (never persisted to IndexedDB/backups)
let sharedState: PublicIpState = {
  status: 'idle',
  info: null,
  error: null,
};
let inFlight: Promise<void> | null = null;
const listeners = new Set<(state: PublicIpState) => void>();

function notify() {
  for (const listener of listeners) {
    listener(sharedState);
  }
}

async function fetchPublicIpOnce(): Promise<void> {
  if (inFlight) return inFlight;

  sharedState = { ...sharedState, status: 'loading', error: null };
  notify();

  inFlight = (async () => {
    // Primary: ipwho.is (HTTPS, CORS-enabled, no API key)
    try {
      const res = await fetch('https://ipwho.is/', {
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          success?: boolean;
          ip?: string;
          country_code?: string;
          country?: string;
          city?: string;
          timezone?: { id?: string };
          connection?: { isp?: string; org?: string };
        };
        if (data.success !== false && data.country_code && data.ip) {
          sharedState = {
            status: 'ready',
            error: null,
            info: {
              ip: String(data.ip),
              countryCode: String(data.country_code).toUpperCase(),
              countryName: String(data.country || data.country_code),
              city: String(data.city || ''),
              timeZone: String(data.timezone?.id || ''),
              org: String(data.connection?.org || data.connection?.isp || ''),
              checkedAt: Date.now(),
            },
          };
          notify();
          return;
        }
      }
    } catch {
      // Fall through to secondary provider
    }

    // Fallback: ipapi.co
    try {
      const res = await fetch('https://ipapi.co/json/', {
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          ip?: string;
          country_code?: string;
          country_name?: string;
          city?: string;
          timezone?: string;
          org?: string;
        };
        if (data.country_code && data.ip) {
          sharedState = {
            status: 'ready',
            error: null,
            info: {
              ip: String(data.ip),
              countryCode: String(data.country_code).toUpperCase(),
              countryName: String(data.country_name || data.country_code),
              city: String(data.city || ''),
              timeZone: String(data.timezone || ''),
              org: String(data.org || ''),
              checkedAt: Date.now(),
            },
          };
          notify();
          return;
        }
      }
    } catch {
      // Handled below
    }

    sharedState = {
      status: 'error',
      info: sharedState.info,
      error: 'Could not detect public IP (blocked by browser extension or offline).',
    };
    notify();
  })().finally(() => {
    inFlight = null;
  });

  return inFlight;
}

export function maskIpAddress(ip: string): string {
  if (ip.includes(':')) {
    return ip.split(':').slice(0, 2).join(':') + ':••••:••••';
  }
  const parts = ip.split('.');
  if (parts.length === 4) {
    return `${parts[0]}.•••.•••.${parts[3]}`;
  }
  return '•••.•••.•••.•••';
}

export function usePublicIpCheck(autoFetch = true) {
  const [state, setState] = useState<PublicIpState>(sharedState);

  useEffect(() => {
    listeners.add(setState);
    if (autoFetch && sharedState.status === 'idle') {
      void fetchPublicIpOnce();
    }
    return () => {
      listeners.delete(setState);
    };
  }, [autoFetch]);

  const refresh = useCallback(() => {
    void fetchPublicIpOnce();
  }, []);

  return {
    ...state,
    refresh,
  };
}
