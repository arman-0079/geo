# GEO SPACE

**Your Browser. Your Spaces. Your World.**

GEO SPACE is a client-first, offline-capable multi-space workspace manager built with React, TypeScript, Tailwind CSS, Zustand, Dexie.js (IndexedDB), Web Crypto API, and Leaflet.

## Key Features

- **Multi-Space Management**: Create, customize, duplicate, pause, resume, archive, reset, export, and delete independent Spaces with starter templates (`Personal`, `Work`, `Gaming`, `Privacy`).
- **App Library & Launcher**: Built-in HTTPS catalog plus custom HTTPS app validation (blocks unsafe schemes like `javascript:`, `data:`, `file:`, and `http://`, warns on suspicious hostnames, detects duplicates).
- **Dual App Slot Manager**: Configure up to 3 independent metadata slots (`Primary`, `Dual #2`, `Dual #3`) per app with custom labels, notes, and launch URL overrides.
- **Immersive App Window**: Focused overlay with Space clock, quick app/slot switcher, Fullscreen API toggle, honest iframe embedding fallback, and safe `rel="noopener noreferrer"` external launching.
- **Region & Virtual GPS Engine**: 18-country catalog with accurate IANA time zones, BCP 47 locales, single shared live clock subscription, Intl formatting previews, and interactive Leaflet/OpenStreetMap virtual GPS editor.
- **VPN Config Manager & Diagnostics**: Client-side WireGuard (`.conf`) and OpenVPN (`.ovpn`) parsers with inline block handling and secret masking, plus cancellable HTTPS reachability diagnostics using `AbortController`.
- **Security Center**: Optional application-level and per-Space PIN locking powered by Web Crypto PBKDF2-SHA256 with unique random salts, constant-time byte checks, rate limiting, and inactivity auto-lock.
- **Storage & Encrypted Backups**: IndexedDB quota estimates via `navigator.storage.estimate()`, plain JSON or AES-256-GCM encrypted backup exports, and a transactional merge/replace restore wizard.
- **Global Search & Command Palette**: `Ctrl+K` / `Cmd+K` search across Spaces, apps, notes, regions, and activity logs.
- **Dual Theme**: Complete dedicated dark-first and light palettes with system preference support.

## Honest Browser Security & Sandbox Boundaries

- **Dual App Slots**: GEO SPACE isolates slot metadata, labels, notes, and launch URLs locally. Standard browser storage and cookies are scoped per domain and browser profile, so JavaScript cannot create separate cookie jars for simultaneous logins on the same website.
- **Region & Virtual GPS**: Regional settings, clocks, and coordinates apply strictly inside GEO SPACE and never spoof your physical GPS, public IP address, or external sites' geolocation APIs.
- **VPN Profiles**: Web applications cannot create system-level WireGuard or OpenVPN tunnels. Configs are parsed, masked, stored locally, and exported for compatible native VPN clients. No connection status is ever faked.
- **Client-Side PINs**: Browser-side PIN locks act as an in-app access barrier and do not replace operating-system security or full-disk encryption.
- **Network Diagnostics**: Browser `fetch()` respects CORS policies and cannot distinguish CORS blocks from low-level DNS/TLS errors or measure true ICMP/tunnel latency.

## Installation & Development

```bash
npm install
npm run dev
```

## Running Tests

```bash
npx tsx tests/run-tests.ts
```

## Production Build

```bash
npm run build
npm run preview
```

## Deployment

GEO SPACE is a client-first static SPA (`dist/` output). Deploy `dist/` to any static HTTPS host (such as Cloud Run, Vercel, Netlify, or Cloudflare Pages). No backend server or mandatory database account is required.
