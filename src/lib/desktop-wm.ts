export const DESKTOP_WINDOW_IDS = [
  "card",
  "finder",
  "products",
  "weekly",
  "essays",
  "about",
] as const;

export type DesktopWindowId = (typeof DESKTOP_WINDOW_IDS)[number];

export const WINDOW_Z_INDEX_BASE = 20;
export const WINDOW_Z_INDEX_MAX = WINDOW_Z_INDEX_BASE + DESKTOP_WINDOW_IDS.length - 1;
export const WINDOW_MIN_VISIBLE_X = 80;
export const WINDOW_MIN_VISIBLE_Y = 48;

export interface DesktopViewport {
  width: number;
  height: number;
}

export interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DesktopWindowState {
  id: DesktopWindowId;
  isOpen: boolean;
  isShaded: boolean;
  isZoomed: boolean;
  rect: WindowRect;
  restoreRect?: WindowRect;
  minWidth: number;
  minHeight: number;
  zIndex: number;
}

export interface DesktopWmState {
  windows: Record<DesktopWindowId, DesktopWindowState>;
  stackOrder: DesktopWindowId[];
  focusedId: DesktopWindowId | null;
}

export const DEFAULT_DESKTOP_VIEWPORT: DesktopViewport = {
  width: 1280,
  height: 760,
};

interface WindowSpec {
  defaultWidth: number;
  defaultHeight: number;
  minWidth: number;
  minHeight: number;
}

const WINDOW_SPECS: Record<DesktopWindowId, WindowSpec> = {
  card: {
    defaultWidth: 460,
    defaultHeight: 296,
    minWidth: 360,
    minHeight: 224,
  },
  finder: {
    defaultWidth: 520,
    defaultHeight: 350,
    minWidth: 320,
    minHeight: 240,
  },
  products: {
    defaultWidth: 600,
    defaultHeight: 420,
    minWidth: 340,
    minHeight: 260,
  },
  weekly: {
    defaultWidth: 580,
    defaultHeight: 420,
    minWidth: 340,
    minHeight: 260,
  },
  essays: {
    defaultWidth: 580,
    defaultHeight: 420,
    minWidth: 340,
    minHeight: 260,
  },
  about: {
    defaultWidth: 420,
    defaultHeight: 290,
    minWidth: 300,
    minHeight: 220,
  },
};

const WINDOW_ID_SET: ReadonlySet<string> = new Set(DESKTOP_WINDOW_IDS);

export const DEFAULT_OPEN_WINDOW_IDS: ReadonlySet<DesktopWindowId> = new Set<DesktopWindowId>([
  "card",
  "finder",
  "products",
  "weekly",
  "essays",
]);

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function isDesktopWindowId(value: unknown): value is DesktopWindowId {
  return typeof value === "string" && WINDOW_ID_SET.has(value);
}

export function sanitizeViewport(viewport?: Partial<DesktopViewport>): DesktopViewport {
  const width =
    typeof viewport?.width === "number" && Number.isFinite(viewport.width) && viewport.width > 0
      ? Math.round(viewport.width)
      : DEFAULT_DESKTOP_VIEWPORT.width;
  const height =
    typeof viewport?.height === "number" && Number.isFinite(viewport.height) && viewport.height > 0
      ? Math.round(viewport.height)
      : DEFAULT_DESKTOP_VIEWPORT.height;
  return { width, height };
}

export function clampWindowPosition(
  rect: Pick<WindowRect, "x" | "y" | "width" | "height">,
  viewport?: Partial<DesktopViewport>,
): { x: number; y: number } {
  const vp = sanitizeViewport(viewport);
  const width =
    typeof rect.width === "number" && Number.isFinite(rect.width) && rect.width > 0
      ? Math.round(rect.width)
      : 320;
  const safeX = typeof rect.x === "number" && Number.isFinite(rect.x) ? rect.x : 0;
  const safeY = typeof rect.y === "number" && Number.isFinite(rect.y) ? rect.y : 0;

  const rawMinX = WINDOW_MIN_VISIBLE_X - width;
  const rawMaxX = vp.width - WINDOW_MIN_VISIBLE_X;
  const minX = Math.min(rawMinX, rawMaxX);
  const maxX = Math.max(rawMinX, rawMaxX);
  const maxY = Math.max(0, vp.height - WINDOW_MIN_VISIBLE_Y);

  return {
    x: Math.round(clamp(safeX, minX, maxX)),
    y: Math.round(clamp(safeY, 0, maxY)),
  };
}

