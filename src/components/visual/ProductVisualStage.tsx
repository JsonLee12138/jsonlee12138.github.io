import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { ProductVisualSlot, VisualSlotType } from "../../lib/products";

export interface RiveInstance {
  cleanup?: () => void;
}

export type RiveLoader = (options: {
  canvas: HTMLCanvasElement;
  src: string;
}) => Promise<RiveInstance | void>;

export interface ProductVisualStageProps {
  name: string;
  alt: string;
  screenshotDark: string;
  screenshotLight?: string;
  visualSlot?: ProductVisualSlot;
  riveLoader?: RiveLoader;
  className?: string;
  priority?: boolean;
}

export type DocumentTheme = "dark" | "light";

export interface StageSurfaceAndMedia {
  useLightAsset: boolean;
  surface: DocumentTheme;
  activeScreenshot: string;
  fallbackPoster: string;
}

export interface VisualStageModeResolution {
  canAttemptRive: boolean;
  canRenderVideo: boolean;
  activeMode: "rive" | "video-sequence" | "css-specular" | "static-fallback";
}

export function normalizeAspectRatio(raw?: string): string {
  if (!raw) return "16 / 10";
  const cleaned = raw.trim();
  if (/^\d+(\.\d+)?\s*\/\s*\d+(\.\d+)?$/.test(cleaned)) {
    return cleaned.replace(/\s*\/\s*/, " / ");
  }
  return "16 / 10";
}

export function resolveStageSurfaceAndMedia(options: {
  theme: DocumentTheme;
  screenshotDark: string;
  screenshotLight?: string;
  poster?: string;
}): StageSurfaceAndMedia {
  const { theme, screenshotDark, screenshotLight, poster } = options;
  const useLightAsset = theme === "light" && Boolean(screenshotLight);
  const activeScreenshot = useLightAsset && screenshotLight ? screenshotLight : screenshotDark;
  const fallbackPoster =
    useLightAsset && screenshotLight ? screenshotLight : poster || activeScreenshot;

  return {
    useLightAsset,
    surface: useLightAsset ? "light" : "dark",
    activeScreenshot,
    fallbackPoster,
  };
}

export function resolveVisualStageMode(options: {
  slotType: VisualSlotType;
  slotSrc?: string;
  reducedMotion: boolean;
  hasRiveLoader: boolean;
  riveReady: boolean;
  riveFailed: boolean;
  videoFailed: boolean;
}): VisualStageModeResolution {
  const { slotType, slotSrc, reducedMotion, hasRiveLoader, riveReady, riveFailed, videoFailed } =
    options;

  const canAttemptRive =
    slotType === "rive" && !reducedMotion && Boolean(slotSrc) && !riveFailed && hasRiveLoader;
  const canRenderVideo =
    slotType === "video-sequence" && !reducedMotion && Boolean(slotSrc) && !videoFailed;

  const activeMode =
    canAttemptRive && riveReady
      ? "rive"
      : canRenderVideo
        ? "video-sequence"
        : slotType === "css-specular"
          ? "css-specular"
          : "static-fallback";

  return {
    canAttemptRive,
    canRenderVideo,
    activeMode,
  };
}

