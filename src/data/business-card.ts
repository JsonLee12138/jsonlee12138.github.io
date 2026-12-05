export const CARD_ICON_KEYS = [
  "wechat",
  "douyin",
  "xiaohongshu",
  "bilibili",
  "github",
  "x",
  "weibo",
  "qq",
  "telegram",
  "discord",
  "youtube",
  "linkedin",
  "steam",
  "genshin",
  "hsr",
  "valorant",
  "lol",
  "switch",
  "psn",
  "xbox",
  "hok",
  "minecraft",
  "custom",
] as const;

export type CardIconKey = (typeof CARD_ICON_KEYS)[number];

export const CARD_AVATAR_PRESETS = ["av1", "av2", "av3", "av4"] as const;
export type CardAvatarPreset = (typeof CARD_AVATAR_PRESETS)[number];

export const CARD_SCALES = ["real", "standard", "large"] as const;
export type CardScale = (typeof CARD_SCALES)[number];

export const CARD_SURFACE_TONES = ["auto", "dark", "light"] as const;
export type CardSurfaceTone = (typeof CARD_SURFACE_TONES)[number];
export type ResolvedSurfaceTone = "dark" | "light";

export type CardIconMode = "brand" | "mono";
export type CardAvatarShape = "squircle" | "circle";
export type CardLayoutAlign = "center" | "bottom";
export type CardItemAction = "link" | "qr" | "copy";
export type CardBgPosition =
  | "center top"
  | "center center"
  | "center bottom"
  | "left center"
  | "right center";

export type CardLabelKey = "card.owner.siteQrLabel";
export type CardHintKey = "card.owner.siteQrHint";
export type CardSubtitleKey = "card.owner.subtitle";
export type CardBioKey = "card.owner.bio";

export interface BusinessCardItem {
  id: string;
  icon: CardIconKey;
  label: string;
  labelKey?: CardLabelKey;
  action: CardItemAction;
  /** Privacy-sensitive handle; never exposed in card DOM text or tooltips */
  handle?: string;
  url?: string;
  hint?: string;
  hintKey?: CardHintKey;
  /** Optional custom static QR image URL or data URL */
  qrImage?: string;
  /** Alias for custom static QR image URL */
  qrUrl?: string;
}

export interface BusinessCardProfile {
  avatarPreset: CardAvatarPreset;
  /** Optional custom avatar URL or data URL; falls back to avatarPreset when empty */
  avatarCustom?: string;
  avatarShape: CardAvatarShape;
  name: string;
  subtitle?: string;
  subtitleKey?: CardSubtitleKey;
  bio?: string;
  bioKey?: CardBioKey;
  showStatus: boolean;
  /** Optional direct phone slot; omitted from DOM when empty */
  phone?: string;
  /** Optional direct email slot; omitted from DOM when empty */
  email?: string;
}

export interface BusinessCardAppearance {
  cardScale: CardScale;
  surfaceTone: CardSurfaceTone;
  /** Optional override percentage 0-100; clamped to WCAG AA floor (>=74 dark / >=78 light) */
  cardOpacity?: number;
  /** Backdrop blur radius in pixels (0-32) */
  cardBlur: number;
  /** Corner radius in pixels (8-28) */
  cardRadius: number;
  /** Specular border highlight strength (0-100) */
  borderStrength: number;
  enableTilt: boolean;
  iconMode: CardIconMode;
  layoutBAlign: CardLayoutAlign;
  /** Empty by default -> pure translucent frosted glass */
  cardCustomBg: string;
  cardBgPos: CardBgPosition;
  /** Custom background image opacity percentage (15-100) */
  cardBgOpacity: number;
  /** Dark scrim percentage over custom background image (clamped >=44) */
  cardBgDim: number;
  /** Inner glass backing opacity percentage over custom background image (clamped >=58) */
  innerGlassOpacity: number;
}

export interface BusinessCardConfig {
  profile: BusinessCardProfile;
  appearance: BusinessCardAppearance;
  items: readonly BusinessCardItem[];
}

export const DEFAULT_CARD_APPEARANCE: BusinessCardAppearance = {
  cardScale: "standard",
  surfaceTone: "auto",
  cardBlur: 20,
  cardRadius: 16,
  borderStrength: 40,
  enableTilt: true,
  iconMode: "brand",
  layoutBAlign: "center",
  cardCustomBg: "",
  cardBgPos: "center top",
  cardBgOpacity: 90,
  cardBgDim: 48,
  innerGlassOpacity: 62,
};

export const DEFAULT_OWNER_PROFILE: BusinessCardProfile = {
  avatarPreset: "av1",
  avatarCustom: "",
  avatarShape: "squircle",
  name: "JsonLee",
  subtitleKey: "card.owner.subtitle",
  bioKey: "card.owner.bio",
  showStatus: true,
  phone: "",
  email: "",
};

export const DEFAULT_OWNER_ITEMS: readonly BusinessCardItem[] = [
  {
    id: "owner-github",
    icon: "github",
    label: "GitHub",
    action: "link",
    url: "https://github.com/JsonLee12138",
    hint: "@JsonLee12138",
  },
  {
    id: "owner-x",
    icon: "x",
    label: "X",
    action: "link",
    url: "https://x.com/json_lee12138",
    hint: "@json_lee12138",
  },
  {
    id: "owner-site-qr",
    icon: "custom",
    label: "JsonOS",
    labelKey: "card.owner.siteQrLabel",
    action: "qr",
    handle: "https://jsonlee12138.com",
    url: "https://jsonlee12138.com",
    hintKey: "card.owner.siteQrHint",
  },
];

export const DEFAULT_OWNER_BUSINESS_CARD: BusinessCardConfig = {
  profile: DEFAULT_OWNER_PROFILE,
  appearance: DEFAULT_CARD_APPEARANCE,
  items: DEFAULT_OWNER_ITEMS,
};
