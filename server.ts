import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const FETCH_TIMEOUT_MS = 9000;
const MAX_HTML_BYTES = 2 * 1024 * 1024; // 2 MB cap
const MAX_REDIRECTS = 4;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// Simple per-IP sliding-window rate limiter for browser API routes
const rateBuckets = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 90;

function checkRateLimit(req: Request, res: Response): boolean {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const history = (rateBuckets.get(key) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (history.length >= RATE_MAX_REQUESTS) {
    res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
    return false;
  }
  history.push(now);
  rateBuckets.set(key, history);
  if (rateBuckets.size > 500) {
    for (const [ip, times] of rateBuckets.entries()) {
      if (times.every((t) => now - t >= RATE_WINDOW_MS)) {
        rateBuckets.delete(ip);
      }
    }
  }
  return true;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    return isPrivateOrReservedIpv4(ip);
  }
  if (version === 6) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // Unique local
    if (
      normalized.startsWith('fe80') ||
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true; // Link-local
    }
    if (normalized.startsWith('ff')) return true; // Multicast
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) return isPrivateOrReservedIpv4(mapped);
    }
    return false;
  }
  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.+$/, '');
  if (
    !lower ||
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === 'metadata.google.internal' ||
    lower === 'metadata'
  ) {
    return true;
  }
  if (net.isIP(lower)) {
    return isPrivateOrReservedIp(lower);
  }
  return false;
}

async function assertSafePublicHttpsUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Enter a valid HTTPS URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new Error('Private, loopback, and internal network addresses are blocked.');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new Error('Only standard HTTPS port 443 is permitted.');
  }

  let resolved: Array<{ address: string; family: number }>;
  try {
    resolved = await dns.lookup(parsed.hostname, { all: true, verbatim: true });
  } catch {
    throw new Error(`Could not resolve domain "${parsed.hostname}".`);
  }
  if (!resolved.length) {
    throw new Error(`Could not resolve domain "${parsed.hostname}".`);
  }
  for (const record of resolved) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error('Destination resolves to a restricted private or internal address.');
    }
  }
  return parsed;
}

async function safeFetchHttps(
  initialUrl: string,
  options: { method?: 'GET' | 'HEAD'; acceptLanguage?: string; accept?: string; userAgent?: string } = {}
): Promise<{ response: globalThis.Response; finalUrl: string }> {
  let currentUrl = initialUrl;
  const method = options.method || 'GET';

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const safeUrl = await assertSafePublicHttpsUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let response: globalThis.Response;
    try {
      response = await fetch(safeUrl.toString(), {
        method,
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': options.userAgent || USER_AGENT,
          Accept: options.accept || 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': options.acceptLanguage || 'en-US,en;q=0.9',
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        return { response, finalUrl: safeUrl.toString() };
      }
      const nextUrl = new URL(location, safeUrl).toString();
      await response.body?.cancel().catch(() => {});
      currentUrl = nextUrl;
      continue;
    }

    return { response, finalUrl: safeUrl.toString() };
  }

  throw new Error('Too many redirects while loading the website.');
}

async function readBodyWithLimit(response: globalThis.Response, maxBytes: number): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      const remaining = maxBytes - (total - value.byteLength);
      if (remaining > 0) {
        chunks.push(value.subarray(0, remaining));
      }
      await reader.cancel().catch(() => {});
      break;
    }
    chunks.push(value);
  }

  const combined = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(combined);
}

function inspectFramingHeaders(headers: Headers): { frameable: boolean; blockReason?: string } {
  const xfo = (headers.get('x-frame-options') || '').trim().toUpperCase();
  if (xfo) {
    if (xfo.includes('DENY')) {
      return { frameable: false, blockReason: 'Site sends X-Frame-Options: DENY.' };
    }
    if (xfo.includes('SAMEORIGIN')) {
      return { frameable: false, blockReason: 'Site sends X-Frame-Options: SAMEORIGIN.' };
    }
    if (xfo.includes('ALLOW-FROM')) {
      return { frameable: false, blockReason: 'Site restricts framing via X-Frame-Options.' };
    }
  }

  const csp = headers.get('content-security-policy') || '';
  if (csp) {
    const directives = csp.split(';').map((d) => d.trim());
    for (const directive of directives) {
      if (directive.toLowerCase().startsWith('frame-ancestors')) {
        const value = directive.slice('frame-ancestors'.length).trim();
        if (!value || value === '*' || value.includes('https:')) {
          return { frameable: true };
        }
        return {
          frameable: false,
          blockReason: `Site restricts framing via CSP frame-ancestors (${value.slice(0, 60)}).`,
        };
      }
    }
  }

  return { frameable: true };
}

function resolveSafeHttpsHref(raw: string | undefined, baseUrl: string): string | null {
  if (!raw) return null;
  const trimmed = decodeHtmlEntities(raw).trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('tel:')
  ) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'https:') return null;
    if (resolved.username || resolved.password) return null;
    return resolved.toString();
  } catch {
    return null;
  }
}

