import { describe, expect, it } from "vitest";
import { isExternalHttpHref, mergeExternalRel } from "../src/lib/external-links";

describe("external link helpers", () => {
  it("classifies third-party and sibling-product HTTP URLs as external", () => {
    for (const url of [
      "https://handy.computer/",
      "https://upscayl.org/",
      "https://anarlog.so",
      "https://github.com/JsonLee12138/jsonlee12138.github.io/issues/new?template=weekly-submission.yml",
      "http://example.com/demo",
      "//example.com/protocol-relative",
      "https://ruum.jsonlee12138.com/",
      "https://tuulik.jsonlee12138.com/",
    ]) {
      expect(isExternalHttpHref(url), url).toBe(true);
    }
  });

  it("keeps same-host, relative, hash, and non-HTTP URLs internal", () => {
    for (const url of [
      "",
      "   ",
      undefined,
      null,
      "#1-ruum",
      "/zh/weekly/rss.xml",
      "/products/ruum",
      "https://jsonlee12138.com/weekly",
      "https://www.jsonlee12138.com/zh",
      "mailto:hi@example.com",
      "tel:+1234567890",
      "javascript:alert(1)",
    ]) {
      expect(isExternalHttpHref(url), String(url)).toBe(false);
    }
  });

  it("merges noopener and noreferrer into rel without duplicates", () => {
    expect(mergeExternalRel()).toBe("noopener noreferrer");
    expect(mergeExternalRel("")).toBe("noopener noreferrer");
    expect(mergeExternalRel("nofollow")).toBe("nofollow noopener noreferrer");
    expect(mergeExternalRel("noopener external noopener")).toBe("noopener external noreferrer");
  });
});
