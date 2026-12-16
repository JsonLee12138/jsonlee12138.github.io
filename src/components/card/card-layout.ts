import {
  DEFAULT_CARD_APPEARANCE,
  type BusinessCardAppearance,
  type CardBgPosition,
  type CardIconMode,
  type CardLayoutAlign,
  type CardScale,
  type CardSurfaceTone,
  type ResolvedSurfaceTone,
} from "../../data/business-card";

/** Matte frosted glass alpha floors and defaults across light/dark desktop wallpapers */
export const CARD_DARK_MIN_OPACITY = 48;
export const CARD_DARK_DEFAULT_OPACITY = 56;
export const CARD_DARK_MIN_ALPHA = 0.48;
export const CARD_DARK_DEFAULT_ALPHA = 0.56;

export const CARD_LIGHT_MIN_OPACITY = 48;
export const CARD_LIGHT_DEFAULT_OPACITY = 56;
export const CARD_LIGHT_MIN_ALPHA = 0.48;
export const CARD_LIGHT_DEFAULT_ALPHA = 0.56;

/** Minimum contrast guard floors when custom background photo is enabled */
export const CARD_CUSTOM_BG_MIN_DIM = 44;
export const CARD_CUSTOM_BG_MIN_INNER_GLASS = 58;

export const CARD_SCALE_CLASSES: Record<CardScale, string> = {
  real: "max-w-[360px]",
  standard: "max-w-[450px]",
  large: "max-w-[510px]",
};

export type CardChipSizeVariant = "lg" | "md-lg" | "sm-md" | "sm" | "xs";

export interface CardChipSizeClasses {
  boxClass: string;
  iconClass: string;
}

export const CARD_CHIP_SIZE_CLASSES: Record<CardChipSizeVariant, CardChipSizeClasses> = {
  lg: { boxClass: "w-10 h-10 rounded-[13px]", iconClass: "w-[19px] h-[19px]" },
  "md-lg": { boxClass: "w-[38px] h-[38px] rounded-xl", iconClass: "w-[18px] h-[18px]" },
  "sm-md": { boxClass: "w-[35px] h-[35px] rounded-[11px]", iconClass: "w-[17px] h-[17px]" },
  sm: { boxClass: "w-[34px] h-[34px] rounded-[11px]", iconClass: "w-4 h-4" },
  xs: { boxClass: "w-8 h-8 rounded-[10px]", iconClass: "w-[15px] h-[15px]" },
};

export type CardDensityTier = "empty" | "sparse" | "standard" | "rich";
export type CardRichSubtier =
  | "none"
  | "two-rows-airy"
  | "two-rows-compressed"
  | "three-rows-compressed"
  | "overflow-scroll";

export interface CardDensityLayout {
  tier: CardDensityTier;
  subtier: CardRichSubtier;
  layoutMode: "centered" | "horizontal";
  widthClass: string;
  isReal: boolean;
  avatarSizeClass: string;
  titleClass: string;
  contactPlacement: "centered" | "corner" | "inline";
  contactButtonSizeClass: string;
  contactIconSizeClass: string;
  dividerClass: string;
  chipVariant: CardChipSizeVariant;
  itemsWrapClass: string;
  scrollable: boolean;
}

export interface ClampedCardAppearance {
  cardScale: CardScale;
  surfaceTone: CardSurfaceTone;
  resolvedTone: ResolvedSurfaceTone;
  hasCustomBg: boolean;
  isLightSurface: boolean;
  useLightText: boolean;
  /** Clamped percentage (48-100 dark, 48-100 light) */
  cardOpacity: number;
  /** Clamped alpha 0-1 (>=0.48 dark, >=0.48 light) */
  cardAlpha: number;
  cardBlur: number;
  cardRadius: number;
  borderStrength: number;
  borderAlpha: number;
  specularAlpha: number;
  enableTilt: boolean;
  iconMode: CardIconMode;
  layoutBAlign: CardLayoutAlign;
  cardCustomBg: string;
  cardBgPos: CardBgPosition;
  cardBgOpacity: number;
  /** Clamped >=44% */
  cardBgDim: number;
  /** Clamped >=58% */
  innerGlassOpacity: number;
  cardBaseBg: string;
  guardClass: "" | "guard-dark-text" | "guard-light-text";
}

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

/**
 * Resolve `"auto" | "dark" | "light"` glass surface tone against document theme.
 * Defaults to smoked dark glass when document theme is unspecified.
 */
