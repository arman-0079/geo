import React, { useRef, useState } from 'react';
import {
  Activity,
  Download,
  Eye,
  EyeOff,
  Info,
  Play,
  Plus,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { useGeoStore } from '../../stores/useGeoStore';
import { parseWireGuardConfig } from '../../lib/parsers/wireguard';
import { parseOpenVPNConfig } from '../../lib/parsers/openvpn';
import { runHttpsEndpointDiagnostic } from '../../lib/diagnostics';
import { formatRelativeTime } from '../../lib/intl';
import { VPNProfile } from '../../types/geospace';

import { COUNTRIES, getCountryByIso } from '../../data/countries';
import { Modal } from '../ui/Modal';

function buildStarterTemplate(format: 'wireguard' | 'openvpn', isoCode: string, serverHost: string): string {
  const c = getCountryByIso(isoCode);
  const host = serverHost.trim() || `<YOUR_${c.isoCode}_VPN_SERVER_HOST>`;
  if (format === 'wireguard') {
    return `# WireGuard template for ${c.name} (${c.isoCode}) — replace placeholders before connecting
[Interface]
PrivateKey = <YOUR_CLIENT_PRIVATE_KEY>
Address = 10.66.0.2/32
DNS = 1.1.1.1

[Peer]
PublicKey = <YOUR_SERVER_PUBLIC_KEY>
AllowedIPs = 0.0.0.0/0, ::/0
Endpoint = ${host}:51820
PersistentKeepalive = 25`;
  }
  return `# OpenVPN template for ${c.name} (${c.isoCode}) — replace placeholders before connecting
client
dev tun
proto udp
remote ${host} 1194
resolv-retry infinite
nobind
persist-key
persist-tun
cipher AES-256-GCM
auth SHA256
# Add your CA, cert, and key paths or inline blocks before importing into OpenVPN`;
}

export function NetworkVpnPage() {
  const vpnProfiles = useGeoStore((s) => s.vpnProfiles);
  const spaces = useGeoStore((s) => s.spaces);
  const importVpnProfile = useGeoStore((s) => s.importVpnProfile);
  const updateVpnProfile = useGeoStore((s) => s.updateVpnProfile);
  const assignVpnToSpace = useGeoStore((s) => s.assignVpnToSpace);
  const deleteVpnProfile = useGeoStore((s) => s.deleteVpnProfile);
  const networkEndpoints = useGeoStore((s) => s.networkEndpoints);
  const networkTests = useGeoStore((s) => s.networkTests);
  const addNetworkEndpoint = useGeoStore((s) => s.addNetworkEndpoint);
  const deleteNetworkEndpoint = useGeoStore((s) => s.deleteNetworkEndpoint);
  const saveNetworkTestResult = useGeoStore((s) => s.saveNetworkTestResult);
  const clearNetworkTestHistory = useGeoStore((s) => s.clearNetworkTestHistory);
  const pushToast = useGeoStore((s) => s.pushToast);

  const [tab, setTab] = useState<'vpn' | 'diagnostics'>('vpn');
  const [importError, setImportError] = useState<string | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [showRawExportWarn, setShowRawExportWarn] = useState<string | null>(null);
  const [revealSummary, setRevealSummary] = useState<Record<string, boolean>>({});
  const [importRegionIso, setImportRegionIso] = useState<string>('US');
  const [assignSpaceId, setAssignSpaceId] = useState<string>('');
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftIso, setDraftIso] = useState('US');
  const [draftFormat, setDraftFormat] = useState<'wireguard' | 'openvpn'>('wireguard');
  const [draftServer, setDraftServer] = useState('');
  const [draftConfig, setDraftConfig] = useState('');
  const [draftError, setDraftError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Diagnostics state
  const [newEpLabel, setNewEpLabel] = useState('');
  const [newEpUrl, setNewEpUrl] = useState('');
  const [epError, setEpError] = useState<string | null>(null);
  const [runningUrl, setRunningUrl] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const selectedProfile = vpnProfiles.find((p) => p.id === selectedProfileId) ?? vpnProfiles[0] ?? null;

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 512 * 1024) {
      setImportError('Configuration file exceeds the 512 KB safety limit.');
      return;
    }

    const rawText = await file.text();
    const lowerName = file.name.toLowerCase();
    const isWg = lowerName.endsWith('.conf') || /\[interface\]/i.test(rawText);
    const isOvpn = lowerName.endsWith('.ovpn') || /^remote\s+/im.test(rawText);

    if (isWg && !isOvpn) {
      const parsed = parseWireGuardConfig(rawText);
      if (!parsed.valid) {
        setImportError(parsed.errors.join(' '));
        return;
      }
      const firstEndpoint = parsed.summary.peers[0]?.endpoint || 'No endpoint specified';
      const rec = await importVpnProfile({
        name: file.name.replace(/\.(conf|ovpn)$/i, ''),
        format: 'wireguard',
        fileName: file.name,
        regionIsoCode: importRegionIso,
        serverSummary: firstEndpoint,
        redactedConfig: parsed.redactedConfig,
        rawConfig: rawText,
        wireGuard: parsed.summary,
        warnings: parsed.warnings,
      });
      setSelectedProfileId(rec.id);
    } else if (isOvpn) {
      const parsed = parseOpenVPNConfig(rawText);
      if (!parsed.valid) {
        setImportError(parsed.errors.join(' '));
        return;
      }
      const firstRemote = parsed.summary.remotes[0];
      const serverSummary = firstRemote
        ? `${firstRemote.host}${firstRemote.port ? `:${firstRemote.port}` : ''}`
        : 'No remote specified';
      const rec = await importVpnProfile({
        name: file.name.replace(/\.(conf|ovpn)$/i, ''),
        format: 'openvpn',
        fileName: file.name,
        regionIsoCode: importRegionIso,
        serverSummary,
        redactedConfig: parsed.redactedConfig,
        rawConfig: rawText,
        openVPN: parsed.summary,
        warnings: parsed.warnings,
      });
      setSelectedProfileId(rec.id);
    } else {
      setImportError('Unrecognized file format. Import a WireGuard (.conf) or OpenVPN (.ovpn) file.');
    }
  };

  const handleSavePastedProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setDraftError(null);
    const rawText = draftConfig.trim();
    if (!rawText) {
      setDraftError('Paste a configuration or load a starter template first.');
      return;
    }
    const c = getCountryByIso(draftIso);
    const label = draftName.trim() || `${c.name} ${draftFormat === 'wireguard' ? 'WireGuard' : 'OpenVPN'}`;
    const ext = draftFormat === 'wireguard' ? 'conf' : 'ovpn';
    const fileName = `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${ext}`;

    if (draftFormat === 'wireguard') {
      const parsed = parseWireGuardConfig(rawText);
      if (!parsed.valid) {
        setDraftError(parsed.errors.join(' '));
        return;
      }
      const rec = await importVpnProfile({
        name: label,
        format: 'wireguard',
        fileName,
        regionIsoCode: draftIso,
        serverSummary: parsed.summary.peers[0]?.endpoint || 'No endpoint specified',
        redactedConfig: parsed.redactedConfig,
        rawConfig: rawText,
        wireGuard: parsed.summary,
        warnings: parsed.warnings,
      });
      setSelectedProfileId(rec.id);
    } else {
      const parsed = parseOpenVPNConfig(rawText);
      if (!parsed.valid) {
        setDraftError(parsed.errors.join(' '));
        return;
      }
      const remote = parsed.summary.remotes[0];
      const rec = await importVpnProfile({
        name: label,
        format: 'openvpn',
        fileName,
        regionIsoCode: draftIso,
        serverSummary: remote ? `${remote.host}${remote.port ? `:${remote.port}` : ''}` : 'No remote specified',
        redactedConfig: parsed.redactedConfig,
        rawConfig: rawText,
        openVPN: parsed.summary,
        warnings: parsed.warnings,
      });
      setSelectedProfileId(rec.id);
    }
    setPasteModalOpen(false);
    setDraftName('');
    setDraftServer('');
    setDraftConfig('');
  };

  const handleDownloadProfile = (profile: VPNProfile) => {
    if (!profile.rawConfig) {
      pushToast({ title: 'Raw configuration not included in this profile', variant: 'warning' });
      return;
    }
    const blob = new Blob([profile.rawConfig], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = profile.fileName || `${profile.name}.${profile.format === 'wireguard' ? 'conf' : 'ovpn'}`;
    a.click();
    URL.revokeObjectURL(url);
    setShowRawExportWarn(null);
    pushToast({ title: `Exported "${profile.fileName}"`, variant: 'info' });
  };

  const handleRunTest = async (label: string, url: string, endpointId?: string) => {
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunningUrl(url);
    try {
      const result = await runHttpsEndpointDiagnostic({
        url,
        label,
        endpointId,
        timeoutMs: 7000,
        signal: controller.signal,
      });
      await saveNetworkTestResult(result);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setRunningUrl(null);
      }
    }
  };

  const handleCancelTest = () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
  };

  const handleAddEndpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    setEpError(null);
    try {
      await addNetworkEndpoint(newEpLabel, newEpUrl);
      setNewEpLabel('');
      setNewEpUrl('');
      pushToast({ title: 'Endpoint saved', variant: 'success' });
    } catch (err) {
      setEpError(err instanceof Error ? err.message : 'Invalid URL.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            VPN Profiles & Network Diagnostics
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Client-side WireGuard / OpenVPN configuration parser and cancellable HTTPS reachability tests.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] self-start">
          <button
            type="button"
            onClick={() => setTab('vpn')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'vpn'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            VPN Profiles ({vpnProfiles.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('diagnostics')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'diagnostics'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            Diagnostics
          </button>
        </div>
      </div>

      {tab === 'vpn' ? (
        <div className="space-y-5">
          {/* Honest limitation disclosure */}
          <div className="flex items-start gap-3 p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
            <Info className="w-4 h-4 text-[var(--accent-cyan)] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="text-[var(--text-primary)]">Browser sandbox limitation:</strong>{' '}
              Standard web apps cannot establish system-level WireGuard or OpenVPN tunnels from JavaScript. GEO SPACE parses, validates, masks secrets, and stores your configs locally in IndexedDB—never uploaded—so you can review and export them to the official WireGuard or OpenVPN client on your device. Tunnel status is always reported honestly as <span className="font-mono text-[var(--text-primary)]">Not managed by browser</span>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".conf,.ovpn,.txt"
              onChange={(e) => void handleFileImport(e)}
              className="hidden"
            />
            <select
              value={importRegionIso}
              onChange={(e) => setImportRegionIso(e.target.value)}
              aria-label="Country tag for imported VPN file"
              className="gs-input rounded-lg px-3 py-2 text-xs"
            >
              {COUNTRIES.map((c) => (
                <option key={c.isoCode} value={c.isoCode}>
                  {c.flag} {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90"
            >
              <Upload className="w-3.5 h-3.5" />
              Import .conf / .ovpn
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftIso(importRegionIso);
                setDraftError(null);
                setPasteModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
            >
              <Plus className="w-3.5 h-3.5" />
              New / Paste Region Profile
            </button>
          </div>

          {importError && (
            <div className="p-3 rounded-xl bg-[var(--accent-rose)]/10 border border-[var(--accent-rose)]/30 text-xs text-[var(--accent-rose)]">
              {importError}
            </div>
          )}

          {vpnProfiles.length === 0 ? (
            <div className="gs-surface rounded-2xl p-10 text-center space-y-2">
              <p className="text-sm font-medium text-[var(--text-primary)]">No VPN configurations imported</p>
              <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
                Import a WireGuard (.conf) or OpenVPN (.ovpn) file to inspect endpoints, ciphers, DNS settings, and warnings locally.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
              <div className="gs-surface rounded-2xl overflow-hidden divide-y divide-[var(--border-subtle)]">
                {vpnProfiles.map((p) => {
                  const active = selectedProfile?.id === p.id;
                  const regionCountry = p.regionIsoCode ? getCountryByIso(p.regionIsoCode) : null;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedProfileId(p.id)}
                      className={`w-full text-left px-4 py-3.5 transition-colors ${
                        active ? 'bg-[var(--bg-active)]' : 'hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {regionCountry ? `${regionCountry.flag} ` : ''}{p.name}
                        </span>
                        <span className="text-[11px] font-mono text-[var(--text-muted)] uppercase shrink-0">
                          {p.format === 'wireguard' ? 'WG' : 'OVPN'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] font-mono truncate mt-0.5">
                        {p.serverSummary}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-1">
                        {regionCountry ? `${regionCountry.name} · ` : ''}Not managed by browser
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedProfile && (
                <div className="lg:col-span-2 gs-surface rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                        {selectedProfile.regionIsoCode ? `${getCountryByIso(selectedProfile.regionIsoCode).flag} ` : ''}
                        {selectedProfile.name}
                      </h3>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">
                        {selectedProfile.format === 'wireguard' ? 'WireGuard' : 'OpenVPN'} · {selectedProfile.fileName} · Saved locally (not connected)
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowRawExportWarn(selectedProfile.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Export for client
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteVpnProfile(selectedProfile.id)}
                        aria-label="Delete VPN profile"
                        className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-rose)] hover:bg-[var(--bg-hover)]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {showRawExportWarn === selectedProfile.id && (
                    <div className="p-3.5 rounded-xl bg-[var(--accent-amber)]/10 border border-[var(--accent-amber)]/30 text-xs space-y-2">
                      <p className="text-[var(--text-primary)]">
                        <strong>Unencrypted export warning:</strong> The exported file includes the original keys so it can be imported into WireGuard or OpenVPN. Store it securely.
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleDownloadProfile(selectedProfile)}
                          className="px-3 py-1.5 rounded-lg bg-[var(--accent-amber)] text-black font-medium"
                        >
                          Download file
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowRawExportWarn(null)}
                          className="px-3 py-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {selectedProfile.wireGuard && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] space-y-1">
                        <div className="text-[11px] text-[var(--text-muted)]">Interface</div>
                        <div className="font-mono text-[var(--text-primary)]">
                          Address: {selectedProfile.wireGuard.address.join(', ') || '—'}
                        </div>
                        <div className="font-mono text-[var(--text-secondary)]">
                          DNS: {selectedProfile.wireGuard.dns.join(', ') || '—'}
                        </div>
                        <div className="text-[var(--text-secondary)]">
                          Private key: {selectedProfile.wireGuard.hasPrivateKey ? 'Present (masked)' : 'Missing'}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] space-y-1">
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Peers ({selectedProfile.wireGuard.peers.length})
                        </div>
                        {selectedProfile.wireGuard.peers.map((peer, idx) => (
                          <div key={idx} className="space-y-0.5 text-[11px] font-mono">
                            <div className="text-[var(--text-primary)] truncate">
                              Endpoint: {peer.endpoint || '—'}
                            </div>
                            <div className="text-[var(--text-secondary)] truncate">
                              AllowedIPs: {peer.allowedIPs.join(', ') || '—'}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedProfile.openVPN && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] space-y-1">
                        <div className="text-[11px] text-[var(--text-muted)]">Connection directives</div>
                        <div className="font-mono text-[var(--text-primary)]">
                          {selectedProfile.openVPN.dev || '—'} · {selectedProfile.openVPN.proto || '—'}
                        </div>
                        <div className="font-mono text-[var(--text-secondary)] truncate">
                          Remotes: {selectedProfile.openVPN.remotes.map((r) => `${r.host}${r.port ? `:${r.port}` : ''}`).join(', ')}
                        </div>
                        <div className="text-[var(--text-secondary)]">
                          Cipher: {selectedProfile.openVPN.cipher || 'Default'} · Auth: {selectedProfile.openVPN.auth || 'Default'}
                        </div>
                      </div>
                      <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] space-y-1">
                        <div className="text-[11px] text-[var(--text-muted)]">Credentials & inline blocks</div>
                        <div className="text-[var(--text-primary)]">
                          CA: {selectedProfile.openVPN.hasCa ? 'Yes' : 'No'} · Cert: {selectedProfile.openVPN.hasCert ? 'Yes' : 'No'} · Key: {selectedProfile.openVPN.hasKey ? 'Masked' : 'No'}
                        </div>
                        <div className="text-[var(--text-secondary)]">
                          Inline: {selectedProfile.openVPN.inlineBlocks.length > 0 ? selectedProfile.openVPN.inlineBlocks.join(', ') : 'None'}
                        </div>
                      </div>
                    </div>
                  )}

                  {selectedProfile.warnings.length > 0 && (
                    <div className="p-3 rounded-xl bg-[var(--accent-amber)]/10 border border-[var(--accent-amber)]/25 text-[11px] text-[var(--text-primary)] space-y-1">
                      {selectedProfile.warnings.map((w, i) => (
                        <div key={i}>• {w}</div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[var(--text-secondary)]">
                        Redacted configuration preview
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setRevealSummary((prev) => ({
                            ...prev,
                            [selectedProfile.id]: !prev[selectedProfile.id],
                          }))
                        }
                        className="inline-flex items-center gap-1 text-[11px] text-[var(--accent-blue)] hover:underline"
                      >
                        {revealSummary[selectedProfile.id] ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        {revealSummary[selectedProfile.id] ? 'Hide preview' : 'Show redacted preview'}
                      </button>
                    </div>
                    {revealSummary[selectedProfile.id] && (
                      <pre className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-secondary)] overflow-x-auto max-h-64 leading-relaxed">
                        {selectedProfile.redactedConfig}
                      </pre>
                    )}
                  </div>

                  {/* Country region tag & Assign to Space */}
                  <div className="pt-3 border-t border-[var(--border-subtle)] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        Country region tag
                      </label>
                      <select
                        value={selectedProfile.regionIsoCode ?? ''}
                        onChange={(e) =>
                          void updateVpnProfile(selectedProfile.id, {
                            regionIsoCode: e.target.value || undefined,
                          })
                        }
                        className="w-full gs-input rounded-lg px-2.5 py-2 text-xs"
                      >
                        <option value="">No country tag</option>
                        {COUNTRIES.map((c) => (
                          <option key={c.isoCode} value={c.isoCode}>
                            {c.flag} {c.name} ({c.isoCode})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                        Link to Space
                      </label>
                      <div className="flex gap-2">
                        <select
                          value={assignSpaceId || spaces[0]?.id || ''}
                          onChange={(e) => setAssignSpaceId(e.target.value)}
                          disabled={spaces.length === 0}
                          className="flex-1 gs-input rounded-lg px-2.5 py-2 text-xs min-w-0"
                        >
                          {spaces.length === 0 ? (
                            <option>No Spaces yet</option>
                          ) : (
                            spaces.map((sp) => (
                              <option key={sp.id} value={sp.id}>
                                {sp.flag} {sp.name}
                              </option>
                            ))
                          )}
                        </select>
                        <button
                          type="button"
                          disabled={spaces.length === 0}
                          onClick={() => {
                            const target = assignSpaceId || spaces[0]?.id;
                            if (target) void assignVpnToSpace(target, selectedProfile.id);
                          }}
                          className="px-3 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white disabled:opacity-45 shrink-0"
                        >
                          Assign
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Native client connection instructions */}
                  <div className="p-3.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] space-y-1 leading-relaxed">
                    <div className="font-medium text-[var(--text-primary)]">
                      How to connect with {selectedProfile.format === 'wireguard' ? 'WireGuard' : 'OpenVPN'}
                    </div>
                    <ol className="list-decimal list-inside space-y-0.5">
                      <li>Click <strong>Export for client</strong> above to download <span className="font-mono">{selectedProfile.fileName}</span>.</li>
                      <li>Import the file into the official {selectedProfile.format === 'wireguard' ? 'WireGuard' : 'OpenVPN Connect'} app on Windows, macOS, Linux, Android, or iOS.</li>
                      <li>Replace any placeholder keys/endpoints with credentials from your VPN provider and activate the tunnel before launching websites in that Space.</li>
                    </ol>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-start gap-3 p-4 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
            <Activity className="w-4 h-4 text-[var(--accent-blue)] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Tests run directly from your browser using <span className="font-mono">fetch()</span> with a 7-second timeout and cancellation support. Due to browser CORS restrictions, blocked responses and DNS/network failures cannot always be distinguished—timings reflect browser request duration, not true ICMP or VPN tunnel latency.
            </p>
          </div>

          <form onSubmit={handleAddEndpoint} className="gs-surface rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={newEpLabel}
              onChange={(e) => setNewEpLabel(e.target.value)}
              placeholder="Endpoint label"
              className="sm:w-48 gs-input rounded-lg px-3 py-2 text-xs"
            />
            <input
              type="url"
              value={newEpUrl}
              onChange={(e) => setNewEpUrl(e.target.value)}
              placeholder="https://example.com/health"
              className="flex-1 gs-input rounded-lg px-3 py-2 text-xs font-mono"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add endpoint
            </button>
          </form>
          {epError && <p className="text-xs text-[var(--accent-rose)]">{epError}</p>}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {networkEndpoints.map((ep) => {
              const isRunning = runningUrl === ep.url;
              return (
                <div key={ep.id} className="gs-surface rounded-xl p-4 flex flex-col justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {ep.label}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                      {ep.url}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                    {isRunning ? (
                      <button
                        type="button"
                        onClick={handleCancelTest}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--accent-rose)]/15 text-[var(--accent-rose)]"
                      >
                        <Square className="w-3 h-3" />
                        Cancel
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleRunTest(ep.label, ep.url, ep.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                      >
                        <Play className="w-3 h-3" />
                        Test HTTPS
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void deleteNetworkEndpoint(ep.id)}
                      aria-label="Remove endpoint"
                      className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--accent-rose)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Test history ({networkTests.length})
              </h3>
              {networkTests.length > 0 && (
                <button
                  type="button"
                  onClick={() => void clearNetworkTestHistory()}
                  className="text-xs text-[var(--text-secondary)] hover:text-[var(--accent-rose)]"
                >
                  Clear history
                </button>
              )}
            </div>
            <div className="gs-surface rounded-2xl overflow-hidden">
              {networkTests.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-[var(--text-secondary)]">
                  Run an HTTPS check above to view results here.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                        <th className="px-4 py-2.5 font-medium">Endpoint</th>
                        <th className="px-4 py-2.5 font-medium">Outcome</th>
                        <th className="px-4 py-2.5 font-medium text-right">Duration</th>
                        <th className="px-4 py-2.5 font-medium text-right">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {networkTests.map((t) => (
                        <tr key={t.id}>
                          <td className="px-4 py-3">
                            <div className="font-medium text-[var(--text-primary)]">{t.label}</div>
                            <div className="text-[11px] text-[var(--text-muted)] mt-0.5 max-w-md truncate">
                              {t.message}
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={
                                t.outcome === 'success'
                                  ? 'text-[var(--accent-emerald)] font-medium'
                                  : t.outcome === 'http_error' || t.outcome === 'timeout'
                                  ? 'text-[var(--accent-amber)] font-medium'
                                  : 'text-[var(--text-secondary)] font-medium'
                              }
                            >
                              {t.outcome === 'success'
                                ? `HTTP ${t.statusCode}`
                                : t.outcome === 'http_error'
                                ? `HTTP ${t.statusCode}`
                                : t.outcome === 'cors_or_network'
                                ? 'CORS / Network'
                                : t.outcome}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                            {t.durationMs} ms
                          </td>
                          <td className="px-4 py-3 text-right text-[var(--text-muted)] whitespace-nowrap tabular-nums">
                            {formatRelativeTime(t.timestamp)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <Modal
        open={pasteModalOpen}
        onClose={() => setPasteModalOpen(false)}
        title="New / Paste Region VPN Profile"
        description="Tag a WireGuard or OpenVPN configuration to a country region. Parsed locally and never uploaded."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSavePastedProfile} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Country region
              </label>
              <select
                value={draftIso}
                onChange={(e) => setDraftIso(e.target.value)}
                className="w-full gs-input rounded-lg px-3 py-2 text-xs"
              >
                {COUNTRIES.map((c) => (
                  <option key={c.isoCode} value={c.isoCode}>
                    {c.flag} {c.name} ({c.isoCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Format
              </label>
              <select
                value={draftFormat}
                onChange={(e) => setDraftFormat(e.target.value as 'wireguard' | 'openvpn')}
                className="w-full gs-input rounded-lg px-3 py-2 text-xs"
              >
                <option value="wireguard">WireGuard (.conf)</option>
                <option value="openvpn">OpenVPN (.ovpn)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Profile name
              </label>
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder={`e.g. ${getCountryByIso(draftIso).name} Node`}
                className="w-full gs-input rounded-lg px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Server host (for template)
              </label>
              <input
                type="text"
                value={draftServer}
                onChange={(e) => setDraftServer(e.target.value)}
                placeholder="vpn.example.com"
                className="w-full gs-input rounded-lg px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Configuration contents
            </label>
            <button
              type="button"
              onClick={() => setDraftConfig(buildStarterTemplate(draftFormat, draftIso, draftServer))}
              className="text-xs font-medium text-[var(--accent-blue)] hover:underline"
            >
              Load starter template
            </button>
          </div>
          <textarea
            rows={8}
            value={draftConfig}
            onChange={(e) => setDraftConfig(e.target.value)}
            placeholder="Paste your WireGuard .conf or OpenVPN .ovpn text here, or load a starter template..."
            className="w-full gs-input rounded-xl p-3 text-[11px] font-mono leading-relaxed"
          />

          <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
            Starter templates contain placeholder keys only. Replace them with real provider credentials before importing into your native VPN client.
          </p>

          {draftError && <p className="text-xs text-[var(--accent-rose)] font-medium">{draftError}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setPasteModalOpen(false)}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90"
            >
              Save Region Profile
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
