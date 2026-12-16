import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_DESKTOP_PATTERN,
  DESKTOP_COMMAND_EVENT,
  DESKTOP_PATTERNS,
  DESKTOP_PATTERN_STORAGE_KEY,
  DESKTOP_STATE_EVENT,
  applyDesktopPattern,
  dispatchDesktopCommand,
  dispatchDesktopState,
  isDesktopPattern,
  readDesktopPattern,
  resolveDesktopPattern,
  subscribeDesktopCommand,
  subscribeDesktopState,
  type DesktopCommandDetail,
  type DesktopStateDetail,
} from "../src/lib/desktop-events";
import {
  DEFAULT_DESKTOP_VIEWPORT,
  DESKTOP_WINDOW_IDS,
  WINDOW_MIN_VISIBLE_X,
  WINDOW_MIN_VISIBLE_Y,
  WINDOW_Z_INDEX_BASE,
  WINDOW_Z_INDEX_MAX,
  clampWindowPosition,
  clampWindowSize,
  cleanUpWindows,
  closeWindow,
  constrainDesktopToViewport,
  createInitialDesktopState,
  focusWindow,
  getOpenWindowIds,
  getShadedWindowIds,
  isDesktopWindowId,
  moveWindow,
  openWindow,
  resetDesktop,
  resizeWindow,
  sanitizeViewport,
  toggleShade,
  toggleZoom,
  type DesktopViewport,
  type DesktopWindowId,
} from "../src/lib/desktop-wm";

const DESKTOP_VP: DesktopViewport = { width: 1280, height: 760 };