export function resolveSurfaceTone(
  surfaceTone: CardSurfaceTone | undefined,
  documentTheme?: "light" | "dark",
): ResolvedSurfaceTone {
  if (surfaceTone === "dark" || surfaceTone === "light") {
    return surfaceTone;
  }
  return documentTheme === "light" ? "light" : "dark";
}

/**
 * Strip ASCII control characters and trim whitespace prior to URL protocol inspection.
 */
function stripControlAndTrim(raw: string): string {
  let cleaned = "";
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      cleaned += raw[i];
    }
  }
  return cleaned.trim();
}

/**
 * Strict URL protocol allowlist for clickable business-card links.
 * Permits only `http:`, `https:`, `mailto:`, and `tel:`; rejects dangerous schemes
 * (`javascript:`, `data:`, `vbscript:`, `file:`, `blob:`, protocol-relative, etc.).
 */
export function safeCardUrl(url: string | undefined): string {
  const cleaned = stripControlAndTrim(String(url ?? ""));
  if (!cleaned || cleaned.startsWith("//")) {
    return "#";
  }

  const lower = cleaned.toLowerCase();
  if (lower.startsWith("http://") || lower.startsWith("https://")) {
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return cleaned;
      }
      return "#";
    } catch {
      return "#";
    }
  }

  if (lower.startsWith("mailto:")) {
    const target = cleaned.slice(7).trim();
    return target.length > 0 && !/\s/.test(target) ? cleaned : "#";
  }

  if (lower.startsWith("tel:")) {
    const target = cleaned.slice(4).trim();
    return target.length > 0 && /^[\d+\-().\s]+$/.test(target) ? cleaned : "#";
  }

  return "#";
}

/**
 * Strict image source validator for uploaded/static card backgrounds, avatars, and QR images.
 * Permits `https:`, `http:`, root-relative `/...` (excluding `//`), and raster `data:image/*;base64,`.
 * Explicitly blocks `data:image/svg+xml`, `javascript:`, and arbitrary data payloads.
 */
export function safeCardImageSrc(src: string | undefined): string {
  const cleaned = stripControlAndTrim(String(src ?? ""));
  if (!cleaned || cleaned.startsWith("//")) {
    return "";
  }

  if (cleaned.startsWith("/")) {
    return cleaned;
  }

  if (/^data:image\/(?:png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i.test(cleaned)) {
    return cleaned;
  }

  const lower = cleaned.toLowerCase();
  if (lower.startsWith("http://") || lower.startsWith("https://")) {
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return cleaned;
      }
      return "";
    } catch {
      return "";
    }
  }

  return "";
}

export function sanitizePhone(phone: string | undefined): string {
  return String(phone ?? "").replace(/[^\d+]/g, "");
}

export function sanitizeEmail(email: string | undefined): string {
  const cleaned = stripControlAndTrim(String(email ?? ""));
  if (!cleaned || /\s/.test(cleaned) || !cleaned.includes("@")) {
    return "";
  }
  return cleaned;
}

/**
 * Privacy-safe chip tooltip / accessible name: NEVER contains phone, email, URL, or handle.
 */
export function formatPrivacySafeChipLabel(label: string, actionWord: string): string {
  return `${label} · ${actionWord}`;
}

/**
 * Clamp business card glass material parameters to enforce WCAG AA >= 4.5:1 contrast
 * across bright white (`#FFFFFF`) and dark Graphite desktop windows.
 */
