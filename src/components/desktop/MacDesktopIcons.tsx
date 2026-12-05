import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { LocaleResourceTree } from "../../i18n";
import type { TranslateFn } from "../../i18n/types";
import type { DesktopWindowId } from "../../lib/desktop-wm";

export type DesktopIconId = DesktopWindowId | "rss" | "trash";

export interface MacDesktopIconsProps {
  t: TranslateFn<LocaleResourceTree>;
  selectedId: DesktopIconId | null;
  onSelect: (id: DesktopIconId) => void;
  onOpenWindow: (id: DesktopWindowId) => void;
  onOpenTrash: (trigger: HTMLElement | null) => void;
}

function DiskIconSvg() {
  return (
    <svg
      className="h-9 w-9 drop-shadow-[1px_1px_0_rgba(17,17,17,0.45)]"
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="4"
        y="9"
        width="28"
        height="19"
        rx="1.5"
        fill="var(--plat-face)"
        stroke="var(--plat-frame)"
        strokeWidth="1.5"
      />
      <rect
        x="6"
        y="11"
        width="24"
        height="12"
        fill="var(--bg-surface)"
        stroke="var(--plat-shadow)"
        strokeWidth="1"
      />
      <line x1="9" y1="25" x2="22" y2="25" stroke="var(--plat-shadow)" strokeWidth="1.5" />
      <rect x="26" y="24" width="3" height="2" fill="var(--accent-phosphor)" />
    </svg>
  );
}

function CardIconSvg() {
  return (
    <svg
      className="h-9 w-9 drop-shadow-[1px_1px_0_rgba(17,17,17,0.45)]"
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="3"
        y="8"
        width="30"
        height="20"
        rx="3"
        fill="var(--bg-surface)"
        stroke="var(--plat-frame)"
        strokeWidth="1.5"
      />
      <rect x="6.5" y="12" width="7" height="7" rx="1.5" fill="var(--plat-selection-bg)" />
      <line x1="16" y1="14" x2="29" y2="14" stroke="var(--plat-frame)" strokeWidth="1.6" />
      <line x1="16" y1="18" x2="25" y2="18" stroke="var(--plat-shadow)" strokeWidth="1.4" />
      <circle cx="9.5" cy="23.5" r="1.5" fill="var(--accent-phosphor)" />
      <circle cx="15" cy="23.5" r="1.5" fill="var(--plat-shadow)" />
      <circle cx="20.5" cy="23.5" r="1.5" fill="var(--plat-shadow)" />
    </svg>
  );
}

function FolderIconSvg({ accent = "var(--plat-selection-bg)" }: { accent?: string }) {
  return (
    <svg
      className="h-9 w-9 drop-shadow-[1px_1px_0_rgba(17,17,17,0.45)]"
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M4 10.5C4 9.67 4.67 9 5.5 9H13.5L16 12H30.5C31.33 12 32 12.67 32 13.5V27.5C32 28.33 31.33 29 30.5 29H5.5C4.67 29 4 28.33 4 27.5V10.5Z"
        fill="var(--plat-face)"
        stroke="var(--plat-frame)"
        strokeWidth="1.5"
      />
      <rect
        x="6"
        y="14.5"
        width="24"
        height="12.5"
        fill="var(--bg-surface)"
        stroke="var(--plat-shadow)"
        strokeWidth="1"
      />
      <rect x="8.5" y="17" width="8" height="2" fill={accent} />
      <line x1="8.5" y1="21.5" x2="24" y2="21.5" stroke="var(--plat-shadow)" strokeWidth="1.2" />
      <line x1="8.5" y1="24.2" x2="20" y2="24.2" stroke="var(--plat-shadow)" strokeWidth="1.2" />
    </svg>
  );
}