export function readDocumentStageTheme(): DocumentTheme {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function readReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function resolveGlobalRiveLoader(): RiveLoader | undefined {
  if (typeof globalThis === "undefined") return undefined;
  const host = globalThis as { __productVisualRiveLoader?: RiveLoader };
  return typeof host.__productVisualRiveLoader === "function"
    ? host.__productVisualRiveLoader
    : undefined;
}

export function ProductVisualStage({
  name,
  alt,
  screenshotDark,
  screenshotLight,
  visualSlot,
  riveLoader,
  className = "",
  priority = false,
}: ProductVisualStageProps) {
  const slotType: VisualSlotType = visualSlot?.type ?? "css-specular";
  const aspectRatio = normalizeAspectRatio(visualSlot?.aspectRatio);
  const slotSrc = visualSlot?.src;
  const poster = visualSlot?.poster;

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [theme, setTheme] = useState<DocumentTheme>("light");
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [globalRiveLoader, setGlobalRiveLoader] = useState<RiveLoader | undefined>(undefined);
  const [inView, setInView] = useState<boolean>(false);
  const [riveReady, setRiveReady] = useState<boolean>(false);
  const [riveFailed, setRiveFailed] = useState<boolean>(false);
  const [videoFailed, setVideoFailed] = useState<boolean>(false);

  useEffect(() => {
    setTheme(readDocumentStageTheme());
    setReducedMotion(readReducedMotion());
    setGlobalRiveLoader(() => resolveGlobalRiveLoader());

    const observer = new MutationObserver(() => {
      setTheme(readDocumentStageTheme());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    const mediaQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    const handleMotionChange = () => {
      setReducedMotion(Boolean(mediaQuery?.matches));
    };
    mediaQuery?.addEventListener("change", handleMotionChange);

    return () => {
      observer.disconnect();
      mediaQuery?.removeEventListener("change", handleMotionChange);
    };
  }, []);

  const activeRiveLoader = riveLoader ?? globalRiveLoader;
  const { useLightAsset, surface, fallbackPoster } = resolveStageSurfaceAndMedia({
    theme,
    screenshotDark,
    screenshotLight,
    poster,
  });
  const { canAttemptRive, canRenderVideo, activeMode } = resolveVisualStageMode({
    slotType,
    slotSrc,
    reducedMotion,
    hasRiveLoader: Boolean(activeRiveLoader),
    riveReady,
    riveFailed,
    videoFailed,
  });

  useEffect(() => {
    setRiveReady(false);
    setRiveFailed(false);
    setVideoFailed(false);
  }, [slotType, slotSrc, activeRiveLoader]);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || (slotType !== "rive" && slotType !== "video-sequence")) {
      return;
    }

    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setInView(entry.isIntersecting);
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(node);

    return () => {
      observer.disconnect();
    };
  }, [slotType]);

  useEffect(() => {
    if (slotType !== "rive" || !inView || reducedMotion || !slotSrc || !canAttemptRive) {
      return;
    }

    const canvas = canvasRef.current;
    if (!activeRiveLoader || !canvas) {
      return;
    }

    let cancelled = false;
    let instance: RiveInstance | void;

    activeRiveLoader({ canvas, src: slotSrc })
      .then((created) => {
        if (cancelled) {
          created?.cleanup?.();
          return;
        }
        instance = created;
        setRiveReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setRiveFailed(true);
        }
      });

    return () => {
      cancelled = true;
      instance?.cleanup?.();
    };
  }, [slotType, inView, reducedMotion, slotSrc, activeRiveLoader, canAttemptRive]);

  useEffect(() => {
    if (slotType !== "video-sequence") return;
    const video = videoRef.current;
    if (!video || reducedMotion || videoFailed || !slotSrc) return;

    const syncPlayback = () => {
      const shouldPlay = inView && document.visibilityState === "visible";
      if (shouldPlay) {
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(() => {
            // Autoplay blocked or unavailable; keep poster/frame without throwing
          });
        }
      } else {
        video.pause();
      }
    };

    syncPlayback();
    document.addEventListener("visibilitychange", syncPlayback);
    return () => {
      document.removeEventListener("visibilitychange", syncPlayback);
      video.pause();
    };
  }, [slotType, slotSrc, inView, reducedMotion, videoFailed]);

  const stageStyle: CSSProperties = {
    aspectRatio,
  };

  const frameClasses = useLightAsset
    ? "bg-[#f2f2ee] border border-plat-frame shadow-[inset_1px_1px_0_var(--plat-shadow),inset_-1px_-1px_0_var(--plat-highlight)]"
    : "bg-[#14171d] border border-plat-frame shadow-[inset_1px_1px_0_rgba(0,0,0,0.68),inset_-1px_-1px_0_var(--plat-highlight)]";

  const mediaMotionClass = reducedMotion
    ? ""
    : "transition-transform duration-300 ease-out group-hover:scale-[1.012]";

  return (
    <div
      ref={containerRef}
      data-visual-stage={slotType}
      data-visual-mode={activeMode}
      data-stage-surface={surface}
      data-product-name={name}
      data-platinum-frame="true"
      style={stageStyle}
      className={`relative w-full overflow-hidden rounded-[2px] transition-colors duration-200 ${frameClasses} ${className}`.trim()}
    >
      {canAttemptRive && (
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={alt}
          aria-hidden={!riveReady || undefined}
          className={`absolute inset-0 h-full w-full ${riveReady ? "opacity-100" : "pointer-events-none opacity-0"}`}
        />
      )}

      {canRenderVideo ? (
        <video
          ref={videoRef}
          src={slotSrc}
          poster={fallbackPoster}
          muted
          loop
          playsInline
          preload="none"
          aria-label={alt}
          onError={() => setVideoFailed(true)}
          className={`relative z-0 h-full w-full object-contain ${mediaMotionClass}`.trim()}
        />
      ) : (
        (!canAttemptRive || !riveReady) && (
          <img
            src={fallbackPoster}
            alt={alt}
            loading="eager"
            decoding={priority ? "sync" : "async"}
            fetchPriority={priority ? "high" : "auto"}
            className={`relative z-0 h-full w-full object-contain ${mediaMotionClass}`.trim()}
          />
        )
      )}
    </div>
  );
}
