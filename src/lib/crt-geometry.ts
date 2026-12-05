export const ARTWORK_WIDTH = 1376;
export const ARTWORK_HEIGHT = 768;

export const STUDIO_BG_HEX = "#171610";
export const CRT_GLASS_OFF_HEX = "#1F231B";

export const CHASSIS_VIEWPORT_FIT_X = 0.96;
export const CHASSIS_VIEWPORT_FIT_Y = 0.94;
export const FEATHER_EPSILON_PX = 0.5;
export const ZOOM_OVERSCAN = 1.06;
export const MAX_ZOOM_SCALE = 12;

export interface NormalizedRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface NormalizedPoint {
  readonly x: number;
  readonly y: number;
}

export interface PowerButtonMetrics extends NormalizedRect {
  readonly cx: number;
  readonly cy: number;
}

export interface PowerLedMetrics {
  readonly cx: number;
  readonly cy: number;
  readonly width: number;
  readonly height: number;
}

export interface ViewportRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly right: number;
  readonly bottom: number;
}

export interface ViewportPoint {
  readonly x: number;
  readonly y: number;
}

export type FeatherAxis = "none" | "vertical" | "horizontal";

export interface CrtZoomMetrics {
  readonly originXPercent: number;
  readonly originYPercent: number;
  readonly transformOrigin: string;
  readonly tx: number;
  readonly ty: number;
  readonly scale: number;
  readonly transform: string;
  readonly projectedScreenRect: ViewportRect;
}

export interface CrtStageGeometry {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly scale: number;
  readonly sCover: number;
  readonly sChassis: number;
  readonly stage: ViewportRect;
  readonly chassisSafeRect: ViewportRect;
  readonly screenRect: ViewportRect;
  readonly screenCenter: ViewportPoint;
  readonly powerButtonRect: ViewportRect;
  readonly powerButtonCenter: ViewportPoint;
  readonly powerLedRect: ViewportRect;
  readonly powerLedCenter: ViewportPoint;
  readonly feather: {
    readonly axis: FeatherAxis;
    readonly vertical: boolean;
    readonly horizontal: boolean;
  };
  readonly zoom: CrtZoomMetrics;
}

/**
 * Pixel-calibrated normalized coordinates against Asset 1
 * (`public/images/boot/crt-monitor-studio.webp`, 1376x768).
 */
export const CHASSIS_SAFE_RECT: NormalizedRect = Object.freeze({
  x: 0.25,
  y: 0.08,
  width: 0.5,
  height: 0.86,
});

export const SCREEN_RECT: NormalizedRect = Object.freeze({
  x: 0.3387,
  y: 0.2227,
  width: 0.322,
  height: 0.4388,
});

export const SCREEN_CENTER: NormalizedPoint = Object.freeze({
  x: 0.4996,
  y: 0.4421,
});

export const SCREEN_CORNER_RADIUS_PCT = Object.freeze({
  x: 2.8,
  y: 3.68,
});

export const POWER_BUTTON: PowerButtonMetrics = Object.freeze({
  x: 0.6395,
  y: 0.7148,
  width: 0.0203,
  height: 0.0313,
  cx: 0.6497,
  cy: 0.7305,
});

export const POWER_LED: PowerLedMetrics = Object.freeze({
  cx: 0.6722,
  cy: 0.7331,
  width: 0.0044,
  height: 0.0065,
});

export const CRT_ARTWORK_METRICS = Object.freeze({
  width: ARTWORK_WIDTH,
  height: ARTWORK_HEIGHT,
  studioBgHex: STUDIO_BG_HEX,
  crtGlassOffHex: CRT_GLASS_OFF_HEX,
  chassisSafeRect: CHASSIS_SAFE_RECT,
  screenRect: SCREEN_RECT,
  screenCenter: SCREEN_CENTER,
  screenCornerRadiusPct: SCREEN_CORNER_RADIUS_PCT,
  powerButton: POWER_BUTTON,
  powerLed: POWER_LED,
});