function RssIconSvg() {
  return (
    <svg
      className="h-9 w-9 drop-shadow-[1px_1px_0_rgba(17,17,17,0.45)]"
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M8 5H22L28 11V31H8V5Z"
        fill="var(--bg-surface)"
        stroke="var(--plat-frame)"
        strokeWidth="1.5"
      />
      <path d="M22 5V11H28" fill="var(--plat-face)" stroke="var(--plat-frame)" strokeWidth="1.3" />
      <circle cx="13" cy="25" r="2" fill="var(--accent-phosphor)" />
      <path
        d="M12 19.5C15.5 19.5 18.5 22.5 18.5 26"
        stroke="var(--plat-frame)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M12 15C18 15 23 20 23 26"
        stroke="var(--plat-selection-bg)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

function TrashIconSvg() {
  return (
    <svg
      className="h-9 w-9 drop-shadow-[1px_1px_0_rgba(17,17,17,0.45)]"
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="13"
        y="5"
        width="10"
        height="3"
        fill="var(--plat-face)"
        stroke="var(--plat-frame)"
        strokeWidth="1.4"
      />
      <rect
        x="7"
        y="8"
        width="22"
        height="3.5"
        fill="var(--plat-face)"
        stroke="var(--plat-frame)"
        strokeWidth="1.5"
      />
      <path
        d="M9.5 11.5H26.5L25 30.5H11L9.5 11.5Z"
        fill="var(--plat-face)"
        stroke="var(--plat-frame)"
        strokeWidth="1.5"
      />
      <line x1="14" y1="14.5" x2="14.5" y2="27.5" stroke="var(--plat-shadow)" strokeWidth="1.5" />
      <line x1="18" y1="14.5" x2="18" y2="27.5" stroke="var(--plat-shadow)" strokeWidth="1.5" />
      <line x1="22" y1="14.5" x2="21.5" y2="27.5" stroke="var(--plat-shadow)" strokeWidth="1.5" />
    </svg>
  );
}

export function MacDesktopIcons({
  t,
  selectedId,
  onSelect,
  onOpenWindow,
  onOpenTrash,
}: MacDesktopIconsProps) {
  const topIcons: ReadonlyArray<{
    id: Exclude<DesktopIconId, "trash">;
    label: string;
    targetWindow: DesktopWindowId;
    renderGlyph: () => ReactNode;
  }> = [
    {
      id: "finder",
      label: t("home.desktop.icons.finder"),
      targetWindow: "finder",
      renderGlyph: () => <DiskIconSvg />,
    },
    {
      id: "card",
      label: t("home.desktop.icons.card"),
      targetWindow: "card",
      renderGlyph: () => <CardIconSvg />,
    },
    {
      id: "products",
      label: t("home.desktop.icons.products"),
      targetWindow: "products",
      renderGlyph: () => <FolderIconSvg accent="var(--accent-phosphor)" />,
    },
    {
      id: "weekly",
      label: t("home.desktop.icons.weekly"),
      targetWindow: "weekly",
      renderGlyph: () => <FolderIconSvg accent="var(--plat-selection-bg)" />,
    },
    {
      id: "essays",
      label: t("home.desktop.icons.essays"),
      targetWindow: "essays",
      renderGlyph: () => <FolderIconSvg accent="var(--text-secondary)" />,
    },
    {
      id: "rss",
      label: t("home.desktop.icons.rss"),
      targetWindow: "about",
      renderGlyph: () => <RssIconSvg />,
    },
  ];

  const activateIcon = (id: Exclude<DesktopIconId, "trash">, targetWindow: DesktopWindowId) => {
    onSelect(id);
    onOpenWindow(targetWindow);
  };

  return (
    <aside
      data-mac-desktop-icons="true"
      aria-label={t("home.desktop.iconsLabel")}
      className="pointer-events-none absolute inset-y-0 right-3 z-[12] flex flex-col justify-between py-3 sm:right-4 sm:py-4"
    >
      <div className="pointer-events-auto grid grid-cols-1 gap-1.5 sm:gap-2">
        {topIcons.map((icon) => (
          <button
            key={icon.id}
            type="button"
            data-desktop-icon={icon.id}
            data-selected={selectedId === icon.id ? "true" : "false"}
            onClick={() => activateIcon(icon.id, icon.targetWindow)}
            onDoubleClick={() => activateIcon(icon.id, icon.targetWindow)}
            className="mac-desktop-icon"
          >
            {icon.renderGlyph()}
            <span className="mac-desktop-icon-label">{icon.label}</span>
          </button>
        ))}
      </div>

      <div className="pointer-events-auto flex justify-end">
        <button
          type="button"
          data-desktop-icon="trash"
          data-selected={selectedId === "trash" ? "true" : "false"}
          onClick={(event) => {
            onSelect("trash");
            onOpenTrash(event.currentTarget);
          }}
          onDoubleClick={(event) => {
            onSelect("trash");
            onOpenTrash(event.currentTarget);
          }}
          className="mac-desktop-icon"
        >
          <TrashIconSvg />
          <span className="mac-desktop-icon-label">{t("home.desktop.icons.trash")}</span>
        </button>
      </div>
    </aside>
  );
}

export interface MacTrashAlertDialogProps {
  open: boolean;
  t: TranslateFn<LocaleResourceTree>;
  triggerElement: HTMLElement | null;
  onClose: () => void;
}

export function MacTrashAlertDialog({
  open,
  t,
  triggerElement,
  onClose,
}: MacTrashAlertDialogProps) {
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const restoreTargetRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open || typeof document === "undefined") {
      return;
    }

    const fallbackActive =
      document.activeElement && typeof (document.activeElement as HTMLElement).focus === "function"
        ? (document.activeElement as HTMLElement)
        : null;
    restoreTargetRef.current = triggerElement ?? fallbackActive;

    confirmBtnRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      const target = restoreTargetRef.current;
      restoreTargetRef.current = null;
      if (target && typeof target.focus === "function") {
        target.focus();
      }
    };
  }, [open, triggerElement]);

  if (!open || typeof document === "undefined" || !document.body) {
    return null;
  }

  return createPortal(
    <div
      data-mac-trash-backdrop="true"
      className="fixed inset-0 z-[50] flex items-center justify-center bg-black/40 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        data-mac-trash-dialog="true"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="mac-trash-dialog-title"
        aria-describedby="mac-trash-dialog-desc"
        className="mac-window w-full max-w-[380px]"
      >
        <div className="mac-window-titlebar" data-focused="true">
          <span className="mac-window-titlebar-stripes" aria-hidden="true" />
          <span id="mac-trash-dialog-title" className="mac-window-title">
            {t("home.desktop.trash.dialogTitle")}
          </span>
          <span className="mac-window-titlebar-stripes" aria-hidden="true" />
        </div>

        <div className="bg-plat-face p-5 space-y-4">
          <div className="flex items-start gap-4">
            <div className="shrink-0 pt-0.5" aria-hidden="true">
              <svg className="h-10 w-10" viewBox="0 0 40 40" fill="none">
                <path
                  d="M20 4L36 33H4L20 4Z"
                  fill="#F6C84C"
                  stroke="#111111"
                  strokeWidth="2"
                  strokeLinejoin="miter"
                />
                <rect x="18.5" y="13" width="3" height="10" fill="#111111" />
                <rect x="18.5" y="25.5" width="3" height="3" fill="#111111" />
              </svg>
            </div>
            <p
              id="mac-trash-dialog-desc"
              className="font-grotesk text-[13px] leading-relaxed text-ink"
            >
              {t("home.desktop.trash.message")}
            </p>
          </div>

          <div className="flex justify-end pt-1">
            <button
              ref={confirmBtnRef}
              type="button"
              data-mac-trash-confirm="true"
              onClick={onClose}
              className="mac-btn mac-btn-primary px-4 py-1.5 text-xs font-semibold"
            >
              {t("home.desktop.trash.confirm")}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
