import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { BusinessCardItem } from "../../data/business-card";
import type { LocaleResourceTree } from "../../i18n";
import type { TranslateFn } from "../../i18n/types";
import { CardIcon, CloseGlyph, CopyGlyph, DownloadGlyph, findCardIconPreset } from "./CardIcons";
import { safeCardImageSrc } from "./card-layout";
import { drawDeterministicQr } from "./qr-canvas";

export interface BusinessCardToastProps {
  message: string | null;
}

/**
 * Privacy-safe toast mounted via Portal to `document.body` (`z-[60]`) so
 * parent desktop windows with `overflow: hidden` never clip notifications.
 */
export function BusinessCardToast({ message }: BusinessCardToastProps) {
  if (!message || typeof document === "undefined" || !document.body) {
    return null;
  }

  return createPortal(
    <div
      data-card-toast="true"
      role="status"
      aria-live="polite"
      className="biz-card-toast fixed top-5 left-1/2 -translate-x-1/2 z-[60] pointer-events-none transition-all duration-200 opacity-100 translate-y-0"
    >
      <div className="px-3.5 py-2 rounded-full bg-zinc-900/95 text-white text-xs font-medium border border-white/15 shadow-xl flex items-center gap-2 backdrop-blur-md">
        <span className="w-1.5 h-1.5 rounded-full bg-teal-400" aria-hidden="true" />
        <span>{message}</span>
      </div>
    </div>,
    document.body,
  );
}

function resolveQrModalHint(item: BusinessCardItem, t: TranslateFn<LocaleResourceTree>): string {
  if (item.hintKey === "card.owner.siteQrHint") {
    return t("card.owner.siteQrHint");
  }
  const explicitHint = item.hint?.trim();
  if (explicitHint) {
    return explicitHint;
  }
  return t("card.qr.defaultHint");
}

export interface BusinessCardQrModalProps {
  item: BusinessCardItem | null;
  resolvedLabel: string;
  t: TranslateFn<LocaleResourceTree>;
  triggerElement: HTMLElement | null;
  onClose: () => void;
  onCopyHandle: (handle: string, label: string) => void;
  onSaved: (label: string) => void;
}

/**
 * Portal-mounted (`z-[50]`) QR code modal with high-DPI deterministic canvas QR,
 * optional static/custom QR image support, Escape/backdrop close, and focus restoration.
 */
export function BusinessCardQrModal({
  item,
  resolvedLabel,
  t,
  triggerElement,
  onClose,
  onCopyHandle,
  onSaved,
}: BusinessCardQrModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const restoreTargetRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const customQrSrc = item ? safeCardImageSrc(item.qrUrl || item.qrImage) : "";

  useEffect(() => {
    if (!item || typeof document === "undefined") {
      return;
    }

    const fallbackActive =
      document.activeElement && typeof (document.activeElement as HTMLElement).focus === "function"
        ? (document.activeElement as HTMLElement)
        : null;
    restoreTargetRef.current = triggerElement ?? fallbackActive;

    closeBtnRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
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
  }, [item, triggerElement]);

  useEffect(() => {
    if (!item || customQrSrc || !canvasRef.current) {
      return;
    }
    drawDeterministicQr(canvasRef.current, {
      icon: item.icon,
      label: resolvedLabel,
      handle: item.handle,
      url: item.url,
      size: 196,
    });
  }, [item, customQrSrc, resolvedLabel]);

  if (!item || typeof document === "undefined" || !document.body) {
    return null;
  }

  const preset = findCardIconPreset(item.icon);
  const trimmedHandle = item.handle?.trim() ?? "";
  const modalHint = resolveQrModalHint(item, t);

  const handleSaveQr = () => {
    let dataUrl = customQrSrc;
    if (!dataUrl && canvasRef.current && typeof canvasRef.current.toDataURL === "function") {
      try {
        dataUrl = canvasRef.current.toDataURL("image/png");
      } catch {
        dataUrl = "";
      }
    }

    if (dataUrl && typeof document !== "undefined" && document.body) {
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = `${resolvedLabel || "qr"}-qrcode.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    onSaved(resolvedLabel);
  };

  return createPortal(
    <div
      data-card-qr-modal="true"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qrModalTitle"
      className="fixed inset-0 z-[50] flex items-center justify-center p-4 bg-black/65 backdrop-blur-md"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="relative w-full max-w-[304px] rounded-3xl border border-white/20 bg-zinc-900/95 text-zinc-100 p-5 shadow-2xl">
        <button
          ref={closeBtnRef}
          type="button"
          data-card-qr-close="true"
          aria-label={t("card.qr.closeLabel")}
          onClick={onClose}
          className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <CloseGlyph className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2.5 pr-8">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-white/10 shrink-0">
            <span
              className="w-5 h-5 flex items-center justify-center"
              style={{ color: preset.color }}
            >
              <CardIcon icon={item.icon} className="w-full h-full" />
            </span>
          </div>
          <div className="min-w-0">
            <h3 id="qrModalTitle" className="text-sm font-semibold text-white truncate">
              {`${resolvedLabel} ${t("card.qr.titleSuffix")}`}
            </h3>
            <p className="text-xs text-zinc-400 truncate mt-0.5">{modalHint}</p>
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-white p-4 flex flex-col items-center justify-center shadow-inner">
          <div className="w-[196px] h-[196px] flex items-center justify-center">
            {customQrSrc ? (
              <img
                src={customQrSrc}
                alt={t("card.qr.customImgAlt", { label: resolvedLabel })}
                className="w-[196px] h-[196px] object-contain rounded-lg"
              />
            ) : (
              <canvas
                ref={canvasRef}
                width={196}
                height={196}
                className="w-[196px] h-[196px] rounded-lg"
              />
            )}
          </div>
        </div>

        <p className="mt-2.5 text-center text-xs text-zinc-400 leading-relaxed">
          {customQrSrc ? t("card.qr.customCaption") : t("card.qr.demoCaption")}
        </p>

        <div className="mt-3.5 flex items-center gap-2">
          {trimmedHandle ? (
            <button
              type="button"
              data-card-qr-copy="true"
              onClick={() => onCopyHandle(trimmedHandle, resolvedLabel)}
              className="flex-1 py-2 px-3 rounded-xl text-xs font-medium bg-white/10 hover:bg-white/15 text-white border border-white/10 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CopyGlyph className="w-3.5 h-3.5" />
              <span>{t("card.qr.copyBtn")}</span>
            </button>
          ) : null}
          <button
            type="button"
            data-card-qr-save="true"
            onClick={handleSaveQr}
            className="flex-1 py-2 px-3 rounded-xl text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <DownloadGlyph className="w-3.5 h-3.5" />
            <span>{t("card.qr.saveBtn")}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
