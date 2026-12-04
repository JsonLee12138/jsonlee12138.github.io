/**
 * Shared JSON v1 wire protocol, coordinate clamping, payload size bounds,
 * and input sanitization for the real-time CursorRoom presence channel.
 */

export const MAX_FRAME_BYTES = 512;
export const MAX_ATTACHMENT_BYTES = 256;
export const CURSOR_STYLE_COUNT = 8;
export const CURSOR_COLOR_COUNT = 10;

export const MAX_NAME_LENGTH = 20;
export const MAX_ROUTE_LENGTH = 36;
export const MAX_SECTION_LENGTH = 20;

export interface CursorColorSwatch {
  readonly id: number;
  readonly label: string;
  readonly dark: string;
  readonly light: string;
}

export const CURSOR_PALETTE: readonly CursorColorSwatch[] = [
  { id: 0, label: "Phosphor", dark: "#58F2B6", light: "#047857" },
  { id: 1, label: "Cyan", dark: "#38BDF8", light: "#0369A1" },
  { id: 2, label: "Amber", dark: "#FBBF24", light: "#B45309" },
  { id: 3, label: "Coral", dark: "#FB7185", light: "#BE123C" },
  { id: 4, label: "Violet", dark: "#A78BFA", light: "#6D28D9" },
  { id: 5, label: "Lime", dark: "#A3E635", light: "#4D7C0F" },
  { id: 6, label: "Magenta", dark: "#F472B6", light: "#BE185D" },
  { id: 7, label: "Cobalt", dark: "#60A5FA", light: "#1D4ED8" },
  { id: 8, label: "Tangerine", dark: "#FB923C", light: "#C2410C" },
  { id: 9, label: "Pearl", dark: "#F4F4F5", light: "#18181B" },
] as const;

export const CURSOR_STYLE_NAMES = [
  "arrow",
  "pixel",
  "prism",
  "reticle",
  "diamond",
  "chevron",
  "nib",
  "orbit",
] as const;

export type CursorStyleName = (typeof CURSOR_STYLE_NAMES)[number];

export interface CursorPrefInput {
  style?: number;
  color?: number;
  name?: string;
}

export interface PresencePeer {
  sid: string;
  style: number;
  color: number;
  name: string;
  auth: boolean;
  route: string;
  section: string;
  x: number;
  y: number;
}

export interface CursorAttachment extends PresencePeer {
  ipHash: string;
  lastActiveAt: number;
}

export interface PresenceAuthUser {
  userId: string;
  displayName: string;
}

export type ClientFrame =
  | { t: "ping" }
  | {
      t: "hello";
      route: string;
      section: string;
      os?: string;
      pref?: CursorPrefInput;
    }
  | { t: "move"; x: number; y: number }
  | { t: "route"; route: string; section: string }
  | { t: "pref"; style?: number; color?: number; name?: string };

export type ServerFrame =
  | {
      t: "welcome";
      self: PresencePeer;
      peers: PresencePeer[];
      onlineCount: number;
    }
  | { t: "join"; peer: PresencePeer }
  | { t: "update"; peer: PresencePeer }
  | { t: "leave"; sid: string }
  | { t: "move"; sid: string; x: number; y: number };

export type ParseClientFrameResult =
  | { ok: true; frame: ClientFrame }
  | { ok: false; reason: "message_too_big" | "invalid_json" | "invalid_frame" };

const textEncoder = new TextEncoder();

// Zero-width space/joiners, soft hyphens, line separators, bidirectional overrides
const UNSAFE_HIDDEN_RE = /(?:[\u00AD\u180E\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]|\u034F)/g;
const ANGLE_BRACKETS_RE = /[<>]/g;
const SCRIPT_BLOCK_RE = /<script\b[^>]*>[\s\S]*?(?:<\/script\s*>|$)/gi;
const STYLE_BLOCK_RE = /<style\b[^>]*>[\s\S]*?(?:<\/style\s*>|$)/gi;
const CLOSING_HTML_TAG_RE = /<\/[a-zA-Z][^>]*>/g;
const ATTR_HTML_TAG_RE = /<[a-zA-Z][^>]*[\s/=][^>]*>/g;
const KNOWN_HTML_TAG_RE =
  /<(?:script|style|iframe|object|embed|svg|img|link|meta|form|input|button|textarea|select|div|span|p|a|b|i|u|s|em|strong|small|code|pre|h[1-6]|body|html|head|title|br|hr|ul|ol|li|table|tr|td|th)\b[^>]*>/gi;

