export type EditorialMediaKind = "video" | "embed" | "gif" | "image";

export type EditorialEmbedProvider = "youtube" | "bilibili" | "vimeo";

export interface ResolvedEditorialMedia {
  kind: EditorialMediaKind;
  src: string;
  mimeType?: string;
  provider?: EditorialEmbedProvider;
  embedUrl?: string;
}

const DIRECT_VIDEO_MIME_MAP: Readonly<Record<string, string>> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  ogv: "video/ogg",
  ogg: "video/ogg",
  mov: "video/quicktime",
};

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const BILIBILI_BV_RE = /\/video\/(BV[0-9A-Za-z]+)/;
const VIMEO_ID_RE = /\/(?:video\/)?(\d+)(?:\/|$)/;

function isSafeEditorialSrc(raw: string): boolean {
  if (!raw) return false;
  if (raw.startsWith("/") && !raw.startsWith("//")) {
    return true;
  }
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function extractExtension(raw: string): string {
  const withoutHash = raw.split("#")[0] ?? "";
  const withoutQuery = withoutHash.split("?")[0] ?? "";
  const lastSegment = withoutQuery.split("/").pop() ?? "";
  const dotIndex = lastSegment.lastIndexOf(".");
  if (dotIndex < 0) return "";
  return lastSegment.slice(dotIndex + 1).toLowerCase();
}

function resolveYouTubeId(parsed: URL): string | null {
  const host = parsed.hostname.toLowerCase();
  if (host === "youtu.be") {
    const candidate = parsed.pathname.split("/").filter(Boolean)[0] ?? "";
    return YOUTUBE_ID_RE.test(candidate) ? candidate : null;
  }
  if (
    host === "youtube.com" ||
    host === "www.youtube.com" ||
    host === "m.youtube.com" ||
    host === "www.youtube-nocookie.com"
  ) {
    const vParam = parsed.searchParams.get("v");
    if (vParam && YOUTUBE_ID_RE.test(vParam)) {
      return vParam;
    }
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (
      (parts[0] === "embed" || parts[0] === "shorts") &&
      parts[1] &&
      YOUTUBE_ID_RE.test(parts[1])
    ) {
      return parts[1];
    }
  }
  return null;
}

function resolveVideoEmbed(parsed: URL, src: string): ResolvedEditorialMedia | null {
  const host = parsed.hostname.toLowerCase();

  const youtubeId = resolveYouTubeId(parsed);
  if (youtubeId) {
    return {
      kind: "embed",
      src,
      provider: "youtube",
      embedUrl: `https://www.youtube-nocookie.com/embed/${youtubeId}`,
    };
  }

  if (host === "bilibili.com" || host === "www.bilibili.com" || host === "m.bilibili.com") {
    const match = BILIBILI_BV_RE.exec(parsed.pathname);
    if (match?.[1]) {
      return {
        kind: "embed",
        src,
        provider: "bilibili",
        embedUrl: `https://player.bilibili.com/player.html?bvid=${match[1]}&page=1&high_quality=1&autoplay=0`,
      };
    }
  }

  if (host === "vimeo.com" || host === "www.vimeo.com" || host === "player.vimeo.com") {
    const match = VIMEO_ID_RE.exec(parsed.pathname);
    if (match?.[1]) {
      return {
        kind: "embed",
        src,
        provider: "vimeo",
        embedUrl: `https://player.vimeo.com/video/${match[1]}`,
      };
    }
  }

  return null;
}

export function resolveEditorialMedia(rawSrc: string): ResolvedEditorialMedia {
  const src = rawSrc.trim();
  if (!isSafeEditorialSrc(src)) {
    return { kind: "image", src: "" };
  }

  const ext = extractExtension(src);
  const videoMime = DIRECT_VIDEO_MIME_MAP[ext];
  if (videoMime) {
    return { kind: "video", src, mimeType: videoMime };
  }
  if (ext === "gif") {
    return { kind: "gif", src };
  }

  if (src.startsWith("http://") || src.startsWith("https://")) {
    try {
      const parsed = new URL(src);
      const embed = resolveVideoEmbed(parsed, src);
      if (embed) {
        return embed;
      }
    } catch {
      return { kind: "image", src: "" };
    }
  }

  return { kind: "image", src };
}
