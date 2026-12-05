import { useId, type CSSProperties } from "react";
import type {
  CardAvatarPreset,
  CardIconKey,
  CardItemAction,
  ResolvedSurfaceTone,
} from "../../data/business-card";

export interface CardIconPresetMeta {
  key: CardIconKey;
  group: "social" | "other";
  label: string;
  /** Brand color optimized for dark frosted glass */
  color: string;
  /** High-contrast variant for light frosted glass */
  lightColor: string;
  defaultAction: CardItemAction;
}

export const CARD_ICON_PRESETS: readonly CardIconPresetMeta[] = [
  {
    key: "wechat",
    group: "social",
    label: "WeChat",
    color: "#22c55e",
    lightColor: "#15803d",
    defaultAction: "qr",
  },
  {
    key: "douyin",
    group: "social",
    label: "Douyin",
    color: "#f43f5e",
    lightColor: "#be123c",
    defaultAction: "qr",
  },
  {
    key: "xiaohongshu",
    group: "social",
    label: "Xiaohongshu",
    color: "#ef4444",
    lightColor: "#b91c1c",
    defaultAction: "qr",
  },
  {
    key: "bilibili",
    group: "social",
    label: "Bilibili",
    color: "#fb7185",
    lightColor: "#be123c",
    defaultAction: "link",
  },
  {
    key: "github",
    group: "social",
    label: "GitHub",
    color: "#94a3b8",
    lightColor: "#18181b",
    defaultAction: "link",
  },
  {
    key: "x",
    group: "social",
    label: "X",
    color: "#e2e8f0",
    lightColor: "#18181b",
    defaultAction: "link",
  },
  {
    key: "weibo",
    group: "social",
    label: "Weibo",
    color: "#f97316",
    lightColor: "#c2410c",
    defaultAction: "link",
  },
  {
    key: "qq",
    group: "social",
    label: "QQ",
    color: "#38bdf8",
    lightColor: "#0369a1",
    defaultAction: "qr",
  },
  {
    key: "telegram",
    group: "social",
    label: "Telegram",
    color: "#38bdf8",
    lightColor: "#0284c7",
    defaultAction: "link",
  },
  {
    key: "discord",
    group: "social",
    label: "Discord",
    color: "#60a5fa",
    lightColor: "#2563eb",
    defaultAction: "link",
  },
  {
    key: "youtube",
    group: "social",
    label: "YouTube",
    color: "#ef4444",
    lightColor: "#b91c1c",
    defaultAction: "link",
  },
  {
    key: "linkedin",
    group: "social",
    label: "LinkedIn",
    color: "#0ea5e9",
    lightColor: "#0369a1",
    defaultAction: "link",
  },
  {
    key: "steam",
    group: "other",
    label: "Steam",
    color: "#38bdf8",
    lightColor: "#0369a1",
    defaultAction: "link",
  },
  {
    key: "genshin",
    group: "other",
    label: "Genshin Impact",
    color: "#f59e0b",
    lightColor: "#b45309",
    defaultAction: "link",
  },
  {
    key: "hsr",
    group: "other",
    label: "Honkai: Star Rail",
    color: "#eab308",
    lightColor: "#a16207",
    defaultAction: "link",
  },
  {
    key: "valorant",
    group: "other",
    label: "Valorant",
    color: "#f43f5e",
    lightColor: "#be123c",
    defaultAction: "link",
  },
  {
    key: "lol",
    group: "other",
    label: "League of Legends",
    color: "#d97706",
    lightColor: "#b45309",
    defaultAction: "link",
  },
  {
    key: "switch",
    group: "other",
    label: "Switch",
    color: "#ef4444",
    lightColor: "#b91c1c",
    defaultAction: "link",
  },
  {
    key: "psn",
    group: "other",
    label: "PlayStation",
    color: "#3b82f6",
    lightColor: "#1d4ed8",
    defaultAction: "link",
  },
  {
    key: "xbox",
    group: "other",
    label: "Xbox",
    color: "#22c55e",
    lightColor: "#15803d",
    defaultAction: "link",
  },
  {
    key: "hok",
    group: "other",
    label: "Honor of Kings",
    color: "#fbbf24",
    lightColor: "#b45309",
    defaultAction: "qr",
  },
  {
    key: "minecraft",
    group: "other",
    label: "Minecraft",
    color: "#4ade80",
    lightColor: "#15803d",
    defaultAction: "link",
  },
  {
    key: "custom",
    group: "other",
    label: "Custom",
    color: "#14b8a6",
    lightColor: "#0f766e",
    defaultAction: "link",
  },
];