function stripUnsafeText(raw: string, stripHtmlTags = false): string {
  // Strip control & zero-width characters first so obfuscated tags like <sc\u200Bript> cannot evade tag removal.
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      continue;
    }
    out += raw[i];
  }
  const normalized = out.replace(UNSAFE_HIDDEN_RE, "");

  const withoutTags = stripHtmlTags
    ? normalized
        .replace(SCRIPT_BLOCK_RE, "")
        .replace(STYLE_BLOCK_RE, "")
        .replace(CLOSING_HTML_TAG_RE, "")
        .replace(ATTR_HTML_TAG_RE, "")
        .replace(KNOWN_HTML_TAG_RE, "")
    : normalized;

  return withoutTags.replace(ANGLE_BRACKETS_RE, "");
}

const ANON_ADJECTIVES = [
  "Quiet",
  "Night",
  "Lucid",
  "Amber",
  "Frost",
  "Prism",
  "Slate",
  "Nova",
] as const;

const ANON_NOUNS = ["Owl", "Fox", "Lynx", "Moth", "Wren", "Hare", "Crow", "Kite"] as const;

export const OS_FAMILIES = ["Mac", "Win", "Linux", "iOS", "Android", "Web"] as const;
export type OsFamily = (typeof OS_FAMILIES)[number];

export function getCursorSwatch(colorIndex: number): CursorColorSwatch {
  if (!Number.isFinite(colorIndex)) {
    return CURSOR_PALETTE[0];
  }
  const safeIndex =
    ((Math.trunc(colorIndex) % CURSOR_COLOR_COUNT) + CURSOR_COLOR_COUNT) % CURSOR_COLOR_COUNT;
  return CURSOR_PALETTE[safeIndex] ?? CURSOR_PALETTE[0];
}

export function getCursorAccentColor(colorIndex: number, theme: "dark" | "light"): string {
  const swatch = getCursorSwatch(colorIndex);
  return theme === "light" ? swatch.light : swatch.dark;
}

/**
 * Room-level unique `(style, color)` allocator:
 * prioritizes unoccupied cursor styles first; once all 8 styles are taken,
 * staggers colors so up to 80 peers receive unique `(style, color)` pairs.
 */
export function allocateUniqueStyleAndColor(existing: Iterable<{ style: number; color: number }>): {
  style: number;
  color: number;
} {
  const styleCounts = Array.from({ length: CURSOR_STYLE_COUNT }, () => 0);
  const colorCounts = Array.from({ length: CURSOR_COLOR_COUNT }, () => 0);
  const occupiedPairs = new Set<string>();

  for (const peer of existing) {
    const style = clampStyleIndex(peer.style);
    const color = clampColorIndex(peer.color);
    if (style !== undefined) {
      styleCounts[style] += 1;
    }
    if (color !== undefined) {
      colorCounts[color] += 1;
    }
    if (style !== undefined && color !== undefined) {
      occupiedPairs.add(`${style}:${color}`);
    }
  }

  let bestStyle = -1;
  for (let s = 0; s < CURSOR_STYLE_COUNT; s += 1) {
    let hasFreeColor = false;
    for (let c = 0; c < CURSOR_COLOR_COUNT; c += 1) {
      if (!occupiedPairs.has(`${s}:${c}`)) {
        hasFreeColor = true;
        break;
      }
    }
    if (hasFreeColor && (bestStyle === -1 || styleCounts[s] < styleCounts[bestStyle])) {
      bestStyle = s;
    }
  }

  if (bestStyle === -1) {
    bestStyle = 0;
    for (let s = 1; s < CURSOR_STYLE_COUNT; s += 1) {
      if (styleCounts[s] < styleCounts[bestStyle]) {
        bestStyle = s;
      }
    }
  }

  let bestColor = -1;
  let bestColorCount = Number.POSITIVE_INFINITY;
  for (let c = 0; c < CURSOR_COLOR_COUNT; c += 1) {
    if (!occupiedPairs.has(`${bestStyle}:${c}`) && colorCounts[c] < bestColorCount) {
      bestColor = c;
      bestColorCount = colorCounts[c];
    }
  }

  if (bestColor === -1) {
    bestColor = 0;
    for (let c = 1; c < CURSOR_COLOR_COUNT; c += 1) {
      if (colorCounts[c] < colorCounts[bestColor]) {
        bestColor = c;
      }
    }
  }

  return { style: bestStyle, color: bestColor };
}

