/**
 * Pure Web Crypto cryptographic helpers for HMAC-SHA256 base64url signing,
 * constant-time verification, SHA-256 hex digests, and high-entropy nonces.
 */

const textEncoder = new TextEncoder();

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function fromBase64Url(value: string): Uint8Array | null {
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const mod = padded.length % 4;
  if (mod === 1) {
    return null;
  }
  const normalized = mod === 0 ? padded : padded + "=".repeat(4 - mod);
  try {
    const binary = atob(normalized);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function constantTimeBytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function sha256Bytes(input: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(input));
  return new Uint8Array(digest);
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = await sha256Bytes(input);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Compare two arbitrary strings in constant time by hashing both with SHA-256
 * first so neither string length nor prefix differences leak via timing.
 */
export async function constantTimeSha256Equal(a: string, b: string): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  return constantTimeBytesEqual(hashA, hashB);
}

/**
 * Generate a high-entropy random base64url nonce (default 32 bytes / 256 bits).
 */
export function generateRandomNonce(byteLength = 32): string {
  if (!Number.isInteger(byteLength) || byteLength < 16) {
    throw new RangeError("Nonce byteLength must be an integer >= 16.");
  }
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  if (!secret || secret.trim().length === 0) {
    throw new Error("HMAC secret must not be empty.");
  }
  return crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

export async function signHmacSha256Base64Url(secret: string, payload: string): Promise<string> {
  const key = await importHmacKey(secret);
  const signature = await crypto.subtle.sign("HMAC", key, textEncoder.encode(payload));
  return toBase64Url(new Uint8Array(signature));
}

export async function verifyHmacSha256Base64Url(
  secret: string,
  payload: string,
  signature: string,
): Promise<boolean> {
  if (!secret || secret.trim().length === 0 || !signature) {
    return false;
  }
  const candidate = fromBase64Url(signature);
  if (!candidate || candidate.length !== 32) {
    return false;
  }
  const key = await importHmacKey(secret);
  const expectedBuffer = await crypto.subtle.sign("HMAC", key, textEncoder.encode(payload));
  return constantTimeBytesEqual(new Uint8Array(expectedBuffer), candidate);
}
