import { WireGuardPeer, WireGuardSummary } from '../../types/geospace';

export interface WireGuardParseResult {
  valid: boolean;
  summary: WireGuardSummary;
  redactedConfig: string;
  warnings: string[];
  errors: string[];
}

export function parseWireGuardConfig(rawText: string): WireGuardParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const summary: WireGuardSummary = {
    address: [],
    dns: [],
    hasPrivateKey: false,
    peers: [],
  };

  if (!rawText || !rawText.trim()) {
    return {
      valid: false,
      summary,
      redactedConfig: '',
      warnings,
      errors: ['Configuration file is empty.'],
    };
  }

  const lines = rawText.split(/\r?\n/);
  const redactedLines: string[] = [];
  let section: 'none' | 'interface' | 'peer' = 'none';
  let currentPeer: WireGuardPeer | null = null;
  let sawInterface = false;

  const commitPeer = () => {
    if (currentPeer) {
      if (!currentPeer.publicKey) {
        warnings.push('A [Peer] section is missing a PublicKey.');
      }
      if (currentPeer.allowedIPs.length === 0) {
        warnings.push('A [Peer] section has no AllowedIPs configured.');
      }
      summary.peers.push(currentPeer);
      currentPeer = null;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';')) {
      redactedLines.push(rawLine);
      continue;
    }

    const sectionMatch = trimmed.match(/^\[([A-Za-z]+)\]$/);
    if (sectionMatch) {
      commitPeer();
      const name = sectionMatch[1].toLowerCase();
      if (name === 'interface') {
        section = 'interface';
        sawInterface = true;
      } else if (name === 'peer') {
        section = 'peer';
        currentPeer = {
          publicKey: '',
          hasPresharedKey: false,
          allowedIPs: [],
        };
      } else {
        section = 'none';
        warnings.push(`Unknown section [${sectionMatch[1]}] preserved as-is.`);
      }
      redactedLines.push(rawLine);
      continue;
    }

    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) {
      warnings.push(`Unrecognized line format: "${trimmed.slice(0, 32)}".`);
      redactedLines.push(rawLine);
      continue;
    }

    const key = trimmed.slice(0, eqIndex).trim();
    const lowerKey = key.toLowerCase();
    const value = trimmed.slice(eqIndex + 1).trim();

    if (section === 'interface') {
      if (lowerKey === 'privatekey') {
        summary.hasPrivateKey = value.length > 0;
        redactedLines.push(`${key} = [REDACTED]`);
        continue;
      }
      if (lowerKey === 'address') {
        summary.address.push(...value.split(',').map((s) => s.trim()).filter(Boolean));
      } else if (lowerKey === 'dns') {
        summary.dns.push(...value.split(',').map((s) => s.trim()).filter(Boolean));
      } else if (lowerKey === 'mtu') {
        const mtu = parseInt(value, 10);
        if (!Number.isNaN(mtu)) summary.mtu = mtu;
      } else if (lowerKey === 'listenport') {
        const port = parseInt(value, 10);
        if (!Number.isNaN(port)) summary.listenPort = port;
      }
      redactedLines.push(rawLine);
    } else if (section === 'peer' && currentPeer) {
      if (lowerKey === 'publickey') {
        currentPeer.publicKey = value;
      } else if (lowerKey === 'presharedkey') {
        currentPeer.hasPresharedKey = value.length > 0;
        redactedLines.push(`${key} = [REDACTED]`);
        continue;
      } else if (lowerKey === 'allowedips') {
        currentPeer.allowedIPs.push(...value.split(',').map((s) => s.trim()).filter(Boolean));
      } else if (lowerKey === 'endpoint') {
        currentPeer.endpoint = value;
      } else if (lowerKey === 'persistentkeepalive') {
        const keepalive = parseInt(value, 10);
        if (!Number.isNaN(keepalive)) currentPeer.persistentKeepalive = keepalive;
      }
      redactedLines.push(rawLine);
    } else {
      redactedLines.push(rawLine);
    }
  }

  commitPeer();

  if (!sawInterface) {
    errors.push('Missing required [Interface] section.');
  }
  if (summary.peers.length === 0) {
    errors.push('Missing required [Peer] section.');
  }
  if (!summary.hasPrivateKey) {
    warnings.push('No PrivateKey found in [Interface].');
  }
  if (summary.address.length === 0) {
    warnings.push('No interface Address specified.');
  }

  return {
    valid: errors.length === 0,
    summary,
    redactedConfig: redactedLines.join('\n'),
    warnings,
    errors,
  };
}