function extractYouTubeVideoId(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') {
        const v = u.searchParams.get('v');
        return v && /^[a-zA-Z0-9_-]{6,15}$/.test(v) ? v : null;
      }
      const m = u.pathname.match(/^\/(embed|shorts|live)\/([a-zA-Z0-9_-]{6,15})/);
      return m ? m[2] : null;
    }
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      return id && /^[a-zA-Z0-9_-]{6,15}$/.test(id) ? id : null;
    }
  } catch {
    return null;
  }
  return null;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  copy: '©',
  reg: '®',
  trade: '™',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  middot: '·',
};

function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (_m, ent: string) => {
    if (ent.startsWith('#x') || ent.startsWith('#X')) {
      const code = Number.parseInt(ent.slice(2), 16);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    if (ent.startsWith('#')) {
      const code = Number.parseInt(ent.slice(1), 10);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    return NAMED_ENTITIES[ent.toLowerCase()] ?? `&${ent};`;
  });
}

function cleanText(text: string): string {
  return decodeHtmlEntities(text).replace(/\s+/g, ' ').trim();
}

function stripTags(htmlFragment: string): string {
  return cleanText(htmlFragment.replace(/<[^>]*>/g, ' '));
}

function getAttr(tagAttrs: string, attrName: string): string | undefined {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`' + `]+))`, 'i');
  const m = tagAttrs.match(re);
  if (!m) return undefined;
  return m[1] ?? m[2] ?? m[3];
}

function stripBlockTagContent(html: string, tagName: string): string {
  const lower = html.toLowerCase();
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}>`;
  let out = '';
  let cursor = 0;

  while (cursor < html.length) {
    const start = lower.indexOf(openToken, cursor);
    if (start === -1) {
      out += html.slice(cursor);
      break;
    }
    const nextChar = lower[start + openToken.length];
    if (nextChar && nextChar !== '>' && nextChar !== ' ' && nextChar !== '\n' && nextChar !== '\t' && nextChar !== '\r' && nextChar !== '/') {
      out += html.slice(cursor, start + openToken.length);
      cursor = start + openToken.length;
      continue;
    }
    out += html.slice(cursor, start);
    const openEnd = lower.indexOf('>', start);
    if (openEnd === -1) break;
    if (html[openEnd - 1] === '/') {
      cursor = openEnd + 1;
      continue;
    }
    const closeIdx = lower.indexOf(closeToken, openEnd + 1);
    if (closeIdx === -1) break;
    cursor = closeIdx + closeToken.length;
  }
  return out;
}

type ReaderBlock =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string; links?: Array<{ text: string; url: string }> }
  | { type: 'quote'; text: string }
  | { type: 'listItem'; text: string }
  | { type: 'code'; text: string }
  | { type: 'image'; src: string; alt: string };

