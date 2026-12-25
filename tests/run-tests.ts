import assert from 'node:assert/strict';
import { validateHttpsUrl, isDuplicateAppUrl, coordinatesSchema, spaceSchema } from '../src/lib/validation.ts';
import { parseWireGuardConfig } from '../src/lib/parsers/wireguard.ts';
import { parseOpenVPNConfig } from '../src/lib/parsers/openvpn.ts';
import {
  createPinLockConfig,
  verifyPinAgainstConfig,
  encryptBackupAESGCM,
  decryptBackupAESGCM,
  constantTimeEqual,
} from '../src/lib/crypto.ts';
import { formatDateInZone, formatNumberForLocale, formatTimeInZone, isValidTimeZone } from '../src/lib/intl.ts';
import { COUNTRIES, getCountryByIso } from '../src/data/countries.ts';
import { STARTER_TEMPLATES } from '../src/data/starterTemplates.ts';
import { CATALOG_APPS } from '../src/data/catalogApps.ts';
import type { BackupPayload } from '../src/types/geospace.ts';

async function run() {
  let passed = 0;
  async function test(name: string, fn: () => void | Promise<void>) {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  }

  // 1. URL validation & security tests
  await test('URL validator accepts official HTTPS URLs', () => {
    for (const app of CATALOG_APPS) {
      const res = validateHttpsUrl(app.url);
      assert.equal(res.valid, true, `${app.name} URL should be valid: ${app.url}`);
    }
  });

  await test('URL validator blocks unsafe schemes and HTTP', () => {
    assert.equal(validateHttpsUrl('javascript:alert(1)').valid, false);
    assert.equal(validateHttpsUrl('data:text/html,<script>alert(1)</script>').valid, false);
    assert.equal(validateHttpsUrl('file:///etc/passwd').valid, false);
    assert.equal(validateHttpsUrl('vbscript:msgbox(1)').valid, false);
    assert.equal(validateHttpsUrl('http://example.com').valid, false);
    assert.equal(validateHttpsUrl('not-a-url').valid, false);
  });

  await test('URL validator warns on suspicious hostnames (IP, punycode, deep subdomains)', () => {
    const ipRes = validateHttpsUrl('https://192.168.1.1/admin');
    assert.equal(ipRes.valid, true);
    assert.ok(ipRes.warnings.length > 0);

    const punyRes = validateHttpsUrl('https://xn--pple-43d.com/');
    assert.equal(punyRes.valid, true);
    assert.ok(punyRes.warnings.some((w) => w.toLowerCase().includes('punycode')));

    const deepRes = validateHttpsUrl('https://a.b.c.d.e.example.com/');
    assert.equal(deepRes.valid, true);
    assert.ok(deepRes.warnings.length > 0);
  });

  await test('Duplicate app URL detection ignores trailing slash and case', () => {
    assert.equal(isDuplicateAppUrl(['https://mail.google.com/'], 'https://MAIL.GOOGLE.COM'), true);
    assert.equal(isDuplicateAppUrl(['https://mail.google.com/'], 'https://drive.google.com/'), false);
  });

  // 2. Country catalog & Intl formatting tests
  await test('Country catalog has >=16 countries with valid IANA time zones', () => {
    assert.ok(COUNTRIES.length >= 16);
    for (const c of COUNTRIES) {
      assert.equal(isValidTimeZone(c.defaultTimeZone), true, `Invalid TZ for ${c.name}: ${c.defaultTimeZone}`);
      for (const tz of c.timeZones) {
        assert.equal(isValidTimeZone(tz), true, `Invalid TZ ${tz} for ${c.name}`);
      }
    }
  });

  await test('Intl time/date/number formatting works for multiple locales', () => {
    const sampleTs = Date.UTC(2026, 5, 15, 12, 30, 0);
    assert.ok(formatTimeInZone(sampleTs, 'Asia/Kolkata', 'en-IN').length >= 5);
    assert.ok(formatDateInZone(sampleTs, 'Asia/Tokyo', 'ja-JP').length >= 4);
    assert.ok(formatNumberForLocale(12345.67, 'en-US', 'USD').includes('12,345.67'));
  });

  // 3. Schema validation tests
  await test('Starter templates produce valid Space schema objects', () => {
    for (const tpl of STARTER_TEMPLATES) {
      const c = getCountryByIso(tpl.countryIso);
      const parsed = spaceSchema.safeParse({
        name: tpl.name,
        description: tpl.description,
        icon: tpl.icon,
        accentColor: tpl.accentColor,
        isoCode: c.isoCode,
        locale: tpl.locale,
        timeZone: c.defaultTimeZone,
      });
      assert.equal(parsed.success, true, `Template ${tpl.id} should pass schema validation`);
    }
    assert.equal(coordinatesSchema.safeParse({ latitude: 95, longitude: 0 }).success, false);
    assert.equal(coordinatesSchema.safeParse({ latitude: 28.6, longitude: 77.2 }).success, true);
  });

  // 4. WireGuard parser tests
  await test('WireGuard parser extracts fields and redacts private/preshared keys', () => {
    const sample = `
[Interface]
PrivateKey = superSecretPrivateKeyValue123456789=
Address = 10.0.0.2/32, fd00::2/128
DNS = 1.1.1.1, 9.9.9.9
MTU = 1420

[Peer]
PublicKey = pubKeyABCDEF123456=
PresharedKey = secretPskValue999=
AllowedIPs = 0.0.0.0/0, ::/0
Endpoint = vpn.example.net:51820
PersistentKeepalive = 25
`;
    const result = parseWireGuardConfig(sample);
    assert.equal(result.valid, true);
    assert.equal(result.summary.hasPrivateKey, true);
    assert.deepEqual(result.summary.dns, ['1.1.1.1', '9.9.9.9']);
    assert.equal(result.summary.mtu, 1420);
    assert.equal(result.summary.peers.length, 1);
    assert.equal(result.summary.peers[0].endpoint, 'vpn.example.net:51820');
    assert.equal(result.summary.peers[0].persistentKeepalive, 25);
    assert.equal(result.redactedConfig.includes('superSecretPrivateKeyValue123456789='), false);
    assert.equal(result.redactedConfig.includes('secretPskValue999='), false);
    assert.ok(result.redactedConfig.includes('[REDACTED]'));
  });

  await test('WireGuard parser rejects corrupted config missing sections', () => {
    const res = parseWireGuardConfig('random garbage without sections');
    assert.equal(res.valid, false);
    assert.ok(res.errors.length >= 2);
  });

  // 5. OpenVPN parser tests
  await test('OpenVPN parser handles directives and redacts inline private key blocks', () => {
    const sample = `
client
dev tun
proto udp
remote vpn.example.org 1194
resolv-retry infinite
nobind
persist-key
persist-tun
cipher AES-256-GCM
auth SHA256
auth-user-pass
<ca>
-----BEGIN CERTIFICATE-----
FAKECA
-----END CERTIFICATE-----
</ca>
<key>
-----BEGIN PRIVATE KEY-----
SUPERSECRETINLINEKEYMATERIAL
-----END PRIVATE KEY-----
</key>
`;
    const res = parseOpenVPNConfig(sample);
    assert.equal(res.valid, true);
    assert.equal(res.summary.client, true);
    assert.equal(res.summary.dev, 'tun');
    assert.equal(res.summary.remotes[0].host, 'vpn.example.org');
    assert.equal(res.summary.remotes[0].port, '1194');
    assert.equal(res.summary.cipher, 'AES-256-GCM');
    assert.equal(res.summary.hasCa, true);
    assert.equal(res.summary.hasKey, true);
    assert.equal(res.redactedConfig.includes('SUPERSECRETINLINEKEYMATERIAL'), false);
    assert.ok(res.redactedConfig.includes('REDACTED INLINE KEY BLOCK'));
  });

  await test('OpenVPN parser catches unclosed inline block', () => {
    const res = parseOpenVPNConfig('client\nremote vpn.test 1194\n<ca>\npartial');
    assert.equal(res.valid, false);
    assert.ok(res.errors.some((e) => e.toLowerCase().includes('unclosed')));
  });

  // 6. Web Crypto PBKDF2 PIN tests
  await test('PBKDF2 PIN hashing produces salted hashes and rejects wrong PINs', async () => {
    const cfg1 = await createPinLockConfig('4829');
    const cfg2 = await createPinLockConfig('4829');
    assert.notEqual(cfg1.saltHex, cfg2.saltHex);
    assert.notEqual(cfg1.hashHex, cfg2.hashHex);
    assert.equal(cfg1.hashHex.includes('4829'), false);

    const okRes = await verifyPinAgainstConfig('4829', cfg1);
    assert.equal(okRes.ok, true);

    const badRes = await verifyPinAgainstConfig('1111', cfg1);
    assert.equal(badRes.ok, false);
    assert.equal(badRes.reason, 'wrong_pin');

    assert.equal(constantTimeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3])), true);
    assert.equal(constantTimeEqual(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4])), false);
  });

  // 7. AES-256-GCM encrypted backup round-trip & security failure tests
  await test('AES-256-GCM backup encrypt/decrypt round-trip succeeds and rejects wrong password', async () => {
    const payload: BackupPayload = {
      schemaVersion: 1,
      app: 'GEO SPACE',
      exportedAt: Date.now(),
      includesVpnRaw: false,
      data: {
        spaces: [
          {
            id: 'spc_test_1',
            name: 'Work',
            description: 'Test space',
            icon: 'briefcase',
            accentColor: 'violet',
            countryName: 'United States',
            isoCode: 'US',
            flag: '🇺🇸',
            language: 'English (US)',
            locale: 'en-US',
            timeZone: 'America/New_York',
            dateFormat: 'MM/dd/yyyy',
            numberFormat: '123,456.78',
            currencyCode: 'USD',
            virtualGps: { latitude: 40.7128, longitude: -74.006, city: 'New York', label: 'New York, US' },
            storageQuotaMB: 50,
            cacheBytesEstimate: 0,
            status: 'active',
            lock: null,
            createdAt: Date.now(),
            updatedAt: Date.now(),
            lastAccessedAt: Date.now(),
          },
        ],
        apps: [],
        appSlots: [],
        notes: [],
        activities: [],
        regionProfiles: [],
        networkEndpoints: [],
        vpnProfiles: [],
      },
    };

    const envelope = await encryptBackupAESGCM(payload, 'CorrectHorseBatteryStaple!');
    assert.equal(envelope.cipher, 'AES-256-GCM');
    assert.equal(envelope.kdf, 'PBKDF2-SHA256');
    assert.equal(envelope.ciphertext.includes('Work'), false);

    const restored = await decryptBackupAESGCM(envelope, 'CorrectHorseBatteryStaple!');
    assert.equal(restored.data.spaces[0].name, 'Work');
    assert.equal(restored.data.spaces[0].id, 'spc_test_1');

    await assert.rejects(
      () => decryptBackupAESGCM(envelope, 'WrongPassword123'),
      /WRONG_PASSWORD/
    );

    await assert.rejects(
      () => decryptBackupAESGCM({ ...envelope, ciphertext: 'corrupted!!!' }, 'CorrectHorseBatteryStaple!'),
      /CORRUPTED_ENVELOPE|WRONG_PASSWORD/
    );
  });

  console.log(`\nALL ${passed} TESTS PASSED.`);
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
