import type { MessageKey } from "../i18n";
import { createIslandTranslator } from "../i18n/react";

export type StatusBadgeTone = "active" | "muted";

export interface PhaseStatusBadgeProps {
  messages?: Partial<Record<MessageKey, string>>;
  localeLabel?: string;
  label?: string;
  tone?: StatusBadgeTone;
  className?: string;
}

export function PhaseStatusBadge({
  messages,
  localeLabel = "EN",
  label,
  tone = "active",
  className = "",
}: PhaseStatusBadgeProps) {
  const t = createIslandTranslator(messages ?? {});
  const text = label ?? t("home.hero.status", { localeLabel });
  const isActive = tone === "active";

  return (
    <span
      data-status-badge="true"
      data-status-tone={tone}
      className={`os-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] leading-tight text-ink-secondary ${className}`.trim()}
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${isActive ? "bg-phosphor" : "bg-ink-muted/70"}`}
        aria-hidden="true"
      />
      <span>{text}</span>
    </span>
  );
}