function extractReaderContent(html: string, finalUrl: string) {
  const metaMap = new Map<string, string>();
  const metaTagRe = /<meta\b([^>]{0,2000})>/gi;
  let metaMatch: RegExpExecArray | null;
  let metaCount = 0;
  while ((metaMatch = metaTagRe.exec(html)) !== null && metaCount < 200) {
    metaCount++;
    const attrs = metaMatch[1];
    const key = (getAttr(attrs, 'property') || getAttr(attrs, 'name') || '').toLowerCase();
    const content = getAttr(attrs, 'content');
    if (key && content && !metaMap.has(key)) {
      metaMap.set(key, cleanText(content));
    }
  }

  const titleMatch = html.match(/<title\b[^>]*>([\s\S]{0,600}?)<\/title>/i);
  const hostname = new URL(finalUrl).hostname;
  const title = metaMap.get('og:title') || (titleMatch ? stripTags(titleMatch[1]) : '') || hostname;
  const siteName = metaMap.get('og:site_name') || hostname.replace(/^www\./, '');
  const description = metaMap.get('og:description') || metaMap.get('description') || '';
  const ogImageUrl = resolveSafeHttpsHref(metaMap.get('og:image'), finalUrl);

  let faviconUrl: string | null = null;
  const linkTagRe = /<link\b([^>]{0,1200})>/gi;
  let linkMatch: RegExpExecArray | null;
  let linkCount = 0;
  while ((linkMatch = linkTagRe.exec(html)) !== null && linkCount < 100) {
    linkCount++;
    const attrs = linkMatch[1];
    const rel = (getAttr(attrs, 'rel') || '').toLowerCase();
    if (rel.includes('icon')) {
      const href = resolveSafeHttpsHref(getAttr(attrs, 'href'), finalUrl);
      if (href) {
        faviconUrl = href;
        break;
      }
    }
  }
  if (!faviconUrl) {
    faviconUrl = resolveSafeHttpsHref('/favicon.ico', finalUrl);
  }

  // Extract YouTube IDs before removing scripts/iframes
  const youtubeIds: string[] = [];
  const ytSeen = new Set<string>();
  const ytAttrRe = /\b(?:src|href)\s*=\s*(?:"([^"]{8,400})"|'([^']{8,400})')/gi;
  let ytMatch: RegExpExecArray | null;
  let ytScan = 0;
  while ((ytMatch = ytAttrRe.exec(html)) !== null && youtubeIds.length < 6 && ytScan < 1500) {
    ytScan++;
    const resolved = resolveSafeHttpsHref(ytMatch[1] || ytMatch[2], finalUrl);
    if (!resolved) continue;
    const id = extractYouTubeVideoId(resolved);
    if (id && !ytSeen.has(id)) {
      ytSeen.add(id);
      youtubeIds.push(id);
    }
  }

  // Linear-time strip of non-content / executable blocks
  let sanitized = html.replace(/<!--[\s\S]*?-->/g, ' ');
  for (const tag of ['script', 'style', 'noscript', 'svg', 'iframe', 'object', 'embed', 'template', 'head']) {
    sanitized = stripBlockTagContent(sanitized, tag);
  }

  // Extract navigable links in linear scan
  const navLinks: Array<{ text: string; url: string }> = [];
  const seenLinks = new Set<string>();
  const anchorRe = /<a\b([^>]{0,1200})>([\s\S]{0,600}?)<\/a>/gi;
  let aMatch: RegExpExecArray | null;
  let aCount = 0;
  while ((aMatch = anchorRe.exec(sanitized)) !== null && navLinks.length < 36 && aCount < 1000) {
    aCount++;
    const href = resolveSafeHttpsHref(getAttr(aMatch[1], 'href'), finalUrl);
    const text = stripTags(aMatch[2]).slice(0, 72);
    if (!href || !text || text.length < 2 || href === finalUrl) continue;
    const key = href.replace(/\/+$/, '').toLowerCase();
    if (seenLinks.has(key)) continue;
    seenLinks.add(key);
    navLinks.push({ text, url: href });
  }

  // Remove header/footer/nav chrome before reading main blocks if document is large
  const bodyClean = stripBlockTagContent(stripBlockTagContent(sanitized, 'nav'), 'footer');

  const blocks: ReaderBlock[] = [];
  const seenTexts = new Set<string>();
  const blockRe =
    /<(h[1-4]|p|blockquote|li|pre)\b[^>]*>([\s\S]{0,4000}?)<\/\1>|<img\b([^>]{0,1500})>/gi;
  let bMatch: RegExpExecArray | null;
  let scanCount = 0;

  while ((bMatch = blockRe.exec(bodyClean)) !== null && blocks.length < 150 && scanCount < 2000) {
    scanCount++;
    if (bMatch[3] !== undefined) {
      const imgAttrs = bMatch[3];
      const src = resolveSafeHttpsHref(getAttr(imgAttrs, 'src') || getAttr(imgAttrs, 'data-src'), finalUrl);
      if (!src) continue;
      if (!blocks.some((b) => b.type === 'image' && b.src === src)) {
        const alt = cleanText(getAttr(imgAttrs, 'alt') || '').slice(0, 140);
        blocks.push({ type: 'image', src, alt });
      }
      continue;
    }

    const tag = (bMatch[1] || '').toLowerCase();
    const inner = bMatch[2] || '';

    if (tag === 'pre') {
      const codeText = decodeHtmlEntities(inner.replace(/<[^>]*>/g, '')).trim().slice(0, 2500);
      if (codeText.length > 2) {
        blocks.push({ type: 'code', text: codeText });
      }
      continue;
    }

    const text = stripTags(inner);
    const minLen = tag.startsWith('h') ? 2 : 12;
    if (!text || text.length < minLen) continue;
    const dedupeKey = `${tag}:${text.slice(0, 120)}`;
    if (seenTexts.has(dedupeKey)) continue;
    seenTexts.add(dedupeKey);

    if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
      blocks.push({ type: 'heading', level: Number(tag[1]), text: text.slice(0, 220) });
    } else if (tag === 'blockquote') {
      blocks.push({ type: 'quote', text: text.slice(0, 1000) });
    } else if (tag === 'li') {
      blocks.push({ type: 'listItem', text: text.slice(0, 500) });
    } else {
      const inlineLinks: Array<{ text: string; url: string }> = [];
      const inlineRe = /<a\b([^>]{0,1000})>([\s\S]{0,300}?)<\/a>/gi;
      let im: RegExpExecArray | null;
      while ((im = inlineRe.exec(inner)) !== null && inlineLinks.length < 6) {
        const linkText = stripTags(im[2]).slice(0, 60);
        const href = resolveSafeHttpsHref(getAttr(im[1], 'href'), finalUrl);
        if (linkText && href) inlineLinks.push({ text: linkText, url: href });
      }
      blocks.push({
        type: 'paragraph',
        text: text.slice(0, 1500),
        links: inlineLinks.length ? inlineLinks : undefined,
      });
    }
  }

  return {
    title,
    siteName,
    description,
    faviconUrl,
    ogImageUrl,
    blocks,
    navLinks,
    youtubeIds,
  };
}

