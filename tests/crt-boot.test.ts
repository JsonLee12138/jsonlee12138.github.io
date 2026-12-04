import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  BOOT_FAILSAFE_MS,
  BOOT_PLAYED_STORAGE_KEY,
  BOOT_REPLAY_EVENT,
  BOOT_TIMINGS,
  CRAWLER_UA_REGEX,
  INITIAL_BOOT_STATE,
  clearBootPendingState,
  evaluateBootEligibility,
  getPhaseDurationMs,
  isBootActive,
  isModifierOnlyKey,
  markBootPlayed,
  reduceBootState,
  shouldPlayBoot,
  type BootWindow,
} from "../src/lib/boot";

const root = resolve(import.meta.dirname, "..");

describe("CRT boot state machine & eligibility contracts", () => {
  it("evaluates all eligibility branches (webdriver, crawler UAs, reduced-motion, sessionStorage)", () => {
    expect(
      evaluateBootEligibility({
        webdriver: false,
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        reducedMotion: false,
        playedFlag: null,
      }),
    ).toEqual({ shouldPlay: true, reason: null });

    expect(
      shouldPlayBoot({
        webdriver: false,
        userAgent: "Mozilla/5.0",
        reducedMotion: false,
        playedFlag: null,
      }),
    ).toBe(true);

    expect(
      evaluateBootEligibility({
        webdriver: true,
        userAgent: "Mozilla/5.0",
        reducedMotion: false,
        playedFlag: null,
      }),
    ).toEqual({ shouldPlay: false, reason: "webdriver" });

    for (const botUa of [
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 (compatible; Bingbot/2.0)",
      "DuckDuckBot/1.0",
      "Mozilla/5.0 AppleWebKit/537.36 Chrome-Lighthouse",
      "HeadlessChrome/130.0.0.0",
      "GTmetrix",
      "PageSpeed Insights",
      "Slurp",
      "Mediapartners-Google",
      "BingPreview",
      "SimpleCrawler/1.0",
      "MySpider/2.0",
    ]) {
      expect(CRAWLER_UA_REGEX.test(botUa)).toBe(true);
      expect(
        evaluateBootEligibility({
          webdriver: false,
          userAgent: botUa,
          reducedMotion: false,
          playedFlag: null,
        }),
      ).toEqual({ shouldPlay: false, reason: "crawler" });
    }

    expect(
      evaluateBootEligibility({
        webdriver: false,
        userAgent: "Mozilla/5.0",
        reducedMotion: true,
        playedFlag: null,
      }),
    ).toEqual({ shouldPlay: false, reason: "reduced-motion" });

    expect(
      evaluateBootEligibility({
        webdriver: false,
        userAgent: "Mozilla/5.0",
        reducedMotion: false,
        playedFlag: "1",
      }),
    ).toEqual({ shouldPlay: false, reason: "already-played" });
  });

  it("transitions through IDLE -> POWER_ON -> BIOS_POST -> MIRROR_WIPE -> DONE within 1.8s-2.2s", () => {
    const totalMs =
      BOOT_TIMINGS.POWER_ON_MS + BOOT_TIMINGS.BIOS_POST_MS + BOOT_TIMINGS.MIRROR_WIPE_MS;
    expect(BOOT_TIMINGS.POWER_ON_MS).toBe(350);
    expect(BOOT_TIMINGS.BIOS_POST_MS).toBe(1100);
    expect(BOOT_TIMINGS.MIRROR_WIPE_MS).toBe(550);
    expect(totalMs).toBeGreaterThanOrEqual(1800);
    expect(totalMs).toBeLessThanOrEqual(2200);
    expect(BOOT_TIMINGS.SKIP_FADE_MS).toBeLessThanOrEqual(150);
    expect(BOOT_FAILSAFE_MS).toBe(2600);

    let state = INITIAL_BOOT_STATE;
    expect(state.phase).toBe("IDLE");
    expect(isBootActive(state.phase)).toBe(false);

    state = reduceBootState(state, { type: "START", source: "initial" });
    expect(state).toEqual({ phase: "POWER_ON", skipping: false, source: "initial" });
    expect(isBootActive(state.phase)).toBe(true);
    expect(getPhaseDurationMs(state.phase, state.skipping)).toBe(350);

    // Re-entrancy guard ignores duplicate START while active
    const duplicateStart = reduceBootState(state, { type: "START", source: "replay" });
    expect(duplicateStart).toBe(state);

    state = reduceBootState(state, { type: "ADVANCE" });
    expect(state).toEqual({ phase: "BIOS_POST", skipping: false, source: "initial" });
    expect(getPhaseDurationMs(state.phase, state.skipping)).toBe(1100);

    state = reduceBootState(state, { type: "ADVANCE" });
    expect(state).toEqual({ phase: "MIRROR_WIPE", skipping: false, source: "initial" });
    expect(getPhaseDurationMs(state.phase, state.skipping)).toBe(550);

    state = reduceBootState(state, { type: "ADVANCE" });
    expect(state).toEqual({ phase: "DONE", skipping: false, source: null });
    expect(isBootActive(state.phase)).toBe(false);
    expect(getPhaseDurationMs(state.phase, state.skipping)).toBeNull();

    // Replay from DONE restarts cleanly
    state = reduceBootState(state, { type: "START", source: "replay" });
    expect(state).toEqual({ phase: "POWER_ON", skipping: false, source: "replay" });
  });

  it("handles fast skip (<= 150ms) without duplicate skip races and ignores modifier-only keys", () => {
    let state = reduceBootState(INITIAL_BOOT_STATE, { type: "START", source: "initial" });
    state = reduceBootState(state, { type: "ADVANCE" }); // BIOS_POST

    state = reduceBootState(state, { type: "SKIP" });
    expect(state.skipping).toBe(true);
    expect(getPhaseDurationMs(state.phase, state.skipping)).toBeLessThanOrEqual(150);

    // Duplicate SKIP and ADVANCE while skipping are ignored
    expect(reduceBootState(state, { type: "SKIP" })).toBe(state);
    expect(reduceBootState(state, { type: "ADVANCE" })).toBe(state);

    state = reduceBootState(state, { type: "FINISH" });
    expect(state).toEqual({ phase: "DONE", skipping: false, source: null });

    // Modifier-only keys do not skip
    expect(isModifierOnlyKey("Shift")).toBe(true);
    expect(isModifierOnlyKey("Control")).toBe(true);
    expect(isModifierOnlyKey("Alt")).toBe(true);
    expect(isModifierOnlyKey("Meta")).toBe(true);
    expect(isModifierOnlyKey("Escape")).toBe(false);
    expect(isModifierOnlyKey(" ")).toBe(false);
    expect(isModifierOnlyKey("Enter")).toBe(false);
    expect(isModifierOnlyKey("a")).toBe(false);
  });

  it("persists sessionStorage flag and clears __blogBootFailsafe + data-boot-pending safely", () => {
    const entries = new Map<string, string>();
    const ok = markBootPlayed({
      setItem: (k, v) => {
        entries.set(k, v);
      },
    });
    expect(ok).toBe(true);
    expect(entries.get(BOOT_PLAYED_STORAGE_KEY)).toBe("1");

    const failed = markBootPlayed({
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    });
    expect(failed).toBe(false);

    const clearTimeoutSpy = vi.fn();
    const mockWin = {
      __blogBootFailsafe: 42,
      clearTimeout: clearTimeoutSpy,
    } as unknown as BootWindow;
    const mockDoc = {
      documentElement: {
        dataset: { bootPending: "1", theme: "light" } as Record<string, string | undefined>,
      },
    } as unknown as Document;

    clearBootPendingState(mockWin, mockDoc);
    expect(clearTimeoutSpy).toHaveBeenCalledWith(42);
    expect(mockWin.__blogBootFailsafe).toBeUndefined();
    expect(mockDoc.documentElement.dataset.bootPending).toBeUndefined();
    expect(mockDoc.documentElement.dataset.theme).toBe("light");
  });

  it("enforces BaseLayout inline 2.6s failsafe, CRT CSS/overlay/replay mounts, and zero display:none on main", () => {
    const baseLayout = readFileSync(resolve(root, "src/layouts/BaseLayout.astro"), "utf8");
    const crtCss = readFileSync(resolve(root, "src/styles/crt.css"), "utf8");
    const overlayTsx = readFileSync(
      resolve(root, "src/components/boot/CrtBootOverlay.tsx"),
      "utf8",
    );
    const replayTsx = readFileSync(
      resolve(root, "src/components/boot/ReplayBootButton.tsx"),
      "utf8",
    );

    expect(baseLayout).toContain('import "../styles/crt.css"');
    expect(baseLayout).toContain("CrtBootOverlay");
    expect(baseLayout).toContain("ReplayBootButton");
    expect(baseLayout).toContain("navigator.webdriver");
    expect(baseLayout).toContain(CRAWLER_UA_REGEX.source);
    expect(baseLayout).toContain("(prefers-reduced-motion: reduce)");
    expect(baseLayout).toContain('sessionStorage.getItem("blog:boot:played") === "1"');
    expect(baseLayout).toContain('document.documentElement.dataset.bootPending = "1"');
    expect(baseLayout).toContain("window.__blogBootFailsafe = window.setTimeout");
    expect(baseLayout).toContain("2600");
    expect(baseLayout).toContain('data-slot="replay-boot"');
    expect(baseLayout).toContain(
      "delete swapEvent.newDocument.documentElement.dataset.bootPending",
    );
    expect(baseLayout).toContain("delete swapEvent.newDocument.documentElement.dataset.bootActive");
    expect(baseLayout).not.toMatch(/main[^>]*display:\s*none/i);

    expect(crtCss).toContain('html[data-boot-pending="1"]::after');
    expect(crtCss).toContain("@media (prefers-reduced-motion: reduce)");
    expect(overlayTsx).toContain('role="dialog"');
    expect(overlayTsx).toContain('aria-modal="true"');
    expect(overlayTsx).not.toContain("dataset.theme");
    expect(replayTsx).toContain("dispatchReplayBoot");
    expect(BOOT_REPLAY_EVENT).toBe("blog:boot:replay");
  });
});
