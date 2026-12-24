import {
  allocateUniqueStyleAndColor,
  clampNormalizedCoord,
  generateAnonymousName,
  inferSectionFromRoute,
  sanitizeRoute,
  sanitizeSection,
  type OsFamily,
  type PresencePeer,
} from "../../lib/presence/protocol";

export const DESKTOP_AMBIENT_MIN = 3;
export const DESKTOP_AMBIENT_MAX = 6;
export const MOBILE_AMBIENT_TARGET = 3;
export const AMBIENT_FADE_OUT_MS = 400;
export const AMBIENT_MIN_DWELL_MS = 2_800;
export const AMBIENT_MAX_DWELL_MS = 7_500;
export const AMBIENT_MIN_MOVE_MS = 1_800;
export const AMBIENT_MAX_MOVE_MS = 4_800;
export const AMBIENT_USER_AVOID_RADIUS = 0.28;
export const AMBIENT_USER_YIELD_RADIUS = 0.2;
export const AMBIENT_USER_DIM_RADIUS = 0.16;
export const AMBIENT_RETREAT_COOLDOWN_MS = 900;

const AMBIENT_OS_HINTS: readonly OsFamily[] = ["Mac", "Win", "Linux", "Web", "iOS"];
const MAX_STEP_TRANSITIONS = 8;

export interface AmbientBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface AmbientAnchor {
  section: string;
  bounds: AmbientBounds;
}

export interface CubicBezierPoint {
  x: number;
  y: number;
}

export interface CubicBezierSegment {
  p0: CubicBezierPoint;
  p1: CubicBezierPoint;
  p2: CubicBezierPoint;
  p3: CubicBezierPoint;
}

export type AmbientCursorPhase = "moving" | "dwelling";

export interface AmbientCursorState {
  sid: string;
  style: number;
  color: number;
  name: string;
  route: string;
  section: string;
  x: number;
  y: number;
  opacity: number;
  fadingOut: boolean;
  phase: AmbientCursorPhase;
  segment: CubicBezierSegment;
  phaseStartedAt: number;
  phaseDurationMs: number;
  fadeStartedAt: number | null;
}

export interface AmbientContextInput {
  route: string;
  isMobile: boolean;
  suppressed: boolean;
  realPeers: readonly Pick<PresencePeer, "style" | "color">[];
  self?: Pick<PresencePeer, "style" | "color"> | null;
  userPointer?: CubicBezierPoint | null;
}

export interface AmbientCursorEngineOptions {
  now?: () => number;
  random?: () => number;
  desktopTargetCount?: number;
  mobileTargetCount?: number;
  fadeOutMs?: number;
  minDwellMs?: number;
  maxDwellMs?: number;
  collectAnchors?: (route: string) => AmbientAnchor[];
}

export const SAFE_FALLBACK_BOUNDS: AmbientBounds = {
  xMin: 0.08,
  xMax: 0.9,
  yMin: 0.12,
  yMax: 0.85,
};