export function clampCardAppearance(
  input?: Partial<BusinessCardAppearance>,
  documentTheme?: "light" | "dark",
): ClampedCardAppearance {
  const merged: BusinessCardAppearance = {
    ...DEFAULT_CARD_APPEARANCE,
    ...input,
  };

  const cardScale: CardScale =
    merged.cardScale === "real" || merged.cardScale === "large" ? merged.cardScale : "standard";
  const surfaceTone: CardSurfaceTone =
    merged.surfaceTone === "dark" || merged.surfaceTone === "light" ? merged.surfaceTone : "auto";
  const resolvedTone = resolveSurfaceTone(surfaceTone, documentTheme);

  const safeBg = safeCardImageSrc(merged.cardCustomBg);
  const hasCustomBg = safeBg.length > 0;
  const isLightSurface = !hasCustomBg && resolvedTone === "light";
  const useLightText = hasCustomBg || !isLightSurface;

  const minOpacity = isLightSurface ? CARD_LIGHT_MIN_OPACITY : CARD_DARK_MIN_OPACITY;
  const defaultOpacity = isLightSurface ? CARD_LIGHT_DEFAULT_OPACITY : CARD_DARK_DEFAULT_OPACITY;
  const rawOpacity =
    typeof merged.cardOpacity === "number" && Number.isFinite(merged.cardOpacity)
      ? merged.cardOpacity
      : defaultOpacity;
  const cardOpacity = clampNumber(rawOpacity, minOpacity, 100, defaultOpacity);
  const cardAlpha = Number((cardOpacity / 100).toFixed(2));

  const cardBlur = clampNumber(merged.cardBlur, 0, 32, DEFAULT_CARD_APPEARANCE.cardBlur);
  const cardRadius = clampNumber(merged.cardRadius, 8, 28, DEFAULT_CARD_APPEARANCE.cardRadius);
  const borderStrength = clampNumber(
    merged.borderStrength,
    0,
    100,
    DEFAULT_CARD_APPEARANCE.borderStrength,
  );
  const borderAlpha = Number(((borderStrength / 100) * (isLightSurface ? 0.68 : 0.34)).toFixed(2));
  const specularAlpha = Number(
    ((borderStrength / 100) * (isLightSurface ? 0.75 : 0.24)).toFixed(2),
  );

  const cardBgOpacity = clampNumber(
    merged.cardBgOpacity,
    15,
    100,
    DEFAULT_CARD_APPEARANCE.cardBgOpacity,
  );
  const cardBgDim = clampNumber(
    merged.cardBgDim,
    CARD_CUSTOM_BG_MIN_DIM,
    85,
    Math.max(CARD_CUSTOM_BG_MIN_DIM, DEFAULT_CARD_APPEARANCE.cardBgDim),
  );
  const innerGlassOpacity = clampNumber(
    merged.innerGlassOpacity,
    CARD_CUSTOM_BG_MIN_INNER_GLASS,
    90,
    Math.max(CARD_CUSTOM_BG_MIN_INNER_GLASS, DEFAULT_CARD_APPEARANCE.innerGlassOpacity),
  );

  const cardBaseBg = hasCustomBg
    ? `rgba(14, 17, 24, ${Number((cardAlpha * 0.65).toFixed(2))})`
    : `rgba(${isLightSurface ? "255, 255, 255" : "18, 22, 31"}, ${cardAlpha.toFixed(2)})`;

  const guardClass: ClampedCardAppearance["guardClass"] = hasCustomBg
    ? "guard-dark-text"
    : isLightSurface
      ? cardOpacity <= 70
        ? "guard-light-text"
        : ""
      : cardOpacity <= 70
        ? "guard-dark-text"
        : "";

  return {
    cardScale,
    surfaceTone,
    resolvedTone,
    hasCustomBg,
    isLightSurface,
    useLightText,
    cardOpacity,
    cardAlpha,
    cardBlur,
    cardRadius,
    borderStrength,
    borderAlpha,
    specularAlpha,
    enableTilt: Boolean(merged.enableTilt),
    iconMode: merged.iconMode === "mono" ? "mono" : "brand",
    layoutBAlign: merged.layoutBAlign === "bottom" ? "bottom" : "center",
    cardCustomBg: safeBg,
    cardBgPos: merged.cardBgPos ?? "center top",
    cardBgOpacity,
    cardBgDim,
    innerGlassOpacity,
    cardBaseBg,
    guardClass,
  };
}

/**
 * Four-tier density-adaptive Layout B engine ported 1:1 from `business-card-b.html`.
 *
 * - Tier 1 (0): Centered minimal editorial layout
 * - Tier 2 (1-5): Centered balanced layout with 40x40 (`lg`) chips and corner contacts
 * - Tier 3 (6-9): Classic horizontal Layout B, zero scrollbar
 * - Tier 4 (10+): 10-16 airy 2-row, 17-20 compressed 2-row, 21-33 equal-gap 3-row, >33 scrollable
 */