export function detectOsHintFromUserAgent(userAgent?: string): OsFamily {
  const ua = userAgent ?? "";
  if (/iphone|ipad|ipod/i.test(ua)) {
    return "iOS";
  }
  if (/android/i.test(ua)) {
    return "Android";
  }
  if (/mac os x|macintosh/i.test(ua)) {
    return "Mac";
  }
  if (/windows/i.test(ua)) {
    return "Win";
  }
  if (/linux/i.test(ua)) {
    return "Linux";
  }
  return "Web";
}

export function utf8ByteLength(value: string): number {
  return textEncoder.encode(value).byteLength;
}

export function clampNormalizedCoord(value: unknown, fallback = 0.5): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.min(1, Math.max(0, value));
  return Math.round(clamped * 10000) / 10000;
}

export function clampStyleIndex(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return undefined;
  }
  if (value < 0 || value >= CURSOR_STYLE_COUNT) {
    return undefined;
  }
  return value;
}

export function clampColorIndex(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return undefined;
  }
  if (value < 0 || value >= CURSOR_COLOR_COUNT) {
    return undefined;
  }
  return value;
}

export function sanitizeName(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const cleaned = stripUnsafeText(raw, true).replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return null;
  }
  const sliced = [...cleaned].slice(0, MAX_NAME_LENGTH).join("").trim();
  return sliced || null;
}