function clampRange(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function defaultNow(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

export function easeInOutCubic(t: number): number {
  const clamped = clampRange(t, 0, 1);
  return clamped < 0.5 ? 4 * clamped * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

export function evaluateCubicBezier(segment: CubicBezierSegment, t: number): CubicBezierPoint {
  const clamped = clampRange(t, 0, 1);
  const u = 1 - clamped;
  const uu = u * u;
  const tt = clamped * clamped;
  const uuu = uu * u;
  const ttt = tt * clamped;

  const x =
    uuu * segment.p0.x +
    3 * uu * clamped * segment.p1.x +
    3 * u * tt * segment.p2.x +
    ttt * segment.p3.x;
  const y =
    uuu * segment.p0.y +
    3 * uu * clamped * segment.p1.y +
    3 * u * tt * segment.p2.y +
    ttt * segment.p3.y;

  return {
    x: clampNormalizedCoord(x),
    y: clampNormalizedCoord(y),
  };
}

function minSegmentDistanceToPoint(segment: CubicBezierSegment, point: CubicBezierPoint): number {
  let minDist = Infinity;
  for (const t of [0.25, 0.5, 0.75]) {
    const pos = evaluateCubicBezier(segment, t);
    const d = Math.hypot(pos.x - point.x, pos.y - point.y);
    if (d < minDist) {
      minDist = d;
    }
  }
  return minDist;
}

export function buildNaturalBezierSegment(
  from: CubicBezierPoint,
  to: CubicBezierPoint,
  random: () => number,
  avoidPoint?: CubicBezierPoint | null,
): CubicBezierSegment {
  const p0 = {
    x: clampRange(from.x, 0.02, 0.98),
    y: clampRange(from.y, 0.02, 0.98),
  };
  const p3 = {
    x: clampRange(to.x, 0.02, 0.98),
    y: clampRange(to.y, 0.02, 0.98),
  };

  const dx = p3.x - p0.x;
  const dy = p3.y - p0.y;
  const dist = Math.hypot(dx, dy);
  const nx = dist > 1e-4 ? -dy / dist : 0;
  const ny = dist > 1e-4 ? dx / dist : 1;

  const scale = Math.max(dist, 0.12);
  const sign1 = random() < 0.5 ? -1 : 1;
  // Blend between gentle single-arc and subtle S-curve so motion never feels robotic.
  const sign2 = random() < 0.65 ? sign1 : -sign1;

  const offset1Mag = (0.14 + random() * 0.22) * scale;
  const offset2Mag = (0.1 + random() * 0.2) * scale;
  const along1 = 0.24 + random() * 0.14;
  const along2 = 0.62 + random() * 0.16;

  const makeSegment = (s1: number, s2: number): CubicBezierSegment => ({
    p0,
    p1: {
      x: clampRange(p0.x + dx * along1 + nx * (s1 * offset1Mag), 0.02, 0.98),
      y: clampRange(p0.y + dy * along1 + ny * (s1 * offset1Mag), 0.02, 0.98),
    },
    p2: {
      x: clampRange(p0.x + dx * along2 + nx * (s2 * offset2Mag), 0.02, 0.98),
      y: clampRange(p0.y + dy * along2 + ny * (s2 * offset2Mag), 0.02, 0.98),
    },
    p3,
  });

  const primary = makeSegment(sign1, sign2);
  if (!avoidPoint) {
    return primary;
  }

  const primaryClearance = minSegmentDistanceToPoint(primary, avoidPoint);
  if (primaryClearance >= AMBIENT_USER_AVOID_RADIUS) {
    return primary;
  }

  const opposite = makeSegment(-sign1, -sign2);
  const oppositeClearance = minSegmentDistanceToPoint(opposite, avoidPoint);
  return oppositeClearance > primaryClearance ? opposite : primary;
}

export function collectPageCursorAnchors(route: string): AmbientAnchor[] {
  const cleanRoute = sanitizeRoute(route);
  const fallbackSection = inferSectionFromRoute(cleanRoute);
  const fallback: AmbientAnchor[] = [{ section: fallbackSection, bounds: SAFE_FALLBACK_BOUNDS }];

  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    typeof document.querySelectorAll !== "function"
  ) {
    return fallback;
  }

  const vw = Math.max(window.innerWidth || 1280, 1);
  const vh = Math.max(window.innerHeight || 720, 1);
  const mainEl = document.getElementById("main-content");
  const mainRect = mainEl ? mainEl.getBoundingClientRect() : null;
  const mainLeft = mainRect && mainRect.width > 0 ? mainRect.left : 0;
  const mainWidth = mainRect && mainRect.width > 0 ? mainRect.width : vw;

  const elements = document.querySelectorAll<HTMLElement>("[data-cursor-section]");
  const anchors: AmbientAnchor[] = [];

  for (const el of elements) {
    const rect = el.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      continue;
    }
    // Skip sections completely outside the active reading viewport (header / offscreen).
    if (rect.bottom <= 48 || rect.top >= vh - 24) {
      continue;
    }

    const rawLeft = (rect.left - mainLeft) / mainWidth;
    const rawRight = (rect.right - mainLeft) / mainWidth;
    const rawTop = rect.top / vh;
    const rawBottom = rect.bottom / vh;

    let xMin = clampRange(rawLeft + 0.03, 0.04, 0.9);
    let xMax = clampRange(rawRight - 0.03, 0.1, 0.95);
    let yMin = clampRange(rawTop + 0.03, 0.09, 0.82);
    let yMax = clampRange(rawBottom - 0.03, 0.14, 0.87);

    if (xMax - xMin < 0.06) {
      const cx = clampRange((xMin + xMax) / 2, 0.08, 0.91);
      xMin = clampRange(cx - 0.04, 0.04, 0.88);
      xMax = clampRange(cx + 0.04, 0.12, 0.95);
    }
    if (yMax - yMin < 0.05) {
      const cy = clampRange((yMin + yMax) / 2, 0.12, 0.84);
      yMin = clampRange(cy - 0.035, 0.09, 0.81);
      yMax = clampRange(cy + 0.035, 0.15, 0.87);
    }

    const rawSection = el.dataset?.cursorSection;
    const section = sanitizeSection(rawSection, cleanRoute);
    anchors.push({
      section,
      bounds: { xMin, xMax, yMin, yMax },
    });
  }

  return anchors.length > 0 ? anchors : fallback;
}

export class AmbientCursorEngine {
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly desktopTargetCount: number;
  private readonly mobileTargetCount: number;
  private readonly fadeOutMs: number;
  private readonly minDwellMs: number;
  private readonly maxDwellMs: number;
  private readonly collectAnchors: (route: string) => AmbientAnchor[];

  private route = "/";
  private isMobile = false;
  private suppressed = false;
  private anchors: AmbientAnchor[];
  private cursors: AmbientCursorState[] = [];
  private pausedAt: number | null = null;
  private nextSeq = 0;
  private userPointer: CubicBezierPoint | null = null;
  private readonly lastRetreatAt = new Map<string, number>();

  constructor(options: AmbientCursorEngineOptions = {}) {
    this.now = options.now ?? defaultNow;
    this.random = options.random ?? Math.random;
    const span = DESKTOP_AMBIENT_MAX - DESKTOP_AMBIENT_MIN + 1;
    const randomDesktopTarget =
      DESKTOP_AMBIENT_MIN + Math.floor(clampRange(this.random(), 0, 0.999999999) * span);
    this.desktopTargetCount =
      options.desktopTargetCount !== undefined
        ? clampRange(
            Math.trunc(options.desktopTargetCount),
            DESKTOP_AMBIENT_MIN,
            DESKTOP_AMBIENT_MAX,
          )
        : randomDesktopTarget;
    this.mobileTargetCount =
      options.mobileTargetCount !== undefined
        ? Math.max(0, Math.trunc(options.mobileTargetCount))
        : MOBILE_AMBIENT_TARGET;
    this.fadeOutMs = options.fadeOutMs ?? AMBIENT_FADE_OUT_MS;
    this.minDwellMs = options.minDwellMs ?? AMBIENT_MIN_DWELL_MS;
    this.maxDwellMs = Math.max(this.minDwellMs, options.maxDwellMs ?? AMBIENT_MAX_DWELL_MS);
    this.collectAnchors = options.collectAnchors ?? collectPageCursorAnchors;
    this.anchors = this.collectAnchors(this.route);
  }

  get targetDesktopCount(): number {
    return this.desktopTargetCount;
  }

  get targetMobileCount(): number {
    return this.mobileTargetCount;
  }

  hasCursors(): boolean {
    return this.cursors.length > 0;
  }

  getCursorBySid(sid: string): AmbientCursorState | undefined {
    return this.cursors.find((cursor) => cursor.sid === sid);
  }

  getCursors(): AmbientCursorState[] {
    return this.cursors.map((cursor) => ({
      ...cursor,
      segment: {
        p0: { ...cursor.segment.p0 },
        p1: { ...cursor.segment.p1 },
        p2: { ...cursor.segment.p2 },
        p3: { ...cursor.segment.p3 },
      },
    }));
  }

  refreshAnchors(route = this.route): void {
    this.route = sanitizeRoute(route);
    this.anchors = this.collectAnchors(this.route);
  }

  setUserPointer(point: CubicBezierPoint | null): void {
    if (!point) {
      this.userPointer = null;
      return;
    }
    this.userPointer = {
      x: clampNormalizedCoord(point.x),
      y: clampNormalizedCoord(point.y),
    };
  }

  clear(): void {
    this.cursors = [];
    this.pausedAt = null;
    this.lastRetreatAt.clear();
  }

  pause(currentNow = this.now()): void {
    if (this.pausedAt === null) {
      this.pausedAt = currentNow;
    }
  }

  resume(currentNow = this.now()): void {
    if (this.pausedAt === null) {
      return;
    }
    const delta = Math.max(0, currentNow - this.pausedAt);
    this.pausedAt = null;
    if (delta === 0) {
      return;
    }
    for (const cursor of this.cursors) {
      cursor.phaseStartedAt += delta;
      if (cursor.fadeStartedAt !== null) {
        cursor.fadeStartedAt += delta;
      }
    }
  }

  syncContext(input: AmbientContextInput): AmbientCursorState[] {
    const currentNow = this.now();
    const nextRoute = sanitizeRoute(input.route);
    const routeChanged = nextRoute !== this.route;
    this.route = nextRoute;
    this.isMobile = input.isMobile;
    this.suppressed = input.suppressed;
    if (input.userPointer !== undefined) {
      this.setUserPointer(input.userPointer);
    }

    if (routeChanged || this.anchors.length === 0) {
      this.anchors = this.collectAnchors(this.route);
    }

    if (this.suppressed) {
      this.clear();
      return [];
    }

    const goalTotal = this.isMobile ? this.mobileTargetCount : this.desktopTargetCount;
    const neededActive = Math.max(0, goalTotal - input.realPeers.length);

    const active = this.cursors.filter((cursor) => !cursor.fadingOut);
    const fading = this.cursors.filter((cursor) => cursor.fadingOut);

    if (active.length > neededActive) {
      const excessCount = active.length - neededActive;
      // Fade out the tail cursors smoothly over 400ms.
      for (let i = active.length - excessCount; i < active.length; i += 1) {
        const cursor = active[i];
        cursor.fadingOut = true;
        cursor.fadeStartedAt = currentNow;
      }
    } else if (active.length < neededActive) {
      let deficit = neededActive - active.length;

      // Revive fading cursors first (highest remaining opacity first) to avoid popping.
      fading.sort((a, b) => b.opacity - a.opacity);
      for (const cursor of fading) {
        if (deficit <= 0) {
          break;
        }
        cursor.fadingOut = false;
        cursor.fadeStartedAt = null;
        cursor.opacity = 1;
        deficit -= 1;
      }

      const occupiedBase: Array<{ style: number; color: number }> = [
        ...input.realPeers,
        ...(input.self ? [input.self] : []),
        ...this.cursors,
      ];

      for (let i = 0; i < deficit; i += 1) {
        const pair = allocateUniqueStyleAndColor(occupiedBase);
        occupiedBase.push(pair);
        const created = this.spawnCursor(pair, currentNow);
        this.cursors.push(created);
      }
    }

    // Re-allocate any surviving active cursor whose (style, color) now collides with a real peer.
    const realOccupiedKeys = new Set<string>();
    for (const peer of input.realPeers) {
      realOccupiedKeys.add(`${peer.style}:${peer.color}`);
    }
    if (input.self) {
      realOccupiedKeys.add(`${input.self.style}:${input.self.color}`);
    }

    for (const cursor of this.cursors) {
      cursor.route = this.route;
      if (!cursor.fadingOut && realOccupiedKeys.has(`${cursor.style}:${cursor.color}`)) {
        const others = [
          ...input.realPeers,
          ...(input.self ? [input.self] : []),
          ...this.cursors.filter((other) => other !== cursor),
        ];
        const nextPair = allocateUniqueStyleAndColor(others);
        cursor.style = nextPair.style;
        cursor.color = nextPair.color;
      }
    }

    if (routeChanged) {
      const validSections = new Set(this.anchors.map((a) => a.section));
      for (const cursor of this.cursors) {
        if (!validSections.has(cursor.section)) {
          const anchor = this.pickAnchor();
          cursor.section = anchor.section;
        }
      }
    }

    return this.getCursors();
  }

  tick(currentNow = this.now()): AmbientCursorState[] {
    if (this.suppressed || this.pausedAt !== null || this.cursors.length === 0) {
      return this.getCursors();
    }

    const surviving: AmbientCursorState[] = [];
    for (const cursor of this.cursors) {
      let baseOpacity = 1;
      if (cursor.fadingOut && cursor.fadeStartedAt !== null) {
        const fadeElapsed = Math.max(0, currentNow - cursor.fadeStartedAt);
        if (fadeElapsed >= this.fadeOutMs) {
          this.lastRetreatAt.delete(cursor.sid);
          continue;
        }
        baseOpacity = clampRange(1 - fadeElapsed / this.fadeOutMs, 0, 1);
      }

      if (!cursor.fadingOut && this.userPointer) {
        this.maybeYieldFromUserPointer(cursor, currentNow);
      }

      this.advanceCursorMotion(cursor, currentNow);

      if (this.userPointer) {
        const distToUser = Math.hypot(cursor.x - this.userPointer.x, cursor.y - this.userPointer.y);
        if (distToUser < AMBIENT_USER_DIM_RADIUS) {
          const dimFactor = clampRange(
            0.25 + (distToUser / AMBIENT_USER_DIM_RADIUS) * 0.75,
            0.25,
            1,
          );
          cursor.opacity = Math.round(baseOpacity * dimFactor * 1000) / 1000;
        } else {
          cursor.opacity = baseOpacity;
        }
      } else {
        cursor.opacity = baseOpacity;
      }

      surviving.push(cursor);
    }

    this.cursors = surviving;
    return this.getCursors();
  }

  private maybeYieldFromUserPointer(cursor: AmbientCursorState, currentNow: number): void {
    const pointer = this.userPointer;
    if (!pointer) {
      return;
    }
    const distToUser = Math.hypot(cursor.x - pointer.x, cursor.y - pointer.y);
    const targetDistToUser = Math.hypot(
      cursor.segment.p3.x - pointer.x,
      cursor.segment.p3.y - pointer.y,
    );
    const shouldYield =
      (cursor.phase === "dwelling" && distToUser < AMBIENT_USER_YIELD_RADIUS) ||
      (cursor.phase === "moving" && targetDistToUser < AMBIENT_USER_YIELD_RADIUS);
    if (!shouldYield) {
      return;
    }

    const lastRetreat = this.lastRetreatAt.get(cursor.sid) ?? -Infinity;
    if (currentNow - lastRetreat < AMBIENT_RETREAT_COOLDOWN_MS) {
      return;
    }

    this.lastRetreatAt.set(cursor.sid, currentNow);
    const from = { x: cursor.x, y: cursor.y };
    const anchor = this.pickAnchor(cursor.section, true);
    const target = this.pickWaypointInAnchor(anchor, from, true);
    cursor.section = anchor.section;
    cursor.route = this.route;
    cursor.segment = buildNaturalBezierSegment(from, target, this.random, pointer);
    cursor.phase = "moving";
    cursor.phaseStartedAt = currentNow;
    cursor.phaseDurationMs = this.pickMoveDurationMs(from, target);
  }

  private advanceCursorMotion(cursor: AmbientCursorState, currentNow: number): void {
    let transitions = 0;
    while (transitions < MAX_STEP_TRANSITIONS) {
      const elapsed = Math.max(0, currentNow - cursor.phaseStartedAt);
      if (elapsed < cursor.phaseDurationMs) {
        if (cursor.phase === "moving") {
          const progress = easeInOutCubic(elapsed / Math.max(cursor.phaseDurationMs, 1));
          const pos = evaluateCubicBezier(cursor.segment, progress);
          cursor.x = pos.x;
          cursor.y = pos.y;
        }
        return;
      }

      transitions += 1;
      const boundaryAt = cursor.phaseStartedAt + cursor.phaseDurationMs;

      if (cursor.phase === "moving") {
        cursor.x = clampNormalizedCoord(cursor.segment.p3.x);
        cursor.y = clampNormalizedCoord(cursor.segment.p3.y);
        cursor.phase = "dwelling";
        cursor.phaseStartedAt = boundaryAt;
        cursor.phaseDurationMs = this.pickDwellDurationMs();
      } else {
        const from = { x: cursor.x, y: cursor.y };
        const anchor = this.pickAnchor(cursor.section);
        const stayLocal = anchor.section === cursor.section;
        const target = this.pickWaypointInAnchor(
          anchor,
          from,
          !stayLocal && Boolean(this.userPointer),
        );
        cursor.section = anchor.section;
        cursor.route = this.route;
        cursor.segment = buildNaturalBezierSegment(from, target, this.random, this.userPointer);
        cursor.phase = "moving";
        cursor.phaseStartedAt = boundaryAt;
        cursor.phaseDurationMs = this.pickMoveDurationMs(from, target);
      }
    }

    // Clamp residual timestamp if a huge background jump exceeded MAX_STEP_TRANSITIONS.
    cursor.phaseStartedAt = currentNow;
  }

  private spawnCursor(
    pair: { style: number; color: number },
    currentNow: number,
  ): AmbientCursorState {
    const seq = this.nextSeq;
    this.nextSeq += 1;
    const sid = `amb-${seq}`;
    const osHint = AMBIENT_OS_HINTS[seq % AMBIENT_OS_HINTS.length] ?? "Web";
    const name = generateAnonymousName(osHint, `ambient-${seq}-${Math.trunc(this.random() * 1e6)}`);

    const anchor = this.userPointer
      ? this.pickAnchor(undefined, true)
      : (this.anchors[seq % this.anchors.length] ?? this.pickAnchor());
    const start = this.pickPointAvoidingPointer(anchor.bounds, this.userPointer);
    const nextAnchor = this.pickAnchor(anchor.section);
    const target = this.pickWaypointInAnchor(nextAnchor, start);
    const segment = buildNaturalBezierSegment(start, target, this.random, this.userPointer);

    const startMoving = seq % 3 === 0;
    if (startMoving) {
      const durationMs = this.pickMoveDurationMs(start, target);
      const staggerMs = Math.round(this.random() * 0.35 * durationMs);
      const progress = easeInOutCubic(staggerMs / Math.max(durationMs, 1));
      const initialPos = evaluateCubicBezier(segment, progress);
      return {
        sid,
        style: pair.style,
        color: pair.color,
        name,
        route: this.route,
        section: nextAnchor.section,
        x: initialPos.x,
        y: initialPos.y,
        opacity: 1,
        fadingOut: false,
        phase: "moving",
        segment,
        phaseStartedAt: currentNow - staggerMs,
        phaseDurationMs: durationMs,
        fadeStartedAt: null,
      };
    }

    const dwellMs = this.pickDwellDurationMs();
    const staggerMs = Math.round(this.random() * 0.4 * dwellMs);
    return {
      sid,
      style: pair.style,
      color: pair.color,
      name,
      route: this.route,
      section: anchor.section,
      x: start.x,
      y: start.y,
      opacity: 1,
      fadingOut: false,
      phase: "dwelling",
      segment,
      phaseStartedAt: currentNow - staggerMs,
      phaseDurationMs: dwellMs,
      fadeStartedAt: null,
    };
  }

  private anchorDistanceToPointer(anchor: AmbientAnchor, pointer: CubicBezierPoint): number {
    const cx = (anchor.bounds.xMin + anchor.bounds.xMax) / 2;
    const cy = (anchor.bounds.yMin + anchor.bounds.yMax) / 2;
    return Math.hypot(cx - pointer.x, cy - pointer.y);
  }

  private pickAnchor(preferDifferentFromSection?: string, retreating = false): AmbientAnchor {
    if (this.anchors.length === 0) {
      return { section: inferSectionFromRoute(this.route), bounds: SAFE_FALLBACK_BOUNDS };
    }

    const pointer = this.userPointer;
    let pool = this.anchors;

    if (pointer) {
      const ranked = [...this.anchors].sort(
        (a, b) =>
          this.anchorDistanceToPointer(b, pointer) - this.anchorDistanceToPointer(a, pointer),
      );
      const safeAnchors = ranked.filter(
        (a) => this.anchorDistanceToPointer(a, pointer) >= AMBIENT_USER_AVOID_RADIUS,
      );
      if (safeAnchors.length > 0) {
        pool = safeAnchors;
      } else if (retreating) {
        pool = [ranked[0]!];
      }
    }

    const currentAnchor = preferDifferentFromSection
      ? this.anchors.find((a) => a.section === preferDifferentFromSection)
      : undefined;
    const currentNearPointer = Boolean(
      pointer &&
      currentAnchor &&
      this.anchorDistanceToPointer(currentAnchor, pointer) < AMBIENT_USER_AVOID_RADIUS,
    );

    if (pool.length > 1 && preferDifferentFromSection) {
      const switchChance = retreating || currentNearPointer ? 0.9 : 0.45;
      if (this.random() < switchChance) {
        const others = pool.filter((a) => a.section !== preferDifferentFromSection);
        if (others.length > 0) {
          return others[Math.floor(this.random() * others.length) % others.length]!;
        }
      } else if (!currentNearPointer && currentAnchor && pool.includes(currentAnchor)) {
        return currentAnchor;
      }
    }

    return pool[Math.floor(this.random() * pool.length) % pool.length]!;
  }

  private pickPointInBounds(bounds: AmbientBounds): CubicBezierPoint {
    const x = bounds.xMin + this.random() * Math.max(0.01, bounds.xMax - bounds.xMin);
    const y = bounds.yMin + this.random() * Math.max(0.01, bounds.yMax - bounds.yMin);
    return {
      x: clampNormalizedCoord(x),
      y: clampNormalizedCoord(y),
    };
  }

  private pickPointAvoidingPointer(
    bounds: AmbientBounds,
    pointer: CubicBezierPoint | null,
  ): CubicBezierPoint {
    const first = this.pickPointInBounds(bounds);
    if (!pointer) {
      return first;
    }
    let best = first;
    let bestClearance = Math.hypot(first.x - pointer.x, first.y - pointer.y);
    for (let attempt = 0; attempt < 7; attempt += 1) {
      if (bestClearance >= AMBIENT_USER_AVOID_RADIUS) {
        break;
      }
      const candidate = this.pickPointInBounds(bounds);
      const clearance = Math.hypot(candidate.x - pointer.x, candidate.y - pointer.y);
      if (clearance > bestClearance) {
        best = candidate;
        bestClearance = clearance;
      }
    }
    return best;
  }

  private pickWaypointInAnchor(
    anchor: AmbientAnchor,
    from: CubicBezierPoint,
    retreating = false,
  ): CubicBezierPoint {
    const pointer = this.userPointer;
    const candidates: CubicBezierPoint[] = [];

    for (let attempt = 0; attempt < 8; attempt += 1) {
      candidates.push(this.pickPointInBounds(anchor.bounds));
    }
    if (retreating && pointer) {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        candidates.push(this.pickPointInBounds(SAFE_FALLBACK_BOUNDS));
      }
    }

    const scoreCandidate = (pt: CubicBezierPoint): number => {
      const stepDist = Math.hypot(pt.x - from.x, pt.y - from.y);
      const pointerDist = pointer ? Math.hypot(pt.x - pointer.x, pt.y - pointer.y) : 1;
      const pointerPenalty =
        pointer && pointerDist < AMBIENT_USER_AVOID_RADIUS ? -10 + pointerDist : 0;
      const tinyPenalty = stepDist < 0.06 ? -2 + stepDist : 0;
      // Gently favor local 0.06..0.24 browsing steps when not retreating from pointer
      const localBonus = !retreating && stepDist >= 0.06 && stepDist <= 0.24 ? 0.5 : 0;
      return pointerPenalty + tinyPenalty + localBonus + Math.min(pointerDist, 0.5);
    };

    let best = candidates[0]!;
    let bestScore = scoreCandidate(best);
    for (let i = 1; i < candidates.length; i += 1) {
      const candidate = candidates[i]!;
      const score = scoreCandidate(candidate);
      if (score > bestScore) {
        best = candidate;
        bestScore = score;
      }
    }
    return best;
  }

  private pickDwellDurationMs(): number {
    return Math.round(this.minDwellMs + this.random() * (this.maxDwellMs - this.minDwellMs));
  }

  private pickMoveDurationMs(from: CubicBezierPoint, to: CubicBezierPoint): number {
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const raw = 1_600 + dist * 3_400 + this.random() * 900;
    return Math.round(clampRange(raw, AMBIENT_MIN_MOVE_MS, AMBIENT_MAX_MOVE_MS));
  }
}
