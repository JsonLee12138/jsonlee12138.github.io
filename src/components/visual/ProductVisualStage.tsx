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

type DocumentTheme = "dark" | "light";

function normalizeAspectRatio(raw?: string): string {
  if (!raw) return "16 / 10";
  const cleaned = raw.trim();
  if (/^\d+(\.\d+)?\s*\/\s*\d+(\.\d+)?$/.test(cleaned)) {
    return cleaned.replace(/\s*\/\s*/, " / ");
  }
  return "16 / 10";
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

  const [theme, setTheme] = useState<DocumentTheme>("dark");
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [inView, setInView] = useState<boolean>(false);
  const [riveReady, setRiveReady] = useState<boolean>(false);
  const [riveFailed, setRiveFailed] = useState<boolean>(false);
  const [videoFailed, setVideoFailed] = useState<boolean>(false);
  const [pointer, setPointer] = useState<{ x: number; y: number; active: boolean }>({
    x: 50,
    y: 35,
    active: false,
  });

  useEffect(() => {
    setTheme(readTheme());
    setReducedMotion(readReducedMotion());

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
    setRiveReady(false);
    setRiveFailed(false);

    if (slotType !== "rive" || !inView || reducedMotion || !slotSrc) {
      return;
    }

    const loader = riveLoader ?? resolveGlobalRiveLoader();
    const canvas = canvasRef.current;
    if (!loader || !canvas) {
      return;
    }

    let cancelled = false;
    let instance: RiveInstance | void;

    loader({ canvas, src: slotSrc })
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
  }, [slotType, inView, reducedMotion, slotSrc, riveLoader]);

  useEffect(() => {
    if (slotType !== "video-sequence") return;
    const video = videoRef.current;
    if (!video || reducedMotion || videoFailed) return;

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
  }, [slotType, inView, reducedMotion, videoFailed]);

  const useLightAsset = theme === "light" && Boolean(screenshotLight);
  const activeScreenshot = useLightAsset && screenshotLight ? screenshotLight : screenshotDark;
  const fallbackPoster =
    useLightAsset && screenshotLight ? screenshotLight : poster || activeScreenshot;

  const canAttemptRive =
    slotType === "rive" &&
    !reducedMotion &&
    Boolean(slotSrc) &&
    !riveFailed &&
    Boolean(riveLoader ?? resolveGlobalRiveLoader());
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

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (reducedMotion || slotType !== "css-specular") return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
    setPointer({ x, y, active: true });
  }

  function handlePointerLeave() {
    setPointer((prev) => ({ ...prev, active: false }));
  }

  const stageStyle: CSSProperties = {
    aspectRatio,
  };

  const specularOverlayStyle: CSSProperties = {
    background: pointer.active
      ? `radial-gradient(560px circle at ${pointer.x}% ${pointer.y}%, rgba(255, 255, 255, ${useLightAsset ? "0.28" : "0.11"}), transparent 58%)`
      : `linear-gradient(135deg, rgba(255, 255, 255, ${useLightAsset ? "0.18" : "0.075"}) 0%, rgba(255, 255, 255, 0.015) 38%, transparent 64%)`,
  };

  const frameClasses = useLightAsset
    ? "bg-[#f4f4f6] border border-black/12 shadow-[0_18px_48px_-22px_rgba(9,9,11,0.14),inset_0_1px_0_0_rgba(255,255,255,0.9)]"
    : "bg-[#050507] border border-white/14 border-t-white/26 shadow-[0_24px_64px_-24px_rgba(0,0,0,0.94),inset_0_1px_0_0_rgba(255,255,255,0.2)]";

  return (
    <div
      ref={containerRef}
      data-visual-stage={slotType}
      data-visual-mode={activeMode}
      data-stage-surface={useLightAsset ? "light" : "dark"}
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
          aria-hidden="true"
          style={specularOverlayStyle}
          className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-200"
        />
      )}

      {canAttemptRive && (
        <canvas
          ref={canvasRef}
          aria-label={alt}
          className={`absolute inset-0 h-full w-full ${riveReady ? "opacity-100" : "opacity-0 pointer-events-none"}`}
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
