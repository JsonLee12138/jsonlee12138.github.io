import "../../styles/business-card.css";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type PointerEvent,
} from "react";
import {
  DEFAULT_CARD_APPEARANCE,
  DEFAULT_OWNER_ITEMS,
  DEFAULT_OWNER_PROFILE,
  type BusinessCardAppearance,
  type BusinessCardItem,
  type BusinessCardProfile,
  type CardItemAction,
  type CardScale,
  type CardSurfaceTone,
} from "../../data/business-card";
import type { LocaleResourceTree, MessageKey } from "../../i18n";
import { createIslandTranslator } from "../../i18n/react";
import type { TranslateFn } from "../../i18n/types";
import { BusinessCardQrModal, BusinessCardToast } from "./BusinessCardQrModal";
import {
  CardAvatarPresetSvg,
  CardIcon,
  CardScaleGlyph,
  CloseGlyph,
  MailGlyph,
  PhoneGlyph,
  PhotoGlyph,
  QrMicroGlyph,
  resolveIconBrandColor,
} from "./CardIcons";
import {
  CARD_CHIP_SIZE_CLASSES,
  clampCardAppearance,
  formatPrivacySafeChipLabel,
  resolveCardDensityLayout,
  safeCardImageSrc,
  safeCardUrl,
  sanitizeEmail,
  sanitizePhone,
} from "./card-layout";

export interface BusinessCardProps {
  /** Sliced `card` namespace messages from `pickNamespaceMessages(locale, "card")` */
  messages: Partial<Record<MessageKey, string>>;
  /** Optional profile overrides (defaults to JsonLee verified public owner config) */
  profile?: Partial<BusinessCardProfile>;
  /** Optional appearance overrides */
  appearance?: Partial<BusinessCardAppearance>;
  /** Optional unified social/game icon stream */
  items?: readonly BusinessCardItem[];
  /** Document theme (`"light" | "dark"`) used when `surfaceTone === "auto"` */
  documentTheme?: "light" | "dark";
  /** Immediately freezes 3D perspective tilt and sheen while parent desktop window is dragged */
  isDragging?: boolean;
  /** Render lightweight inline control bar for scale, tone, and local photo try-on */
  showControls?: boolean;
  /** Fill parent window frame edge-to-edge with zero corner radius */
  flush?: boolean;
  /** Optional wrapper classes */
  className?: string;
  /** Notifies host window when scale preset changes */
  onScaleChange?: (scale: CardScale) => void;
}

function resolveProfileSubtitle(
  profile: BusinessCardProfile,
  t: TranslateFn<LocaleResourceTree>,
): string {
  if (typeof profile.subtitle === "string") {
    return profile.subtitle;
  }
  if (profile.subtitleKey === "card.owner.subtitle") {
    return t("card.owner.subtitle");
  }
  return "";
}

function resolveProfileBio(
  profile: BusinessCardProfile,
  t: TranslateFn<LocaleResourceTree>,
): string {
  if (typeof profile.bio === "string") {
    return profile.bio;
  }
  if (profile.bioKey === "card.owner.bio") {
    return t("card.owner.bio");
  }
  return "";
}

function resolveItemLabel(item: BusinessCardItem, t: TranslateFn<LocaleResourceTree>): string {
  if (item.labelKey === "card.owner.siteQrLabel") {
    return t("card.owner.siteQrLabel");
  }
  return item.label;
}

function resolveActionWord(action: CardItemAction, t: TranslateFn<LocaleResourceTree>): string {
  switch (action) {
    case "qr":
      return t("card.actions.qr");
    case "copy":
      return t("card.actions.copy");
    default:
      return t("card.actions.link");
  }
}

function readLocalImageFile(
  file: File,
  maxEdge: number,
  onSuccess: (dataUrl: string) => void,
  onInvalid: () => void,
): void {
  if (!file || !file.type || !file.type.startsWith("image/")) {
    onInvalid();
    return;
  }
  const reader = new FileReader();
  reader.onload = (event) => {
    const rawResult = event.target?.result;
    if (typeof rawResult !== "string") {
      onInvalid();
      return;
    }
    if (!maxEdge || typeof Image === "undefined" || typeof document === "undefined") {
      onSuccess(rawResult);
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (img.width <= maxEdge && img.height <= maxEdge) {
        onSuccess(rawResult);
        return;
      }
      const ratio = Math.min(maxEdge / img.width, maxEdge / img.height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * ratio));
      canvas.height = Math.max(1, Math.round(img.height * ratio));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        onSuccess(rawResult);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      onSuccess(canvas.toDataURL("image/jpeg", 0.86));
    };
    img.onerror = () => onSuccess(rawResult);
    img.src = rawResult;
  };
  reader.readAsDataURL(file);
}

