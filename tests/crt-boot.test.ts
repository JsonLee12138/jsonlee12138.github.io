import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  BOOT_FAILSAFE_MS,
  BOOT_PLAYED_STORAGE_KEY,
  BOOT_PREPAINT_FAILSAFE_MS,
  BOOT_REPLAY_EVENT,
  BOOT_TIMINGS,
  CRAWLER_UA_REGEX,
  INITIAL_BOOT_STATE,
  clearBootPendingState,
  evaluateBootEligibility,
  getPhaseDurationMs,
  isBootActive,
  isHomeBootPath,
  isModifierOnlyKey,
  markBootPlayed,
  reduceBootState,
  shouldPlayBoot,
  shouldSkipOnKeyDown,
  type BootWindow,
} from "../src/lib/boot";
import {
  ARTWORK_HEIGHT,
  ARTWORK_WIDTH,
  CHASSIS_SAFE_RECT,
  CRT_ARTWORK_METRICS,
  CRT_GLASS_OFF_HEX,
  MAX_ZOOM_SCALE,
  POWER_BUTTON,
  POWER_LED,
  SCREEN_CENTER,
  SCREEN_RECT,
  STUDIO_BG_HEX,
  computeCrtStageGeometry,
  type FeatherAxis,
} from "../src/lib/crt-geometry";
import enCommon from "../src/locales/en/common.json";
import zhCommon from "../src/locales/zh/common.json";

const root = resolve(import.meta.dirname, "..");

