export type ThemeMode = "dark" | "light";

export const THEME_STORAGE_KEY = "blog:theme";
export const DEFAULT_THEME: ThemeMode = "dark";

export const THEME_COLORS: Record<ThemeMode, string> = {
  dark: "#000000",
  light: "#fafafa",
};

export function resolveStoredTheme(raw: string | null | undefined): ThemeMode {
  return raw === "light" || raw === "dark" ? raw : DEFAULT_THEME;
}

export function getThemeColor(theme: ThemeMode): string {
  return THEME_COLORS[theme];
}

export function toggleTheme(theme: ThemeMode): ThemeMode {
  return theme === "dark" ? "light" : "dark";
}

export function readDocumentTheme(doc: Document): ThemeMode {
  return resolveStoredTheme(doc.documentElement.dataset.theme);
}

export function applyThemeToDocument(doc: Document, theme: ThemeMode): void {
  doc.documentElement.dataset.theme = theme;
  const meta = doc.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute("content", getThemeColor(theme));
  }
}
