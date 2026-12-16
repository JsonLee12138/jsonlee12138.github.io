import type { Locale } from "./types";

export const LOCALE_STORAGE_KEY = "blog:locale";

const DEFAULT_SUPPORTED_LOCALES: readonly Locale[] = ["en", "zh"] as const;

export function resolvePreferredLocale(options: {
  savedLocale?: string | null;
  browserLanguages?: readonly string[] | null;
  supportedLocales?: readonly Locale[];
}): Locale {
  const supported = options.supportedLocales ?? DEFAULT_SUPPORTED_LOCALES;
  const saved = options.savedLocale?.trim().toLowerCase();
  if (saved && (supported as readonly string[]).includes(saved)) {
    return saved as Locale;
  }

  const langs = options.browserLanguages ?? [];
  for (const rawLang of langs) {
    const primary = String(rawLang || "")
      .trim()
      .toLowerCase()
      .split(/[-_]/)[0];
    if (primary && (supported as readonly string[]).includes(primary)) {
      return primary as Locale;
    }
  }

  return "en";
}

export function resolveAutoRedirectTarget(options: {
  currentLocale: Locale;
  preferredLocale: Locale;
  hasTargetTranslation: boolean;
  targetHref?: string;
}): string | null {
  if (
    options.currentLocale !== "en" ||
    options.preferredLocale === "en" ||
    !options.hasTargetTranslation ||
    !options.targetHref
  ) {
    return null;
  }
  return options.targetHref;
}
