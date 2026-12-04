import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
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

function readTheme(): DocumentTheme {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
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

function buildRestSpecularGradient(useLightAsset: boolean): string {
  return `linear-gradient(135deg, rgba(255, 255, 255, ${useLightAsset ? "0.18" : "0.075"}) 0%, rgba(255, 255, 255, 0.015) 38%, transparent 64%)`;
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
  const specularRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [theme, setTheme] = useState<DocumentTheme>("dark");
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [globalRiveLoader, setGlobalRiveLoader] = useState<RiveLoader | undefined>(undefined);
  const [inView, setInView] = useState<boolean>(false);
  const [riveReady, setRiveReady] = useState<boolean>(false);
  const [riveFailed, setRiveFailed] = useState<boolean>(false);
  const [videoFailed, setVideoFailed] = useState<boolean>(false);

  useEffect(() => {
    setTheme(readTheme());
    setReducedMotion(readReducedMotion());
    setGlobalRiveLoader(() => resolveGlobalRiveLoader());

    const observer = new MutationObserver(() => {
      setTheme(readTheme());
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

  useEffect(() => {
    if (specularRef.current) {
      specularRef.current.style.background = buildRestSpecularGradient(useLightAsset);
    }
  }, [useLightAsset]);

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (reducedMotion || slotType !== "css-specular" || !specularRef.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
    specularRef.current.style.background = `radial-gradient(560px circle at ${x}% ${y}%, rgba(255, 255, 255, ${useLightAsset ? "0.28" : "0.11"}), transparent 58%)`;
  }

  function handlePointerLeave() {
    if (!specularRef.current) return;
    specularRef.current.style.background = buildRestSpecularGradient(useLightAsset);
  }

  const stageStyle: CSSProperties = {
    aspectRatio,
  };

  const frameClasses = useLightAsset
    ? "bg-[#f4f4f6] border border-black/12 shadow-[0_18px_48px_-22px_rgba(9,9,11,0.14),inset_0_1px_0_0_rgba(255,255,255,0.9)]"
    : "bg-[#050507] border border-white/14 border-t-white/26 shadow-[0_24px_64px_-24px_rgba(0,0,0,0.94),inset_0_1px_0_0_rgba(255,255,255,0.2)]";

  return (
    <div
      ref={containerRef}
      data-visual-stage={slotType}
      data-visual-mode={activeMode}
      data-stage-surface={surface}
      data-product-name={name}
      style={stageStyle}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`relative w-full overflow-hidden rounded-xl transition-colors duration-200 ${frameClasses} ${className}`.trim()}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 z-20 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
      />

      {!reducedMotion && slotType === "css-specular" && (
        <div
          ref={specularRef}
          aria-hidden="true"
          style={{ background: buildRestSpecularGradient(useLightAsset) }}
          className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-200"
        />
      )}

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
          className="relative z-0 h-full w-full object-contain"
        />
      ) : (
        (!canAttemptRive || !riveReady) && (
          <img
            src={fallbackPoster}
            alt={alt}
            loading="eager"
            decoding={priority ? "sync" : "async"}
            fetchPriority={priority ? "high" : "auto"}
            className="relative z-0 h-full w-full object-contain"
          />
        )
      )}
    </div>
  );
}
