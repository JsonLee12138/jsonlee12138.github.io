import { describe, expect, it } from "vitest";
import { GET, prerender } from "../src/pages/api/health";

describe("GET /api/health", () => {
  it("disables prerendering to preserve hybrid Worker output", () => {
    expect(prerender).toBe(false);
  });

  it("returns 200 JSON with no-store cache control", async () => {
    const response = await GET({} as Parameters<typeof GET>[0]);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Type")).toContain("application/json");
    const payload = (await response.json()) as { ok: boolean; service: string };
    expect(payload.ok).toBe(true);
    expect(payload.service).toBe("jsonlee-blog");
  });
});
