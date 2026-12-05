import type { CardIconKey } from "../../data/business-card";
import { findCardIconPreset } from "./CardIcons";

export interface QrCanvasTarget {
  width: number;
  height: number;
  getContext(contextId: "2d"): QrCanvas2DContext | null;
}

export interface QrCanvas2DContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  scale(x: number, y: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arcTo(x1: number, y1: number, x2: number, y2: number, radius: number): void;
  closePath(): void;
  fill(): void;
  fillText(text: string, x: number, y: number): void;
}

export interface DeterministicQrOptions {
  icon: CardIconKey;
  label: string;
  handle?: string;
  url?: string;
  size?: number;
  accentColor?: string;
  devicePixelRatio?: number;
}

/**
 * Cross-browser & happy-dom-compatible rounded rectangle path helper.
 * Draws using standard `moveTo`/`lineTo`/`arcTo` primitives without requiring `ctx.roundRect`.
 */
export function drawRoundedRect(
  ctx: Pick<QrCanvas2DContext, "beginPath" | "moveTo" | "lineTo" | "arcTo" | "closePath">,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

function isFinderModule(r: number, c: number, fr: number, fc: number): boolean {
  const dr = r - fr;
  const dc = c - fc;
  if (dr < 0 || dr > 6 || dc < 0 || dc > 6) {
    return false;
  }
  if (dr === 0 || dr === 6 || dc === 0 || dc === 6) {
    return true;
  }
  return dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
}

function inFinderZone(r: number, c: number, modules: number): boolean {
  return (r < 8 && c < 8) || (r < 8 && c >= modules - 8) || (r >= modules - 8 && c < 8);
}

function isAlignmentModule(r: number, c: number, modules: number): boolean | null {
  const ar = modules - 9;
  const ac = modules - 9;
  if (r < ar - 2 || r > ar + 2 || c < ac - 2 || c > ac + 2) {
    return null;
  }
  const dr = Math.abs(r - ar);
  const dc = Math.abs(c - ac);
  return dr === 2 || dc === 2 || (dr === 0 && dc === 0);
}

/**
 * Compute deterministic 25x25 FNV-1a + xorshift QR module grid with finder patterns,
 * alignment marker, timing strips, and center brand-badge cutout.
 */
export function computeQrMatrix(seed: string, modules = 25): boolean[][] {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const nextBit = (): boolean => {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    return (hash >>> 0) % 100 < 48;
  };

  const centerMin = Math.floor(modules / 2) - 2;
  const centerMax = centerMin + 4;
  const matrix: boolean[][] = [];

  for (let r = 0; r < modules; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < modules; c += 1) {
      if (r >= centerMin && r <= centerMax && c >= centerMin && c <= centerMax) {
        row.push(false);
        continue;
      }

      let dark = false;
      if (inFinderZone(r, c, modules)) {
        dark =
          isFinderModule(r, c, 0, 0) ||
          isFinderModule(r, c, 0, modules - 7) ||
          isFinderModule(r, c, modules - 7, 0);
      } else {
        const align = isAlignmentModule(r, c, modules);
        if (align !== null) {
          dark = align;
        } else if (r === 6 || c === 6) {
          dark = (r + c) % 2 === 0;
        } else {
          dark = nextBit();
        }
      }
      row.push(dark);
    }
    matrix.push(row);
  }

  return matrix;
}

/**
 * Render high-DPI deterministic QR code + centered rounded brand badge onto a `<canvas>`.
 */
export function drawDeterministicQr(
  canvas: QrCanvasTarget,
  options: DeterministicQrOptions,
): boolean {
  const rawDpr =
    options.devicePixelRatio ??
    (typeof window !== "undefined" && typeof window.devicePixelRatio === "number"
      ? window.devicePixelRatio
      : 1);
  const dpr = Math.min(Math.max(rawDpr || 1, 1), 2);
  const size = options.size ?? 196;

  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return false;
  }

  ctx.scale(dpr, dpr);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);

  const modules = 25;
  const quiet = 11;
  const cell = (size - quiet * 2) / modules;
  const seedPayload = options.handle || options.url || options.label || "demo";
  const seedStr = `${options.icon || "custom"}:${seedPayload}`;
  const matrix = computeQrMatrix(seedStr, modules);

  ctx.fillStyle = "#111827";
  for (let r = 0; r < modules; r += 1) {
    const row = matrix[r];
    if (!row) continue;
    for (let c = 0; c < modules; c += 1) {
      if (row[c]) {
        ctx.fillRect(
          Math.floor(quiet + c * cell),
          Math.floor(quiet + r * cell),
          Math.ceil(cell - 0.15),
          Math.ceil(cell - 0.15),
        );
      }
    }
  }

  const preset = findCardIconPreset(options.icon);
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = "#ffffff";
  drawRoundedRect(ctx, cx - 17, cy - 17, 34, 34, 9);
  ctx.fill();

  ctx.fillStyle = options.accentColor || preset.color || "#0d9488";
  drawRoundedRect(ctx, cx - 13, cy - 13, 26, 26, 7);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 12px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText((options.label || "QR").slice(0, 2), cx, cy + 0.5);

  return true;
}
