export const BOOT_PLAYED_STORAGE_KEY = "blog:boot:played";
export const BOOT_REPLAY_EVENT = "blog:boot:replay";
export const BOOT_FAILSAFE_MS = 2600;

export const CRAWLER_UA_REGEX =
  /bot|crawl|spider|slurp|bingpreview|mediapartners|lighthouse|headlesschrome|pagespeed|gtmetrix/i;

export const BOOT_TIMINGS = {
  POWER_ON_MS: 350,
  BIOS_POST_MS: 1100,
  MIRROR_WIPE_MS: 550,
  SKIP_FADE_MS: 120,
  FAILSAFE_MS: BOOT_FAILSAFE_MS,
} as const;

export type BootPhase = "IDLE" | "POWER_ON" | "BIOS_POST" | "MIRROR_WIPE" | "DONE";

export type BootSkipReason = "webdriver" | "crawler" | "reduced-motion" | "already-played";

export interface BootEnvironment {
  webdriver?: boolean;
  userAgent?: string;
  reducedMotion?: boolean;
  playedFlag?: string | null;
}

export interface BootEligibility {
  shouldPlay: boolean;
  reason: BootSkipReason | null;
}

export interface BootState {
  phase: BootPhase;
  skipping: boolean;
  source: "initial" | "replay" | null;
}

export type BootAction =
  | { type: "START"; source: "initial" | "replay" }
  | { type: "ADVANCE" }
  | { type: "SKIP" }
  | { type: "FINISH" };

export interface BootReplayEventDetail {
  trigger?: HTMLElement | null;
}

export const INITIAL_BOOT_STATE: BootState = {
  phase: "IDLE",
  skipping: false,
  source: null,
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
  return phase === "POWER_ON" || phase === "BIOS_POST" || phase === "MIRROR_WIPE";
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
  if (env.playedFlag === "1") {
    return { shouldPlay: false, reason: "already-played" };
  }
  return { shouldPlay: true, reason: null };
}

export function readBrowserBootEnvironment(): BootEnvironment {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      webdriver: false,
      userAgent: "",
      reducedMotion: false,
      playedFlag: "1",
    };
  }

  let playedFlag: string | null = null;
  try {
    playedFlag = window.sessionStorage.getItem(BOOT_PLAYED_STORAGE_KEY);
  } catch {
    playedFlag = "1";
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
    playedFlag,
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
      return {
        phase: "POWER_ON",
        skipping: false,
        source: action.source,
      };
    }
    case "ADVANCE": {
      if (state.skipping) {
        return state;
      }
      if (state.phase === "POWER_ON") {
        return { ...state, phase: "BIOS_POST" };
      }
      if (state.phase === "BIOS_POST") {
        return { ...state, phase: "MIRROR_WIPE" };
      }
      if (state.phase === "MIRROR_WIPE") {
        return { phase: "DONE", skipping: false, source: null };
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
      return { phase: "DONE", skipping: false, source: null };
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
    if (skipping || phase === "POWER_ON" || phase === "MIRROR_WIPE") {
      return 0;
    }
    return BOOT_TIMINGS.BIOS_POST_MS;
  }
  if (skipping) {
    return BOOT_TIMINGS.SKIP_FADE_MS;
  }
  switch (phase) {
    case "POWER_ON":
      return BOOT_TIMINGS.POWER_ON_MS;
    case "BIOS_POST":
      return BOOT_TIMINGS.BIOS_POST_MS;
    case "MIRROR_WIPE":
      return BOOT_TIMINGS.MIRROR_WIPE_MS;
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