describe("CRT pixel-calibrated cross-viewport geometry engine", () => {
  it("locks Asset 1 artwork dimensions, studio colors, and calibrated normalized anchors", () => {
    expect(ARTWORK_WIDTH).toBe(1376);
    expect(ARTWORK_HEIGHT).toBe(768);
    expect(STUDIO_BG_HEX).toBe("#171610");
    expect(CRT_GLASS_OFF_HEX).toBe("#1F231B");

    expect(CHASSIS_SAFE_RECT).toEqual({ x: 0.25, y: 0.08, width: 0.5, height: 0.86 });
    expect(SCREEN_RECT).toEqual({ x: 0.3387, y: 0.2227, width: 0.322, height: 0.4388 });
    expect(SCREEN_CENTER).toEqual({ x: 0.4996, y: 0.4421 });
    expect(POWER_BUTTON).toEqual({
      x: 0.6395,
      y: 0.7148,
      width: 0.0203,
      height: 0.0313,
      cx: 0.6497,
      cy: 0.7305,
    });
    expect(POWER_LED).toEqual({
      cx: 0.6722,
      cy: 0.7331,
      width: 0.0044,
      height: 0.0065,
    });
    expect(CRT_ARTWORK_METRICS.width).toBe(1376);
    expect(CRT_ARTWORK_METRICS.height).toBe(768);
  });

  const viewports: Array<{
    name: string;
    width: number;
    height: number;
    expectedFeather: FeatherAxis;
  }> = [
    {
      name: "32:9 super-ultrawide (3840x1080)",
      width: 3840,
      height: 1080,
      expectedFeather: "horizontal",
    },
    {
      name: "21:9 ultrawide (3440x1440)",
      width: 3440,
      height: 1440,
      expectedFeather: "horizontal",
    },
    { name: "16:9 desktop (1920x1080)", width: 1920, height: 1080, expectedFeather: "none" },
    { name: "16:10 laptop (1440x900)", width: 1440, height: 900, expectedFeather: "none" },
    { name: "4:3 tablet landscape (1024x768)", width: 1024, height: 768, expectedFeather: "none" },
    { name: "iPad portrait (768x1024)", width: 768, height: 1024, expectedFeather: "vertical" },
    { name: "mobile portrait (390x844)", width: 390, height: 844, expectedFeather: "vertical" },
  ];

  it("keeps chassis, power switch, and LED 100% in viewport with mutually exclusive feathering and valid GPU zoom across all viewports", () => {
    const transformPattern =
      /^translate3d\(-?\d+(?:\.\d+)?px, -?\d+(?:\.\d+)?px, 0\) scale\(\d+(?:\.\d+)?\)$/;

    for (const vp of viewports) {
      const geo = computeCrtStageGeometry(vp.width, vp.height);

      // Stage maintains exact 1376:768 aspect ratio and centers in viewport
      expect(geo.stage.width / geo.stage.height).toBeCloseTo(ARTWORK_WIDTH / ARTWORK_HEIGHT, 6);
      expect(geo.stage.x + geo.stage.width / 2).toBeCloseTo(vp.width / 2, 4);
      expect(geo.stage.y + geo.stage.height / 2).toBeCloseTo(vp.height / 2, 4);

      // Chassis safe rect stays 100% inside viewport bounds
      expect(geo.chassisSafeRect.x, `${vp.name} chassis left`).toBeGreaterThanOrEqual(0);
      expect(geo.chassisSafeRect.y, `${vp.name} chassis top`).toBeGreaterThanOrEqual(0);
      expect(geo.chassisSafeRect.right, `${vp.name} chassis right`).toBeLessThanOrEqual(vp.width);
      expect(geo.chassisSafeRect.bottom, `${vp.name} chassis bottom`).toBeLessThanOrEqual(
        vp.height,
      );

      // Screen, power button, and power LED stay strictly within viewport bounds
      for (const rect of [geo.screenRect, geo.powerButtonRect, geo.powerLedRect]) {
        expect(rect.x, `${vp.name} rect left`).toBeGreaterThanOrEqual(0);
        expect(rect.y, `${vp.name} rect top`).toBeGreaterThanOrEqual(0);
        expect(rect.right, `${vp.name} rect right`).toBeLessThanOrEqual(vp.width);
        expect(rect.bottom, `${vp.name} rect bottom`).toBeLessThanOrEqual(vp.height);
      }

      for (const point of [geo.screenCenter, geo.powerButtonCenter, geo.powerLedCenter]) {
        expect(point.x, `${vp.name} point x`).toBeGreaterThan(0);
        expect(point.x, `${vp.name} point x`).toBeLessThan(vp.width);
        expect(point.y, `${vp.name} point y`).toBeGreaterThan(0);
        expect(point.y, `${vp.name} point y`).toBeLessThan(vp.height);
      }

      // Single-axis edge feathering is strictly mutually exclusive
      expect(geo.feather.vertical && geo.feather.horizontal).toBe(false);
      expect(geo.feather.axis, `${vp.name} feather axis`).toBe(vp.expectedFeather);
      expect(geo.feather.vertical).toBe(vp.expectedFeather === "vertical");
      expect(geo.feather.horizontal).toBe(vp.expectedFeather === "horizontal");

      // GPU zoom matrix anchors screen center, enforces translate3d -> scale order, and caps scale <= 12
      expect(geo.zoom.transformOrigin).toBe("49.96% 44.21%");
      expect(geo.zoom.transform, `${vp.name} transform format`).toMatch(transformPattern);
      expect(geo.zoom.scale, `${vp.name} zoomScale > 1`).toBeGreaterThan(1);
      expect(geo.zoom.scale, `${vp.name} zoomScale <= 12`).toBeLessThanOrEqual(MAX_ZOOM_SCALE);

      // Translated screen center aligns with exact viewport center
      expect(geo.screenCenter.x + geo.zoom.tx).toBeCloseTo(vp.width / 2, 4);
      expect(geo.screenCenter.y + geo.zoom.ty).toBeCloseTo(vp.height / 2, 4);

      // Overscanned zoomed screen completely covers viewport without curved-corner bleed
      expect(geo.zoom.projectedScreenRect.x, `${vp.name} zoomed left`).toBeLessThanOrEqual(-1);
      expect(geo.zoom.projectedScreenRect.y, `${vp.name} zoomed top`).toBeLessThanOrEqual(-1);
      expect(geo.zoom.projectedScreenRect.right, `${vp.name} zoomed right`).toBeGreaterThanOrEqual(
        vp.width + 1,
      );
      expect(
        geo.zoom.projectedScreenRect.bottom,
        `${vp.name} zoomed bottom`,
      ).toBeGreaterThanOrEqual(vp.height + 1);
    }
  });

  it("clamps zoomScale to <= 12 on extreme aspect ratios and falls back safely on invalid viewport input", () => {
    const extreme = computeCrtStageGeometry(12000, 320);
    expect(extreme.zoom.scale).toBe(MAX_ZOOM_SCALE);
    expect(extreme.feather.horizontal).toBe(true);
    expect(extreme.feather.vertical).toBe(false);

    const fallback = computeCrtStageGeometry(0, Number.NaN);
    expect(fallback.viewport).toEqual({ width: ARTWORK_WIDTH, height: ARTWORK_HEIGHT });
    expect(fallback.feather.axis).toBe("none");
    expect(Number.isFinite(fallback.zoom.scale)).toBe(true);
  });
});

