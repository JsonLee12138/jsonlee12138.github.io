import { describe, expect, it } from "vitest";
import { resolveEditorialMedia } from "../src/lib/editorial-media";

describe("resolveEditorialMedia", () => {
  it("detects direct HTML5 video URLs with optional query strings", () => {
    expect(resolveEditorialMedia("https://handy.computer/handy-video.mp4")).toEqual({
      kind: "video",
      src: "https://handy.computer/handy-video.mp4",
      mimeType: "video/mp4",
    });

    expect(resolveEditorialMedia("/media/demo.webm?v=2")).toEqual({
      kind: "video",
      src: "/media/demo.webm?v=2",
      mimeType: "video/webm",
    });

    expect(resolveEditorialMedia("https://example.com/clip.MOV#t=5")).toEqual({
      kind: "video",
      src: "https://example.com/clip.MOV#t=5",
      mimeType: "video/quicktime",
    });
  });

  it("detects animated GIF paths and URLs", () => {
    expect(resolveEditorialMedia("/images/weekly/001/anarlog-demo.gif")).toEqual({
      kind: "gif",
      src: "/images/weekly/001/anarlog-demo.gif",
    });

    expect(resolveEditorialMedia("https://example.com/demo.gif?raw=1")).toEqual({
      kind: "gif",
      src: "https://example.com/demo.gif?raw=1",
    });
  });

  it("maps YouTube, Bilibili, and Vimeo URLs to privacy-friendly embeds", () => {
    expect(resolveEditorialMedia("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toEqual({
      kind: "embed",
      src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      provider: "youtube",
      embedUrl: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    });

    expect(resolveEditorialMedia("https://youtu.be/dQw4w9WgXcQ")).toEqual({
      kind: "embed",
      src: "https://youtu.be/dQw4w9WgXcQ",
      provider: "youtube",
      embedUrl: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    });

    expect(resolveEditorialMedia("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toEqual({
      kind: "embed",
      src: "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      provider: "youtube",
      embedUrl: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    });

    expect(resolveEditorialMedia("https://www.bilibili.com/video/BV1xx411c7mD/")).toEqual({
      kind: "embed",
      src: "https://www.bilibili.com/video/BV1xx411c7mD/",
      provider: "bilibili",
      embedUrl:
        "https://player.bilibili.com/player.html?bvid=BV1xx411c7mD&page=1&high_quality=1&autoplay=0",
    });

    expect(resolveEditorialMedia("https://vimeo.com/123456789")).toEqual({
      kind: "embed",
      src: "https://vimeo.com/123456789",
      provider: "vimeo",
      embedUrl: "https://player.vimeo.com/video/123456789",
    });
  });

  it("keeps standard image URLs as images", () => {
    expect(resolveEditorialMedia("/images/products/ruum-light.webp")).toEqual({
      kind: "image",
      src: "/images/products/ruum-light.webp",
    });

    expect(resolveEditorialMedia("https://example.com/photo.png")).toEqual({
      kind: "image",
      src: "https://example.com/photo.png",
    });
  });

  it("rejects unsafe or protocol-relative URLs", () => {
    expect(resolveEditorialMedia("javascript:alert(1)").src).toBe("");
    expect(resolveEditorialMedia("data:image/svg+xml,<svg/>").src).toBe("");
    expect(resolveEditorialMedia("//evil.example/video.mp4").src).toBe("");
    expect(resolveEditorialMedia("   ").src).toBe("");
  });
});