export function clampWindowSize(
  bounds: Pick<DesktopWindowState, "minWidth" | "minHeight">,
  nextWidth: number,
  nextHeight: number,
  viewport?: Partial<DesktopViewport>,
): { width: number; height: number } {
  const vp = sanitizeViewport(viewport);
  const maxWidth = Math.max(bounds.minWidth, vp.width);
  const maxHeight = Math.max(bounds.minHeight, vp.height);
  const safeWidth = Number.isFinite(nextWidth) ? nextWidth : bounds.minWidth;
  const safeHeight = Number.isFinite(nextHeight) ? nextHeight : bounds.minHeight;

  return {
    width: Math.round(clamp(safeWidth, bounds.minWidth, maxWidth)),
    height: Math.round(clamp(safeHeight, bounds.minHeight, maxHeight)),
  };
}

function computeDefaultWindowRect(id: DesktopWindowId, viewport: DesktopViewport): WindowRect {
  const spec = WINDOW_SPECS[id];
  const { width, height } = clampWindowSize(
    spec,
    Math.min(spec.defaultWidth, Math.max(spec.minWidth, viewport.width - 32)),
    Math.min(spec.defaultHeight, Math.max(spec.minHeight, viewport.height - 32)),
    viewport,
  );

  const iconGutter = viewport.width >= 1024 ? 120 : 96;
  const availableWidth = Math.max(width + 32, viewport.width - iconGutter);
  const stageWidth = Math.min(availableWidth, 1320);
  const leftOrigin = Math.max(24, Math.round((availableWidth - stageWidth) / 2) + 28);
  const rightEdge = Math.min(viewport.width - iconGutter, leftOrigin + stageWidth - 28);
  const topOrigin = Math.max(20, Math.min(36, Math.round(viewport.height * 0.032)));
  const safeBottom = Math.max(height + 24, viewport.height - 52);

  const cardHeight = Math.min(
    WINDOW_SPECS.card.defaultHeight,
    Math.max(WINDOW_SPECS.card.minHeight, viewport.height - 32),
  );
  const essaysHeight = Math.min(
    WINDOW_SPECS.essays.defaultHeight,
    Math.max(WINDOW_SPECS.essays.minHeight, viewport.height - 32),
  );
  const cascadeStepX = viewport.width >= 1360 ? 52 : viewport.width >= 1160 ? 32 : 24;
  const cascadeStepY = clamp(
    Math.round(
      (Math.max(essaysHeight + 24, viewport.height - 52) - topOrigin - essaysHeight) / 2.15,
    ),
    48,
    144,
  );

  let rawX = 48;
  let rawY = 40;

  switch (id) {
    case "card": {
      rawX = Math.max(24, Math.min(leftOrigin, viewport.width - width - 24));
      rawY = topOrigin;
      break;
    }
    case "finder": {
      rawX = Math.max(24, Math.min(leftOrigin, viewport.width - width - 24));
      rawY = Math.max(36, Math.min(safeBottom - height, topOrigin + cardHeight + 24));
      break;
    }
    case "products": {
      rawX = Math.max(28, rightEdge - width - cascadeStepX * 2);
      rawY = topOrigin;
      break;
    }
    case "weekly": {
      rawX = Math.max(28, rightEdge - width - cascadeStepX);
      rawY = Math.max(36, Math.min(safeBottom - height, topOrigin + cascadeStepY));
      break;
    }
    case "essays": {
      rawX = Math.max(28, rightEdge - width);
      rawY = Math.max(44, Math.min(safeBottom - height, topOrigin + cascadeStepY * 2));
      break;
    }
    case "about": {
      rawX = Math.max(24, (viewport.width - width) / 2);
      rawY = Math.max(28, (viewport.height - height) * 0.3);
      break;
    }
  }

  const pos = clampWindowPosition({ x: rawX, y: rawY, width, height }, viewport);
  return { x: pos.x, y: pos.y, width, height };
}