/**
 * 1:1 Layout B (90x54mm / 5:3) frosted glass business card component.
 * Supports four density tiers, WCAG AA contrast floors, 3D tilt/sheen freeze
 * during window drags or reduced motion, Portal QR modal, and privacy-safe actions.
 */
export function BusinessCard({
  messages,
  profile,
  appearance,
  items = DEFAULT_OWNER_ITEMS,
  documentTheme,
  isDragging = false,
  showControls = true,
  flush = false,
  className = "",
  onScaleChange,
}: BusinessCardProps) {
  const t = useMemo(() => createIslandTranslator(messages), [messages]);

  const [observedTheme, setObservedTheme] = useState<"light" | "dark">(documentTheme ?? "dark");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [scaleOverride, setScaleOverride] = useState<CardScale | null>(null);
  const [toneOverride, setToneOverride] = useState<CardSurfaceTone | null>(null);
  const [customBgOverride, setCustomBgOverride] = useState<string | null>(null);

  const [tiltTransform, setTiltTransform] = useState<string>("");
  const [sheenCoords, setSheenCoords] = useState<{ mx: string; my: string }>({
    mx: "50%",
    my: "25%",
  });

  const [activeQrItem, setActiveQrItem] = useState<BusinessCardItem | null>(null);
  const [activeQrTrigger, setActiveQrTrigger] = useState<HTMLElement | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const cardShellRef = useRef<HTMLElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (documentTheme) {
      setObservedTheme(documentTheme);
      return;
    }
    if (typeof document === "undefined" || !document.documentElement) {
      return;
    }
    const syncTheme = () => {
      const current = document.documentElement.dataset?.theme;
      setObservedTheme(current === "light" ? "light" : "dark");
    };
    syncTheme();

    if (typeof MutationObserver === "undefined") {
      return;
    }
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, [documentTheme]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(Boolean(mq.matches));
    const onChange = (event: MediaQueryListEvent) => {
      setReducedMotion(Boolean(event.matches));
    };
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    return undefined;
  }, []);

  useEffect(() => {
    if (isDragging || reducedMotion) {
      setTiltTransform("");
    }
  }, [isDragging, reducedMotion]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2100);
  }, []);

  const copyPrivacySafe = useCallback(
    (value: string | undefined, label: string) => {
      const trimmed = String(value ?? "").trim();
      if (!trimmed) {
        showToast(t("card.qr.emptyCopyToast", { label }));
        return;
      }

      const fallbackCopy = () => {
        if (typeof document === "undefined" || !document.body) {
          showToast(t("card.qr.copyFailedToast"));
          return;
        }
        const textarea = document.createElement("textarea");
        textarea.value = trimmed;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.top = "-9999px";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        if (typeof textarea.select === "function") {
          textarea.select();
        }
        try {
          const legacyCopy = Reflect.get(document, "execCommand") as
            | ((commandId: string) => boolean)
            | undefined;
          const ok = typeof legacyCopy === "function" ? legacyCopy.call(document, "copy") : false;
          showToast(ok ? t("card.qr.copiedToast", { label }) : t("card.qr.copyFailedToast"));
        } catch {
          showToast(t("card.qr.copyFailedToast"));
        }
        document.body.removeChild(textarea);
      };

      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        navigator.clipboard
          .writeText(trimmed)
          .then(() => {
            showToast(t("card.qr.copiedToast", { label }));
          })
          .catch(fallbackCopy);
      } else {
        fallbackCopy();
      }
    },
    [showToast, t],
  );

  const mergedProfile: BusinessCardProfile = {
    ...DEFAULT_OWNER_PROFILE,
    ...profile,
  };

  const effectiveAppearanceInput: Partial<BusinessCardAppearance> = {
    ...DEFAULT_CARD_APPEARANCE,
    ...appearance,
    cardScale: scaleOverride ?? appearance?.cardScale ?? DEFAULT_CARD_APPEARANCE.cardScale,
    surfaceTone: toneOverride ?? appearance?.surfaceTone ?? DEFAULT_CARD_APPEARANCE.surfaceTone,
    cardCustomBg:
      customBgOverride !== null
        ? customBgOverride
        : (appearance?.cardCustomBg ?? DEFAULT_CARD_APPEARANCE.cardCustomBg),
  };

  const activeDocTheme = documentTheme ?? observedTheme;
  const clamped = clampCardAppearance(effectiveAppearanceInput, activeDocTheme);
  const layout = resolveCardDensityLayout(items.length, clamped.cardScale);
  const chipSizes = CARD_CHIP_SIZE_CLASSES[layout.chipVariant];

  const resolvedSubtitle = resolveProfileSubtitle(mergedProfile, t);
  const resolvedBio = resolveProfileBio(mergedProfile, t);
  const combinedSubBio = [resolvedSubtitle, resolvedBio].filter(Boolean).join(" · ");

  const cleanPhone = sanitizePhone(mergedProfile.phone);
  const cleanEmail = sanitizeEmail(mergedProfile.email);
  const hasContact = Boolean(cleanPhone || cleanEmail);

  const customAvatarSrc = safeCardImageSrc(mergedProfile.avatarCustom);
  const avatarRadiusClass = mergedProfile.avatarShape === "circle" ? "rounded-full" : "rounded-2xl";
  const avatarRingClass = clamped.useLightText ? "ring-white/30" : "ring-white/85";

  const titleClass = clamped.useLightText ? "text-white" : "text-zinc-950";
  const subtitleClass = clamped.useLightText ? "text-zinc-100" : "text-zinc-800";
  const mutedClass = clamped.useLightText ? "text-zinc-300" : "text-zinc-700";
  const dividerBarClass = clamped.useLightText ? "bg-white/25" : "bg-zinc-950/15";

  const motionFrozen = isDragging || reducedMotion;
  const canTilt = !motionFrozen && !flush && clamped.enableTilt;

  const handlePointerMove = (event: PointerEvent<HTMLElement>) => {
    if (motionFrozen || flush) {
      return;
    }
    const card = cardShellRef.current;
    if (!card || typeof card.getBoundingClientRect !== "function") {
      return;
    }
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return;
    }
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    setSheenCoords({ mx: `${x}px`, my: `${y}px` });
    if (canTilt) {
      const rx = (y / rect.height - 0.5) * -5.5;
      const ry = (x / rect.width - 0.5) * 6.5;
      setTiltTransform(`rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`);
    }
  };

  const handlePointerLeave = () => {
    if (motionFrozen || flush) {
      setTiltTransform("");
      return;
    }
    setTiltTransform("rotateX(0deg) rotateY(0deg)");
  };

  const handleScaleSelect = (nextScale: CardScale) => {
    setScaleOverride(nextScale);
    onScaleChange?.(nextScale);
  };

  const handleBgUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    readLocalImageFile(
      file,
      1200,
      (dataUrl) => {
        setCustomBgOverride(dataUrl);
        showToast(t("card.qr.bgUpdatedToast"));
      },
      () => {
        showToast(t("card.qr.invalidImageToast"));
      },
    );
  };

  const handleClearBg = () => {
    setCustomBgOverride("");
    showToast(t("card.qr.bgClearedToast"));
  };

  const isBottomAlign = clamped.hasCustomBg && clamped.layoutBAlign === "bottom";
  const outerAlignClass = isBottomAlign
    ? "justify-end p-3.5 sm:p-4"
    : "justify-center px-4 py-3.5 sm:px-5 sm:py-4";
  const blockWrapClass = clamped.hasCustomBg ? "rounded-2xl p-3 sm:p-3.5" : "";

  const cardShellStyle: CSSProperties = {
    backgroundColor: clamped.cardBaseBg,
    backdropFilter: `blur(${clamped.cardBlur}px) saturate(120%)`,
    WebkitBackdropFilter: `blur(${clamped.cardBlur}px) saturate(120%)`,
    borderRadius: flush ? "0px" : `${clamped.cardRadius}px`,
    border: flush ? "none" : `1px solid rgba(255, 255, 255, ${clamped.borderAlpha.toFixed(2)})`,
    boxShadow: flush
      ? `inset 0 1px 0 rgba(255, 255, 255, ${clamped.isLightSurface ? "0.42" : "0.12"})`
      : `0 24px 56px -14px rgba(0, 0, 0, ${clamped.isLightSurface ? "0.18" : "0.52"}), inset 0 1px 0 rgba(255, 255, 255, ${clamped.specularAlpha.toFixed(2)})`,
    transform: flush ? undefined : motionFrozen ? "none" : tiltTransform || undefined,
    ["--mx" as string]: sheenCoords.mx,
    ["--my" as string]: sheenCoords.my,
  };

  const innerGlassStyle: CSSProperties | undefined = clamped.hasCustomBg
    ? {
        backgroundColor: `rgba(10, 14, 22, ${(clamped.innerGlassOpacity / 100).toFixed(2)})`,
        backdropFilter: `blur(${Math.min(clamped.cardBlur, 16)}px)`,
        WebkitBackdropFilter: `blur(${Math.min(clamped.cardBlur, 16)}px)`,
        border: "1px solid rgba(255, 255, 255, 0.14)",
      }
    : undefined;

  const renderAvatar = () => (
    <div className="relative shrink-0">
      <div
        className={`${layout.avatarSizeClass} ${avatarRadiusClass} overflow-hidden ring-2 ${avatarRingClass} shadow-md`}
      >
        {customAvatarSrc ? (
          <img
            src={customAvatarSrc}
            alt={mergedProfile.name}
            className="w-full h-full object-cover"
          />
        ) : (
          <CardAvatarPresetSvg preset={mergedProfile.avatarPreset} />
        )}
      </div>
      {mergedProfile.showStatus ? (
        <span
          aria-hidden="true"
          className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 ring-2 ${
            clamped.useLightText ? "ring-zinc-900" : "ring-white"
          }`}
        />
      ) : null}
    </div>
  );

  const renderDirectContacts = () => {
    if (!hasContact) {
      return null;
    }

    const chipToneClass = clamped.useLightText
      ? "bg-white/[0.09] hover:bg-white/[0.18] border-white/[0.15] text-white"
      : "bg-zinc-900/[0.06] hover:bg-zinc-900/[0.13] border-zinc-900/[0.10] text-zinc-800";
    const buttonClass = `${layout.contactButtonSizeClass} border flex items-center justify-center transition-colors ${chipToneClass}`;

    return (
      <>
        {cleanPhone ? (
          <a
            href={safeCardUrl(`tel:${cleanPhone}`)}
            data-card-contact="phone"
            aria-label={t("card.actions.call")}
            title={t("card.actions.call")}
            className={buttonClass}
          >
            <PhoneGlyph className={layout.contactIconSizeClass} />
          </a>
        ) : null}
        {cleanEmail ? (
          <a
            href={safeCardUrl(`mailto:${cleanEmail}`)}
            data-card-contact="email"
            aria-label={t("card.actions.email")}
            title={t("card.actions.email")}
            className={buttonClass}
          >
            <MailGlyph className={layout.contactIconSizeClass} />
          </a>
        ) : null}
      </>
    );
  };

  const renderItemChip = (item: BusinessCardItem) => {
    const resolvedLabel = resolveItemLabel(item, t);
    const actionWord = resolveActionWord(item.action, t);
    const safeTooltip = formatPrivacySafeChipLabel(resolvedLabel, actionWord);

    const chipToneClass = clamped.useLightText
      ? "bg-white/[0.11] hover:bg-white/[0.20] border-white/[0.18] text-zinc-100"
      : "bg-white/40 hover:bg-white/65 border-zinc-900/15 text-zinc-900";
    const baseClass = `group relative shrink-0 ${chipSizes.boxClass} border flex items-center justify-center transition-all cursor-pointer ${chipToneClass}`;

    const iconColor =
      clamped.iconMode === "mono"
        ? undefined
        : resolveIconBrandColor(item.icon, clamped.useLightText ? "dark" : "light");

    const chipInner = (
      <>
        <span
          className={`${chipSizes.iconClass} flex items-center justify-center transition-transform duration-150 group-hover:scale-110`}
          style={iconColor ? { color: iconColor } : undefined}
        >
          <CardIcon icon={item.icon} className="w-full h-full" />
        </span>
        {item.action === "qr" ? (
          <span
            aria-hidden="true"
            className={`absolute bottom-0.5 right-0.5 w-3 h-3 rounded-full flex items-center justify-center shadow-xs ${
              clamped.useLightText ? "bg-teal-400 text-zinc-950" : "bg-zinc-900 text-white"
            }`}
          >
            <QrMicroGlyph className="w-2 h-2" />
          </span>
        ) : null}
      </>
    );

    if (item.action === "link") {
      return (
        <a
          key={item.id}
          href={safeCardUrl(item.url)}
          target="_blank"
          rel="noopener noreferrer"
          data-card-chip={item.id}
          aria-label={safeTooltip}
          title={safeTooltip}
          className={baseClass}
        >
          {chipInner}
        </a>
      );
    }

    return (
      <button
        key={item.id}
        type="button"
        data-item-id={item.id}
        data-card-chip={item.id}
        aria-label={safeTooltip}
        title={safeTooltip}
        className={baseClass}
        onClick={(event) => {
          if (item.action === "qr") {
            setActiveQrTrigger(event.currentTarget);
            setActiveQrItem(item);
          } else {
            copyPrivacySafe(item.handle, resolvedLabel);
          }
        }}
      >
        {chipInner}
      </button>
    );
  };

  const renderCardBody = () => {
    if (layout.tier === "empty") {
      return (
        <div
          className={`flex flex-col items-center justify-center text-center ${blockWrapClass}`}
          style={innerGlassStyle}
        >
          <div className="mb-2.5">{renderAvatar()}</div>
          <h2 className={`${layout.titleClass} ${titleClass}`}>{mergedProfile.name}</h2>
          {resolvedSubtitle ? (
            <p className={`text-[13px] truncate max-w-full mt-0.5 ${subtitleClass}`}>
              {resolvedSubtitle}
            </p>
          ) : null}
          {resolvedBio ? (
            <p className={`text-xs truncate max-w-full mt-0.5 ${mutedClass}`}>{resolvedBio}</p>
          ) : null}
          {hasContact ? (
            <div className="mt-3.5 flex items-center justify-center gap-2.5">
              {renderDirectContacts()}
            </div>
          ) : null}
        </div>
      );
    }

    if (layout.tier === "sparse") {
      return (
        <div
          className={`flex flex-col items-center justify-center text-center ${blockWrapClass}`}
          style={innerGlassStyle}
        >
          <div className="mb-2">{renderAvatar()}</div>
          <h2 className={`${layout.titleClass} ${titleClass}`}>{mergedProfile.name}</h2>
          {combinedSubBio ? (
            <p className={`text-xs truncate max-w-full mt-0.5 ${subtitleClass}`}>
              {combinedSubBio}
            </p>
          ) : null}
          <div className={`${layout.dividerClass} ${dividerBarClass}`} aria-hidden="true" />
          <div data-card-items-wrap="true" className={layout.itemsWrapClass}>
            {items.map(renderItemChip)}
          </div>
        </div>
      );
    }

    if (layout.tier === "standard") {
      return (
        <div className={blockWrapClass} style={innerGlassStyle}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0 flex-1">
              {renderAvatar()}
              <div className="min-w-0 flex-1">
                <h2 className={`${layout.titleClass} ${titleClass}`}>{mergedProfile.name}</h2>
                {resolvedSubtitle ? (
                  <p className={`text-xs truncate mt-0.5 ${subtitleClass}`}>{resolvedSubtitle}</p>
                ) : null}
                {resolvedBio ? (
                  <p className={`text-xs truncate mt-0.5 ${mutedClass}`}>{resolvedBio}</p>
                ) : null}
              </div>
            </div>
            {hasContact ? (
              <div className="flex items-center gap-1.5 shrink-0">{renderDirectContacts()}</div>
            ) : null}
          </div>
          <div className={`${layout.dividerClass} ${dividerBarClass}`} aria-hidden="true" />
          <div data-card-items-wrap="true" className={layout.itemsWrapClass}>
            {items.map(renderItemChip)}
          </div>
        </div>
      );
    }

    return (
      <div className={blockWrapClass} style={innerGlassStyle}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {renderAvatar()}
            <div className="min-w-0 flex-1">
              <h2 className={`${layout.titleClass} ${titleClass}`}>{mergedProfile.name}</h2>
              {combinedSubBio ? (
                <p className={`text-xs truncate mt-0.5 ${subtitleClass}`}>{combinedSubBio}</p>
              ) : null}
            </div>
          </div>
          {hasContact ? (
            <div className="flex items-center gap-1.5 shrink-0">{renderDirectContacts()}</div>
          ) : null}
        </div>
        <div className={`${layout.dividerClass} ${dividerBarClass}`} aria-hidden="true" />
        <div data-card-items-wrap="true" className={layout.itemsWrapClass}>
          {items.map(renderItemChip)}
        </div>
      </div>
    );
  };

  const controlPillTone = clamped.isLightSurface
    ? "bg-white/85 border-zinc-900/15 text-zinc-800"
    : "bg-zinc-900/80 border-white/15 text-zinc-100";

  const activeBtnTone = "bg-teal-600 text-white shadow-xs";
  const idleBtnTone = clamped.isLightSurface
    ? "text-zinc-700 hover:bg-zinc-900/10"
    : "text-zinc-300 hover:bg-white/10";

  const activeQrResolvedLabel = activeQrItem ? resolveItemLabel(activeQrItem, t) : "";

  return (
    <div
      className={`${flush ? "" : "card-stage-perspective "}w-full flex flex-col ${
        flush ? "h-full items-stretch gap-0" : "items-center gap-3"
      } ${className}`}
    >
      <section
        ref={cardShellRef}
        data-business-card="true"
        data-card-flush={flush ? "true" : "false"}
        data-card-scale={clamped.cardScale}
        data-surface-tone={clamped.resolvedTone}
        data-density-tier={layout.tier}
        data-density-subtier={layout.subtier}
        data-dragging={isDragging ? "true" : "false"}
        data-reduced-motion={reducedMotion ? "true" : "false"}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className={`biz-card-shell relative overflow-hidden w-full ${
          flush ? "h-full flex-1 min-h-[214px]" : `${layout.widthClass} aspect-[5/3] min-h-[214px]`
        } flex flex-col ${outerAlignClass} ${clamped.guardClass}`}
        style={cardShellStyle}
      >
        {clamped.hasCustomBg ? (
          <>
            <img
              src={clamped.cardCustomBg}
              alt=""
              aria-hidden="true"
              data-card-custom-bg="true"
              className="absolute inset-0 w-full h-full object-cover pointer-events-none"
              style={{
                objectPosition: clamped.cardBgPos,
                opacity: clamped.cardBgOpacity / 100,
              }}
            />
            <div
              aria-hidden="true"
              data-card-bg-dim="true"
              className="absolute inset-0 pointer-events-none"
              style={{ background: `rgba(8, 10, 16, ${(clamped.cardBgDim / 100).toFixed(2)})` }}
            />
          </>
        ) : null}

        {!flush ? (
          <div
            aria-hidden="true"
            data-card-sheen="true"
            data-sheen-hidden={motionFrozen ? "true" : "false"}
            className={motionFrozen ? "card-sheen hidden" : "card-sheen"}
            style={motionFrozen ? { display: "none", opacity: 0 } : undefined}
          />
        ) : null}

        {layout.tier === "sparse" && hasContact ? (
          <div className="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 z-20 flex items-center gap-1.5">
            {renderDirectContacts()}
          </div>
        ) : null}

        <div className="relative z-10 w-full">{renderCardBody()}</div>
      </section>

      {showControls ? (
        <div className={`w-full ${layout.widthClass} flex justify-center`}>
          <div
            role="toolbar"
            aria-label={t("card.controls.toolbarLabel")}
            className={`w-fit max-w-full flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1.5 px-2 py-1.5 rounded-2xl border backdrop-blur-xl shadow-lg text-[11px] leading-tight ${controlPillTone}`}
          >
            <div
              role="group"
              aria-label={t("card.controls.scaleLabel")}
              className="flex items-center gap-0.5 shrink-0"
            >
              <span
                className="inline-flex items-center opacity-70 pl-0.5 pr-0.5"
                aria-hidden="true"
              >
                <CardScaleGlyph className="w-3 h-3" />
              </span>
              <button
                type="button"
                data-scale-option="real"
                aria-pressed={clamped.cardScale === "real"}
                onClick={() => handleScaleSelect("real")}
                className={`px-1.5 py-0.5 rounded-full font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  clamped.cardScale === "real" ? activeBtnTone : idleBtnTone
                }`}
              >
                {t("card.controls.scaleReal")}
              </button>
              <button
                type="button"
                data-scale-option="standard"
                aria-pressed={clamped.cardScale === "standard"}
                onClick={() => handleScaleSelect("standard")}
                className={`px-1.5 py-0.5 rounded-full font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  clamped.cardScale === "standard" ? activeBtnTone : idleBtnTone
                }`}
              >
                {t("card.controls.scaleStandard")}
              </button>
              <button
                type="button"
                data-scale-option="large"
                aria-pressed={clamped.cardScale === "large"}
                onClick={() => handleScaleSelect("large")}
                className={`px-1.5 py-0.5 rounded-full font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  clamped.cardScale === "large" ? activeBtnTone : idleBtnTone
                }`}
              >
                {t("card.controls.scaleLarge")}
              </button>
            </div>

            <div
              className={
                layout.isReal ? "hidden" : "hidden sm:block h-3 w-px bg-current opacity-15 shrink-0"
              }
              aria-hidden="true"
            />

            <div
              role="group"
              aria-label={t("card.controls.toneLabel")}
              className="flex items-center gap-0.5 shrink-0"
            >
              <button
                type="button"
                data-tone-option="auto"
                aria-pressed={clamped.surfaceTone === "auto"}
                onClick={() => setToneOverride("auto")}
                className={`px-1.5 py-0.5 rounded-full font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  clamped.surfaceTone === "auto" ? activeBtnTone : idleBtnTone
                }`}
              >
                {t("card.controls.toneAuto")}
              </button>
              <button
                type="button"
                data-tone-option="dark"
                aria-pressed={clamped.surfaceTone === "dark"}
                onClick={() => setToneOverride("dark")}
                className={`px-1.5 py-0.5 rounded-full font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  clamped.surfaceTone === "dark" ? activeBtnTone : idleBtnTone
                }`}
              >
                {t("card.controls.toneDark")}
              </button>
              <button
                type="button"
                data-tone-option="light"
                aria-pressed={clamped.surfaceTone === "light"}
                onClick={() => setToneOverride("light")}
                className={`px-1.5 py-0.5 rounded-full font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  clamped.surfaceTone === "light" ? activeBtnTone : idleBtnTone
                }`}
              >
                {t("card.controls.toneLight")}
              </button>
            </div>

            <div
              className={
                layout.isReal ? "hidden" : "hidden sm:block h-3 w-px bg-current opacity-15 shrink-0"
              }
              aria-hidden="true"
            />

            <div className="flex items-center gap-1 shrink-0">
              <label
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full font-medium transition-colors whitespace-nowrap cursor-pointer ${idleBtnTone}`}
              >
                <PhotoGlyph className="w-3 h-3" />
                <span>
                  {clamped.hasCustomBg ? t("card.controls.changeBg") : t("card.controls.uploadBg")}
                </span>
                <input type="file" accept="image/*" onChange={handleBgUpload} className="sr-only" />
              </label>
              {clamped.hasCustomBg ? (
                <button
                  type="button"
                  data-clear-bg="true"
                  aria-label={t("card.controls.clearBg")}
                  title={t("card.controls.clearBg")}
                  onClick={handleClearBg}
                  className="w-5 h-5 rounded-full inline-flex items-center justify-center bg-rose-500/20 text-rose-400 hover:bg-rose-500/30 transition-colors cursor-pointer"
                >
                  <CloseGlyph className="w-3 h-3" />
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <BusinessCardQrModal
        item={activeQrItem}
        resolvedLabel={activeQrResolvedLabel}
        t={t}
        triggerElement={activeQrTrigger}
        onClose={() => setActiveQrItem(null)}
        onCopyHandle={copyPrivacySafe}
        onSaved={(label) => showToast(t("card.qr.savedToast", { label }))}
      />

      <BusinessCardToast message={toastMessage} />
    </div>
  );
}