export function sanitizeRoute(raw: unknown): string {
  if (typeof raw !== "string") {
    return "/";
  }
  const stripped = stripUnsafeText(raw).split(/[?#]/)[0].replace(/\s+/g, "").trim();

  if (!stripped) {
    return "/";
  }

  let normalized = stripped.startsWith("/") ? stripped : `/${stripped}`;
  normalized = normalized.replace(/\/{2,}/g, "/");
  if (normalized.length > 1 && normalized.endsWith("/")) {
    normalized = normalized.slice(0, -1);
  }
  if ([...normalized].length > MAX_ROUTE_LENGTH) {
    normalized = [...normalized].slice(0, MAX_ROUTE_LENGTH).join("");
  }
  return normalized || "/";
}

export function sanitizeSection(raw: unknown, routeFallback?: string): string {
  if (typeof raw === "string") {
    const cleaned = stripUnsafeText(raw).replace(/\s+/g, " ").trim();
    const truncated = [...cleaned].slice(0, MAX_SECTION_LENGTH).join("").trim();
    if (truncated) {
      return truncated;
    }
  }
  return inferSectionFromRoute(routeFallback ?? "/");
}

export function inferSectionFromRoute(route: string): string {
  const clean = route.replace(/^\/+/, "");
  const parts = clean.split("/").filter(Boolean);
  const first = parts[0] === "zh" || parts[0] === "en" ? parts[1] : parts[0];
  if (first === "products" || first === "weekly" || first === "essays") {
    return first;
  }
  return "home";
}

export function sanitizeOsHint(raw: unknown): string {
  if (typeof raw !== "string") {
    return "Web";
  }
  const trimmed = raw.trim();
  for (const family of OS_FAMILIES) {
    if (family.toLowerCase() === trimmed.toLowerCase()) {
      return family;
    }
  }
  return "Web";
}

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function generateAnonymousName(osHint: string, seed: string): string {
  const os = sanitizeOsHint(osHint);
  const h = hashSeed(`${os}:${seed}`);
  const adj = ANON_ADJECTIVES[h % ANON_ADJECTIVES.length];
  const noun = ANON_NOUNS[(h >>> 4) % ANON_NOUNS.length];
  const tag = String((h % 89) + 10);
  const spaced = `${os} · ${adj} ${noun} #${tag}`;
  if ([...spaced].length <= MAX_NAME_LENGTH) {
    return sanitizeName(spaced) ?? "Web · Quiet Owl #10";
  }
  const compact = `${os}·${adj} ${noun}#${tag}`;
  if ([...compact].length <= MAX_NAME_LENGTH) {
    return sanitizeName(compact) ?? "Web · Quiet Owl #10";
  }
  return sanitizeName(`${os}·${noun}#${tag}`) ?? "Web · Quiet Owl #10";
}

function dropLastCodePoint(value: string, minCodePoints: number): string {
  const codePoints = [...value];
  if (codePoints.length <= minCodePoints) {
    return value;
  }
  return codePoints
    .slice(0, codePoints.length - 1)
    .join("")
    .trim();
}

export function fitAttachmentWithinLimit(attachment: CursorAttachment): CursorAttachment {
  const fitted: CursorAttachment = {
    sid: attachment.sid.slice(0, 12),
    ipHash: attachment.ipHash.slice(0, 16),
    style: clampStyleIndex(attachment.style) ?? 0,
    color: clampColorIndex(attachment.color) ?? 0,
    name: sanitizeName(attachment.name) ?? "Web · Quiet Owl #10",
    auth: Boolean(attachment.auth),
    route: sanitizeRoute(attachment.route),
    section: sanitizeSection(attachment.section, attachment.route),
    lastActiveAt: Number.isFinite(attachment.lastActiveAt)
      ? Math.trunc(attachment.lastActiveAt)
      : 0,
    x: clampNormalizedCoord(attachment.x),
    y: clampNormalizedCoord(attachment.y),
  };

  while (utf8ByteLength(JSON.stringify(fitted)) >= MAX_ATTACHMENT_BYTES) {
    if ([...fitted.route].length > 1) {
      const shrunkRoute = dropLastCodePoint(fitted.route, 1);
      fitted.route = shrunkRoute.startsWith("/") ? shrunkRoute : "/";
      continue;
    }

    if (fitted.section !== "home" && [...fitted.section].length > 1) {
      fitted.section = dropLastCodePoint(fitted.section, 1) || "home";
      continue;
    }

    if ([...fitted.name].length > 1) {
      fitted.name = dropLastCodePoint(fitted.name, 1) || "G";
      continue;
    }

    if (fitted.section !== "h") {
      fitted.section = "h";
      continue;
    }

    break;
  }

  return fitted;
}

export function toPresencePeer(attachment: CursorAttachment): PresencePeer {
  return {
    sid: attachment.sid,
    style: attachment.style,
    color: attachment.color,
    name: attachment.name,
    auth: attachment.auth,
    route: attachment.route,
    section: attachment.section,
    x: attachment.x,
    y: attachment.y,
  };
}

function parsePrefInput(raw: unknown): CursorPrefInput | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const style = clampStyleIndex(obj.style);
  const color = clampColorIndex(obj.color);
  const name = sanitizeName(obj.name) ?? undefined;
  if (style === undefined && color === undefined && name === undefined) {
    return undefined;
  }
  return { style, color, name };
}

export function parseClientFrame(raw: unknown): ParseClientFrameResult {
  if (typeof raw !== "string") {
    return { ok: false, reason: "invalid_frame" };
  }
  if (utf8ByteLength(raw) > MAX_FRAME_BYTES) {
    return { ok: false, reason: "message_too_big" };
  }
  if (raw === "ping") {
    return { ok: true, frame: { t: "ping" } };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "invalid_json" };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, reason: "invalid_frame" };
  }

  const record = parsed as Record<string, unknown>;
  switch (record.t) {
    case "hello": {
      const route = sanitizeRoute(record.route);
      const section = sanitizeSection(record.section, route);
      const os = typeof record.os === "string" ? sanitizeOsHint(record.os) : undefined;
      const pref = parsePrefInput(record.pref);
      return { ok: true, frame: { t: "hello", route, section, os, pref } };
    }
    case "move": {
      if (
        typeof record.x !== "number" ||
        !Number.isFinite(record.x) ||
        typeof record.y !== "number" ||
        !Number.isFinite(record.y)
      ) {
        return { ok: false, reason: "invalid_frame" };
      }
      return {
        ok: true,
        frame: {
          t: "move",
          x: clampNormalizedCoord(record.x),
          y: clampNormalizedCoord(record.y),
        },
      };
    }
    case "route": {
      const route = sanitizeRoute(record.route);
      const section = sanitizeSection(record.section, route);
      return { ok: true, frame: { t: "route", route, section } };
    }
    case "pref": {
      const style = clampStyleIndex(record.style);
      const color = clampColorIndex(record.color);
      const name = sanitizeName(record.name) ?? undefined;
      if (style === undefined && color === undefined && name === undefined) {
        return { ok: false, reason: "invalid_frame" };
      }
      return { ok: true, frame: { t: "pref", style, color, name } };
    }
    default:
      return { ok: false, reason: "invalid_frame" };
  }
}
