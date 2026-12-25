import { useEffect, useState } from 'react';

let subscribers = new Set<(now: number) => void>();
let intervalId: ReturnType<typeof setInterval> | null = null;
let lastTick = Date.now();

function startClock() {
  if (intervalId !== null) return;
  intervalId = setInterval(() => {
    lastTick = Date.now();
    subscribers.forEach((cb) => cb(lastTick));
  }, 1000);
}

function stopClockIfEmpty() {
  if (subscribers.size === 0 && intervalId !== null) {
    clearInterval(intervalId);
    intervalId = null;
  }
}

/** Single shared 1-second clock subscription across the whole application. */
export function useGlobalClock(): number {
  const [now, setNow] = useState<number>(() => lastTick);

  useEffect(() => {
    const listener = (tick: number) => setNow(tick);
    subscribers.add(listener);
    startClock();
    return () => {
      subscribers.delete(listener);
      stopClockIfEmpty();
    };
  }, []);

  return now;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function formatTimeInZone(
  timestamp: number,
  timeZone: string,
  locale = 'en-US',
  withSeconds = true
): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: withSeconds ? '2-digit' : undefined,
      hour12: false,
    }).format(new Date(timestamp));
  } catch {
    return new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: withSeconds ? '2-digit' : undefined,
      hour12: false,
    }).format(new Date(timestamp));
  }
}

export function formatDateInZone(
  timestamp: number,
  timeZone: string,
  locale = 'en-US'
): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone,
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(timestamp));
  } catch {
    return new Date(timestamp).toDateString();
  }
}

export function formatNumberForLocale(value: number, locale: string, currency?: string): string {
  try {
    if (currency) {
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        maximumFractionDigits: 2,
      }).format(value);
    }
    return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
  } catch {
    return value.toLocaleString();
  }
}

export function getTimeZoneOffsetLabel(timeZone: string, timestamp = Date.now()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(new Date(timestamp));
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? timeZone;
  } catch {
    return timeZone;
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, exp);
  return `${val.toFixed(exp === 0 ? 0 : 1)} ${units[exp]}`;
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.round((now - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(timestamp).toLocaleDateString();
}
