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
      className="mac-btn inline-flex items-center gap-1.5 px-2.5 py-1 font-mono text-[11px] leading-none text-ink"
    >
      <svg
        className="h-3.5 w-3.5 text-editorial"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="square"
        strokeLinejoin="miter"
        aria-hidden="true"
      >
        <rect x="2.5" y="1.5" width="11" height="11" />
        <rect x="4.5" y="3.5" width="7" height="5" />
        <path d="M6.2 5.5v.8M9.8 5.5v.8M6.5 7.2h3" />
        <path d="M5 14.5h6M8 12.5v2" />
      </svg>
      <span>{t("common.boot.replayButton")}</span>
    </button>
  );
}
