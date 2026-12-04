import { describe, expect, it, vi } from "vitest";

const { mockHandle } = vi.hoisted(() => ({
  mockHandle: vi.fn(async () => new Response("astro-ok", { status: 200 })),
}));

vi.mock("@astrojs/cloudflare/handler", () => ({
  handle: mockHandle,
}));

import worker, { isAdminBlockedPath } from "../src/worker";

describe("Cloudflare Worker entrypoint", () => {
  it("identifies /admin and /admin/* paths", () => {
    expect(isAdminBlockedPath("/admin")).toBe(true);
    expect(isAdminBlockedPath("/admin/")).toBe(true);
    expect(isAdminBlockedPath("/admin/login")).toBe(true);
    expect(isAdminBlockedPath("/administrator")).toBe(false);
    expect(isAdminBlockedPath("/")).toBe(false);
  });

  it("returns 404 with noindex and no-store for /admin and /admin/*", async () => {
    const env = {} as Env;
    const ctx = {} as ExecutionContext;

    for (const path of ["/admin", "/admin/test"]) {
      const res = await worker.fetch(new Request(`https://jsonlee12138.com${path}`), env, ctx);
      expect(res.status).toBe(404);
      expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
    expect(mockHandle).not.toHaveBeenCalled();
  });

  it("delegates non-admin requests to @astrojs/cloudflare/handler", async () => {
    const env = {} as Env;
    const ctx = {} as ExecutionContext;
    const req = new Request("https://jsonlee12138.com/api/health");

    const res = await worker.fetch(req, env, ctx);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("astro-ok");
    expect(mockHandle).toHaveBeenCalledWith(req, env, ctx);
  });
});