function normalizeStackOrder(order: readonly DesktopWindowId[]): DesktopWindowId[] {
  const seen = new Set<DesktopWindowId>();
  const normalized: DesktopWindowId[] = [];
  for (const id of order) {
    if (isDesktopWindowId(id) && !seen.has(id)) {
      seen.add(id);
      normalized.push(id);
    }
  }
  for (const id of DESKTOP_WINDOW_IDS) {
    if (!seen.has(id)) {
      seen.add(id);
      normalized.push(id);
    }
  }
  return normalized;
}

function resolveTopOpenWindowId(
  windows: Record<DesktopWindowId, DesktopWindowState>,
  stackOrder: readonly DesktopWindowId[],
): DesktopWindowId | null {
  for (let i = stackOrder.length - 1; i >= 0; i -= 1) {
    const id = stackOrder[i];
    if (windows[id]?.isOpen) {
      return id;
    }
  }
  return null;
}

function applyNormalizedZIndices(
  windows: Record<DesktopWindowId, DesktopWindowState>,
  stackOrder: readonly DesktopWindowId[],
): DesktopWmState {
  const normalizedOrder = normalizeStackOrder(stackOrder);
  const nextWindows = {} as Record<DesktopWindowId, DesktopWindowState>;

  for (let index = 0; index < normalizedOrder.length; index += 1) {
    const id = normalizedOrder[index];
    const current = windows[id];
    const zIndex = WINDOW_Z_INDEX_BASE + index;
    nextWindows[id] = current.zIndex === zIndex ? current : { ...current, zIndex };
  }

  return {
    windows: nextWindows,
    stackOrder: normalizedOrder,
    focusedId: resolveTopOpenWindowId(nextWindows, normalizedOrder),
  };
}

function moveIdToStackTop(
  stackOrder: readonly DesktopWindowId[],
  id: DesktopWindowId,
): DesktopWindowId[] {
  const next = stackOrder.filter((item) => item !== id);
  next.push(id);
  return normalizeStackOrder(next);
}

export function createInitialDesktopState(viewport?: Partial<DesktopViewport>): DesktopWmState {
  const vp = sanitizeViewport(viewport);
  const initialOrder: DesktopWindowId[] = [
    "about",
    "products",
    "weekly",
    "essays",
    "finder",
    "card",
  ];
  const windows = {} as Record<DesktopWindowId, DesktopWindowState>;

  for (let index = 0; index < initialOrder.length; index += 1) {
    const id = initialOrder[index];
    const spec = WINDOW_SPECS[id];
    windows[id] = {
      id,
      isOpen: DEFAULT_OPEN_WINDOW_IDS.has(id),
      isShaded: false,
      isZoomed: false,
      rect: computeDefaultWindowRect(id, vp),
      minWidth: spec.minWidth,
      minHeight: spec.minHeight,
      zIndex: WINDOW_Z_INDEX_BASE + index,
    };
  }

  return {
    windows,
    stackOrder: initialOrder,
    focusedId: "card",
  };
}

export function focusWindow(state: DesktopWmState, id: DesktopWindowId): DesktopWmState {
  if (!isDesktopWindowId(id) || !state.windows[id]?.isOpen) {
    return state;
  }
  const nextOrder = moveIdToStackTop(state.stackOrder, id);
  return applyNormalizedZIndices(state.windows, nextOrder);
}

export function openWindow(
  state: DesktopWmState,
  id: DesktopWindowId,
  viewport?: Partial<DesktopViewport>,
): DesktopWmState {
  if (!isDesktopWindowId(id)) {
    return state;
  }
  const current = state.windows[id];
  let nextRect = current.rect;

  if (viewport) {
    const vp = sanitizeViewport(viewport);
    const size = clampWindowSize(current, current.rect.width, current.rect.height, vp);
    const pos = clampWindowPosition(
      { x: current.rect.x, y: current.rect.y, width: size.width, height: size.height },
      vp,
    );
    nextRect = { x: pos.x, y: pos.y, width: size.width, height: size.height };
  }

  const nextWindows: Record<DesktopWindowId, DesktopWindowState> = {
    ...state.windows,
    [id]: {
      ...current,
      isOpen: true,
      isShaded: false,
      rect: nextRect,
    },
  };

  const nextOrder = moveIdToStackTop(state.stackOrder, id);
  return applyNormalizedZIndices(nextWindows, nextOrder);
}

