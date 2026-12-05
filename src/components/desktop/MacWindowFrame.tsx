import {
  useCallback,
  useEffect,
  useRef,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import type { DesktopWindowId, DesktopWindowState, WindowRect } from "../../lib/desktop-wm";

export type MacWindowVariant = "standard" | "translucent-card";

export interface MacWindowControlLabels {
  close: string;
  shade: string;
  unshade: string;
  zoom: string;
  restore: string;
  resize: string;
}

export interface MacWindowFrameProps {
  windowState: DesktopWindowState;
  isFocused: boolean;
  title: string;
  cursorSection: string;
  variant?: MacWindowVariant;
  labels: MacWindowControlLabels;
  onFocus: (id: DesktopWindowId) => void;
  onClose: (id: DesktopWindowId) => void;
  onToggleShade: (id: DesktopWindowId) => void;
  onToggleZoom: (id: DesktopWindowId) => void;
  onMove: (id: DesktopWindowId, nextX: number, nextY: number) => void;
  onResize: (id: DesktopWindowId, nextWidth: number, nextHeight: number) => void;
  onDragStateChange?: (id: DesktopWindowId, dragging: boolean) => void;
  children?: ReactNode;
}

interface ActiveGesture {
  mode: "drag" | "resize";
  pointerId: number;
  captureEl: HTMLElement;
  startClientX: number;
  startClientY: number;
  originRect: WindowRect;
}

function releaseCaptureSafely(el: HTMLElement, pointerId: number): void {
  if (typeof el.releasePointerCapture !== "function") {
    return;
  }
  try {
    if (typeof el.hasPointerCapture !== "function" || el.hasPointerCapture(pointerId)) {
      el.releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore if capture was already released by the browser
  }
}

function setCaptureSafely(el: HTMLElement, pointerId: number): void {
  if (typeof el.setPointerCapture !== "function") {
    return;
  }
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Ignore synthetic or unsupported pointer capture environments
  }
}

export function MacWindowFrame({
  windowState,
  isFocused,
  title,
  cursorSection,
  variant = "standard",
  labels,
  onFocus,
  onClose,
  onToggleShade,
  onToggleZoom,
  onMove,
  onResize,
  onDragStateChange,
  children,
}: MacWindowFrameProps) {
  const { id, isShaded, isZoomed, rect, zIndex } = windowState;
  const isTranslucentCard = variant === "translucent-card";

  const gestureRef = useRef<ActiveGesture | null>(null);
  const lastMoveCoordsRef = useRef<{ x: number; y: number } | null>(null);
  const cleanupActiveListenersRef = useRef<(() => void) | null>(null);

  const callbacksRef = useRef({
    onMove,
    onResize,
    onDragStateChange,
  });
  callbacksRef.current = { onMove, onResize, onDragStateChange };

  const endGesture = useCallback(
    (restoreOrigin: boolean) => {
      const active = gestureRef.current;
      if (!active) {
        return;
      }
      gestureRef.current = null;
      lastMoveCoordsRef.current = null;

      cleanupActiveListenersRef.current?.();
      cleanupActiveListenersRef.current = null;

      releaseCaptureSafely(active.captureEl, active.pointerId);

      if (active.mode === "drag") {
        callbacksRef.current.onDragStateChange?.(id, false);
      }

      if (restoreOrigin) {
        if (active.mode === "drag") {
          callbacksRef.current.onMove(id, active.originRect.x, active.originRect.y);
        } else {
          callbacksRef.current.onResize(id, active.originRect.width, active.originRect.height);
        }
      }
    },
    [id],
  );

  useEffect(() => {
    return () => {
      endGesture(false);
    };
  }, [endGesture]);

  const beginGesture = (mode: "drag" | "resize", event: ReactPointerEvent<HTMLElement>): void => {
    if (event.button !== 0) {
      return;
    }

    onFocus(id);

    // End any stale gesture cleanly before starting a new one
    if (gestureRef.current) {
      endGesture(false);
    }

    const captureEl = event.currentTarget;
    const originRect: WindowRect = { ...rect };

    gestureRef.current = {
      mode,
      pointerId: event.pointerId,
      captureEl,
      startClientX: event.clientX,
      startClientY: event.clientY,
      originRect,
    };
    lastMoveCoordsRef.current = { x: event.clientX, y: event.clientY };

    setCaptureSafely(captureEl, event.pointerId);

    if (mode === "drag") {
      callbacksRef.current.onDragStateChange?.(id, true);
    }

    const handleKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === "Escape") {
        keyEvent.preventDefault();
        endGesture(true);
      }
    };

    const handleWindowPointerMove = (pointerEvent: PointerEvent) => {
      const active = gestureRef.current;
      if (!active || active.pointerId !== pointerEvent.pointerId) {
        return;
      }
      const last = lastMoveCoordsRef.current;
      if (last && last.x === pointerEvent.clientX && last.y === pointerEvent.clientY) {
        return;
      }
      lastMoveCoordsRef.current = { x: pointerEvent.clientX, y: pointerEvent.clientY };
      const dx = pointerEvent.clientX - active.startClientX;
      const dy = pointerEvent.clientY - active.startClientY;
      if (active.mode === "drag") {
        callbacksRef.current.onMove(id, active.originRect.x + dx, active.originRect.y + dy);
      } else {
        callbacksRef.current.onResize(
          id,
          active.originRect.width + dx,
          active.originRect.height + dy,
        );
      }
    };

    const handleWindowPointerEnd = (pointerEvent: PointerEvent) => {
      if (gestureRef.current && gestureRef.current.pointerId === pointerEvent.pointerId) {
        endGesture(false);
      }
    };

    const handleBeforeSwap = () => {
      endGesture(false);
    };

    if (typeof document !== "undefined") {
      document.addEventListener("keydown", handleKeyDown);
      document.addEventListener("astro:before-swap", handleBeforeSwap);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("pointermove", handleWindowPointerMove);
      window.addEventListener("pointerup", handleWindowPointerEnd);
      window.addEventListener("pointercancel", handleWindowPointerEnd);
    }

    cleanupActiveListenersRef.current = () => {
      if (typeof document !== "undefined") {
        document.removeEventListener("keydown", handleKeyDown);
        document.removeEventListener("astro:before-swap", handleBeforeSwap);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("pointermove", handleWindowPointerMove);
        window.removeEventListener("pointerup", handleWindowPointerEnd);
        window.removeEventListener("pointercancel", handleWindowPointerEnd);
      }
    };
  };

  const handleTitlebarPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target && typeof target.closest === "function" && target.closest("button")) {
      return;
    }
    beginGesture("drag", event);
  };

  const handleTitlebarDoubleClick = (
    event: ReactPointerEvent<HTMLDivElement> | { target: EventTarget | null },
  ) => {
    const target = event.target as HTMLElement | null;
    if (target && typeof target.closest === "function" && target.closest("button")) {
      return;
    }
    onFocus(id);
    onToggleShade(id);
  };

  const handleResizePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    beginGesture("resize", event);
  };

  const handleGesturePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const active = gestureRef.current;
    if (!active || active.pointerId !== event.pointerId) {
      return;
    }
    const last = lastMoveCoordsRef.current;
    if (last && last.x === event.clientX && last.y === event.clientY) {
      return;
    }
    lastMoveCoordsRef.current = { x: event.clientX, y: event.clientY };
    const dx = event.clientX - active.startClientX;
    const dy = event.clientY - active.startClientY;

    if (active.mode === "drag") {
      callbacksRef.current.onMove(id, active.originRect.x + dx, active.originRect.y + dy);
    } else {
      callbacksRef.current.onResize(
        id,
        active.originRect.width + dx,
        active.originRect.height + dy,
      );
    }
  };

  const handleGesturePointerEnd = (event: ReactPointerEvent<HTMLElement>) => {
    const active = gestureRef.current;
    if (!active || active.pointerId !== event.pointerId) {
      return;
    }
    endGesture(false);
  };

  const handleResizeKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const step = 24;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      onResize(id, rect.width + step, rect.height);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      onResize(id, rect.width - step, rect.height);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      onResize(id, rect.width, rect.height + step);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      onResize(id, rect.width, rect.height - step);
    }
  };

  // Pure left/top geometry only — keeps backdrop refraction intact for translucent-card windows
  const shellStyle: CSSProperties = {
    position: "absolute",
    left: `${rect.x}px`,
    top: `${rect.y}px`,
    width: `${rect.width}px`,
    height: isShaded || isTranslucentCard ? "auto" : `${rect.height}px`,
    zIndex,
    ...(isTranslucentCard
      ? {
          backgroundColor: "transparent",
          padding: 0,
        }
      : {}),
  };

  return (
    <section
      data-mac-window={id}
      data-window-variant={variant}
      data-focused={isFocused ? "true" : "false"}
      data-shaded={isShaded ? "true" : "false"}
      data-zoomed={isZoomed ? "true" : "false"}
      data-cursor-section={cursorSection}
      role="region"
      aria-label={title}
      tabIndex={0}
      style={shellStyle}
      className="mac-window focus-visible:outline-2 focus-visible:outline-editorial"
      onPointerDown={() => {
        if (!isFocused) {
          onFocus(id);
        }
      }}
      onFocus={() => {
        if (!isFocused) {
          onFocus(id);
        }
      }}
    >
      <div
        data-window-titlebar={id}
        data-focused={isFocused ? "true" : "false"}
        onPointerDown={handleTitlebarPointerDown}
        onPointerMove={handleGesturePointerMove}
        onPointerUp={handleGesturePointerEnd}
        onPointerCancel={handleGesturePointerEnd}
        onLostPointerCapture={handleGesturePointerEnd}
        onDoubleClick={handleTitlebarDoubleClick}
        className={`mac-window-titlebar cursor-grab active:cursor-grabbing ${
          isTranslucentCard && !isShaded ? "border-b border-plat-frame" : ""
        }`}
      >
        <div className="mac-window-controls">
          <button
            type="button"
            data-window-close={id}
            aria-label={labels.close}
            title={labels.close}
            onClick={() => onClose(id)}
            className="mac-window-box"
          >
            <svg className="h-[7px] w-[7px]" viewBox="0 0 7 7" fill="none" aria-hidden="true">
              <rect
                x="0.75"
                y="0.75"
                width="5.5"
                height="5.5"
                stroke="currentColor"
                strokeWidth="1"
              />
            </svg>
          </button>
        </div>

        <span className="mac-window-titlebar-stripes" aria-hidden="true" />
        <span className="mac-window-title">{title}</span>
        <span className="mac-window-titlebar-stripes" aria-hidden="true" />

        <div className="mac-window-controls">
          <button
            type="button"
            data-window-zoom={id}
            aria-label={isZoomed ? labels.restore : labels.zoom}
            title={isZoomed ? labels.restore : labels.zoom}
            aria-pressed={isZoomed}
            onClick={() => {
              onFocus(id);
              onToggleZoom(id);
            }}
            className="mac-window-box"
          >
            <svg className="h-[7px] w-[7px]" viewBox="0 0 7 7" fill="none" aria-hidden="true">
              <rect
                x="0.75"
                y="0.75"
                width="5.5"
                height="5.5"
                stroke="currentColor"
                strokeWidth="1"
              />
              <rect x="0.75" y="0.75" width="3" height="3" stroke="currentColor" strokeWidth="1" />
            </svg>
          </button>

          <button
            type="button"
            data-window-shade={id}
            aria-label={isShaded ? labels.unshade : labels.shade}
            title={isShaded ? labels.unshade : labels.shade}
            aria-expanded={!isShaded}
            onClick={() => {
              onFocus(id);
              onToggleShade(id);
            }}
            className="mac-window-box"
          >
            <svg className="h-[7px] w-[7px]" viewBox="0 0 7 7" fill="none" aria-hidden="true">
              <line x1="0.5" y1="2.5" x2="6.5" y2="2.5" stroke="currentColor" strokeWidth="1.2" />
              <line x1="0.5" y1="4.75" x2="6.5" y2="4.75" stroke="currentColor" strokeWidth="1.2" />
            </svg>
          </button>
        </div>
      </div>

      {!isShaded ? (
        <>
          <div
            data-window-body={id}
            className={
              isTranslucentCard
                ? "mac-window-body mac-window-body--transparent p-3 sm:p-4"
                : "mac-window-body"
            }
          >
            {children}
          </div>

          <button
            type="button"
            data-window-resize={id}
            aria-label={labels.resize}
            title={labels.resize}
            onPointerDown={handleResizePointerDown}
            onPointerMove={handleGesturePointerMove}
            onPointerUp={handleGesturePointerEnd}
            onPointerCancel={handleGesturePointerEnd}
            onLostPointerCapture={handleGesturePointerEnd}
            onKeyDown={handleResizeKeyDown}
            className="mac-window-resize-handle focus-visible:outline-2 focus-visible:outline-editorial"
          />
        </>
      ) : null}
    </section>
  );
}
