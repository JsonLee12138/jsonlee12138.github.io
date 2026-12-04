import type { MessageKey } from "../i18n";
import { createIslandTranslator } from "../i18n/react";

interface PhaseStatusBadgeProps {
  messages: Partial<Record<MessageKey, string>>;
  localeLabel: string;
}

export function PhaseStatusBadge({ messages, localeLabel }: PhaseStatusBadgeProps) {
  const t = createIslandTranslator(messages);
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-rim bg-surface px-3 py-1 font-mono text-xs text-ink-secondary">
      <span className="h-2 w-2 rounded-full bg-phosphor" aria-hidden="true" />
      <span>{t("home.hero.status", { localeLabel })}</span>
    </span>
  );
}
