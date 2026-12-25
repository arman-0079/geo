import { z } from 'zod';

const BLOCKED_SCHEMES = ['javascript:', 'data:', 'file:', 'vbscript:', 'blob:', 'about:', 'chrome:'];

export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  error?: string;
  warnings: string[];
}

export function validateHttpsUrl(rawInput: string): UrlValidationResult {
  const warnings: string[] = [];
  const trimmed = (rawInput || '').trim();

  if (!trimmed) {
    return { valid: false, error: 'URL is required.', warnings };
  }

  const lower = trimmed.toLowerCase();
  for (const scheme of BLOCKED_SCHEMES) {
    if (lower.startsWith(scheme)) {
      return {
        valid: false,
        error: `Unsafe URL scheme "${scheme}" is not permitted.`,
        warnings,
      };
    }
  }

  if (lower.startsWith('http://')) {
    return {
      valid: false,
      error: 'Only HTTPS URLs are permitted for security.',
      warnings,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Enter a valid full URL starting with https://',
      warnings,
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: `Only https:// URLs are allowed (received "${parsed.protocol}").`,
      warnings,
    };
  }

  if (!parsed.hostname || !parsed.hostname.includes('.') && parsed.hostname !== 'localhost') {
    warnings.push('Hostname does not look like a standard public domain.');
  }

  if (parsed.username || parsed.password) {
    warnings.push('URL contains embedded credentials. Consider removing them for safety.');
  }

  // Flag raw IPv4 literal
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(parsed.hostname)) {
    warnings.push('URL points directly to an IP address rather than a domain name.');
  }

  // Flag punycode / IDN homograph caution
  if (parsed.hostname.split('.').some((label) => label.toLowerCase().startsWith('xn--'))) {
    warnings.push('URL uses an internationalized (punycode) domain. Verify the destination carefully.');
  }

  // Flag excessive subdomains
  if (parsed.hostname.split('.').length > 4) {
    warnings.push('URL has an unusually deep subdomain chain. Confirm it is legitimate.');
  }

  // Reject control characters
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) {
    return { valid: false, error: 'URL contains invalid control characters.', warnings };
  }

  // Normalize trailing slash on bare root path cleanly
  const normalizedUrl = parsed.toString();
  return { valid: true, normalizedUrl, warnings };
}

export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function isDuplicateAppUrl(existingUrls: string[], candidateUrl: string): boolean {
  const candidate = validateHttpsUrl(candidateUrl);
  if (!candidate.valid || !candidate.normalizedUrl) return false;
  const target = candidate.normalizedUrl.replace(/\/+$/, '').toLowerCase();
  return existingUrls.some((u) => u.replace(/\/+$/, '').toLowerCase() === target);
}

export const spaceSchema = z.object({
  name: z.string().trim().min(1, 'Space name is required').max(48, 'Max 48 characters'),
  description: z.string().trim().max(180, 'Max 180 characters').optional().default(''),
  icon: z.enum([
    'globe',
    'briefcase',
    'gamepad',
    'shield',
    'user',
    'compass',
    'code',
    'music',
    'layers',
    'lock',
    'sparkles',
    'book',
  ]),
  accentColor: z.enum(['blue', 'violet', 'emerald', 'amber', 'cyan', 'rose']),
  isoCode: z.string().length(2),
  locale: z.string().min(2).max(20),
  timeZone: z.string().min(2).max(60),
});

export const customAppSchema = z.object({
  name: z.string().trim().min(1, 'App name is required').max(40, 'Max 40 characters'),
  url: z
    .string()
    .trim()
    .refine((val) => validateHttpsUrl(val).valid, {
      message: 'Must be a valid HTTPS URL (unsafe schemes blocked)',
    }),
  description: z.string().trim().max(160, 'Max 160 characters').optional().default(''),
  category: z.enum([
    'Productivity',
    'Communication',
    'Entertainment',
    'Social',
    'Gaming',
    'Privacy',
    'Custom',
  ]),
  accentColor: z.enum(['blue', 'violet', 'emerald', 'amber', 'cyan', 'rose']),
  pinnedToDock: z.boolean().default(false),
});

export const pinFormatSchema = z
  .string()
  .regex(/^\d{4,8}$/, 'PIN must be 4 to 8 digits.');

export const coordinatesSchema = z.object({
  latitude: z.number().min(-90, 'Latitude must be between -90 and 90').max(90, 'Latitude must be between -90 and 90'),
  longitude: z.number().min(-180, 'Longitude must be between -180 and 180').max(180, 'Longitude must be between -180 and 180'),
});