function roundMetric(value: number, decimals: number): number {
  const rounded = Number(value.toFixed(decimals));
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatNormalizedPercent(ratio: number): string {
  return `${roundMetric(ratio * 100, 3)}%`;
}

export function projectNormalizedRect(stage: ViewportRect, rect: NormalizedRect): ViewportRect {
  const x = stage.x + rect.x * stage.width;
  const y = stage.y + rect.y * stage.height;
  const width = rect.width * stage.width;
  const height = rect.height * stage.height;
  return {
    x,
    y,
    width,
    height,
    right: x + width,
    bottom: y + height,
  };
}

export function projectNormalizedPoint(stage: ViewportRect, point: NormalizedPoint): ViewportPoint {
  return {
    x: stage.x + point.x * stage.width,
    y: stage.y + point.y * stage.height,
  };
}

/**
 * Computes branchless cross-viewport stage geometry, mutually exclusive
 * single-axis studio edge feathering, and exact GPU push-in zoom matrix
 * for any viewport `(viewportWidth, viewportHeight)` with zero DOM dependency.
 */
export function computeCrtStageGeometry(
  viewportWidth: number,
  viewportHeight: number,
): CrtStageGeometry {
  const vw = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : ARTWORK_WIDTH;
  const vh =
    Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : ARTWORK_HEIGHT;

  const sCover = Math.max(vw / ARTWORK_WIDTH, vh / ARTWORK_HEIGHT);
  const sChassis = Math.min(
    (vw * CHASSIS_VIEWPORT_FIT_X) / (ARTWORK_WIDTH * CHASSIS_SAFE_RECT.width),
    (vh * CHASSIS_VIEWPORT_FIT_Y) / (ARTWORK_HEIGHT * CHASSIS_SAFE_RECT.height),
  );
  const scale = Math.min(sCover, sChassis);

  const stageW = ARTWORK_WIDTH * scale;
  const stageH = ARTWORK_HEIGHT * scale;
  const stageLeft = (vw - stageW) / 2;
  const stageTop = (vh - stageH) / 2;

  const stage: ViewportRect = {
    x: stageLeft,
    y: stageTop,
    width: stageW,
    height: stageH,
    right: stageLeft + stageW,
    bottom: stageTop + stageH,
  };

  const chassisSafeRect = projectNormalizedRect(stage, CHASSIS_SAFE_RECT);
  const screenRect = projectNormalizedRect(stage, SCREEN_RECT);
  const screenCenter = projectNormalizedPoint(stage, SCREEN_CENTER);
  const powerButtonRect = projectNormalizedRect(stage, POWER_BUTTON);
  const powerButtonCenter = projectNormalizedPoint(stage, {
    x: POWER_BUTTON.cx,
    y: POWER_BUTTON.cy,
  });
  const powerLedRect = projectNormalizedRect(stage, {
    x: POWER_LED.cx - POWER_LED.width / 2,
    y: POWER_LED.cy - POWER_LED.height / 2,
    width: POWER_LED.width,
    height: POWER_LED.height,
  });
  const powerLedCenter = projectNormalizedPoint(stage, {
    x: POWER_LED.cx,
    y: POWER_LED.cy,
  });

  // Strictly mutually exclusive single-axis studio blend feathering
  const verticalFeather = stageTop > FEATHER_EPSILON_PX;
  const horizontalFeather = !verticalFeather && stageLeft > FEATHER_EPSILON_PX;
  const featherAxis: FeatherAxis = verticalFeather
    ? "vertical"
    : horizontalFeather
      ? "horizontal"
      : "none";

  // GPU push-in transform anchored at CRT screen center.
  // CSS applies right-to-left: scale() around transform-origin first, then translate3d()
  // shifts the anchored screen center onto exact viewport center (vw / 2, vh / 2).
  const tx = vw / 2 - screenCenter.x;
  const ty = vh / 2 - screenCenter.y;
  const rawZoomScale = Math.max(vw / screenRect.width, vh / screenRect.height) * ZOOM_OVERSCAN;
  const zoomScale = Math.min(MAX_ZOOM_SCALE, Math.max(1, rawZoomScale));

  const originXPercent = roundMetric(SCREEN_CENTER.x * 100, 2);
  const originYPercent = roundMetric(SCREEN_CENTER.y * 100, 2);
  const transformOrigin = `${originXPercent}% ${originYPercent}%`;
  const formattedTx = roundMetric(tx, 2);
  const formattedTy = roundMetric(ty, 2);
  const formattedScale = roundMetric(zoomScale, 4);
  const transform = `translate3d(${formattedTx}px, ${formattedTy}px, 0) scale(${formattedScale})`;

  const zoomedCenterX = screenCenter.x + tx;
  const zoomedCenterY = screenCenter.y + ty;
  const zoomedLeft = zoomedCenterX - (screenCenter.x - screenRect.x) * zoomScale;
  const zoomedTop = zoomedCenterY - (screenCenter.y - screenRect.y) * zoomScale;
  const zoomedWidth = screenRect.width * zoomScale;
  const zoomedHeight = screenRect.height * zoomScale;

  const projectedScreenRect: ViewportRect = {
    x: zoomedLeft,
    y: zoomedTop,
    width: zoomedWidth,
    height: zoomedHeight,
    right: zoomedLeft + zoomedWidth,
    bottom: zoomedTop + zoomedHeight,
  };

  return {
    viewport: { width: vw, height: vh },
    scale,
    sCover,
    sChassis,
    stage,
    chassisSafeRect,
    screenRect,
    screenCenter,
    powerButtonRect,
    powerButtonCenter,
    powerLedRect,
    powerLedCenter,
    feather: {
      axis: featherAxis,
      vertical: verticalFeather,
      horizontal: horizontalFeather,
    },
    zoom: {
      originXPercent,
      originYPercent,
      transformOrigin,
      tx,
      ty,
      scale: zoomScale,
      transform,
      projectedScreenRect,
    },
  };
}
