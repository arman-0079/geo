import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { Space } from '../../types/geospace';
import { maskIpAddress, usePublicIpCheck } from '../../hooks/usePublicIpCheck';

interface IpRegionBadgeProps {
  space: Space;
  onOpenVpnSettings?: () => void;
  variant?: 'compact' | 'panel';
}

export function IpRegionBadge({
  space,
  onOpenVpnSettings,
  variant = 'compact',
}: IpRegionBadgeProps) {
  const { status, info, error, refresh } = usePublicIpCheck(true);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [showRawIp, setShowRawIp] = useState(false);

  const matchesCountry =
    info && info.countryCode.toUpperCase() === space.isoCode.toUpperCase();
  const matchesTz =
    info && info.timeZone && info.timeZone === space.timeZone;

  if (variant === 'panel') {
    return (
      <div className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] space-y-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
            {status === 'loading' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-blue)]" />
            ) : matchesCountry ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-emerald)]" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 text-[var(--accent-amber)]" />
            )}
            <span>Real Public IP vs. Space Region</span>
          </div>
          <button
            type="button"
            onClick={refresh}
            disabled={status === 'loading'}
            aria-label="Refresh public IP check"
            className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${status === 'loading' ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {status === 'ready' && info ? (
          <>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="p-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
                <div className="text-[var(--text-muted)]">Detected IP</div>
                <div className="font-mono text-[var(--text-primary)] font-medium mt-0.5 flex items-center gap-1">
                  <span className="truncate">{showRawIp ? info.ip : maskIpAddress(info.ip)}</span>
                  <button
                    type="button"
                    onClick={() => setShowRawIp((v) => !v)}
                    aria-label={showRawIp ? 'Hide IP address' : 'Show IP address'}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
                  >
                    {showRawIp ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  </button>
                </div>
                <div className="text-[var(--text-secondary)] truncate mt-0.5">
                  {info.countryName} ({info.countryCode}){info.city ? ` · ${info.city}` : ''}
                </div>
              </div>
              <div className="p-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)]">
                <div className="text-[var(--text-muted)]">Space Region</div>
                <div className="text-[var(--text-primary)] font-medium mt-0.5 truncate">
                  {space.flag} {space.countryName} ({space.isoCode})
                </div>
                <div className="text-[var(--text-secondary)] truncate mt-0.5 font-mono">
                  {space.timeZone}
                </div>
              </div>
            </div>

            <p
              className={`text-[11px] leading-relaxed ${
                matchesCountry ? 'text-[var(--accent-emerald)]' : 'text-[var(--accent-amber)]'
              }`}
            >
              {matchesCountry
                ? `Your public IP country matches ${space.countryName}.${
                    !matchesTz && info.timeZone ? ` (Note: IP timezone is ${info.timeZone}.)` : ''
                  }`
                : `Region mismatch: your live connection exits in ${info.countryName} (${info.countryCode}), not ${space.countryName} (${space.isoCode}). Connect this Space's VPN profile in your native VPN client to match regions.`}
            </p>
            <p className="text-[10px] text-[var(--text-muted)]">
              Checked live in memory only — never saved to IndexedDB or backups.
            </p>
          </>
        ) : status === 'error' ? (
          <p className="text-[11px] text-[var(--text-secondary)]">{error}</p>
        ) : (
          <p className="text-[11px] text-[var(--text-muted)]">Checking live public IP region...</p>
        )}
      </div>
    );
  }

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => setPopoverOpen((o) => !o)}
        title="Compare your real public IP country against this Space's region"
        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap border transition-colors ${
          status === 'loading'
            ? 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-muted)]'
            : status === 'error'
              ? 'bg-[var(--bg-secondary)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
              : matchesCountry
                ? 'bg-[var(--accent-emerald)]/10 border-[var(--accent-emerald)]/30 text-[var(--accent-emerald)]'
                : 'bg-[var(--accent-amber)]/10 border-[var(--accent-amber)]/30 text-[var(--accent-amber)]'
        }`}
      >
        {status === 'loading' ? (
          <>
            <Loader2 className="w-3 h-3 animate-spin" />
            <span>IP…</span>
          </>
        ) : status === 'ready' && info ? (
          matchesCountry ? (
            <>
              <CheckCircle2 className="w-3 h-3" />
              <span>IP: {info.countryCode}</span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-3 h-3" />
              <span>
                IP: {info.countryCode} ≠ {space.isoCode}
              </span>
            </>
          )
        ) : (
          <span>Check IP</span>
        )}
      </button>

      {popoverOpen && (
        <div className="absolute right-0 top-full mt-2 w-72 z-50 gs-surface rounded-xl p-3.5 shadow-xl border border-[var(--border-strong)] space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[var(--text-primary)]">IP vs. Space Region</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={refresh}
                aria-label="Refresh public IP"
                className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <RefreshCw className={`w-3 h-3 ${status === 'loading' ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setPopoverOpen(false)}
                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] px-1"
              >
                Close
              </button>
            </div>
          </div>

          {status === 'ready' && info ? (
            <>
              <div className="space-y-1 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Real IP</span>
                  <span className="font-mono text-[var(--text-primary)] inline-flex items-center gap-1">
                    {showRawIp ? info.ip : maskIpAddress(info.ip)}
                    <button
                      type="button"
                      onClick={() => setShowRawIp((v) => !v)}
                      aria-label={showRawIp ? 'Hide IP' : 'Reveal IP'}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {showRawIp ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    </button>
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Exit location</span>
                  <span className="text-[var(--text-primary)] font-medium truncate">
                    {info.countryName} ({info.countryCode}){info.city ? `, ${info.city}` : ''}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-muted)]">Space region</span>
                  <span className="text-[var(--text-primary)] font-medium truncate">
                    {space.flag} {space.countryName} ({space.isoCode})
                  </span>
                </div>
              </div>

              <p
                className={`text-[11px] leading-snug ${
                  matchesCountry ? 'text-[var(--accent-emerald)]' : 'text-[var(--accent-amber)]'
                }`}
              >
                {matchesCountry
                  ? 'Connection region matches this Space.'
                  : `Mismatch detected. Connect a ${space.countryName} VPN profile in your native VPN client to change your public IP.`}
              </p>

              {onOpenVpnSettings && (
                <button
                  type="button"
                  onClick={() => {
                    setPopoverOpen(false);
                    onOpenVpnSettings();
                  }}
                  className="w-full px-3 py-1.5 rounded-lg text-[11px] font-medium bg-[var(--accent-blue)] text-white hover:opacity-90"
                >
                  Open VPN &amp; Network
                </button>
              )}
            </>
          ) : status === 'error' ? (
            <p className="text-[11px] text-[var(--text-secondary)]">{error}</p>
          ) : (
            <p className="text-[11px] text-[var(--text-muted)]">Checking public IP location…</p>
          )}
        </div>
      )}
    </div>
  );
}
