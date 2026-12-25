import { OpenVPNSummary } from '../../types/geospace';

export interface OpenVPNParseResult {
  valid: boolean;
  summary: OpenVPNSummary;
  redactedConfig: string;
  warnings: string[];
  errors: string[];
}

const SENSITIVE_INLINE_TAGS = new Set(['key', 'tls-auth', 'tls-crypt', 'tls-crypt-v2', 'pkcs12']);
const KNOWN_INLINE_TAGS = new Set([
  'ca',
  'cert',
  'key',
  'tls-auth',
  'tls-crypt',
  'tls-crypt-v2',
  'dh',
  'extra-certs',
  'pkcs12',
]);

export function parseOpenVPNConfig(rawText: string): OpenVPNParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const summary: OpenVPNSummary = {
    client: false,
    remotes: [],
    nobind: false,
    persistKey: false,
    persistTun: false,
    authUserPass: false,
    hasCa: false,
    hasCert: false,
    hasKey: false,
    hasTlsAuth: false,
    inlineBlocks: [],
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
  let activeBlock: string | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (activeBlock) {
      const closeMatch = trimmed.match(/^<\/([a-z0-9-]+)>$/i);
      if (closeMatch && closeMatch[1].toLowerCase() === activeBlock) {
        if (SENSITIVE_INLINE_TAGS.has(activeBlock)) {
          redactedLines.push(`  [REDACTED INLINE ${activeBlock.toUpperCase()} BLOCK]`);
        }
        redactedLines.push(rawLine);
        activeBlock = null;
      } else if (!SENSITIVE_INLINE_TAGS.has(activeBlock)) {
        // Keep non-secret cert header lines summarized
        if (trimmed.startsWith('-----BEGIN') || trimmed.startsWith('-----END')) {
          redactedLines.push(rawLine);
        }
      }
      continue;
    }

    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith(';')) {
      redactedLines.push(rawLine);
      continue;
    }

    const openMatch = trimmed.match(/^<([a-z0-9-]+)>$/i);
    if (openMatch) {
      const tag = openMatch[1].toLowerCase();
      if (KNOWN_INLINE_TAGS.has(tag)) {
        activeBlock = tag;
        if (!summary.inlineBlocks.includes(tag)) summary.inlineBlocks.push(tag);
        if (tag === 'ca') summary.hasCa = true;
        if (tag === 'cert') summary.hasCert = true;
        if (tag === 'key') summary.hasKey = true;
        if (tag === 'tls-auth' || tag === 'tls-crypt' || tag === 'tls-crypt-v2') {
          summary.hasTlsAuth = true;
        }
        redactedLines.push(rawLine);
        continue;
      }
    }

    const parts = trimmed.split(/\s+/);
    const directive = parts[0].toLowerCase();
    const args = parts.slice(1);

    switch (directive) {
      case 'client':
        summary.client = true;
        break;
      case 'dev':
        summary.dev = args[0];
        break;
      case 'proto':
        summary.proto = args[0];
        break;
      case 'remote':
        if (args[0]) {
          summary.remotes.push({ host: args[0], port: args[1], proto: args[2] });
        }
        break;
      case 'resolv-retry':
        summary.resolvRetry = args[0];
        break;
      case 'nobind':
        summary.nobind = true;
        break;
      case 'persist-key':
        summary.persistKey = true;
        break;
      case 'persist-tun':
        summary.persistTun = true;
        break;
      case 'ca':
        summary.hasCa = true;
        break;
      case 'cert':
        summary.hasCert = true;
        break;
      case 'key':
        summary.hasKey = true;
        redactedLines.push('key [REDACTED_PATH]');
        continue;
      case 'tls-auth':
      case 'tls-crypt':
        summary.hasTlsAuth = true;
        redactedLines.push(`${directive} [REDACTED]`);
        continue;
      case 'auth-user-pass':
        summary.authUserPass = true;
        break;
      case 'cipher':
      case 'data-ciphers':
        summary.cipher = args.join(' ');
        break;
      case 'auth':
        summary.auth = args[0];
        break;
      default:
        break;
    }

    redactedLines.push(rawLine);
  }

  if (activeBlock) {
    errors.push(`Unclosed inline block <${activeBlock}>.`);
  }
  if (summary.remotes.length === 0) {
    errors.push('Missing at least one "remote" server directive.');
  }
  if (!summary.dev) {
    warnings.push('No "dev" directive specified (commonly "tun").');
  }
  if (!summary.hasCa) {
    warnings.push('No CA certificate reference or inline <ca> block detected.');
  }
  if (!summary.client) {
    warnings.push('Directive "client" was not found; verify this is a client profile.');
  }

  return {
    valid: errors.length === 0,
    summary,
    redactedConfig: redactedLines.join('\n'),
    warnings,
    errors,
  };
}