describe("CRT boot 4-act state machine & eligibility contracts", () => {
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
    ).toEqual({ shouldPlay: true, reason: null });

    for (const homePath of ["/", "/index.html", "/zh", "/zh/", "/zh.html", "/zh/index.html"]) {
      expect(isHomeBootPath(homePath), homePath).toBe(true);
      expect(
        evaluateBootEligibility({
          webdriver: false,
          userAgent: "Mozilla/5.0",
          reducedMotion: false,
          pathname: homePath,
        }),
      ).toEqual({ shouldPlay: true, reason: null });
    }

    for (const nonHomePath of [
      "/weekly",
      "/zh/weekly/001-everyday-local-ai-zh",
      "/essays/hello-jsonlee12138",
      "/products/ruum",
      "/zh-cn",
    ]) {
      expect(isHomeBootPath(nonHomePath), nonHomePath).toBe(false);
      expect(
        evaluateBootEligibility({
          webdriver: false,
          userAgent: "Mozilla/5.0",
          reducedMotion: false,
          pathname: nonHomePath,
        }),
      ).toEqual({ shouldPlay: false, reason: "non-home" });
    }
  });

  it("transitions through IDLE -> DESK_STANDBY -> CURSOR_CLICK -> CRT_BOOT -> ZOOM_TO_OS -> DONE in 3510ms", () => {
    const totalMs =
      BOOT_TIMINGS.DESK_STANDBY_MS +
      BOOT_TIMINGS.CURSOR_CLICK_MS +
      BOOT_TIMINGS.CRT_BOOT_MS +
      BOOT_TIMINGS.ZOOM_TO_OS_MS;
    expect(BOOT_TIMINGS.DESK_STANDBY_MS).toBe(280);
    expect(BOOT_TIMINGS.CURSOR_CLICK_MS).toBe(680);
    expect(BOOT_TIMINGS.CRT_BOOT_MS).toBe(1400);
    expect(BOOT_TIMINGS.ZOOM_TO_OS_MS).toBe(1150);
    expect(totalMs).toBe(3510);
    expect(BOOT_TIMINGS.TOTAL_MS).toBe(3510);
    expect(BOOT_TIMINGS.SKIP_FADE_MS).toBeLessThanOrEqual(140);
    expect(BOOT_PREPAINT_FAILSAFE_MS).toBe(2600);
    expect(BOOT_FAILSAFE_MS).toBe(6000);
    expect(BOOT_TIMINGS.FAILSAFE_MS).toBe(6000);

    let state = INITIAL_BOOT_STATE;
    expect(state.phase).toBe("IDLE");
    expect(isBootActive(state.phase)).toBe(false);

    state = reduceBootState(state, { type: "START", source: "initial" });
    expect(state).toEqual({
      phase: "DESK_STANDBY",
      skipping: false,
      source: "initial",
      reducedMotion: false,
    });
    expect(isBootActive(state.phase)).toBe(true);
    expect(getPhaseDurationMs(state.phase, state.skipping)).toBe(280);

    // Re-entrancy guard ignores duplicate START while active
    const duplicateStart = reduceBootState(state, { type: "START", source: "replay" });
    expect(duplicateStart).toBe(state);

    state = reduceBootState(state, { type: "ADVANCE" });
    expect(state).toEqual({
      phase: "CURSOR_CLICK",
      skipping: false,
      source: "initial",
      reducedMotion: false,
    });
    expect(getPhaseDurationMs(state.phase, state.skipping)).toBe(680);

    state = reduceBootState(state, { type: "ADVANCE" });
    expect(state).toEqual({
      phase: "CRT_BOOT",
      skipping: false,
      source: "initial",
      reducedMotion: false,
    });
    expect(getPhaseDurationMs(state.phase, state.skipping)).toBe(1400);

    state = reduceBootState(state, { type: "ADVANCE" });
    expect(state).toEqual({
      phase: "ZOOM_TO_OS",
      skipping: false,
      source: "initial",
      reducedMotion: false,
    });
    expect(getPhaseDurationMs(state.phase, state.skipping)).toBe(1150);

    state = reduceBootState(state, { type: "ADVANCE" });
    expect(state).toEqual({
      phase: "DONE",
      skipping: false,
      source: null,
      reducedMotion: false,
    });
    expect(isBootActive(state.phase)).toBe(false);
    expect(getPhaseDurationMs(state.phase, state.skipping)).toBeNull();

    // Replay from DONE restarts cleanly
    state = reduceBootState(state, { type: "START", source: "replay" });
    expect(state).toEqual({
      phase: "DESK_STANDBY",
      skipping: false,
      source: "replay",
      reducedMotion: false,
    });

    // Manual physical power press accelerates DESK_STANDBY / CURSOR_CLICK straight to CRT_BOOT
    state = reduceBootState(state, { type: "POWER_PRESS" });
    expect(state.phase).toBe("CRT_BOOT");

    // Repeated POWER_PRESS after CRT_BOOT is a no-op
    expect(reduceBootState(state, { type: "POWER_PRESS" })).toBe(state);
  });

  it("jumps directly into CRT_BOOT and straight to DONE when replaying under prefers-reduced-motion", () => {
    let state = reduceBootState(INITIAL_BOOT_STATE, {
      type: "START",
      source: "replay",
      reducedMotion: true,
    });
    expect(state).toEqual({
      phase: "CRT_BOOT",
      skipping: false,
      source: "replay",
      reducedMotion: true,
    });
    expect(getPhaseDurationMs("DESK_STANDBY", false, true)).toBe(0);
    expect(getPhaseDurationMs("CURSOR_CLICK", false, true)).toBe(0);
    expect(getPhaseDurationMs("CRT_BOOT", false, true)).toBe(BOOT_TIMINGS.CRT_BOOT_MS);
    expect(getPhaseDurationMs("ZOOM_TO_OS", false, true)).toBe(0);
    expect(getPhaseDurationMs("CRT_BOOT", true, true)).toBe(0);
    expect(getPhaseDurationMs("IDLE", false, true)).toBeNull();
    expect(getPhaseDurationMs("DONE", false, true)).toBeNull();

    state = reduceBootState(state, { type: "ADVANCE" });
    expect(state).toEqual({
      phase: "DONE",
      skipping: false,
      source: null,
      reducedMotion: false,
    });
  });

  it("handles fast skip (<= 140ms) without duplicate skip races and ignores modifier-only keys", () => {
    let state = reduceBootState(INITIAL_BOOT_STATE, { type: "START", source: "initial" });
    state = reduceBootState(state, { type: "ADVANCE" }); // CURSOR_CLICK

    state = reduceBootState(state, { type: "SKIP" });
    expect(state.skipping).toBe(true);
    expect(getPhaseDurationMs(state.phase, state.skipping)).toBeLessThanOrEqual(140);

    // Duplicate SKIP, ADVANCE, and POWER_PRESS while skipping are ignored
    expect(reduceBootState(state, { type: "SKIP" })).toBe(state);
    expect(reduceBootState(state, { type: "ADVANCE" })).toBe(state);
    expect(reduceBootState(state, { type: "POWER_PRESS" })).toBe(state);

    state = reduceBootState(state, { type: "FINISH" });
    expect(state).toEqual({
      phase: "DONE",
      skipping: false,
      source: null,
      reducedMotion: false,
    });

    // Modifier-only keys and browser shortcut combos do not skip
    expect(isModifierOnlyKey("Shift")).toBe(true);
    expect(isModifierOnlyKey("Control")).toBe(true);
    expect(isModifierOnlyKey("Alt")).toBe(true);
    expect(isModifierOnlyKey("Meta")).toBe(true);
    expect(isModifierOnlyKey("Escape")).toBe(false);
    expect(isModifierOnlyKey(" ")).toBe(false);
    expect(isModifierOnlyKey("Enter")).toBe(false);
    expect(isModifierOnlyKey("a")).toBe(false);

    expect(shouldSkipOnKeyDown({ key: "r", metaKey: true, ctrlKey: false, altKey: false })).toBe(
      false,
    );
    expect(shouldSkipOnKeyDown({ key: "r", metaKey: false, ctrlKey: true, altKey: false })).toBe(
      false,
    );
    expect(shouldSkipOnKeyDown({ key: "l", metaKey: true, ctrlKey: false, altKey: false })).toBe(
      false,
    );
    expect(shouldSkipOnKeyDown({ key: "I", metaKey: true, ctrlKey: false, altKey: false })).toBe(
      false,
    );
    expect(
      shouldSkipOnKeyDown({ key: "ArrowLeft", metaKey: false, ctrlKey: false, altKey: true }),
    ).toBe(false);
    expect(
      shouldSkipOnKeyDown({ key: "Shift", metaKey: false, ctrlKey: false, altKey: false }),
    ).toBe(false);
    expect(
      shouldSkipOnKeyDown({ key: "Escape", metaKey: false, ctrlKey: false, altKey: false }),
    ).toBe(true);
    expect(shouldSkipOnKeyDown({ key: " ", metaKey: false, ctrlKey: false, altKey: false })).toBe(
      true,
    );
    expect(
      shouldSkipOnKeyDown({ key: "Enter", metaKey: false, ctrlKey: false, altKey: false }),
    ).toBe(true);
  });

  it("persists sessionStorage flag and clears __blogBootFailsafe + data-boot-pending without touching theme", () => {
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

  it("enforces zero-flash DOM commit handoff, 6000ms runtime failsafe, 2600ms BaseLayout lock, and clean OS pill markup", () => {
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

    // BaseLayout inline 2600ms pre-paint safety lock remains untouched, and sessionStorage no longer blocks refresh replay
    expect(baseLayout).toContain('import "../styles/crt.css"');
    expect(baseLayout).toContain("CrtBootOverlay");
    expect(baseLayout).toContain("ReplayBootButton");
    expect(baseLayout).toContain("isHomePath");
    expect(baseLayout).toContain("navigator.webdriver");
    expect(baseLayout).toContain(CRAWLER_UA_REGEX.source);
    expect(baseLayout).toContain("(prefers-reduced-motion: reduce)");
    expect(baseLayout).not.toContain('sessionStorage.getItem("blog:boot:played")');
    expect(baseLayout).toContain('document.documentElement.dataset.bootPending = "1"');
    expect(baseLayout).toContain("window.__blogBootFailsafe = window.setTimeout");
    expect(baseLayout).toContain("2600");
    expect(baseLayout).toContain('data-slot="replay-boot"');
    expect(baseLayout).toContain(
      "delete swapEvent.newDocument.documentElement.dataset.bootPending",
    );
    expect(baseLayout).toContain("delete swapEvent.newDocument.documentElement.dataset.bootActive");
    expect(baseLayout).toContain(
      "delete swapEvent.newDocument.documentElement.dataset.bootRevealing",
    );
    expect(baseLayout).not.toMatch(/main[^>]*display:\s*none/i);

    // crt.css matches #171610 studio backdrop, single-axis feathering, Happy Mac Platinum splash, var(--desktop-bg) zero-flash wash, and zero mirror artifacts
    expect(crtCss).toMatch(
      /html\[data-boot-pending="1"\]::after\s*\{[\s\S]*?background-color:\s*#171610/i,
    );
    expect(crtCss).toContain('.crt-stage-frame[data-crt-feather="vertical"]');
    expect(crtCss).toContain('.crt-stage-frame[data-crt-feather="horizontal"]');
    expect(crtCss).toContain(".crt-mac-splash");
    expect(crtCss).toContain(".crt-mac-progress-bar");
    expect(crtCss).toContain(".crt-happy-mac");
    expect(crtCss).toContain("cqi");
    expect(crtCss).toMatch(
      /\.crt-screen-os-wash\s*\{[\s\S]*?background-color:\s*var\(--desktop-bg\)/,
    );
    expect(crtCss).toContain("@media (prefers-reduced-motion: reduce)");
    expect(crtCss).not.toContain(".crt-bios-header");
    expect(crtCss).not.toContain(".crt-bios-lines");
    expect(crtCss).not.toContain("mirror-sheen");
    expect(crtCss).not.toContain("mirror-pill");

    // CrtBootOverlay DOM-commit handoff, 4500ms failsafe, Happy Mac 32x32 SVG splash, progressive chassis, and zero theme tampering
    expect(overlayTsx).toContain('role="dialog"');
    expect(overlayTsx).toContain('aria-modal="true"');
    expect(overlayTsx).toContain("shouldSkipOnKeyDown");
    expect(overlayTsx).toContain("computeCrtStageGeometry");
    expect(overlayTsx).toContain("/images/boot/crt-monitor-studio.webp");
    expect(overlayTsx).toContain("draggable={false}");
    expect(overlayTsx).toContain("BOOT_TIMINGS.FAILSAFE_MS");
    expect(overlayTsx).toContain('data-crt-mac-splash="true"');
    expect(overlayTsx).toContain('data-crt-happy-mac="true"');
    expect(overlayTsx).toContain('viewBox="0 0 32 32"');
    expect(overlayTsx).toContain("crt-mac-splash");
    expect(overlayTsx).toContain("crt-mac-progress-bar");
    expect(overlayTsx).not.toContain("crt-bios-header");
    expect(overlayTsx).not.toContain("crt-bios-lines");
    expect(overlayTsx).toMatch(
      /useEffect\(\(\)\s*=>\s*\{\s*if\s*\(!isBootActive\(state\.phase\)\s*\|\|\s*!overlayRef\.current\)\s*\{\s*return;\s*\}\s*clearBootPendingState\(\);/,
    );
    expect(overlayTsx).not.toContain("dataset.theme");
    expect(overlayTsx).not.toContain("mirror-pill");

    // Auto-skip on mount stays IDLE without writing sessionStorage or dispatching FINISH
    const autoSkipBlock = overlayTsx.match(
      /if\s*\(!hasPlayedInDocumentLifecycle && shouldPlayBoot\(\)\)\s*\{[\s\S]*?\}\s*else\s*\{([\s\S]*?)\}/,
    );
    expect(autoSkipBlock).not.toBeNull();
    expect(autoSkipBlock?.[1]).toContain("clearBootPendingState()");
    expect(autoSkipBlock?.[1]).not.toContain("markBootPlayed");
    expect(autoSkipBlock?.[1]).not.toContain("FINISH");

    // All updated Happy Mac common.boot.* i18n keys are consumed and legacy DOS keys are removed
    for (const key of [
      "common.boot.dialogLabel",
      "common.boot.monitorAlt",
      "common.boot.powerButtonLabel",
      "common.boot.welcomeTitle",
      "common.boot.welcomeSubtitle",
      "common.boot.startingUp",
      "common.boot.skipHint",
    ]) {
      expect(overlayTsx).toContain(key);
    }
    for (const deprecatedKey of [
      "systemBadge",
      "poweringOn",
      "enteringOs",
      "biosLine1",
      "biosLine2",
      "biosLine3",
      "biosLine4",
    ]) {
      expect(deprecatedKey in enCommon.boot).toBe(false);
      expect(deprecatedKey in zhCommon.boot).toBe(false);
    }

    // ReplayBootButton uses Mac Platinum .mac-btn with zero mirror-pill residue and preserves WCAG 2.5.3 parity
    expect(replayTsx).toContain("dispatchReplayBoot");
    expect(replayTsx).toContain("mac-btn");
    expect(replayTsx).not.toContain("mirror-pill");
    expect(BOOT_REPLAY_EVENT).toBe("blog:boot:replay");
    expect(enCommon.boot.replayAriaLabel).toContain(enCommon.boot.replayButton);
    expect(zhCommon.boot.replayAriaLabel).toContain(zhCommon.boot.replayButton);
  });
});