describe("desktop-wm bounded 6-window state machine", () => {
  it("initializes with exactly 6 fixed window IDs, 5 default open windows (card, finder, products, weekly, essays), and card focused on top", () => {
    expect(DESKTOP_WINDOW_IDS).toEqual(["card", "finder", "products", "weekly", "essays", "about"]);
    expect(WINDOW_Z_INDEX_BASE).toBe(20);
    expect(WINDOW_Z_INDEX_MAX).toBe(25);

    const state = createInitialDesktopState(DESKTOP_VP);
    expect(Object.keys(state.windows).sort()).toEqual([...DESKTOP_WINDOW_IDS].sort());
    expect(state.stackOrder).toHaveLength(6);
    expect(state.focusedId).toBe("card");

    expect(state.windows.card.isOpen).toBe(true);
    expect(state.windows.finder.isOpen).toBe(true);
    expect(state.windows.products.isOpen).toBe(true);
    expect(state.windows.weekly.isOpen).toBe(true);
    expect(state.windows.essays.isOpen).toBe(true);
    expect(state.windows.about.isOpen).toBe(false);

    expect(getOpenWindowIds(state)).toEqual(["products", "weekly", "essays", "finder", "card"]);
    expect(getShadedWindowIds(state)).toEqual([]);
    expect(state.windows.card.zIndex).toBe(25);
    expect(state.windows.finder.zIndex).toBe(24);
    expect(state.windows.essays.zIndex).toBe(23);
    expect(state.windows.weekly.zIndex).toBe(22);
    expect(state.windows.products.zIndex).toBe(21);
    expect(state.windows.card.zIndex).toBeGreaterThan(state.windows.finder.zIndex);

    // Card starts with generous breathing room and >= 360px minimum width
    expect(state.windows.card.minWidth).toBeGreaterThanOrEqual(360);
    expect(state.windows.card.rect.width).toBeGreaterThanOrEqual(360);
    expect(state.windows.card.rect.y).toBeGreaterThanOrEqual(0);
    expect(state.windows.finder.rect.y).toBeGreaterThanOrEqual(0);
    expect(state.windows.products.rect.y).toBeGreaterThanOrEqual(0);
    expect(state.windows.products.rect.y).toBeLessThan(state.windows.weekly.rect.y);
    expect(state.windows.weekly.rect.y).toBeLessThan(state.windows.essays.rect.y);
  });

  it("keeps every window zIndex strictly bounded in 20..25 across repeated focus/open operations", () => {
    let state = createInitialDesktopState(DESKTOP_VP);
    for (const id of DESKTOP_WINDOW_IDS) {
      state = openWindow(state, id, DESKTOP_VP);
    }

    for (let step = 0; step < 300; step += 1) {
      const target = DESKTOP_WINDOW_IDS[step % DESKTOP_WINDOW_IDS.length];
      state = focusWindow(state, target);

      expect(state.focusedId).toBe(target);
      expect(state.stackOrder).toHaveLength(6);
      expect(state.windows[target].zIndex).toBe(25);

      const zIndices = DESKTOP_WINDOW_IDS.map((id) => state.windows[id].zIndex).sort(
        (a, b) => a - b,
      );
      expect(zIndices).toEqual([20, 21, 22, 23, 24, 25]);
    }
  });

  it("opens, focuses, and closes windows while transferring focus to the next top open window or null", () => {
    let state = createInitialDesktopState(DESKTOP_VP);

    // Focusing or closing a closed window is a no-op
    expect(focusWindow(state, "about")).toBe(state);
    expect(closeWindow(state, "about")).toBe(state);

    // Open about -> becomes focused top
    state = openWindow(state, "about", DESKTOP_VP);
    expect(state.windows.about.isOpen).toBe(true);
    expect(state.focusedId).toBe("about");
    expect(state.windows.about.zIndex).toBe(25);

    // Close about -> focus returns to card
    state = closeWindow(state, "about");
    expect(state.windows.about.isOpen).toBe(false);
    expect(state.focusedId).toBe("card");

    // Close remaining windows in stack order -> focus transfers down to null
    state = closeWindow(state, "card");
    expect(state.focusedId).toBe("finder");

    state = closeWindow(state, "finder");
    expect(state.focusedId).toBe("essays");

    state = closeWindow(state, "essays");
    expect(state.focusedId).toBe("weekly");

    state = closeWindow(state, "weekly");
    expect(state.focusedId).toBe("products");

    state = closeWindow(state, "products");
    expect(state.focusedId).toBeNull();
    expect(getOpenWindowIds(state)).toEqual([]);

    // Invalid IDs are safely ignored
    expect(isDesktopWindowId("card")).toBe(true);
    expect(isDesktopWindowId("unknown")).toBe(false);
    expect(openWindow(state, "invalid" as DesktopWindowId)).toBe(state);
  });

  it("clamps window dragging so y >= 0, bottom titlebar stays reachable, and >= 80px remains visible horizontally", () => {
    let state = createInitialDesktopState(DESKTOP_VP);
    const cardWidth = state.windows.card.rect.width;

    // Attempt to drag above menu bar (y < 0) and far off left edge
    state = moveWindow(state, "card", -5000, -120, DESKTOP_VP);
    expect(state.windows.card.rect.y).toBe(0);
    expect(state.windows.card.rect.x).toBe(WINDOW_MIN_VISIBLE_X - cardWidth);
    expect(state.windows.card.rect.x + cardWidth).toBe(WINDOW_MIN_VISIBLE_X);

    // Attempt to drag far off right and bottom edges
    state = moveWindow(state, "card", 99999, 99999, DESKTOP_VP);
    expect(state.windows.card.rect.x).toBe(DESKTOP_VP.width - WINDOW_MIN_VISIBLE_X);
    expect(state.windows.card.rect.y).toBe(DESKTOP_VP.height - WINDOW_MIN_VISIBLE_Y);

    // Moving a closed window is a no-op
    expect(moveWindow(state, "about", 50, 50, DESKTOP_VP)).toBe(state);

    // Moving with NaN falls back safely without producing NaN coordinates
    const safePos = clampWindowPosition(
      { x: Number.NaN, y: Number.POSITIVE_INFINITY, width: 400, height: 300 },
      DESKTOP_VP,
    );
    expect(Number.isFinite(safePos.x)).toBe(true);
    expect(Number.isFinite(safePos.y)).toBe(true);
    expect(safePos.y).toBeGreaterThanOrEqual(0);
  });

  it("supports WindowShade toggle and Zoom/Restore round-trip cleanly", () => {
    let state = createInitialDesktopState(DESKTOP_VP);
    const originalCardRect = { ...state.windows.card.rect };

    // Toggle WindowShade on and off
    state = toggleShade(state, "card");
    expect(state.windows.card.isShaded).toBe(true);
    expect(getShadedWindowIds(state)).toEqual(["card"]);

    // Opening a shaded window unshades it
    state = openWindow(state, "card", DESKTOP_VP);
    expect(state.windows.card.isShaded).toBe(false);

    // Zoom saves restoreRect and expands within viewport
    state = toggleShade(state, "card");
    state = toggleZoom(state, "card", DESKTOP_VP);
    expect(state.windows.card.isZoomed).toBe(true);
    expect(state.windows.card.isShaded).toBe(false);
    expect(state.windows.card.restoreRect).toEqual(originalCardRect);
    expect(state.windows.card.rect.x).toBeGreaterThanOrEqual(0);
    expect(state.windows.card.rect.y).toBeGreaterThanOrEqual(0);
    expect(state.windows.card.rect.width).toBeLessThanOrEqual(DESKTOP_VP.width);
    expect(state.windows.card.rect.height).toBeLessThanOrEqual(DESKTOP_VP.height);
    expect(state.windows.card.rect.width).toBeGreaterThan(originalCardRect.width);

    // Second toggleZoom restores original rect and clears restoreRect
    state = toggleZoom(state, "card", DESKTOP_VP);
    expect(state.windows.card.isZoomed).toBe(false);
    expect(state.windows.card.restoreRect).toBeUndefined();
    expect(state.windows.card.rect).toEqual(originalCardRect);

    // Closing a zoomed window resets zoom state and preserves restore geometry
    state = toggleZoom(state, "card", DESKTOP_VP);
    state = closeWindow(state, "card");
    expect(state.windows.card.isOpen).toBe(false);
    expect(state.windows.card.isZoomed).toBe(false);
    expect(state.windows.card.rect).toEqual(originalCardRect);

    // Shade/zoom on closed windows are no-ops
    expect(toggleShade(state, "card")).toBe(state);
    expect(toggleZoom(state, "card", DESKTOP_VP)).toBe(state);
  });

  it("clamps window resize to per-window minimums (card >= 360px) and viewport maximums, clearing zoom", () => {
    let state = createInitialDesktopState(DESKTOP_VP);
    state = toggleZoom(state, "card", DESKTOP_VP);
    expect(state.windows.card.isZoomed).toBe(true);

    // Shrink below minimum -> clamps to minWidth (>= 360) and minHeight, cancels zoom
    state = resizeWindow(state, "card", 120, 80, DESKTOP_VP);
    expect(state.windows.card.isZoomed).toBe(false);
    expect(state.windows.card.restoreRect).toBeUndefined();
    expect(state.windows.card.rect.width).toBe(state.windows.card.minWidth);
    expect(state.windows.card.rect.width).toBeGreaterThanOrEqual(360);
    expect(state.windows.card.rect.height).toBe(state.windows.card.minHeight);

    // Expand beyond viewport -> clamps to viewport width & height
    state = resizeWindow(state, "card", 4000, 3000, DESKTOP_VP);
    expect(state.windows.card.rect.width).toBe(DESKTOP_VP.width);
    expect(state.windows.card.rect.height).toBe(DESKTOP_VP.height);

    // Closed window resize is a no-op
    expect(resizeWindow(state, "about", 500, 400, DESKTOP_VP)).toBe(state);

    // Direct clampWindowSize handles non-finite inputs
    const fallbackSize = clampWindowSize(
      { minWidth: 360, minHeight: 248 },
      Number.NaN,
      Number.NEGATIVE_INFINITY,
      DESKTOP_VP,
    );
    expect(fallbackSize).toEqual({ width: 360, height: 248 });
  });

  it("cascades open windows on cleanUpWindows, resets cleanly on resetDesktop, and adapts to viewport resize", () => {
    let state = createInitialDesktopState(DESKTOP_VP);
    state = openWindow(state, "products", DESKTOP_VP);
    state = openWindow(state, "essays", DESKTOP_VP);
    state = toggleShade(state, "finder");
    state = toggleZoom(state, "products", DESKTOP_VP);
    state = moveWindow(state, "card", 900, 500, DESKTOP_VP);

    const cleaned = cleanUpWindows(state, DESKTOP_VP);
    expect(cleaned.focusedId).toBe(state.focusedId);
    expect(getOpenWindowIds(cleaned)).toEqual(getOpenWindowIds(state));

    const openIds = getOpenWindowIds(cleaned);
    for (let i = 0; i < openIds.length; i += 1) {
      const win = cleaned.windows[openIds[i]];
      expect(win.isShaded).toBe(false);
      expect(win.isZoomed).toBe(false);
      expect(win.rect.x).toBeGreaterThanOrEqual(0);
      expect(win.rect.y).toBeGreaterThanOrEqual(0);
      if (i > 0) {
        const prev = cleaned.windows[openIds[i - 1]];
        expect(win.rect.x).toBeGreaterThanOrEqual(prev.rect.x);
        expect(win.rect.y).toBeGreaterThanOrEqual(prev.rect.y);
      }
    }

    // Constrain to smaller viewport preserves validity
    const constrained = constrainDesktopToViewport(cleaned, { width: 800, height: 520 });
    for (const id of getOpenWindowIds(constrained)) {
      expect(constrained.windows[id].rect.y).toBeGreaterThanOrEqual(0);
      expect(constrained.windows[id].rect.y).toBeLessThanOrEqual(520 - WINDOW_MIN_VISIBLE_Y);
    }

    // Invalid viewport falls back safely
    expect(sanitizeViewport({ width: 0, height: Number.NaN })).toEqual(DEFAULT_DESKTOP_VIEWPORT);

    // resetDesktop returns fresh default layout (5 default open windows, card focused)
    const reset = resetDesktop(DESKTOP_VP);
    expect(reset).toEqual(createInitialDesktopState(DESKTOP_VP));
  });
});