const PRESET_MAP = new Map<CardIconKey, CardIconPresetMeta>(
  CARD_ICON_PRESETS.map((preset) => [preset.key, preset]),
);

const FALLBACK_PRESET = CARD_ICON_PRESETS[CARD_ICON_PRESETS.length - 1]!;

export function findCardIconPreset(key: CardIconKey | string): CardIconPresetMeta {
  return PRESET_MAP.get(key as CardIconKey) ?? FALLBACK_PRESET;
}

export function resolveIconBrandColor(
  key: CardIconKey | string,
  surfaceTone: ResolvedSurfaceTone,
): string {
  const preset = findCardIconPreset(key);
  return surfaceTone === "light" ? preset.lightColor : preset.color;
}

export interface CardIconProps {
  icon: CardIconKey;
  className?: string;
  style?: CSSProperties;
}

export function CardIcon({ icon, className = "w-full h-full", style }: CardIconProps) {
  switch (icon) {
    case "wechat":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M9.5 4C5.36 4 2 6.84 2 10.35c0 2.02 1.12 3.82 2.86 4.98l-.72 2.16 2.5-1.26c.9.25 1.86.39 2.86.39.32 0 .64-.02.95-.05-.21-.59-.32-1.23-.32-1.89 0-3.27 3.06-5.93 6.83-5.93.3 0 .59.02.88.05C17.07 6.02 13.59 4 9.5 4Zm-2.6 4.7a.95.95 0 1 1 0 1.9.95.95 0 0 1 0-1.9Zm5.2 0a.95.95 0 1 1 0 1.9.95.95 0 0 1 0-1.9ZM17 9.75c-3.31 0-6 2.27-6 5.07 0 2.8 2.69 5.08 6 5.08.73 0 1.43-.11 2.08-.32l1.94.98-.54-1.69C21.99 17.92 23 16.46 23 14.82c0-2.8-2.69-5.07-6-5.07Zm-2.05 3.62a.78.78 0 1 1 0 1.56.78.78 0 0 1 0-1.56Zm4.1 0a.78.78 0 1 1 0 1.56.78.78 0 0 1 0-1.56Z" />
        </svg>
      );
    case "douyin":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M16.6 3c.34 2.4 1.77 4.08 4.15 4.34v3.08c-1.46.06-2.75-.37-3.92-1.16v6.22c0 3.48-2.78 6.02-6.12 6.02-3.44 0-6.21-2.67-6.21-6.06 0-3.51 2.91-6.2 6.46-6.01v3.26c-1.76-.23-3.29 1.07-3.29 2.76 0 1.53 1.24 2.77 2.79 2.77 1.66 0 2.94-1.19 2.94-3.17V3h3.2Z" />
        </svg>
      );
    case "xiaohongshu":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <rect x="3.5" y="4.5" width="17" height="15" rx="4" />
          <path d="M8 9.5v5" />
          <path d="M12 9.5v5" />
          <path d="M16 9.5v5" />
          <path d="M10 12h4" />
        </svg>
      );
    case "bilibili":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="m7.5 4 2.5 2.5" />
          <path d="m16.5 4-2.5 2.5" />
          <rect x="3.5" y="6.5" width="17" height="13" rx="3.5" />
          <path d="M8.5 11.5v2.2" />
          <path d="M15.5 11.5v2.2" />
          <path d="M10.5 15.5c.9.7 2.1.7 3 0" />
        </svg>
      );
    case "github":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M12 2.2A9.8 9.8 0 0 0 8.9 21.3c.49.09.67-.21.67-.47v-1.66c-2.73.59-3.31-1.31-3.31-1.31-.45-1.14-1.09-1.44-1.09-1.44-.89-.61.07-.6.07-.6.98.07 1.5 1.01 1.5 1.01.88 1.5 2.3 1.07 2.86.82.09-.63.34-1.07.62-1.31-2.18-.25-4.47-1.09-4.47-4.85 0-1.07.38-1.95 1.01-2.64-.1-.25-.44-1.25.1-2.6 0 0 .82-.26 2.7 1.01a9.35 9.35 0 0 1 4.92 0c1.87-1.27 2.7-1.01 2.7-1.01.53 1.35.2 2.35.1 2.6.63.69 1.01 1.57 1.01 2.64 0 3.77-2.3 4.6-4.49 4.84.35.31.67.91.67 1.84v2.72c0 .26.18.57.68.47A9.8 9.8 0 0 0 12 2.2Z" />
        </svg>
      );
    case "x":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M18.24 3H21l-6.56 7.5L22 21h-5.95l-4.66-6.1L6.05 21H3.29l7.01-8.02L3 3h6.1l4.21 5.57L18.24 3Zm-.97 16.2h1.53L8.24 4.7H6.6l10.67 14.5Z" />
        </svg>
      );
    case "weibo":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <ellipse cx="10.5" cy="14.5" rx="7" ry="5" />
          <circle cx="9.8" cy="14.5" r="2.2" />
          <path d="M15 6.5c2.2 0 4 1.8 4 4" />
          <path d="M15.5 3.5c3.6 0 6.5 2.9 6.5 6.5" />
        </svg>
      );
    case "qq":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M12 3.5c-3.2 0-5.2 2.6-5.2 5.9v2.2c-1.3 1.4-2 3-1.8 4.4.1.7.7.9 1.3.4l1-.9c.6 1.3 2.3 2.5 4.7 2.5s4.1-1.2 4.7-2.5l1 .9c.6.5 1.2.3 1.3-.4.2-1.4-.5-3-1.8-4.4V9.4c0-3.3-2-5.9-5.2-5.9Z" />
          <path d="M9.5 19.5c-.8.4-1.5 1-1.5 1.5h8c0-.5-.7-1.1-1.5-1.5" />
          <circle cx="10" cy="8.5" r=".6" fill="currentColor" />
          <circle cx="14" cy="8.5" r=".6" fill="currentColor" />
        </svg>
      );
    case "telegram":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M20.66 4.42 3.57 11.02c-1.17.47-1.16 1.12-.21 1.41l4.39 1.37 10.16-6.41c.48-.29.92-.13.56.19l-8.23 7.43-.3 4.53c.44 0 .64-.2.89-.44l2.14-2.08 4.45 3.29c.82.45 1.41.22 1.61-.76l2.92-13.76c.3-1.2-.46-1.74-1.29-1.37Z" />
        </svg>
      );
    case "discord":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M19.54 5.34A16.2 16.2 0 0 0 15.5 4a.06.06 0 0 0-.06.03c-.17.31-.37.71-.5 1.03a15 15 0 0 0-5.88 0A10.7 10.7 0 0 0 8.55 4.03.06.06 0 0 0 8.49 4a16.1 16.1 0 0 0-4.04 1.34.06.06 0 0 0-.02.02C1.85 9.21 1.15 12.97 1.5 16.68a.07.07 0 0 0 .03.05 16.3 16.3 0 0 0 4.92 2.49.06.06 0 0 0 .07-.02c.38-.52.72-1.06 1.01-1.64a.06.06 0 0 0-.03-.09 10.7 10.7 0 0 1-1.53-.73.06.06 0 0 1-.01-.1c.1-.08.21-.16.31-.24a.06.06 0 0 1 .06-.01c3.21 1.47 6.69 1.47 9.86 0a.06.06 0 0 1 .06.01c.1.08.2.16.31.24a.06.06 0 0 1-.01.1c-.49.29-1 .53-1.53.73a.06.06 0 0 0-.03.09c.3.57.64 1.12 1.01 1.64a.06.06 0 0 0 .07.02 16.2 16.2 0 0 0 4.93-2.49.07.07 0 0 0 .03-.05c.41-4.3-.69-8.03-2.94-11.32a.05.05 0 0 0-.02-.02ZM8.52 14.41c-.97 0-1.77-.89-1.77-1.99 0-1.1.78-1.99 1.77-1.99.99 0 1.78.9 1.77 1.99 0 1.1-.78 1.99-1.77 1.99Zm6.96 0c-.97 0-1.77-.89-1.77-1.99 0-1.1.78-1.99 1.77-1.99 1 0 1.78.9 1.77 1.99 0 1.1-.78 1.99-1.77 1.99Z" />
        </svg>
      );
    case "youtube":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M21.58 7.19a2.75 2.75 0 0 0-1.94-1.95C17.93 4.78 12 4.78 12 4.78s-5.93 0-7.64.46A2.75 2.75 0 0 0 2.42 7.2 28.7 28.7 0 0 0 2 12a28.7 28.7 0 0 0 .42 4.81 2.75 2.75 0 0 0 1.94 1.95c1.71.46 7.64.46 7.64.46s5.93 0 7.64-.46a2.75 2.75 0 0 0 1.94-1.95A28.7 28.7 0 0 0 22 12a28.7 28.7 0 0 0-.42-4.81ZM10 15.1V8.9l5.2 3.1-5.2 3.1Z" />
        </svg>
      );
    case "linkedin":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M6.94 8.5H3.56V19.5h3.38V8.5ZM5.25 3.5a1.96 1.96 0 1 0 0 3.92 1.96 1.96 0 0 0 0-3.92ZM20.44 13.02c0-3.09-1.65-4.77-4.08-4.77-1.88 0-2.72 1.03-3.19 1.76V8.5H9.8c.04.99 0 11 0 11h3.37v-6.14c0-.33.02-.66.12-.9.26-.66.86-1.34 1.87-1.34 1.32 0 1.85 1.01 1.85 2.49V19.5h3.43v-6.48Z" />
        </svg>
      );
    case "steam":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M12 2a10 10 0 0 0-9.79 8.01l5.27 2.18a2.88 2.88 0 0 1 1.61-.49l2.39-3.46v-.05a3.7 3.7 0 1 1 3.7 3.7h-.09l-3.41 2.43a2.87 2.87 0 0 1-5.67.61L2.27 13.4A10 10 0 1 0 12 2Zm-3.68 13.4-1.69-.7a2.16 2.16 0 0 0 3.95.67 2.15 2.15 0 0 0-1.15-2.82l1.74.72a1.58 1.58 0 1 1-2.85.13ZM15.18 6.4a2.47 2.47 0 1 0 0 4.94 2.47 2.47 0 0 0 0-4.94Zm0 4.02a1.55 1.55 0 1 1 0-3.1 1.55 1.55 0 0 1 0 3.1Z" />
        </svg>
      );
    case "genshin":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M12 2.5 14.6 9.4 21.5 12l-6.9 2.6L12 21.5l-2.6-6.9L2.5 12l6.9-2.6Z" />
          <circle cx="12" cy="12" r="2" />
        </svg>
      );
    case "hsr":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="8" />
          <path d="M4.5 15.5c3.5-4 11.5-4 15-7" />
          <path d="m15 6 3 2-1.5 3" />
        </svg>
      );
    case "valorant":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M3.5 5.2v6.6l6.7 8.2h4.2L3.5 5.2Zm17 0-6.2 7.6h4.2l2-2.5V5.2Z" />
        </svg>
      );
    case "lol":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M6.5 4.5h3v12h7.5v3H6.5z" />
          <circle cx="15.5" cy="9.5" r="3" />
        </svg>
      );
    case "switch":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <rect x="3.5" y="4.5" width="7.5" height="15" rx="3.5" />
          <rect x="13" y="4.5" width="7.5" height="15" rx="3.5" />
          <circle cx="7.25" cy="9" r="1.1" fill="currentColor" />
          <circle cx="16.75" cy="14" r="1.1" fill="currentColor" />
        </svg>
      );
    case "psn":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M10.5 17.5V5.5l4 1.3c1.9.6 2.8 1.6 2.8 3.2 0 1.6-1 2.6-2.9 2.6H12" />
          <path d="M4 16.5c2.2 1.2 4.8 1.5 6.5.9" />
          <path d="M13.5 17.2c2.5.8 5.2.4 6.5-.8" />
        </svg>
      );
    case "xbox":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M6.5 6.8c2.6 1.5 4.8 4.2 5.5 5.7.7-1.5 2.9-4.2 5.5-5.7" />
          <path d="M6.3 17.3c1.8-2.6 4.2-4.6 5.7-4.8 1.5.2 3.9 2.2 5.7 4.8" />
        </svg>
      );
    case "hok":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M5 17 4 7l5 4 3-6 3 6 5-4-1 10Z" />
          <path d="M6 19.5h12" />
        </svg>
      );
    case "minecraft":
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <rect x="7.5" y="8" width="3" height="3" fill="currentColor" />
          <rect x="13.5" y="8" width="3" height="3" fill="currentColor" />
          <path d="M9 15.5h6v-2h-1.5v-1.5h-3v1.5H9z" />
        </svg>
      );
    default:
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          style={style}
          aria-hidden="true"
        >
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      );
  }
}

