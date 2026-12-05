import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import type { MessageKey } from "../../i18n";
import { createIslandTranslator } from "../../i18n/react";
import {
  BOOT_REPLAY_EVENT,
  BOOT_TIMINGS,
  INITIAL_BOOT_STATE,
  clearBootPendingState,
  getPhaseDurationMs,
  isBootActive,
  markBootPlayed,
  readBrowserBootEnvironment,
  reduceBootState,
  shouldPlayBoot,
  shouldSkipOnKeyDown,
  type BootAction,
  type BootReplayEventDetail,
} from "../../lib/boot";
import {
  ARTWORK_HEIGHT,
  ARTWORK_WIDTH,
  CRT_GLASS_OFF_HEX,
  POWER_BUTTON,
  POWER_LED,
  SCREEN_RECT,
  STUDIO_BG_HEX,
  computeCrtStageGeometry,
  formatNormalizedPercent,
} from "../../lib/crt-geometry";

export interface CrtBootOverlayProps {
  messages: Partial<Record<MessageKey, string>>;
}

interface ViewportSize {
  width: number;
  height: number;
}

const DEFAULT_VIEWPORT: ViewportSize = {
  width: ARTWORK_WIDTH,
  height: ARTWORK_HEIGHT,
};

function readViewportSize(): ViewportSize {
  if (typeof window === "undefined") {
    return DEFAULT_VIEWPORT;
  }
  const width = window.innerWidth || document.documentElement.clientWidth || ARTWORK_WIDTH;
  const height = window.innerHeight || document.documentElement.clientHeight || ARTWORK_HEIGHT;
  return { width, height };
}

const SCREEN_STYLE: CSSProperties = {
  left: formatNormalizedPercent(SCREEN_RECT.x),
  top: formatNormalizedPercent(SCREEN_RECT.y),
  width: formatNormalizedPercent(SCREEN_RECT.width),
  height: formatNormalizedPercent(SCREEN_RECT.height),
};

const POWER_BUTTON_STYLE: CSSProperties = {
  left: formatNormalizedPercent(POWER_BUTTON.x),
  top: formatNormalizedPercent(POWER_BUTTON.y),
  width: formatNormalizedPercent(POWER_BUTTON.width),
  height: formatNormalizedPercent(POWER_BUTTON.height),
};

const POWER_LED_STYLE: CSSProperties = {
  left: formatNormalizedPercent(POWER_LED.cx),
  top: formatNormalizedPercent(POWER_LED.cy),
  width: formatNormalizedPercent(POWER_LED.width),
  height: formatNormalizedPercent(POWER_LED.height),
};

const AUTO_CURSOR_STYLE: CSSProperties = {
  left: formatNormalizedPercent(POWER_BUTTON.cx),
  top: formatNormalizedPercent(POWER_BUTTON.cy),
};

let studioPhotoDecoded = false;