describe("desktop-events cross-island bus and wallpaper pattern helpers", () => {
  it("validates wallpaper patterns, reads/writes document dataset + localStorage safely without redundant writes", () => {
    expect(DESKTOP_PATTERNS).toEqual(["periwinkle", "platinum-linen", "teal-weave"]);
    expect(DEFAULT_DESKTOP_PATTERN).toBe("periwinkle");
    expect(DESKTOP_PATTERN_STORAGE_KEY).toBe("blog:desktop:pattern");

    expect(isDesktopPattern("periwinkle")).toBe(true);
    expect(isDesktopPattern("platinum-linen")).toBe(true);
    expect(isDesktopPattern("teal-weave")).toBe(true);
    expect(isDesktopPattern("marble")).toBe(false);

    expect(resolveDesktopPattern(null)).toBe("periwinkle");
    expect(resolveDesktopPattern("")).toBe("periwinkle");
    expect(resolveDesktopPattern("invalid")).toBe("periwinkle");
    expect(resolveDesktopPattern("teal-weave")).toBe("teal-weave");

    let writeCount = 0;
    let storedDatasetPattern: string | undefined;
    const dataset = {} as Record<string, string | undefined>;
    Object.defineProperty(dataset, "desktopPattern", {
      enumerable: true,
      get: () => storedDatasetPattern,
      set: (val: string | undefined) => {
        writeCount += 1;
        storedDatasetPattern = val;
      },
    });
    const mockDoc = { documentElement: { dataset } } as unknown as Document;

    const storageEntries = new Map<string, string>();
    const storage = {
      setItem: (k: string, v: string) => {
        storageEntries.set(k, v);
      },
    };

    expect(readDesktopPattern(mockDoc)).toBe("periwinkle");

    expect(applyDesktopPattern(mockDoc, "platinum-linen", storage)).toBe("platinum-linen");
    expect(readDesktopPattern(mockDoc)).toBe("platinum-linen");
    expect(writeCount).toBe(1);
    expect(storageEntries.get(DESKTOP_PATTERN_STORAGE_KEY)).toBe("platinum-linen");

    // Re-applying identical pattern avoids redundant DOM mutation
    expect(applyDesktopPattern(mockDoc, "platinum-linen", storage)).toBe("platinum-linen");
    expect(writeCount).toBe(1);

    // Storage failure is caught silently
    expect(
      applyDesktopPattern(mockDoc, "teal-weave", {
        setItem: () => {
          throw new Error("QuotaExceededError");
        },
      }),
    ).toBe("teal-weave");
    expect(readDesktopPattern(mockDoc)).toBe("teal-weave");
  });

  it("dispatches and subscribes to desktop command and state custom events cleanly", () => {
    expect(DESKTOP_COMMAND_EVENT).toBe("blog:desktop:command");
    expect(DESKTOP_STATE_EVENT).toBe("blog:desktop:state");

    const target = new EventTarget();
    const receivedCommands: DesktopCommandDetail[] = [];
    const receivedStates: DesktopStateDetail[] = [];

    const unsubCmd = subscribeDesktopCommand((detail) => receivedCommands.push(detail), target);
    const unsubState = subscribeDesktopState((detail) => receivedStates.push(detail), target);

    const commands: DesktopCommandDetail[] = [
      { type: "open-window", windowId: "products" },
      { type: "close-window", windowId: "finder" },
      { type: "focus-window", windowId: "card" },
      { type: "toggle-shade", windowId: "card" },
      { type: "toggle-zoom", windowId: "card" },
      { type: "clean-up" },
      { type: "reset-desktop" },
      { type: "set-finder-view", view: "list" },
      { type: "set-pattern", pattern: "teal-weave" },
      { type: "open-trash-egg" },
      { type: "show-about" },
    ];

    for (const cmd of commands) {
      expect(dispatchDesktopCommand(cmd, target)).toBe(true);
    }

    const stateSnapshot: DesktopStateDetail = {
      focusedId: "card",
      openWindowIds: ["finder", "card"],
      shadedWindowIds: [],
      finderView: "icons",
      pattern: "periwinkle",
    };
    expect(dispatchDesktopState(stateSnapshot, target)).toBe(true);

    expect(receivedCommands).toEqual(commands);
    expect(receivedStates).toEqual([stateSnapshot]);

    // Unsubscribing stops future deliveries
    unsubCmd();
    unsubState();
    const spy = vi.fn();
    dispatchDesktopCommand({ type: "clean-up" }, target);
    dispatchDesktopState(stateSnapshot, target);
    expect(receivedCommands).toHaveLength(commands.length);
    expect(receivedStates).toHaveLength(1);
    expect(spy).not.toHaveBeenCalled();
  });
});
