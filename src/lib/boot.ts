export const BOOT_PLAYED_STORAGE_KEY = "blog:boot:played";
export const BOOT_REPLAY_EVENT = "blog:boot:replay";
export const BOOT_PREPAINT_FAILSAFE_MS = 2600;
export const BOOT_FAILSAFE_MS = 6000;

export const CRAWLER_UA_REGEX =
  /bot|crawl|spider|slurp|bingpreview|mediapartners|lighthouse|headlesschrome|pagespeed|gtmetrix/i;

export const BOOT_TIMINGS = {
  DESK_STANDBY_MS: 280,
  CURSOR_CLICK_MS: 680,
  CRT_BOOT_MS: 1400,
  ZOOM_TO_OS_MS: 1150,
  TOTAL_MS: 3510,
  SKIP_FADE_MS: 120,
  PREPAINT_FAILSAFE_MS: BOOT_PREPAINT_FAILSAFE_MS,
  FAILSAFE_MS: BOOT_FAILSAFE_MS,
} as const;

export type BootPhase =
  | "IDLE"
  | "DESK_STANDBY"
  | "CURSOR_CLICK"
  | "CRT_BOOT"
  | "ZOOM_TO_OS"
  | "DONE";

export type BootSkipReason = "webdriver" | "crawler" | "reduced-motion" | "non-home";

export interface BootEnvironment {
  webdriver?: boolean;
  userAgent?: string;
  reducedMotion?: boolean;
  playedFlag?: string | null;
  pathname?: string;
}

export interface BootEligibility {
  shouldPlay: boolean;
  reason: BootSkipReason | null;
}

export interface BootState {
  phase: BootPhase;
  skipping: boolean;
  source: "initial" | "replay" | null;
  reducedMotion: boolean;
}

export type BootAction =
  | { type: "START"; source: "initial" | "replay"; reducedMotion?: boolean }
  | { type: "POWER_PRESS" }
  | { type: "ADVANCE"; reducedMotion?: boolean }
  | { type: "SKIP" }
  | { type: "FINISH" };

export interface BootReplayEventDetail {
  trigger?: HTMLElement | null;
}

export const INITIAL_BOOT_STATE: BootState = {
  phase: "IDLE",
  skipping: false,
  source: null,
  reducedMotion: false,
};

const MODIFIER_ONLY_KEYS = new Set([
  "Shift",
  "Control",
  "Alt",
  "Meta",
  "AltGraph",
  "CapsLock",
  "NumLock",
  "ScrollLock",
  "Fn",
  "FnLock",
  "Hyper",
  "Super",
  "Symbol",
  "SymbolLock",
]);

export function isBootActive(phase: BootPhase): boolean {
  return (
    phase === "DESK_STANDBY" ||
    phase === "CURSOR_CLICK" ||
    phase === "CRT_BOOT" ||
    phase === "ZOOM_TO_OS"
  );
}

export function isModifierOnlyKey(key: string): boolean {
  return MODIFIER_ONLY_KEYS.has(key);
}

export function shouldSkipOnKeyDown(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey">,
): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey) {
    return false;
  }
  return !isModifierOnlyKey(event.key);
}

export function isHomeBootPath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  return (
    normalized === "/" ||
    normalized === "/index.html" ||
    normalized === "/zh" ||
    normalized === "/zh.html" ||
    normalized === "/zh/index.html"
  );
}

export function evaluateBootEligibility(env: BootEnvironment): BootEligibility {
  if (env.webdriver) {
    return { shouldPlay: false, reason: "webdriver" };
  }
  if (env.userAgent && CRAWLER_UA_REGEX.test(env.userAgent)) {
    return { shouldPlay: false, reason: "crawler" };
  }
  if (env.reducedMotion) {
    return { shouldPlay: false, reason: "reduced-motion" };
  }
  if (env.pathname !== undefined && !isHomeBootPath(env.pathname)) {
    return { shouldPlay: false, reason: "non-home" };
  }
  return { shouldPlay: true, reason: null };
}

export function readBrowserBootEnvironment(): BootEnvironment {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      webdriver: false,
      userAgent: "",
      reducedMotion: false,
      playedFlag: null,
    };
  }

  let reducedMotion = false;
  try {
    reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    reducedMotion = false;
  }

  return {
    webdriver: Boolean(navigator.webdriver),
    userAgent: navigator.userAgent || "",
    reducedMotion,
    playedFlag: null,
    pathname: window.location?.pathname || "/",
  };
}