export function CrtBootOverlay({ messages }: CrtBootOverlayProps) {
  const t = createIslandTranslator(messages);
  const [state, rawDispatch] = useReducer(reduceBootState, INITIAL_BOOT_STATE);
  const [viewport, setViewport] = useState<ViewportSize>(readViewportSize);
  const [imageLoaded, setImageLoaded] = useState(studioPhotoDecoded);

  const stateRef = useRef(state);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const photoRef = useRef<HTMLImageElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const active = isBootActive(state.phase);

  const geometry = useMemo(
    () => computeCrtStageGeometry(viewport.width, viewport.height),
    [viewport.width, viewport.height],
  );

  const dispatch = useCallback((action: BootAction) => {
    stateRef.current = reduceBootState(stateRef.current, action);
    rawDispatch(action);
  }, []);

  const startSequence = useCallback(
    (source: "initial" | "replay", triggerEl?: HTMLElement | null) => {
      if (isBootActive(stateRef.current.phase)) {
        return;
      }

      if (triggerEl && triggerEl.isConnected) {
        previousFocusRef.current = triggerEl;
      } else if (
        typeof document !== "undefined" &&
        document.activeElement instanceof HTMLElement &&
        document.activeElement !== document.body
      ) {
        previousFocusRef.current = document.activeElement;
      } else {
        previousFocusRef.current = null;
      }

      setViewport(readViewportSize());

      if (typeof document !== "undefined") {
        document.documentElement.dataset.bootActive = "1";
      }

      const reducedMotion = Boolean(readBrowserBootEnvironment().reducedMotion);
      dispatch({ type: "START", source, reducedMotion });
    },
    [dispatch],
  );

  const triggerSkip = useCallback(() => {
    if (!isBootActive(stateRef.current.phase) || stateRef.current.skipping) {
      return;
    }
    markBootPlayed();
    clearBootPendingState();
    dispatch({ type: "SKIP" });
  }, [dispatch]);

  const handleSkipClick = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      triggerSkip();
    },
    [triggerSkip],
  );

  const handlePowerButtonPress = useCallback(
    (event: MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      dispatch({ type: "POWER_PRESS" });
    },
    [dispatch],
  );

  // Initial eligibility check & global replay event listener
  useEffect(() => {
    if (shouldPlayBoot()) {
      startSequence("initial");
    } else {
      // Auto-skip remains IDLE and never writes sessionStorage
      clearBootPendingState();
    }

    const handleReplay = (event: Event) => {
      const customEvent = event as CustomEvent<BootReplayEventDetail | undefined>;
      startSequence("replay", customEvent.detail?.trigger ?? null);
    };

    window.addEventListener(BOOT_REPLAY_EVENT, handleReplay);
    return () => {
      window.removeEventListener(BOOT_REPLAY_EVENT, handleReplay);
      if (isBootActive(stateRef.current.phase)) {
        markBootPlayed();
      }
      clearBootPendingState();
      delete document.documentElement.dataset.bootActive;
    };
  }, [startSequence]);

  // Zero-flash handoff: lift pre-paint curtain strictly AFTER active overlay DOM has committed
  useEffect(() => {
    if (!isBootActive(state.phase) || !overlayRef.current) {
      return;
    }
    clearBootPendingState();

    if (photoRef.current?.complete && photoRef.current.naturalWidth > 0) {
      studioPhotoDecoded = true;
      setImageLoaded(true);
    }
  }, [state.phase]);

  // Hard 4500ms runtime failsafe prevents viewport lock under any timer stall
  useEffect(() => {
    if (!active) {
      return;
    }

    const failsafeTimer = window.setTimeout(() => {
      markBootPlayed();
      clearBootPendingState();
      dispatch({ type: "FINISH" });
    }, BOOT_TIMINGS.FAILSAFE_MS);

    return () => {
      window.clearTimeout(failsafeTimer);
    };
  }, [active, dispatch]);

  // Keep cross-viewport stage geometry locked on live window or mobile visualViewport resize
  useEffect(() => {
    if (!active) {
      return;
    }

    const handleResize = () => {
      setViewport(readViewportSize());
    };

    window.addEventListener("resize", handleResize);
    window.visualViewport?.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("resize", handleResize);
      window.visualViewport?.removeEventListener("resize", handleResize);
    };
  }, [active]);

  // Phase timer scheduler & completion cleanup
  useEffect(() => {
    stateRef.current = state;

    if (state.phase === "IDLE") {
      return;
    }

    if (state.phase === "DONE") {
      delete document.documentElement.dataset.bootActive;
      clearBootPendingState();
      markBootPlayed();

      const restoreTarget = previousFocusRef.current;
      previousFocusRef.current = null;
      if (restoreTarget && restoreTarget !== document.body && restoreTarget.isConnected) {
        restoreTarget.focus({ preventScroll: true });
      }
      return;
    }

    if (state.phase === "ZOOM_TO_OS" || state.skipping) {
      markBootPlayed();
    }

    const reducedMotion =
      state.reducedMotion || Boolean(readBrowserBootEnvironment().reducedMotion);
    const duration = getPhaseDurationMs(state.phase, state.skipping, reducedMotion);
    if (duration === null) {
      return;
    }

    const timer = window.setTimeout(() => {
      dispatch(state.skipping ? { type: "FINISH" } : { type: "ADVANCE", reducedMotion });
    }, duration);

    return () => {
      window.clearTimeout(timer);
    };
  }, [state, dispatch]);

  // Keyboard, pointer, wheel, and touch skip handlers while overlay is active
  useEffect(() => {
    if (!active) {
      return;
    }

    overlayRef.current?.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (!shouldSkipOnKeyDown(event)) {
        return;
      }
      const focusedPowerButton =
        document.activeElement instanceof HTMLElement &&
        Boolean(document.activeElement.closest("[data-crt-power-button]"));
      if (focusedPowerButton && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        dispatch({ type: "POWER_PRESS" });
        return;
      }
      event.preventDefault();
      triggerSkip();
    };

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("[data-crt-power-button], [data-crt-skip-button]")) {
        return;
      }
      triggerSkip();
    };

    const onWheel = () => {
      triggerSkip();
    };

    const onTouchMove = () => {
      triggerSkip();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchmove", onTouchMove);
    };
  }, [active, dispatch, triggerSkip]);

  if (!active) {
    return null;
  }

  const stageStyle = {
    width: `${geometry.stage.width}px`,
    height: `${geometry.stage.height}px`,
    left: `${geometry.stage.x}px`,
    top: `${geometry.stage.y}px`,
    transformOrigin: geometry.zoom.transformOrigin,
    "--crt-zoom-transform": geometry.zoom.transform,
    "--crt-stage-w": `${geometry.stage.width}px`,
    "--crt-stage-h": `${geometry.stage.height}px`,
  } as CSSProperties;

  const canPressPower =
    !state.skipping && (state.phase === "DESK_STANDBY" || state.phase === "CURSOR_CLICK");

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={t("common.boot.dialogLabel")}
      tabIndex={-1}
      data-crt-boot-overlay="true"
      data-boot-phase={state.phase}
      data-boot-skipping={state.skipping ? "true" : "false"}
      data-boot-reduced-motion={state.reducedMotion ? "true" : "false"}
      data-crt-feather={geometry.feather.axis}
      className="crt-boot-overlay"
    >
      <div className="crt-studio-grid" aria-hidden="true" />

      <div
        className="crt-stage-frame"
        data-crt-stage-frame="true"
        data-crt-feather={geometry.feather.axis}
        style={stageStyle}
      >
        {/* Progressive two-layer chassis: instant calibrated vector silhouette + photorealistic studio WebP */}
        <div className="crt-chassis-media" data-photo-loaded={imageLoaded ? "true" : "false"}>
          <svg
            className="crt-chassis-fallback"
            viewBox={`0 0 ${ARTWORK_WIDTH} ${ARTWORK_HEIGHT}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <rect width={ARTWORK_WIDTH} height={ARTWORK_HEIGHT} fill={STUDIO_BG_HEX} />
            <ellipse cx="688" cy="700" rx="240" ry="26" fill="#0d0c09" opacity="0.72" />
            {/* Pedestal stand & swivel neck */}
            <path d="M522 650h332l18 44H504l18-44Z" fill="#bfb69f" />
            <rect x="504" y="684" width="368" height="12" rx="5" fill="#9b937d" />
            <rect x="594" y="612" width="188" height="42" rx="12" fill="#8f8772" />
            {/* Main beige CRT cabinet */}
            <rect x="392" y="100" width="592" height="492" rx="16" fill="#cfc7b1" />
            <rect x="398" y="106" width="580" height="480" rx="13" fill="#c7bea6" />
            <rect
              x="432"
              y="138"
              width="512"
              height="398"
              rx="10"
              fill="#a39b85"
              stroke="#857d69"
              strokeWidth="3"
            />
            {/* Recessed inner bezel & matte charcoal off-state glass */}
            <rect x="448" y="154" width="480" height="366" rx="16" fill="#6f6958" />
            <rect
              x={Math.round(SCREEN_RECT.x * ARTWORK_WIDTH)}
              y={Math.round(SCREEN_RECT.y * ARTWORK_HEIGHT)}
              width={Math.round(SCREEN_RECT.width * ARTWORK_WIDTH)}
              height={Math.round(SCREEN_RECT.height * ARTWORK_HEIGHT)}
              rx="14"
              fill={CRT_GLASS_OFF_HEX}
            />
            {/* Physical square power button & LED bezel detail */}
            <rect
              x={Math.round(POWER_BUTTON.x * ARTWORK_WIDTH)}
              y={Math.round(POWER_BUTTON.y * ARTWORK_HEIGHT)}
              width={Math.round(POWER_BUTTON.width * ARTWORK_WIDTH)}
              height={Math.round(POWER_BUTTON.height * ARTWORK_HEIGHT)}
              rx="4"
              fill="#d5ceba"
              stroke="#6b6453"
              strokeWidth="2"
            />
            <circle
              cx={Math.round(POWER_LED.cx * ARTWORK_WIDTH)}
              cy={Math.round(POWER_LED.cy * ARTWORK_HEIGHT)}
              r="3.2"
              fill="#23211a"
            />
          </svg>

          <img
            ref={photoRef}
            src="/images/boot/crt-monitor-studio.webp"
            alt={t("common.boot.monitorAlt")}
            width={ARTWORK_WIDTH}
            height={ARTWORK_HEIGHT}
            decoding="async"
            fetchPriority="high"
            draggable={false}
            className="crt-chassis-photo"
            data-loaded={imageLoaded ? "true" : "false"}
            onLoad={() => {
              studioPhotoDecoded = true;
              setImageLoaded(true);
            }}
            onError={() => setImageLoaded(false)}
          />
        </div>

        {/* Recessed curved CRT glass interior — strictly clipped via overflow:hidden */}
        <div className="crt-screen-cavity" data-crt-screen="true" style={SCREEN_STYLE}>
          <div className="crt-screen-phosphor" aria-hidden="true" />
          <div className="crt-screen-beam" aria-hidden="true" />

          <div className="crt-bios-stage">
            <div className="crt-bios-header">
              <div className="crt-bios-badge-row">
                <span className="crt-bios-dot" aria-hidden="true" />
                <span>{t("common.boot.systemBadge")}</span>
              </div>
              <div className="crt-bios-substatus">{t("common.boot.poweringOn")}</div>
            </div>

            <ol className="crt-bios-lines">
              <li className="crt-bios-line">{t("common.boot.biosLine1")}</li>
              <li className="crt-bios-line">{t("common.boot.biosLine2")}</li>
              <li className="crt-bios-line">{t("common.boot.biosLine3")}</li>
              <li className="crt-bios-line">
                <span>{t("common.boot.biosLine4")}</span>
                <span className="crt-bios-cursor" aria-hidden="true" />
              </li>
            </ol>

            <div className="crt-bios-footer">
              <div className="crt-bios-entering">{t("common.boot.enteringOs")}</div>
              <div className="crt-bios-progress-track" aria-hidden="true">
                <div className="crt-bios-progress-fill" />
              </div>
            </div>
          </div>

          <div className="crt-screen-scanlines" aria-hidden="true" />
          <div className="crt-screen-os-wash" aria-hidden="true" />
          <div className="crt-screen-curvature" aria-hidden="true" />
        </div>

        {/* Clickable physical power button aligned to bottom-right monitor switch */}
        <button
          type="button"
          data-crt-power-button="true"
          aria-label={t("common.boot.powerButtonLabel")}
          className="crt-power-button"
          style={POWER_BUTTON_STYLE}
          disabled={!canPressPower}
          onClick={handlePowerButtonPress}
        >
          <span className="crt-power-keycap" aria-hidden="true" />
          <span className="crt-power-ripple" aria-hidden="true" />
        </button>

        {/* Physical power LED indicator */}
        <span
          className="crt-power-led"
          data-crt-power-led="true"
          style={POWER_LED_STYLE}
          aria-hidden="true"
        />

        {/* Automated tactile cursor gliding onto physical power button center */}
        <div
          className="crt-auto-cursor"
          data-crt-auto-cursor="true"
          style={AUTO_CURSOR_STYLE}
          aria-hidden="true"
        >
          <svg viewBox="0 0 24 28" fill="none" aria-hidden="true">
            <path
              d="M2.5 2.2L2.5 22.8L8.1 17.6L12.1 25.5L15.4 23.9L11.4 16.0L19.2 15.6L2.5 2.2Z"
              fill="#F7F7EE"
              stroke="#191812"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>

      <button
        type="button"
        data-crt-skip-button="true"
        className="crt-skip-hint"
        onClick={handleSkipClick}
      >
        {t("common.boot.skipHint")}
      </button>
    </div>
  );
}