export interface CardAvatarPresetSvgProps {
  preset: CardAvatarPreset;
  className?: string;
}

/**
 * Built-in vector avatar presets (`av1`-`av4`) with React `useId()`-scoped
 * SVG gradient IDs so multiple cards on the same page never collide.
 */
export function CardAvatarPresetSvg({
  preset,
  className = "w-full h-full block",
}: CardAvatarPresetSvgProps) {
  const rawUid = useId();
  const safeUid = rawUid.replace(/[^a-zA-Z0-9_-]/g, "");

  switch (preset) {
    case "av2":
      return (
        <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
          <rect width="100" height="100" fill="#18181b" />
          <circle cx="50" cy="40" r="18" fill="#2dd4bf" />
          <path d="M22 88 C22 68 78 68 78 88 Z" fill="#2dd4bf" opacity="0.88" />
          <circle cx="43" cy="38" r="2.6" fill="#09090b" />
          <circle cx="57" cy="38" r="2.6" fill="#09090b" />
          <path
            d="M44 46 Q50 51 56 46"
            stroke="#09090b"
            strokeWidth="2.6"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
    case "av3": {
      const gradId = `biz-card-av3-${safeUid}`;
      return (
        <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#d97706" />
              <stop offset="100%" stopColor="#7c2d12" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill={`url(#${gradId})`} />
          <circle
            cx="50"
            cy="50"
            r="28"
            fill="none"
            stroke="#fef3c7"
            strokeWidth="3"
            opacity="0.85"
          />
          <polygon points="50,24 72,64 28,64" fill="#fef3c7" opacity="0.9" />
          <circle cx="50" cy="52" r="7" fill="#7c2d12" />
        </svg>
      );
    }
    case "av4": {
      const gradId = `biz-card-av4-${safeUid}`;
      return (
        <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill={`url(#${gradId})`} />
          <circle cx="50" cy="42" r="16" fill="#f8fafc" opacity="0.9" />
          <path d="M0 68 Q25 56 50 68 T100 68 L100 100 L0 100 Z" fill="#0284c7" opacity="0.7" />
          <path d="M0 78 Q30 68 60 78 T100 78 L100 100 L0 100 Z" fill="#0f172a" opacity="0.82" />
        </svg>
      );
    }
    default: {
      const gradId = `biz-card-av1-${safeUid}`;
      return (
        <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0d9488" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill={`url(#${gradId})`} />
          <circle cx="70" cy="30" r="12" fill="#fde68a" opacity="0.88" />
          <path d="M0 78 L34 44 L56 64 L74 48 L100 78 L100 100 L0 100 Z" fill="#134e4a" />
          <path d="M0 86 L42 58 L70 82 L100 66 L100 100 L0 100 Z" fill="#09151a" opacity="0.75" />
        </svg>
      );
    }
  }
}

export function PhoneGlyph({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
    </svg>
  );
}

export function MailGlyph({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  );
}

export function QrMicroGlyph({ className = "w-2 h-2" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <rect x="2" y="2" width="5" height="5" />
      <rect x="9" y="2" width="5" height="5" />
      <rect x="2" y="9" width="5" height="5" />
      <rect x="10" y="10" width="4" height="4" />
    </svg>
  );
}

export function CloseGlyph({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export function CopyGlyph({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

export function DownloadGlyph({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

export function PhotoGlyph({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
    </svg>
  );
}

export function CardScaleGlyph({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <rect x="3" y="6" width="18" height="12" rx="2" />
    </svg>
  );
}