function parseAcceptLanguage(hl: string | undefined): string {
  if (!hl) return 'en-US,en;q=0.9';
  const safe = hl.replace(/[^a-zA-Z-]/g, '').slice(0, 12);
  if (!safe) return 'en-US,en;q=0.9';
  const base = safe.split('-')[0];
  return `${safe},${base};q=0.8,en;q=0.6`;
}

function safeIsoCode(raw: string | undefined): string {
  const cleaned = (raw || 'US').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
  return cleaned.length === 2 ? cleaned : 'US';
}

function safeHlParam(raw: string | undefined): string {
  const cleaned = (raw || 'en').replace(/[^a-zA-Z-]/g, '').slice(0, 10);
  return cleaned || 'en';
}

function collectYouTubeVideos(
  node: unknown,
  results: Array<{
    videoId: string;
    title: string;
    channelName: string;
    duration: string;
    views: string;
    publishedText: string;
    thumbnailUrl: string;
  }>,
  seen: Set<string>,
  depth = 0
): void {
  if (!node || typeof node !== 'object' || results.length >= 24 || depth > 28) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectYouTubeVideos(item, results, seen, depth + 1);
      if (results.length >= 24) return;
    }
    return;
  }

  const obj = node as Record<string, unknown>;
  const vr = obj.videoRenderer as Record<string, unknown> | undefined;
  if (vr && typeof vr.videoId === 'string' && /^[a-zA-Z0-9_-]{6,15}$/.test(vr.videoId)) {
    const videoId = vr.videoId;
    if (!seen.has(videoId)) {
      seen.add(videoId);
      const titleObj = vr.title as { runs?: Array<{ text?: string }>; simpleText?: string } | undefined;
      const title =
        titleObj?.simpleText ||
        (titleObj?.runs || []).map((r) => r.text || '').join('').trim() ||
        'Untitled video';

      const ownerObj = (vr.ownerText || vr.longBylineText || vr.shortBylineText) as
        | { runs?: Array<{ text?: string }>; simpleText?: string }
        | undefined;
      const channelName =
        ownerObj?.simpleText || (ownerObj?.runs || []).map((r) => r.text || '').join('').trim() || 'YouTube';

      const lengthObj = vr.lengthText as { simpleText?: string } | undefined;
      const viewObj = (vr.shortViewCountText || vr.viewCountText) as
        | { simpleText?: string; runs?: Array<{ text?: string }> }
        | undefined;
      const pubObj = vr.publishedTimeText as { simpleText?: string } | undefined;

      const views =
        viewObj?.simpleText || (viewObj?.runs || []).map((r) => r.text || '').join('').trim() || '';

      results.push({
        videoId,
        title,
        channelName,
        duration: lengthObj?.simpleText || 'LIVE',
        views,
        publishedText: pubObj?.simpleText || '',
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      });
    }
    return;
  }

  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      collectYouTubeVideos(val, results, seen, depth + 1);
      if (results.length >= 24) return;
    }
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.get('/api/browser/health', (_req, res) => {
    res.json({ ok: true });
  });

  // 1. Probe framing headers (X-Frame-Options / CSP frame-ancestors) safely
  app.get('/api/browser/probe', async (req, res) => {
    if (!checkRateLimit(req, res)) return;
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url query parameter.' });
      return;
    }

    try {
      let result = await safeFetchHttps(rawUrl, { method: 'HEAD' });
      if (result.response.status === 405 || result.response.status === 403 || result.response.status === 400) {
        await result.response.body?.cancel().catch(() => {});
        result = await safeFetchHttps(rawUrl, { method: 'GET' });
      }
      await result.response.body?.cancel().catch(() => {});

      const framing = inspectFramingHeaders(result.response.headers);
      res.json({
        status: result.response.status,
        finalUrl: result.finalUrl,
        contentType: result.response.headers.get('content-type') || '',
        frameable: framing.frameable,
        blockReason: framing.blockReason || null,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to reach destination website.';
      res.status(400).json({ error: message, frameable: false });
    }
  });

  // 2. Safe structured Reader Mode JSON extractor (no raw HTML passthrough, no script execution)
  app.get('/api/browser/reader', async (req, res) => {
    if (!checkRateLimit(req, res)) return;
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const langParam = typeof req.query.hl === 'string' ? req.query.hl : undefined;
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url query parameter.' });
      return;
    }

    try {
      const { response, finalUrl } = await safeFetchHttps(rawUrl, {
        method: 'GET',
        acceptLanguage: parseAcceptLanguage(langParam),
      });

      const framing = inspectFramingHeaders(response.headers);
      const contentType = response.headers.get('content-type') || '';

      if (!contentType.toLowerCase().includes('text/html') && !contentType.toLowerCase().includes('application/xhtml')) {
        await response.body?.cancel().catch(() => {});
        const host = new URL(finalUrl).hostname;
        res.json({
          finalUrl,
          status: response.status,
          contentType,
          frameable: framing.frameable,
          blockReason: framing.blockReason || null,
          title: host,
          siteName: host,
          description: `This resource returned "${contentType || 'non-HTML content'}". Open it directly in a new tab to view or download it.`,
          faviconUrl: null,
          ogImageUrl: null,
          blocks: [],
          navLinks: [],
          youtubeIds: [],
          nonHtml: true,
        });
        return;
      }

      const html = await readBodyWithLimit(response, MAX_HTML_BYTES);
      const extracted = extractReaderContent(html, finalUrl);

      res.json({
        finalUrl,
        status: response.status,
        contentType,
        frameable: framing.frameable,
        blockReason: framing.blockReason || null,
        ...extracted,
        nonHtml: false,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch readable preview.';
      res.status(400).json({ error: message });
    }
  });

  // 3. Dedicated YouTube regional search (strictly fetches www.youtube.com only)
  app.get('/api/browser/youtube-search', async (req, res) => {
    if (!checkRateLimit(req, res)) return;
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    const gl = safeIsoCode(typeof req.query.gl === 'string' ? req.query.gl : undefined);
    const hl = safeHlParam(typeof req.query.hl === 'string' ? req.query.hl : undefined);

    const effectiveQuery = rawQuery || `top trending videos ${gl}`;
    const ytUrl = new URL('https://www.youtube.com/results');
    ytUrl.searchParams.set('search_query', effectiveQuery);
    ytUrl.searchParams.set('gl', gl);
    ytUrl.searchParams.set('hl', hl);

    try {
      const { response } = await safeFetchHttps(ytUrl.toString(), {
        method: 'GET',
        acceptLanguage: parseAcceptLanguage(hl),
      });
      const html = await readBodyWithLimit(response, MAX_HTML_BYTES);

      const marker = 'var ytInitialData = ';
      const startIdx = html.indexOf(marker);
      const videos: Array<{
        videoId: string;
        title: string;
        channelName: string;
        duration: string;
        views: string;
        publishedText: string;
        thumbnailUrl: string;
      }> = [];

      if (startIdx !== -1) {
        const jsonStart = startIdx + marker.length;
        const jsonEnd = html.indexOf(';</script>', jsonStart);
        if (jsonEnd !== -1 && jsonEnd - jsonStart < MAX_HTML_BYTES) {
          const parsed = JSON.parse(html.slice(jsonStart, jsonEnd)) as unknown;
          collectYouTubeVideos(parsed, videos, new Set());
        }
      }

      res.json({
        query: rawQuery,
        effectiveQuery,
        gl,
        hl,
        videos,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to search YouTube right now.';
      res.status(502).json({ error: message, videos: [] });
    }
  });

  // 4. Hardened Sandbox Proxy View (renders styled HTML in an isolated, script-free opaque sandbox)
  function escapeHtmlText(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeBridgeToken(raw: string | undefined): string {
    if (!raw) return '';
    const cleaned = raw.trim();
    return /^[a-zA-Z0-9_-]{8,48}$/.test(cleaned) ? cleaned : '';
  }

  function applyProxyCspHeaders(res: Response, nonce?: string) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    const scriptDirective = nonce ? `script-src 'nonce-${nonce}';` : "script-src 'none';";
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'none'; style-src 'unsafe-inline' https:; img-src https: data:; font-src https: data:; media-src https:; frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://open.spotify.com https://www.dailymotion.com; ${scriptDirective} object-src 'none'; base-uri 'none'; form-action 'none';`
    );
  }

  function renderSandboxNoticePage(title: string, message: string, externalUrl?: string): string {
    const safeTitle = escapeHtmlText(title);
    const safeMsg = escapeHtmlText(message);
    const safeHref = externalUrl ? resolveSafeHttpsHref(externalUrl, externalUrl) : null;
    const actionBtn = safeHref
      ? `<a href="${escapeHtmlText(safeHref)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:16px;padding:10px 18px;border-radius:10px;background:#438BFF;color:#fff;text-decoration:none;font-weight:600;font-size:13px;">Open Full Site</a>`
      : '';
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${safeTitle}</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0D1524;color:#F3F6FC;font-family:system-ui,-apple-system,sans-serif;padding:24px;box-sizing:border-box;"><div style="max-width:460px;width:100%;background:#121D2D;border:1px solid rgba(255,255,255,0.1);border-radius:16px;padding:28px;text-align:center;"><h1 style="margin:0 0 10px;font-size:18px;font-weight:700;">${safeTitle}</h1><p style="margin:0;font-size:13px;line-height:1.6;color:#91A0B6;">${safeMsg}</p>${actionBtn}</div></body></html>`;
  }

  function rewriteSrcset(raw: string, baseUrl: string): string {
    return raw
      .split(',')
      .map((entry) => {
        const parts = entry.trim().split(/\s+/);
        if (!parts[0]) return '';
        const abs = resolveSafeHttpsHref(parts[0], baseUrl);
        if (!abs) return '';
        return parts.length > 1 ? `${abs} ${parts.slice(1).join(' ')}` : abs;
      })
      .filter(Boolean)
      .join(', ');
  }

  function rewriteCssUrls(css: string, baseUrl: string): string {
    return css
      .replace(/@import\s+(?:url\()?['"]?([^'")]+)['"]?\)?[^;]*;/gi, (_m, raw: string) => {
        const abs = resolveSafeHttpsHref(raw, baseUrl);
        return abs ? `@import url("${abs}");` : '';
      })
      .replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, _q: string, raw: string) => {
        const trimmed = raw.trim();
        if (trimmed.toLowerCase().startsWith('data:')) return full;
        const abs = resolveSafeHttpsHref(trimmed, baseUrl);
        return abs ? `url("${abs}")` : 'none';
      });
  }

  function stripInlineEventHandlers(attrs: string): string {
    return attrs
      .replace(/\s+on[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/gi, '')
      .replace(/\s+srcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/gi, '')
      .replace(/\s+integrity\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/gi, '')
      .replace(/\s+crossorigin(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?/gi, '');
  }

  function rewriteProxyHtml(html: string, finalUrl: string, hl: string, bridgeToken: string, nonce: string): string {
    const hasPasswordInput = /<input\b[^>]*\btype\s*=\s*(?:"password"|'password'|password)\b/i.test(html);

    let out = html;
    // Strip executable / risky container elements (linear-time helper)
    for (const tag of ['script', 'object', 'embed', 'applet', 'template', 'noscript']) {
      out = stripBlockTagContent(out, tag);
    }

    // Remove <base>, <meta http-equiv=...>, and CSP meta tags
    out = out.replace(/<base\b[^>]*>/gi, '');
    out = out.replace(/<meta\b[^>]*\bhttp-equiv\s*=[^>]*>/gi, '');

    // Rewrite official video/audio iframes and strip unknown third-party iframes
    out = out.replace(/<iframe\b([^>]{0,2000})>([\s\S]{0,200}?)<\/iframe>/gi, (_m, attrs: string) => {
      const rawSrc = getAttr(attrs, 'src');
      const resolved = resolveSafeHttpsHref(rawSrc, finalUrl);
      if (!resolved) return '';
      const ytId = extractYouTubeVideoId(resolved);
      if (ytId) {
        return `<iframe src="https://www.youtube-nocookie.com/embed/${escapeHtmlText(ytId)}?rel=0" style="width:100%;max-width:720px;aspect-ratio:16/9;border:0;border-radius:10px;" allowfullscreen></iframe>`;
      }
      if (/^https:\/\/(player\.vimeo\.com|open\.spotify\.com\/embed|www\.dailymotion\.com\/embed)\//i.test(resolved)) {
        return `<iframe src="${escapeHtmlText(resolved)}" style="width:100%;max-width:720px;aspect-ratio:16/9;border:0;border-radius:10px;" allowfullscreen></iframe>`;
      }
      return '';
    });

    // Rewrite inline <style> blocks so relative CSS url(...) and @import resolve to HTTPS
    out = out.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (_m, attrs: string, css: string) => {
      return `<style${stripInlineEventHandlers(attrs)}>${rewriteCssUrls(css, finalUrl)}</style>`;
    });

    // Rewrite <link href="..."> (stylesheets, icons) to absolute HTTPS URLs
    out = out.replace(/<link\b([^>]{0,2000})>/gi, (_m, attrs: string) => {
      const rel = (getAttr(attrs, 'rel') || '').toLowerCase();
      if (rel.includes('preconnect') || rel.includes('dns-prefetch') || rel.includes('preload') || rel.includes('modulepreload')) {
        return '';
      }
      const href = resolveSafeHttpsHref(getAttr(attrs, 'href'), finalUrl);
      if (!href) return '';
      let cleaned = stripInlineEventHandlers(attrs);
      cleaned = cleaned.replace(/\bhref\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/i, `href="${escapeHtmlText(href)}"`);
      return `<link${cleaned}>`;
    });

    // Rewrite <img src/data-src/srcset> to absolute HTTPS URLs
    out = out.replace(/<img\b([^>]{0,2500})>/gi, (_m, attrs: string) => {
      let cleaned = stripInlineEventHandlers(attrs);
      const rawSrc = getAttr(attrs, 'src') || getAttr(attrs, 'data-src');
      const absSrc = rawSrc && rawSrc.trim().toLowerCase().startsWith('data:image/')
        ? rawSrc.trim()
        : resolveSafeHttpsHref(rawSrc, finalUrl);
      if (absSrc) {
        if (/\bsrc\s*=/i.test(cleaned)) {
          cleaned = cleaned.replace(/\bsrc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/i, `src="${escapeHtmlText(absSrc)}"`);
        } else {
          cleaned += ` src="${escapeHtmlText(absSrc)}"`;
        }
      }
      const rawSrcset = getAttr(attrs, 'srcset');
      if (rawSrcset) {
        const nextSrcset = rewriteSrcset(rawSrcset, finalUrl);
        if (nextSrcset) {
          cleaned = cleaned.replace(/\bsrcset\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/i, `srcset="${escapeHtmlText(nextSrcset)}"`);
        } else {
          cleaned = cleaned.replace(/\bsrcset\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/i, '');
        }
      }
      return `<img${cleaned}>`;
    });

    // Rewrite <source src/srcset> and <video poster>
    out = out.replace(/<source\b([^>]{0,2000})>/gi, (_m, attrs: string) => {
      let cleaned = stripInlineEventHandlers(attrs);
      const rawSrc = getAttr(attrs, 'src');
      if (rawSrc) {
        const abs = resolveSafeHttpsHref(rawSrc, finalUrl);
        if (abs) {
          cleaned = cleaned.replace(/\bsrc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/i, `src="${escapeHtmlText(abs)}"`);
        }
      }
      const rawSrcset = getAttr(attrs, 'srcset');
      if (rawSrcset) {
        const nextSrcset = rewriteSrcset(rawSrcset, finalUrl);
        if (nextSrcset) {
          cleaned = cleaned.replace(/\bsrcset\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/i, `srcset="${escapeHtmlText(nextSrcset)}"`);
        } else {
          cleaned = cleaned.replace(/\bsrcset\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/i, '');
        }
      }
      return `<source${cleaned}>`;
    });

    // Rewrite <a href="..."> so clicking links keeps browsing inside /api/browser/proxy
    out = out.replace(/<a\b([^>]{0,2000})>/gi, (_m, attrs: string) => {
      let cleaned = stripInlineEventHandlers(attrs);
      const rawHref = getAttr(attrs, 'href');
      if (!rawHref) return `<a${cleaned}>`;
      if (rawHref.trim().startsWith('#')) return `<a${cleaned}>`;
      const absHref = resolveSafeHttpsHref(rawHref, finalUrl);
      if (!absHref) {
        cleaned = cleaned.replace(/\bhref\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/i, '');
        return `<a${cleaned}>`;
      }
      const btParam = bridgeToken ? `&bt=${encodeURIComponent(bridgeToken)}` : '';
      const proxied = `/api/browser/proxy?url=${encodeURIComponent(absHref)}&hl=${encodeURIComponent(hl)}${btParam}`;
      cleaned = cleaned
        .replace(/\bhref\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/i, `href="${escapeHtmlText(proxied)}"`)
        .replace(/\btarget\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/gi, '');
      return `<a${cleaned}>`;
    });

    // Strip inline event handlers on remaining tags and rewrite inline style url(...)
    out = out.replace(/<([a-z][a-z0-9-]*)\b([^>]{0,2500})>/gi, (full, tagName: string, attrs: string) => {
      const lowerTag = tagName.toLowerCase();
      if (lowerTag === 'a' || lowerTag === 'img' || lowerTag === 'link' || lowerTag === 'source' || lowerTag === 'iframe') {
        return full;
      }
      let cleaned = stripInlineEventHandlers(attrs);
      if (lowerTag === 'form') {
        cleaned = cleaned
          .replace(/\baction\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/gi, '')
          .replace(/\bmethod\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/gi, '');
      }
      const styleVal = getAttr(cleaned, 'style');
      if (styleVal && /url\(/i.test(styleVal)) {
        const nextStyle = rewriteCssUrls(styleVal, finalUrl);
        cleaned = cleaned.replace(/\bstyle\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+)/i, `style="${escapeHtmlText(nextStyle)}"`);
      }
      return `<${tagName}${cleaned}>`;
    });

    if (hasPasswordInput) {
      const banner = `<div style="position:sticky;top:0;z-index:99999;background:#1e293b;color:#f8fafc;border-bottom:1px solid #334155;padding:10px 16px;font:12px/1.4 system-ui,-apple-system,sans-serif;text-align:center;">Sign-in forms are disabled inside the GEO SPACE sandbox proxy for your protection. Click <strong>Open Full Site</strong> above to sign in directly.</div>`;
      if (/<body\b[^>]*>/i.test(out)) {
        out = out.replace(/<body\b[^>]*>/i, (m) => `${m}${banner}`);
      } else {
        out = banner + out;
      }
    }

    if (bridgeToken && nonce) {
      const safeJsonUrl = JSON.stringify(finalUrl).replace(/</g, '\\u003c');
      const safeJsonBt = JSON.stringify(bridgeToken).replace(/</g, '\\u003c');
      const bridgeScript = `<script nonce="${escapeHtmlText(nonce)}">try{window.parent.postMessage({type:"geospace:proxy-nav",bt:${safeJsonBt},url:${safeJsonUrl},title:(document.title||"").slice(0,120)},"*");}catch(e){}</script>`;
      if (/<\/body>/i.test(out)) {
        out = out.replace(/<\/body>/i, `${bridgeScript}</body>`);
      } else {
        out += bridgeScript;
      }
    }

    return out;
  }

  app.get('/api/browser/proxy', async (req, res) => {
    if (!checkRateLimit(req, res)) return;
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const hl = safeHlParam(typeof req.query.hl === 'string' ? req.query.hl : undefined);
    const bridgeToken = safeBridgeToken(typeof req.query.bt === 'string' ? req.query.bt : undefined);
    const nonce = bridgeToken ? crypto.randomBytes(16).toString('base64') : '';

    applyProxyCspHeaders(res, nonce || undefined);

    if (!rawUrl) {
      res.status(400).send(renderSandboxNoticePage('Missing URL', 'Provide an HTTPS website URL to preview in the sandbox proxy.'));
      return;
    }

    // Direct official privacy-enhanced embed for YouTube video links
    const ytId = extractYouTubeVideoId(rawUrl);
    if (ytId) {
      const bridge = bridgeToken && nonce
        ? `<script nonce="${escapeHtmlText(nonce)}">try{window.parent.postMessage({type:"geospace:proxy-nav",bt:${JSON.stringify(bridgeToken)},url:${JSON.stringify(`https://www.youtube.com/watch?v=${ytId}`)},title:"YouTube Video"},"*");}catch(e){}</script>`
        : '';
      res.send(
        `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>YouTube Player</title></head><body style="margin:0;background:#000;height:100vh;overflow:hidden;"><iframe src="https://www.youtube-nocookie.com/embed/${escapeHtmlText(ytId)}?rel=0" style="width:100%;height:100%;border:0;" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe>${bridge}</body></html>`
      );
      return;
    }

    try {
      const { response, finalUrl } = await safeFetchHttps(rawUrl, {
        method: 'GET',
        acceptLanguage: parseAcceptLanguage(hl),
      });

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
        await response.body?.cancel().catch(() => {});
        res.send(
          renderSandboxNoticePage(
            'Non-HTML resource',
            `This destination returned "${contentType || 'binary content'}". Open it directly in a new tab to view or download it.`,
            finalUrl
          )
        );
        return;
      }

      const html = await readBodyWithLimit(response, MAX_HTML_BYTES);
      const rewritten = rewriteProxyHtml(html, finalUrl, hl, bridgeToken, nonce);
      res.status(200).send(rewritten);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load website inside the sandbox proxy.';
      res.status(400).send(
        renderSandboxNoticePage(
          'Sandbox proxy could not load this page',
          message,
          resolveSafeHttpsHref(rawUrl, rawUrl) || undefined
        )
      );
    }
  });

  // 5. Regional Wikipedia search for built-in browser omnibox queries (strictly allowlisted *.wikipedia.org)
  app.get('/api/browser/wiki-search', async (req, res) => {
    if (!checkRateLimit(req, res)) return;
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    const hl = safeHlParam(typeof req.query.hl === 'string' ? req.query.hl : undefined);
    const langBase = hl.split('-')[0].toLowerCase();
    const wikiLang = /^[a-z]{2}$/.test(langBase) ? langBase : 'en';

    if (!rawQuery) {
      res.json({ query: '', lang: wikiLang, results: [] });
      return;
    }

    const apiUrl = new URL(`https://${wikiLang}.wikipedia.org/w/api.php`);
    apiUrl.searchParams.set('action', 'query');
    apiUrl.searchParams.set('list', 'search');
    apiUrl.searchParams.set('srsearch', rawQuery);
    apiUrl.searchParams.set('srlimit', '8');
    apiUrl.searchParams.set('format', 'json');
    apiUrl.searchParams.set('utf8', '1');

    try {
      const { response } = await safeFetchHttps(apiUrl.toString(), {
        method: 'GET',
        accept: 'application/json',
        acceptLanguage: parseAcceptLanguage(hl),
        userAgent: 'GeoSpaceBrowser/1.0 (https://localhost)',
      });
      if (!response.ok || !(response.headers.get('content-type') || '').includes('json')) {
        await response.body?.cancel().catch(() => {});
        res.status(502).json({ error: 'Wikipedia search is temporarily unavailable.', results: [] });
        return;
      }
      const text = await readBodyWithLimit(response, 512 * 1024);
      const parsed = JSON.parse(text) as {
        query?: {
          search?: Array<{ pageid?: number; title?: string; snippet?: string }>;
        };
      };

      const results = (parsed.query?.search || [])
        .filter((item) => typeof item.title === 'string' && item.title.trim())
        .map((item) => {
          const title = String(item.title).trim();
          const cleanSnippet = stripTags(String(item.snippet || '')).slice(0, 200);
          return {
            title,
            snippet: cleanSnippet,
            url: `https://${wikiLang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}`,
          };
        });

      res.json({ query: rawQuery, lang: wikiLang, results });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to search Wikipedia right now.';
      res.status(502).json({ error: message, results: [] });
    }
  });

  // Ensure unknown /api routes always respond with JSON rather than SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api')) {
      const message = err instanceof Error ? err.message : 'Unexpected server error.';
      res.status(500).json({ error: message });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GEO SPACE server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start GEO SPACE server:', err);
  process.exit(1);
});
