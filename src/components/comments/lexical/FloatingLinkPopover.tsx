import { TOGGLE_LINK_COMMAND } from "@lexical/link";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { useEffect, useRef, useState } from "react";
import { sanitizeSafeUrl } from "../../../lib/security/sanitize";

export interface FloatingLinkPopoverProps {
  open: boolean;
  initialUrl?: string;
  placeholder: string;
  applyLabel: string;
  removeLabel: string;
  onClose: () => void;
}

export function FloatingLinkPopover({
  open,
  initialUrl = "",
  placeholder,
  applyLabel,
  removeLabel,
  onClose,
}: FloatingLinkPopoverProps) {
  const [editor] = useLexicalComposerContext();
  const [urlValue, setUrlValue] = useState(initialUrl);
  const [invalidUrl, setInvalidUrl] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setUrlValue(initialUrl);
      setInvalidUrl(false);
      window.setTimeout(() => {
        inputRef.current?.focus();
      }, 0);
    }
  }, [open, initialUrl]);

  if (!open) {
    return null;
  }

  const applyLink = () => {
    const trimmed = urlValue.trim();
    if (!trimmed) {
      editor.dispatchCommand(TOGGLE_LINK_COMMAND, null);
      onClose();
      return;
    }
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const safe = sanitizeSafeUrl(candidate);
    if (!safe) {
      setInvalidUrl(true);
      return;
    }
    editor.dispatchCommand(TOGGLE_LINK_COMMAND, safe);
    onClose();
  };

  return (
    <div
      data-lexical-link-popover="true"
      className="flex flex-wrap items-center gap-1.5 border-b border-plat-shadow bg-plat-face px-2.5 py-1.5"
    >
      <input
        ref={inputRef}
        type="url"
        value={urlValue}
        placeholder={placeholder}
        onChange={(event) => {
          setUrlValue(event.target.value);
          setInvalidUrl(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            applyLink();
          } else if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
        className={`mac-inset min-w-[180px] flex-1 px-2 py-1 font-mono text-[11px] text-ink focus:outline-none ${
          invalidUrl ? "border-coral" : ""
        }`}
      />
      <button
        type="button"
        onClick={applyLink}
        className="mac-btn px-2 py-1 font-mono text-[11px] text-ink"
      >
        {applyLabel}
      </button>
      {initialUrl && (
        <button
          type="button"
          onClick={() => {
            editor.dispatchCommand(TOGGLE_LINK_COMMAND, null);
            onClose();
          }}
          className="mac-btn px-2 py-1 font-mono text-[11px] text-ink-secondary"
        >
          {removeLabel}
        </button>
      )}
    </div>
  );
}