export function closeWindow(state: DesktopWmState, id: DesktopWindowId): DesktopWmState {
  if (!isDesktopWindowId(id) || !state.windows[id]?.isOpen) {
    return state;
  }
  const current = state.windows[id];
  const restoredRect = current.isZoomed && current.restoreRect ? current.restoreRect : current.rect;

  const nextWindows: Record<DesktopWindowId, DesktopWindowState> = {
    ...state.windows,
    [id]: {
      ...current,
      isOpen: false,
      isShaded: false,
      isZoomed: false,
      rect: { ...restoredRect },
      restoreRect: undefined,
    },
  };

  return applyNormalizedZIndices(nextWindows, state.stackOrder);
}

export function moveWindow(
  state: DesktopWmState,
  id: DesktopWindowId,
  nextX: number,
  nextY: number,
  viewport?: Partial<DesktopViewport>,
): DesktopWmState {
  if (!isDesktopWindowId(id) || !state.windows[id]?.isOpen) {
    return state;
  }
  const current = state.windows[id];
  const clamped = clampWindowPosition(
    {
      x: nextX,
      y: nextY,
      width: current.rect.width,
      height: current.rect.height,
    },
    viewport,
  );

  if (clamped.x === current.rect.x && clamped.y === current.rect.y) {
    return state;
  }

  return {
    ...state,
    windows: {
      ...state.windows,
      [id]: {
        ...current,
        isZoomed: false,
        restoreRect: undefined,
        rect: {
          ...current.rect,
          x: clamped.x,
          y: clamped.y,
        },
      },
    },
  };
}

export function resizeWindow(
  state: DesktopWmState,
  id: DesktopWindowId,
  nextWidth: number,
  nextHeight: number,
  viewport?: Partial<DesktopViewport>,
): DesktopWmState {
  if (!isDesktopWindowId(id) || !state.windows[id]?.isOpen) {
    return state;
  }
  const current = state.windows[id];
  const vp = sanitizeViewport(viewport);
  const clampedSize = clampWindowSize(current, nextWidth, nextHeight, vp);
  const clampedPos = clampWindowPosition(
    {
      x: current.rect.x,
      y: current.rect.y,
      width: clampedSize.width,
      height: clampedSize.height,
    },
    vp,
  );

  return {
    ...state,
    windows: {
      ...state.windows,
      [id]: {
        ...current,
        isZoomed: false,
        restoreRect: undefined,
        rect: {
          x: clampedPos.x,
          y: clampedPos.y,
          width: clampedSize.width,
          height: clampedSize.height,
        },
      },
    },
  };
}

export function toggleShade(state: DesktopWmState, id: DesktopWindowId): DesktopWmState {
  if (!isDesktopWindowId(id) || !state.windows[id]?.isOpen) {
    return state;
  }
  const current = state.windows[id];
  return {
    ...state,
    windows: {
      ...state.windows,
      [id]: {
        ...current,
        isShaded: !current.isShaded,
      },
    },
  };
}

export function toggleZoom(
  state: DesktopWmState,
  id: DesktopWindowId,
  viewport?: Partial<DesktopViewport>,
): DesktopWmState {
  if (!isDesktopWindowId(id) || !state.windows[id]?.isOpen) {
    return state;
  }
  const current = state.windows[id];
  const vp = sanitizeViewport(viewport);

  if (current.isZoomed) {
    const baseRect = current.restoreRect ?? computeDefaultWindowRect(id, vp);
    const size = clampWindowSize(current, baseRect.width, baseRect.height, vp);
    const pos = clampWindowPosition(
      { x: baseRect.x, y: baseRect.y, width: size.width, height: size.height },
      vp,
    );
    return {
      ...state,
      windows: {
        ...state.windows,
        [id]: {
          ...current,
          isZoomed: false,
          restoreRect: undefined,
          rect: { x: pos.x, y: pos.y, width: size.width, height: size.height },
        },
      },
    };
  }

  const marginX = vp.width >= current.minWidth + 24 ? 12 : 0;
  const marginY = vp.height >= current.minHeight + 24 ? 12 : 0;
  const size = clampWindowSize(current, vp.width - marginX * 2, vp.height - marginY * 2, vp);
  const pos = clampWindowPosition(
    { x: marginX, y: marginY, width: size.width, height: size.height },
    vp,
  );

  return {
    ...state,
    windows: {
      ...state.windows,
      [id]: {
        ...current,
        isZoomed: true,
        isShaded: false,
        restoreRect: { ...current.rect },
        rect: {
          x: pos.x,
          y: pos.y,
          width: size.width,
          height: size.height,
        },
      },
    },
  };
}

