import { useState } from "react";
import type { LocaleResourceTree } from "../../i18n";
import type { TranslateFn } from "../../i18n/types";
import { dispatchReplayBoot } from "../../lib/boot";
import { DESKTOP_PATTERNS, type DesktopPattern } from "../../lib/desktop-events";
import type { ThemeMode } from "../../lib/theme";

export interface MacControlStripProps {
  t: TranslateFn<LocaleResourceTree>;
  pattern: DesktopPattern;
  theme: ThemeMode;
  onSelectPattern: (pattern: DesktopPattern) => void;
  onToggleTheme: () => void;
  onCleanUp: () => void;
}

function getPatternLabel(t: TranslateFn<LocaleResourceTree>, pattern: DesktopPattern): string {
  switch (pattern) {
    case "platinum-linen":
      return t("common.os.wallpaper.platinumLinen");
    case "teal-weave":
      return t("common.os.wallpaper.tealWeave");
    default:
      return t("common.os.wallpaper.periwinkle");
  }
}

function getPatternSwatch(pattern: DesktopPattern, theme: ThemeMode): string {
  if (pattern === "platinum-linen") {
    return theme === "dark" ? "#24262b" : "#d2d2ca";
  }
  if (pattern === "teal-weave") {
    return theme === "dark" ? "#162a2d" : "#4b7a7c";
  }
  return theme === "dark" ? "#1e2433" : "#5a6d9a";
}

export function MacControlStrip({
  t,
  pattern,
  theme,
  onSelectPattern,
  onToggleTheme,
  onCleanUp,
}: MacControlStripProps) {
  const [collapsed, setCollapsed] = useState(false);

  const handleCyclePattern = () => {
    const idx = DESKTOP_PATTERNS.indexOf(pattern);
    const next = DESKTOP_PATTERNS[(idx + 1) % DESKTOP_PATTERNS.length] ?? "periwinkle";
    onSelectPattern(next);
  };

  return (
    <aside
      data-mac-control-strip="true"
      data-collapsed={collapsed ? "true" : "false"}
      aria-label={t("common.os.controlStrip.regionLabel")}
      className="mac-control-strip hidden md:inline-flex absolute bottom-3 left-3 z-[28]"
    >
      {!collapsed ? (
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-control-strip-pattern="true"
            title={getPatternLabel(t, pattern)}
            onClick={handleCyclePattern}
            className="mac-btn h-[22px] px-2 py-0 font-mono text-[11px]"
          >
            <span
              className="inline-block h-2.5 w-2.5 shrink-0 border border-plat-frame"
              style={{ backgroundColor: getPatternSwatch(pattern, theme) }}
              aria-hidden="true"
            />
            <span>{t("common.os.controlStrip.patternButton")}</span>
          </button>

          <button
            type="button"
            data-control-strip-theme="true"
            onClick={onToggleTheme}
            className="mac-btn h-[22px] px-2 py-0 font-mono text-[11px]"
          >
            <span aria-hidden="true">{theme === "dark" ? "☾" : "☀"}</span>
            <span>{t("common.os.controlStrip.themeButton")}</span>
          </button>

          <button
            type="button"
            data-control-strip-cleanup="true"
            onClick={onCleanUp}
            className="mac-btn h-[22px] px-2 py-0 font-mono text-[11px]"
          >
            <span>{t("common.os.controlStrip.cleanUpButton")}</span>
          </button>

          <button
            type="button"
            data-control-strip-boot="true"
            onClick={(event) => dispatchReplayBoot(event.currentTarget)}
            className="mac-btn h-[22px] px-2 py-0 font-mono text-[11px]"
          >
            <span>{t("common.os.controlStrip.bootButton")}</span>
          </button>
        </div>
      ) : null}

      <button
        type="button"
        data-control-strip-toggle="true"
        aria-expanded={!collapsed}
        aria-label={
          collapsed
            ? t("common.os.controlStrip.expandLabel")
            : t("common.os.controlStrip.collapseLabel")
        }
        onClick={() => setCollapsed((prev) => !prev)}
        className="mac-btn h-[22px] w-[20px] px-0 font-mono text-[11px]"
      >
        <span aria-hidden="true">{collapsed ? "▸" : "◂"}</span>
      </button>
    </aside>
  );
}
