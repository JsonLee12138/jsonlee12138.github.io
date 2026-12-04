import { describe, expect, it } from "vitest";
import { UUID_V7_REGEX, createUuid7Generator, uuidv7 } from "../src/lib/uuid7";

function extractTimestampMs(uuid: string): number {
  const hex = uuid.replace(/-/g, "").slice(0, 12);
  return Number.parseInt(hex, 16);
}

function extractRandA(uuid: string): number {
  const thirdGroup = uuid.split("-")[2];
  return Number.parseInt(thirdGroup.slice(1), 16);
}

describe("RFC 9562 Section 6.2 Method 1 monotonic UUID v7", () => {
  it("matches the RFC 9562 UUID v7 format with version 7 and variant 10xx", () => {
    const id = uuidv7();
    expect(id).toMatch(UUID_V7_REGEX);
    expect(id[14]).toBe("7");
    expect(["8", "9", "a", "b"]).toContain(id[19]);
  });

  it("generates 1,000+ strictly monotonically increasing unique IDs within the same millisecond", () => {
    const fixedNow = 1_796_384_478_123;
    const generate = createUuid7Generator({ now: () => fixedNow });

    const ids: string[] = [];
    for (let i = 0; i < 1500; i += 1) {
      ids.push(generate());
    }

    expect(new Set(ids).size).toBe(1500);
    for (let i = 0; i < ids.length; i += 1) {
      expect(ids[i]).toMatch(UUID_V7_REGEX);
      if (i > 0) {
        expect(ids[i] > ids[i - 1]).toBe(true);
      }
    }
    expect(extractTimestampMs(ids[0])).toBe(fixedNow);
  });

  it("preserves strict monotonicity when the clock moves backward", () => {
    let currentMs = 1_796_384_500_000;
    const generate = createUuid7Generator({
      now: () => currentMs,
      getRandomValues: (bytes) => {
        bytes.fill(0x11);
        return bytes;
      },
    });

    const first = generate();
    currentMs -= 5_000;
    const second = generate();
    currentMs -= 20_000;
    const third = generate();

    expect(extractTimestampMs(first)).toBe(1_796_384_500_000);
    expect(extractTimestampMs(second)).toBe(1_796_384_500_000);
    expect(extractTimestampMs(third)).toBe(1_796_384_500_000);
    expect(second > first).toBe(true);
    expect(third > second).toBe(true);
    expect(extractRandA(second)).toBe(extractRandA(first) + 1);
    expect(extractRandA(third)).toBe(extractRandA(second) + 1);
  });

  it("carries into lastMs + 1 with seq = 0 when the 12-bit rand_a counter overflows 0x0fff", () => {
    const baseMs = 1_796_384_600_000;
    // 0xff & 0x07ff -> initial seq = 0x07ff (2047); after 2048 increments seq reaches 0x0fff,
    // and the next call overflows 0x0fff -> lastMs = baseMs + 1, seq = 0.
    const generate = createUuid7Generator({
      now: () => baseMs,
      getRandomValues: (bytes) => {
        bytes.fill(0xff);
        return bytes;
      },
    });

    const ids: string[] = [];
    for (let i = 0; i < 2052; i += 1) {
      ids.push(generate());
    }

    const beforeCarry = ids[2048];
    const onCarry = ids[2049];
    const afterCarry = ids[2050];

    expect(extractTimestampMs(beforeCarry)).toBe(baseMs);
    expect(extractRandA(beforeCarry)).toBe(0x0fff);

    expect(extractTimestampMs(onCarry)).toBe(baseMs + 1);
    expect(extractRandA(onCarry)).toBe(0);

    expect(extractTimestampMs(afterCarry)).toBe(baseMs + 1);
    expect(extractRandA(afterCarry)).toBe(1);

    for (let i = 1; i < ids.length; i += 1) {
      expect(ids[i] > ids[i - 1]).toBe(true);
    }
  });

  it("keeps generator instances isolated and resets sequence when time advances past carried lastMs", () => {
    let clock = 1_796_384_700_000;
    const genA = createUuid7Generator({
      now: () => clock,
      getRandomValues: (bytes) => {
        bytes.fill(0xff);
        return bytes;
      },
    });
    const genB = createUuid7Generator({ now: () => clock });

    for (let i = 0; i < 2050; i += 1) {
      genA();
    }
    const lastFromA = genA();
    expect(extractTimestampMs(lastFromA)).toBe(clock + 1);

    // Independent generator still uses current clock
    const fromB = genB();
    expect(extractTimestampMs(fromB)).toBe(clock);

    // Advancing clock beyond carried lastMs resets seq cleanly (< 0x0800)
    clock += 10;
    const afterAdvance = genA();
    expect(extractTimestampMs(afterAdvance)).toBe(clock);
    expect(extractRandA(afterAdvance)).toBeLessThan(0x0800);
    expect(afterAdvance > lastFromA).toBe(true);
  });

  it("handles 0 and 48-bit max timestamp boundaries accurately", () => {
    const max48BitMs = 0xffff_ffff_ffff;
    const zeroGen = createUuid7Generator({
      now: () => 0,
      getRandomValues: (bytes) => {
        bytes.fill(0x00);
        return bytes;
      },
    });
    const maxGen = createUuid7Generator({
      now: () => max48BitMs,
      getRandomValues: (bytes) => {
        bytes.fill(0x00);
        return bytes;
      },
    });

    const zeroId = zeroGen();
    const maxId = maxGen();

    expect(zeroId).toBe("00000000-0000-7000-8000-000000000000");
    expect(maxId).toBe("ffffffff-ffff-7000-8000-000000000000");
    expect(extractTimestampMs(zeroId)).toBe(0);
    expect(extractTimestampMs(maxId)).toBe(max48BitMs);
  });

  it("rejects invalid or overflowing timestamps without poisoning generator state", () => {
    let clock = 1_796_384_800_000;
    const generate = createUuid7Generator({
      now: () => clock,
      getRandomValues: (bytes) => {
        bytes.fill(0x00);
        return bytes;
      },
    });

    const baseline = generate();
    expect(extractTimestampMs(baseline)).toBe(1_796_384_800_000);

    clock = -1;
    expect(() => generate()).toThrow(RangeError);

    clock = Number.NaN;
    expect(() => generate()).toThrow(RangeError);

    clock = 0xffff_ffff_ffff + 1;
    expect(() => generate()).toThrow(RangeError);

    // State must remain unpoisoned once clock recovers
    clock = 1_796_384_800_005;
    const recovered = generate();
    expect(extractTimestampMs(recovered)).toBe(1_796_384_800_005);
    expect(recovered > baseline).toBe(true);
  });
});