export function cleanUpWindows(
  state: DesktopWmState,
  viewport?: Partial<DesktopViewport>,
): DesktopWmState {
  const vp = sanitizeViewport(viewport);
  const openInOrder = state.stackOrder.filter((id) => state.windows[id]?.isOpen);
  const nextWindows: Record<DesktopWindowId, DesktopWindowState> = { ...state.windows };

  const baseX = vp.width >= 640 ? 36 : 12;
  const baseY = vp.height >= 480 ? 28 : 12;
  const stepX = vp.width >= 960 ? 36 : 22;
  const stepY = vp.height >= 600 ? 32 : 20;

  for (let idx = 0; idx < openInOrder.length; idx += 1) {
    const id = openInOrder[idx];
    const current = state.windows[id];
    const spec = WINDOW_SPECS[id];
    const size = clampWindowSize(
      spec,
      Math.min(spec.defaultWidth, Math.max(spec.minWidth, vp.width - 32)),
      Math.min(spec.defaultHeight, Math.max(spec.minHeight, vp.height - 32)),
      vp,
    );
    const maxSafeX = Math.max(0, vp.width - size.width - 16);
    const maxSafeY = Math.max(0, vp.height - size.height - 24);
    const desiredX = Math.min(baseX + idx * stepX, maxSafeX);
    const desiredY = Math.min(baseY + idx * stepY, maxSafeY);
    const pos = clampWindowPosition(
      { x: desiredX, y: desiredY, width: size.width, height: size.height },
      vp,
    );

    nextWindows[id] = {
      ...current,
      isShaded: false,
      isZoomed: false,
      restoreRect: undefined,
      rect: {
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
      },
    };
  }

  return applyNormalizedZIndices(nextWindows, state.stackOrder);
}

export function resetDesktop(viewport?: Partial<DesktopViewport>): DesktopWmState {
  return createInitialDesktopState(viewport);
}

export function constrainDesktopToViewport(
  state: DesktopWmState,
  viewport?: Partial<DesktopViewport>,
): DesktopWmState {
  const vp = sanitizeViewport(viewport);
  const nextWindows = {} as Record<DesktopWindowId, DesktopWindowState>;

  for (const id of DESKTOP_WINDOW_IDS) {
    const current = state.windows[id];
    if (!current.isOpen) {
      nextWindows[id] = current;
      continue;
    }

    if (current.isZoomed) {
      const marginX = vp.width >= current.minWidth + 24 ? 12 : 0;
      const marginY = vp.height >= current.minHeight + 24 ? 12 : 0;
      const size = clampWindowSize(current, vp.width - marginX * 2, vp.height - marginY * 2, vp);
      const pos = clampWindowPosition(
        { x: marginX, y: marginY, width: size.width, height: size.height },
        vp,
      );
      nextWindows[id] = {
        ...current,
        rect: { x: pos.x, y: pos.y, width: size.width, height: size.height },
      };
      continue;
    }

    const size = clampWindowSize(current, current.rect.width, current.rect.height, vp);
    const pos = clampWindowPosition(
      { x: current.rect.x, y: current.rect.y, width: size.width, height: size.height },
      vp,
    );
    nextWindows[id] = {
      ...current,
      rect: { x: pos.x, y: pos.y, width: size.width, height: size.height },
    };
  }

  return applyNormalizedZIndices(nextWindows, state.stackOrder);
}

export function getOpenWindowIds(state: DesktopWmState): DesktopWindowId[] {
  return state.stackOrder.filter((id) => state.windows[id]?.isOpen);
}

export function getShadedWindowIds(state: DesktopWmState): DesktopWindowId[] {
  return state.stackOrder.filter((id) => state.windows[id]?.isOpen && state.windows[id]?.isShaded);
}
