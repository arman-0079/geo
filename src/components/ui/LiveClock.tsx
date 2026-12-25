import { formatTimeInZone, useGlobalClock } from '../../lib/intl';

interface LiveClockProps {
  timeZone: string;
  locale?: string;
  withSeconds?: boolean;
  className?: string;
}

export function LiveClock({
  timeZone,
  locale = 'en-US',
  withSeconds = true,
  className = '',
}: LiveClockProps) {
  const now = useGlobalClock();
  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {formatTimeInZone(now, timeZone, locale, withSeconds)}
    </span>
  );
}
