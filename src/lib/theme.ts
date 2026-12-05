export type ThemeMode = "dark" | "light";

export const THEME_STORAGE_KEY = "blog:theme";
export const DEFAULT_THEME: ThemeMode = "light";

export const THEME_COLORS: Record<ThemeMode, string> = {
  light: "#DDDDDD",
  dark: "#2A2E38",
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
  if (doc.documentElement.dataset.theme !== theme) {
    doc.documentElement.dataset.theme = theme;
  }
  const meta = doc.querySelector('meta[name="theme-color"]');
  if (meta) {
    const color = getThemeColor(theme);
    if (typeof meta.getAttribute !== "function" || meta.getAttribute("content") !== color) {
      meta.setAttribute("content", color);
    }
  }
}