export function resolveCardDensityLayout(
  count: number,
  cardScale: CardScale = "standard",
): CardDensityLayout {
  const safeCount = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  const isReal = cardScale === "real";
  const widthClass = CARD_SCALE_CLASSES[cardScale] ?? CARD_SCALE_CLASSES.standard;

  if (safeCount === 0) {
    return {
      tier: "empty",
      subtier: "none",
      layoutMode: "centered",
      widthClass,
      isReal,
      avatarSizeClass: isReal ? "w-14 h-14" : "w-[66px] h-[66px]",
      titleClass:
        "text-lg sm:text-xl font-semibold tracking-tight leading-snug truncate max-w-full",
      contactPlacement: "centered",
      contactButtonSizeClass: "w-[38px] h-[38px] rounded-xl",
      contactIconSizeClass: "w-4 h-4",
      dividerClass: "",
      chipVariant: "lg",
      itemsWrapClass: "",
      scrollable: false,
    };
  }

  if (safeCount <= 5) {
    return {
      tier: "sparse",
      subtier: "none",
      layoutMode: "centered",
      widthClass,
      isReal,
      avatarSizeClass: isReal ? "w-12 h-12" : "w-14 h-14",
      titleClass:
        "text-base sm:text-lg font-semibold tracking-tight leading-snug truncate max-w-full",
      contactPlacement: "corner",
      contactButtonSizeClass: "w-8 h-8 rounded-xl",
      contactIconSizeClass: "w-3.5 h-3.5",
      dividerClass: "w-10 h-px my-3 mx-auto",
      chipVariant: "lg",
      itemsWrapClass: "flex items-center justify-center gap-3 flex-wrap",
      scrollable: false,
    };
  }

  if (safeCount <= 9) {
    const chipVariant: CardChipSizeVariant =
      safeCount <= 8 ? (isReal ? "sm" : "lg") : isReal ? "xs" : "md-lg";
    const gapClass = safeCount <= 8 ? (isReal ? "gap-2" : "gap-3") : isReal ? "gap-1.5" : "gap-2";
    return {
      tier: "standard",
      subtier: "none",
      layoutMode: "horizontal",
      widthClass,
      isReal,
      avatarSizeClass: isReal ? "w-12 h-12" : "w-[54px] h-[54px]",
      titleClass: "text-base sm:text-[17px] font-semibold tracking-tight leading-snug truncate",
      contactPlacement: "inline",
      contactButtonSizeClass: "w-8 h-8 rounded-xl",
      contactIconSizeClass: "w-3.5 h-3.5",
      dividerClass: "w-full h-px my-4",
      chipVariant,
      itemsWrapClass: `flex items-center justify-center sm:justify-start ${gapClass} flex-wrap`,
      scrollable: false,
    };
  }

  const isTwoRowsAiry = safeCount <= 16;
  const isTwoRowsCompressed = safeCount >= 17 && safeCount <= 20;
  const subtier: CardRichSubtier = isTwoRowsAiry
    ? "two-rows-airy"
    : isTwoRowsCompressed
      ? "two-rows-compressed"
      : safeCount <= 33
        ? "three-rows-compressed"
        : "overflow-scroll";

  const avatarSizeClass = isReal
    ? safeCount >= 21
      ? "w-10 h-10"
      : "w-[42px] h-[42px]"
    : safeCount >= 21
      ? "w-[42px] h-[42px]"
      : "w-[46px] h-[46px]";

  const chipVariant: CardChipSizeVariant = isTwoRowsAiry
    ? isReal
      ? "sm"
      : "lg"
    : isTwoRowsCompressed
      ? isReal
        ? "xs"
        : "sm-md"
      : "xs";

  const dividerClass = isTwoRowsAiry
    ? "w-full h-px my-4"
    : isTwoRowsCompressed
      ? "w-full h-px my-3.5"
      : "w-full h-px my-3";

  const itemsWrapClass = isTwoRowsAiry
    ? `flex flex-wrap items-center ${isReal ? "gap-2" : "gap-3"}`
    : isTwoRowsCompressed
      ? "flex flex-wrap items-center gap-x-1.5 gap-y-2"
      : safeCount <= 33
        ? "flex flex-wrap items-center gap-1.5"
        : "flex flex-wrap items-center gap-1.5 max-h-[118px] overflow-y-auto no-scrollbar";

  return {
    tier: "rich",
    subtier,
    layoutMode: "horizontal",
    widthClass,
    isReal,
    avatarSizeClass,
    titleClass: "text-base font-semibold tracking-tight leading-snug truncate",
    contactPlacement: "inline",
    contactButtonSizeClass: "w-8 h-8 rounded-xl",
    contactIconSizeClass: "w-3.5 h-3.5",
    dividerClass,
    chipVariant,
    itemsWrapClass,
    scrollable: safeCount > 33,
  };
}