export function shouldPlayBoot(env?: BootEnvironment): boolean {
  return evaluateBootEligibility(env ?? readBrowserBootEnvironment()).shouldPlay;
}

export function reduceBootState(state: BootState, action: BootAction): BootState {
  switch (action.type) {
    case "START": {
      if (isBootActive(state.phase)) {
        return state;
      }
      const reducedMotion = Boolean(action.reducedMotion);
      return {
        // Explicit replay under prefers-reduced-motion skips desk standby, cursor glide, and GPU zoom
        phase: reducedMotion ? "CRT_BOOT" : "DESK_STANDBY",
        skipping: false,
        source: action.source,
        reducedMotion,
      };
    }
    case "POWER_PRESS": {
      if (state.skipping) {
        return state;
      }
      if (state.phase === "DESK_STANDBY" || state.phase === "CURSOR_CLICK") {
        return { ...state, phase: "CRT_BOOT" };
      }
      return state;
    }
    case "ADVANCE": {
      if (state.skipping) {
        return state;
      }
      const reducedMotion = state.reducedMotion || Boolean(action.reducedMotion);
      if (state.phase === "DESK_STANDBY") {
        return { ...state, phase: reducedMotion ? "CRT_BOOT" : "CURSOR_CLICK" };
      }
      if (state.phase === "CURSOR_CLICK") {
        return { ...state, phase: "CRT_BOOT" };
      }
      if (state.phase === "CRT_BOOT") {
        if (reducedMotion) {
          return { phase: "DONE", skipping: false, source: null, reducedMotion: false };
        }
        return { ...state, phase: "ZOOM_TO_OS" };
      }
      if (state.phase === "ZOOM_TO_OS") {
        return { phase: "DONE", skipping: false, source: null, reducedMotion: false };
      }
      return state;
    }
    case "SKIP": {
      if (!isBootActive(state.phase) || state.skipping) {
        return state;
      }
      return { ...state, skipping: true };
    }
    case "FINISH": {
      return { phase: "DONE", skipping: false, source: null, reducedMotion: false };
    }
  }
}

export function getPhaseDurationMs(
  phase: BootPhase,
  skipping: boolean,
  reducedMotion = false,
): number | null {
  if (!isBootActive(phase)) {
    return null;
  }
  if (reducedMotion) {
    if (
      skipping ||
      phase === "DESK_STANDBY" ||
      phase === "CURSOR_CLICK" ||
      phase === "ZOOM_TO_OS"
    ) {
      return 0;
    }
    return BOOT_TIMINGS.CRT_BOOT_MS;
  }
  if (skipping) {
    return BOOT_TIMINGS.SKIP_FADE_MS;
  }
  switch (phase) {
    case "DESK_STANDBY":
      return BOOT_TIMINGS.DESK_STANDBY_MS;
    case "CURSOR_CLICK":
      return BOOT_TIMINGS.CURSOR_CLICK_MS;
    case "CRT_BOOT":
      return BOOT_TIMINGS.CRT_BOOT_MS;
    case "ZOOM_TO_OS":
      return BOOT_TIMINGS.ZOOM_TO_OS_MS;
    default:
      return null;
  }
}

export function markBootPlayed(storage?: Pick<Storage, "setItem"> | null): boolean {
  try {
    const target = storage ?? (typeof window !== "undefined" ? window.sessionStorage : undefined);
    if (!target) return false;
    target.setItem(BOOT_PLAYED_STORAGE_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

export type BootWindow = Window & {
  __blogBootFailsafe?: number;
};

export function clearBootPendingState(win?: BootWindow, doc?: Document): void {
  const targetWin = win ?? (typeof window !== "undefined" ? (window as BootWindow) : undefined);
  const targetDoc = doc ?? (typeof document !== "undefined" ? document : undefined);

  if (targetWin && typeof targetWin.__blogBootFailsafe === "number") {
    targetWin.clearTimeout(targetWin.__blogBootFailsafe);
    delete targetWin.__blogBootFailsafe;
  }

  if (targetDoc?.documentElement) {
    delete targetDoc.documentElement.dataset.bootPending;
  }
}

export function dispatchReplayBoot(trigger?: HTMLElement | null): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<BootReplayEventDetail>(BOOT_REPLAY_EVENT, {
      detail: { trigger: trigger ?? null },
    }),
  );
}
