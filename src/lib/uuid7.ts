/**
 * RFC 9562 Section 6.2 Method 1 monotonic UUID v7 generator.
 * Pure Web Crypto API implementation compatible with Cloudflare Workers and Vitest.
 */

export const UUID_V7_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const MAX_48_BIT_MS = 0xffff_ffff_ffff;
const SEQ_MAX_12_BIT = 0x0fff;
const SEQ_INIT_MASK_11_BIT = 0x07ff;

const HEX_BYTES: readonly string[] = Array.from({ length: 256 }, (_, idx) =>
  idx.toString(16).padStart(2, "0"),
);

export type Uuid7Generator = () => string;

export interface Uuid7GeneratorOptions {
  /** Clock source returning Unix epoch milliseconds. Defaults to `Date.now`. */
  now?: () => number;
  /** Web Crypto random source. Defaults to `globalThis.crypto.getRandomValues`. */
  getRandomValues?: (bytes: Uint8Array) => Uint8Array;
}

function defaultGetRandomValues(bytes: Uint8Array): Uint8Array {
  return globalThis.crypto.getRandomValues(bytes);
}

function formatUuidBytes(bytes: Uint8Array): string {
  return (
    HEX_BYTES[bytes[0]] +
    HEX_BYTES[bytes[1]] +
    HEX_BYTES[bytes[2]] +
    HEX_BYTES[bytes[3]] +
    "-" +
    HEX_BYTES[bytes[4]] +
    HEX_BYTES[bytes[5]] +
    "-" +
    HEX_BYTES[bytes[6]] +
    HEX_BYTES[bytes[7]] +
    "-" +
    HEX_BYTES[bytes[8]] +
    HEX_BYTES[bytes[9]] +
    "-" +
    HEX_BYTES[bytes[10]] +
    HEX_BYTES[bytes[11]] +
    HEX_BYTES[bytes[12]] +
    HEX_BYTES[bytes[13]] +
    HEX_BYTES[bytes[14]] +
    HEX_BYTES[bytes[15]]
  );
}

/**
 * Create an isolated monotonic UUID v7 generator maintaining `(lastMs, seq)`.
 *
 * - When `nowMs > lastMs`: resets `lastMs = nowMs` and initializes the 12-bit
 *   `rand_a` counter to an 11-bit random value (`& 0x07ff`), guaranteeing at
 *   least 2,048 monotonic increments within the same millisecond before carry.
 * - When `nowMs <= lastMs` (burst or clock regression): increments `seq`, and on
 *   12-bit overflow (`> 0x0fff`) carries into `lastMs += 1` with `seq = 0`.
 */
export function createUuid7Generator(options: Uuid7GeneratorOptions = {}): Uuid7Generator {
  const now = options.now ?? Date.now;
  const getRandomValues = options.getRandomValues ?? defaultGetRandomValues;

  let lastMs = -1;
  let seq = 0;

  return (): string => {
    const rawNow = now();
    if (!Number.isFinite(rawNow) || rawNow < 0) {
      throw new RangeError(`Invalid UUID v7 timestamp: ${rawNow}`);
    }
    const nowMs = Math.trunc(rawNow);

    const randomPool = new Uint8Array(10);
    getRandomValues(randomPool);

    let nextMs: number;
    let nextSeq: number;

    if (nowMs > lastMs) {
      nextMs = nowMs;
      nextSeq = ((randomPool[0] << 8) | randomPool[1]) & SEQ_INIT_MASK_11_BIT;
    } else {
      nextMs = lastMs;
      nextSeq = seq + 1;
      if (nextSeq > SEQ_MAX_12_BIT) {
        nextMs += 1;
        nextSeq = 0;
      }
    }

    if (nextMs > MAX_48_BIT_MS) {
      throw new RangeError(`UUID v7 timestamp exceeds 48-bit range: ${nextMs}`);
    }

    lastMs = nextMs;
    seq = nextSeq;

    const bytes = new Uint8Array(16);

    // 48-bit big-endian unix_ts_ms (avoid 32-bit bitwise truncation on high 16 bits)
    const high16 = Math.floor(nextMs / 0x1_0000_0000);
    const low32 = nextMs >>> 0;
    bytes[0] = (high16 >>> 8) & 0xff;
    bytes[1] = high16 & 0xff;
    bytes[2] = (low32 >>> 24) & 0xff;
    bytes[3] = (low32 >>> 16) & 0xff;
    bytes[4] = (low32 >>> 8) & 0xff;
    bytes[5] = low32 & 0xff;

    // 4-bit version (0111 = 7) + 12-bit monotonic rand_a
    bytes[6] = 0x70 | ((nextSeq >>> 8) & 0x0f);
    bytes[7] = nextSeq & 0xff;

    // 2-bit variant (10) + 62-bit cryptographic rand_b
    bytes[8] = 0x80 | (randomPool[2] & 0x3f);
    bytes[9] = randomPool[3];
    bytes[10] = randomPool[4];
    bytes[11] = randomPool[5];
    bytes[12] = randomPool[6];
    bytes[13] = randomPool[7];
    bytes[14] = randomPool[8];
    bytes[15] = randomPool[9];

    return formatUuidBytes(bytes);
  };
}

/** Default process-wide monotonic RFC 9562 UUID v7 generator. */
export const uuidv7: Uuid7Generator = createUuid7Generator();
