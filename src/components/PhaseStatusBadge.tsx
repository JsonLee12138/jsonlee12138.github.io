import type { MessageKey } from "../i18n";
import { createIslandTranslator } from "../i18n/react";

interface PhaseStatusBadgeProps {
  messages: Partial<Record<MessageKey, string>>;
  localeLabel: string;
}

export function PhaseStatusBadge({ messages, localeLabel }: PhaseStatusBadgeProps) {
  const t = createIslandTranslator(messages);
  return (
    <span className="mirror-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 font-mono text-xs text-ink-secondary">
      <span className="h-2 w-2 rounded-full bg-phosphor" aria-hidden="true" />
      <span>{t("home.hero.status", { localeLabel })}</span>
    </span>
  );
}
