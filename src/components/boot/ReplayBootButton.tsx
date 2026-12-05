import { useRef, type MouseEvent } from "react";
import type { MessageKey } from "../../i18n";
import { createIslandTranslator } from "../../i18n/react";
import { dispatchReplayBoot } from "../../lib/boot";

export interface ReplayBootButtonProps {
  messages: Partial<Record<MessageKey, string>>;
}

export function ReplayBootButton({ messages }: ReplayBootButtonProps) {
  const t = createIslandTranslator(messages);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    dispatchReplayBoot(buttonRef.current);
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      data-replay-boot
      aria-label={t("common.boot.replayAriaLabel")}
      onClick={handleClick}
      className="os-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-xs text-ink-secondary hover:text-ink cursor-pointer"
    >
      <svg
        className="h-3.5 w-3.5 text-phosphor"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="3" y="3.5" width="18" height="13.5" rx="2" />
        <path d="M8 20.5h8" />
        <path d="M12 17v3.5" />
        <path d="M7.5 11.5l2.5-2-2.5-2" />
        <path d="M12 11.5h4.5" />
      </svg>
      <span>{t("common.boot.replayButton")}</span>
    </button>
  );
}
