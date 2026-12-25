import { EncryptedBackupEnvelope, PinLockConfig, BackupPayload } from '../types/geospace';

export const PIN_PBKDF2_ITERATIONS = 150_000;
export const BACKUP_PBKDF2_ITERATIONS = 200_000;
export const MAX_PIN_ATTEMPTS = 5;
export const PIN_LOCKOUT_MS = 60_000; // 1 minute temporary lockout after 5 failed attempts

function getCrypto(): Crypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
    return globalThis.crypto;
  }
  throw new Error('Web Crypto API is not available in this environment.');
}

export function generateId(prefix = 'gs'): string {
  const cryptoApi = getCrypto();
  if (typeof cryptoApi.randomUUID === 'function') {
    return `${prefix}_${cryptoApi.randomUUID()}`;
  }
  const bytes = new Uint8Array(16);
  cryptoApi.getRandomValues(bytes);
  return `${prefix}_${bytesToHex(bytes)}`;
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0) {
    throw new Error('Invalid hex string length.');
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    out[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/** Constant-time byte array equality check. */
export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function generateSalt(byteLength = 16): Uint8Array {
  const salt = new Uint8Array(byteLength);
  getCrypto().getRandomValues(salt);
  return salt;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function derivePinHashHex(
  pin: string,
  saltHex: string,
  iterations = PIN_PBKDF2_ITERATIONS
): Promise<string> {
  const subtle = getCrypto().subtle;
  const encoder = new TextEncoder();
  const baseKey = await subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: toArrayBuffer(hexToBytes(saltHex)),
      iterations,
    },
    baseKey,
    256
  );
  return bytesToHex(new Uint8Array(derivedBits));
}

export async function createPinLockConfig(pin: string): Promise<PinLockConfig> {
  const saltHex = bytesToHex(generateSalt(16));
  const hashHex = await derivePinHashHex(pin, saltHex, PIN_PBKDF2_ITERATIONS);
  return {
    enabled: true,
    saltHex,
    hashHex,
    iterations: PIN_PBKDF2_ITERATIONS,
    failedAttempts: 0,
    lockedUntil: null,
    updatedAt: Date.now(),
  };
}

export async function verifyPinAgainstConfig(
  pin: string,
  config: PinLockConfig
): Promise<{ ok: boolean; reason?: 'wrong_pin' | 'locked_out'; remainingMs?: number }> {
  const now = Date.now();
  if (config.lockedUntil && config.lockedUntil > now) {
    return { ok: false, reason: 'locked_out', remainingMs: config.lockedUntil - now };
  }
  const candidateHex = await derivePinHashHex(pin, config.saltHex, config.iterations);
  const ok = constantTimeEqual(hexToBytes(candidateHex), hexToBytes(config.hashHex));
  return ok ? { ok: true } : { ok: false, reason: 'wrong_pin' };
}

export async function encryptBackupAESGCM(
  payload: BackupPayload,
  password: string
): Promise<EncryptedBackupEnvelope> {
  if (!password || password.length < 6) {
    throw new Error('Backup password must be at least 6 characters.');
  }
  const cryptoApi = getCrypto();
  const encoder = new TextEncoder();
  const salt = generateSalt(16);
  const iv = generateSalt(12);

  const keyMaterial = await cryptoApi.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const aesKey = await cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: BACKUP_PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const plaintext = encoder.encode(JSON.stringify(payload));
  const encryptedBuffer = await cryptoApi.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    aesKey,
    plaintext
  );

  return {
    format: 'geo-space-encrypted-backup',
    schemaVersion: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: BACKUP_PBKDF2_ITERATIONS,
    cipher: 'AES-256-GCM',
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
    exportedAt: payload.exportedAt,
    summary: {
      spaceCount: payload.data.spaces.length,
      appCount: payload.data.apps.length,
      includesVpnRaw: payload.includesVpnRaw,
    },
  };
}

export async function decryptBackupAESGCM(
  envelope: EncryptedBackupEnvelope,
  password: string
): Promise<BackupPayload> {
  if (
    !envelope ||
    envelope.format !== 'geo-space-encrypted-backup' ||
    envelope.cipher !== 'AES-256-GCM' ||
    !envelope.salt ||
    !envelope.iv ||
    !envelope.ciphertext
  ) {
    throw new Error('CORRUPTED_ENVELOPE: Backup envelope structure is invalid.');
  }

  const cryptoApi = getCrypto();
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  let salt: Uint8Array;
  let iv: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    salt = base64ToBytes(envelope.salt);
    iv = base64ToBytes(envelope.iv);
    ciphertext = base64ToBytes(envelope.ciphertext);
  } catch {
    throw new Error('CORRUPTED_ENVELOPE: Encrypted data encoding is damaged.');
  }

  const iterations =
    typeof envelope.iterations === 'number' && envelope.iterations >= 10_000
      ? envelope.iterations
      : BACKUP_PBKDF2_ITERATIONS;

  const keyMaterial = await cryptoApi.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const aesKey = await cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );

  let decrypted: ArrayBuffer;
  try {
    decrypted = await cryptoApi.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      aesKey,
      toArrayBuffer(ciphertext)
    );
  } catch {
    throw new Error('WRONG_PASSWORD: Incorrect password or corrupted backup file.');
  }

  const json = decoder.decode(decrypted);
  const parsed = JSON.parse(json) as BackupPayload;
  if (!parsed || parsed.app !== 'GEO SPACE' || parsed.schemaVersion !== 1 || !parsed.data) {
    throw new Error('UNSUPPORTED_VERSION: Backup schema is not supported.');
  }
  return parsed;
}

export function maskSecret(value: string | undefined, visibleTail = 4): string {
  if (!value) return '••••••••';
  if (value.length <= visibleTail + 2) return '••••••••';
  return `${'•'.repeat(12)}${value.slice(-visibleTail)}`;
}
