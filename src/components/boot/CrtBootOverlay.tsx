import { useCallback, useEffect, useReducer, useRef, type MouseEvent } from "react";
import type { MessageKey } from "../../i18n";
import { createIslandTranslator } from "../../i18n/react";
import {
  BOOT_REPLAY_EVENT,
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

interface CrtBootOverlayProps {
  messages: Partial<Record<MessageKey, string>>;
}

export function CrtBootOverlay({ messages }: CrtBootOverlayProps) {
  const t = createIslandTranslator(messages);
  const [state, rawDispatch] = useReducer(reduceBootState, INITIAL_BOOT_STATE);
  const stateRef = useRef(state);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const active = isBootActive(state.phase);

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

      if (typeof document !== "undefined") {
        document.documentElement.dataset.bootActive = "1";
      }

      dispatch({ type: "START", source });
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

  useEffect(() => {
    if (shouldPlayBoot()) {
      startSequence("initial");
    } else {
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
  }, [dispatch, startSequence]);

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

    if (state.phase === "MIRROR_WIPE" || state.skipping) {
      markBootPlayed();
      clearBootPendingState();
    }

    const reducedMotion = Boolean(readBrowserBootEnvironment().reducedMotion);
    const duration = getPhaseDurationMs(state.phase, state.skipping, reducedMotion);
    if (duration === null) {
      return;
    }

    const timer = window.setTimeout(() => {
      dispatch({ type: state.skipping ? "FINISH" : "ADVANCE" });
    }, duration);

    return () => {
      window.clearTimeout(timer);
    };
  }, [state, dispatch]);

  useEffect(() => {
    if (!active) {
      return;
    }

    overlayRef.current?.focus({ preventScroll: true });

    const onKeyDown = (event: KeyboardEvent) => {
      if (!shouldSkipOnKeyDown(event)) {
        return;
      }
      event.preventDefault();
      triggerSkip();
    };

    const onPointerDown = () => {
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
  }, [active, triggerSkip]);

  if (!active) {
    return null;
  }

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
      className="crt-boot-overlay"
    >
      <div className="crt-scanlines" aria-hidden="true" />
      <div className="crt-beam" aria-hidden="true" />
      <div className="crt-mirror-sheen" aria-hidden="true" />

      <div className="crt-terminal">
        <div className="crt-terminal-header">
          <span className="crt-terminal-dot" aria-hidden="true" />
          <span>{t("common.boot.systemBadge")}</span>
        </div>

        <ol className="crt-bios-lines">
          <li className="crt-bios-line">{t("common.boot.biosLine1")}</li>
          <li className="crt-bios-line">{t("common.boot.biosLine2")}</li>
          <li className="crt-bios-line">{t("common.boot.biosLine3")}</li>
          <li className="crt-bios-line">
            <span>{t("common.boot.biosLine4")}</span>
            <span className="crt-cursor" aria-hidden="true" />
          </li>
        </ol>
      </div>

      <button type="button" className="crt-skip-hint" onClick={handleSkipClick}>
        {t("common.boot.skipHint")}
      </button>
    </div>
  );
}
