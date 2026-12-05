import type { DesktopWindowId } from "./desktop-wm";

export const DESKTOP_COMMAND_EVENT = "blog:desktop:command" as const;
export const DESKTOP_STATE_EVENT = "blog:desktop:state" as const;
export const DESKTOP_PATTERN_STORAGE_KEY = "blog:desktop:pattern" as const;

export const DESKTOP_PATTERNS = ["periwinkle", "platinum-linen", "teal-weave"] as const;
export type DesktopPattern = (typeof DESKTOP_PATTERNS)[number];
export const DEFAULT_DESKTOP_PATTERN: DesktopPattern = "periwinkle";

export type FinderViewMode = "icons" | "list";

export type DesktopCommandDetail =
  | { type: "open-window"; windowId: DesktopWindowId }
  | { type: "close-window"; windowId: DesktopWindowId }
  | { type: "focus-window"; windowId: DesktopWindowId }
  | { type: "toggle-shade"; windowId: DesktopWindowId }
  | { type: "toggle-zoom"; windowId: DesktopWindowId }
  | { type: "clean-up" }
  | { type: "reset-desktop" }
  | { type: "set-finder-view"; view: FinderViewMode }
  | { type: "set-pattern"; pattern: DesktopPattern }
  | { type: "open-trash-egg" }
  | { type: "show-about" };

export interface DesktopStateDetail {
  focusedId: DesktopWindowId | null;
  openWindowIds: DesktopWindowId[];
  shadedWindowIds: DesktopWindowId[];
  finderView: FinderViewMode;
  pattern: DesktopPattern;
}

const DESKTOP_PATTERN_SET: ReadonlySet<string> = new Set(DESKTOP_PATTERNS);

export function isDesktopPattern(value: unknown): value is DesktopPattern {
  return typeof value === "string" && DESKTOP_PATTERN_SET.has(value);
}

export function resolveDesktopPattern(raw: string | null | undefined): DesktopPattern {
  return isDesktopPattern(raw) ? raw : DEFAULT_DESKTOP_PATTERN;
}

export function readDesktopPattern(doc?: Document): DesktopPattern {
  const targetDoc = doc ?? (typeof document !== "undefined" ? document : undefined);
  return resolveDesktopPattern(targetDoc?.documentElement?.dataset?.desktopPattern);
}

export function applyDesktopPattern(
  doc: Document,
  pattern: DesktopPattern,
  storage?: Pick<Storage, "setItem"> | null,
): DesktopPattern {
  const resolved = resolveDesktopPattern(pattern);
  if (doc.documentElement.dataset.desktopPattern !== resolved) {
    doc.documentElement.dataset.desktopPattern = resolved;
  }

  const targetStorage =
    storage !== undefined ? storage : typeof window !== "undefined" ? window.localStorage : null;

  if (targetStorage) {
    try {
      targetStorage.setItem(DESKTOP_PATTERN_STORAGE_KEY, resolved);
    } catch {
      // Ignore storage quota or private-mode access errors
    }
  }

  return resolved;
}

export function dispatchDesktopCommand(
  detail: DesktopCommandDetail,
  target?: Pick<EventTarget, "dispatchEvent">,
): boolean {
  const eventTarget = target ?? (typeof window !== "undefined" ? window : undefined);
  if (!eventTarget) {
    return false;
  }
  return eventTarget.dispatchEvent(
    new CustomEvent<DesktopCommandDetail>(DESKTOP_COMMAND_EVENT, { detail }),
  );
}

export function dispatchDesktopState(
  detail: DesktopStateDetail,
  target?: Pick<EventTarget, "dispatchEvent">,
): boolean {
  const eventTarget = target ?? (typeof window !== "undefined" ? window : undefined);
  if (!eventTarget) {
    return false;
  }
  return eventTarget.dispatchEvent(
    new CustomEvent<DesktopStateDetail>(DESKTOP_STATE_EVENT, { detail }),
  );
}

export function subscribeDesktopCommand(
  handler: (detail: DesktopCommandDetail) => void,
  target?: Pick<EventTarget, "addEventListener" | "removeEventListener">,
): () => void {
  const eventTarget = target ?? (typeof window !== "undefined" ? window : undefined);
  if (!eventTarget) {
    return () => {};
  }
  const listener = (event: Event) => {
    const customEvent = event as CustomEvent<DesktopCommandDetail>;
    if (customEvent.detail) {
      handler(customEvent.detail);
    }
  };
  eventTarget.addEventListener(DESKTOP_COMMAND_EVENT, listener);
  return () => {
    eventTarget.removeEventListener(DESKTOP_COMMAND_EVENT, listener);
  };
}

export function subscribeDesktopState(
  handler: (detail: DesktopStateDetail) => void,
  target?: Pick<EventTarget, "addEventListener" | "removeEventListener">,
): () => void {
  const eventTarget = target ?? (typeof window !== "undefined" ? window : undefined);
  if (!eventTarget) {
    return () => {};
  }
  const listener = (event: Event) => {
    const customEvent = event as CustomEvent<DesktopStateDetail>;
    if (customEvent.detail) {
      handler(customEvent.detail);
    }
  };
  eventTarget.addEventListener(DESKTOP_STATE_EVENT, listener);
  return () => {
    eventTarget.removeEventListener(DESKTOP_STATE_EVENT, listener);
  };
}
