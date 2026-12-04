import { describe, expect, it, vi } from "vitest";
import type { BlogEnv } from "../src/lib/db/env";
import {
  HEADER_PRESENCE_AUTH_USER,
  HEADER_PRESENCE_IP_HASH,
  PRESENCE_ROOM_NAME,
  computePresenceIpHash,
  handlePresenceUpgrade,
  isAllowedPresenceOrigin,
  stripPresenceHeaders,
} from "../src/lib/presence/upgrade";

const { mockHandle } = vi.hoisted(() => ({
  mockHandle: vi.fn(async () => new Response("astro-ok", { status: 200 })),
}));

vi.mock("@astrojs/cloudflare/handler", () => ({
  handle: mockHandle,
}));

import worker from "../src/worker";

function createMockNamespace() {
  const calls: Request[] = [];
  const idFromName = vi.fn((name: string) => ({ toString: () => `id:${name}` }) as DurableObjectId);
  const stubFetch = vi.fn(async (req: Request) => {
    calls.push(req);
    return new Response("ws-upgraded", {
      status: 200,
      headers: { "X-Forwarded-Room": PRESENCE_ROOM_NAME },
    });
  });
  const get = vi.fn(() => ({ fetch: stubFetch }) as unknown as DurableObjectStub);
  const namespace = { idFromName, get } as unknown as DurableObjectNamespace;

  return { namespace, calls, idFromName, get, stubFetch };
}

describe("Presence WebSocket upgrade & header anti-spoofing", () => {
  it("validates Origin whitelist for SITE_ORIGIN and allows localhost only on dev requests", () => {
    expect(
      isAllowedPresenceOrigin(
        "https://jsonlee12138.com",
        "https://jsonlee12138.com",
        "https://jsonlee12138.com/api/presence/ws",
      ),
    ).toBe(true);
    expect(
      isAllowedPresenceOrigin(
        "http://localhost:4321",
        "https://jsonlee12138.com",
        "http://localhost:8787/api/presence/ws",
      ),
    ).toBe(true);
    expect(
      isAllowedPresenceOrigin(
        "http://127.0.0.1:8787",
        "https://jsonlee12138.com",
        "http://127.0.0.1:8787/api/presence/ws",
      ),
    ).toBe(true);

    // Production request must reject localhost origins
    expect(
      isAllowedPresenceOrigin(
        "http://localhost:3000",
        "https://jsonlee12138.com",
        "https://jsonlee12138.com/api/presence/ws",
      ),
    ).toBe(false);
    expect(
      isAllowedPresenceOrigin(
        "http://127.0.0.1:8787",
        "https://jsonlee12138.com",
        "https://jsonlee12138.com/api/presence/ws",
      ),
    ).toBe(false);

    expect(isAllowedPresenceOrigin(null, "https://jsonlee12138.com")).toBe(false);
    expect(isAllowedPresenceOrigin("null", "https://jsonlee12138.com")).toBe(false);
    expect(isAllowedPresenceOrigin("https://evil.com", "https://jsonlee12138.com")).toBe(false);
    expect(
      isAllowedPresenceOrigin(
        "http://localhost.evil.com:4321",
        "https://jsonlee12138.com",
        "http://localhost:8787/api/presence/ws",
      ),
    ).toBe(false);
  });

  it("rejects non-GET, missing Upgrade: websocket, and non-whitelisted Origins", async () => {
    const { namespace } = createMockNamespace();
    const env: BlogEnv = {
      CURSOR_ROOM: namespace,
      SITE_ORIGIN: "https://jsonlee12138.com",
    };

    const postRes = await handlePresenceUpgrade(
      new Request("https://jsonlee12138.com/api/presence/ws", {
        method: "POST",
        headers: { Upgrade: "websocket", Origin: "https://jsonlee12138.com" },
      }),
      env,
    );
    expect(postRes.status).toBe(405);

    const noUpgradeRes = await handlePresenceUpgrade(
      new Request("https://jsonlee12138.com/api/presence/ws", {
        headers: { Origin: "https://jsonlee12138.com" },
      }),
      env,
    );
    expect(noUpgradeRes.status).toBe(426);

    const badOriginRes = await handlePresenceUpgrade(
      new Request("https://jsonlee12138.com/api/presence/ws", {
        headers: { Upgrade: "websocket", Origin: "https://attacker.example" },
      }),
      env,
    );
    expect(badOriginRes.status).toBe(403);

    const prodLocalhostOriginRes = await handlePresenceUpgrade(
      new Request("https://jsonlee12138.com/api/presence/ws", {
        headers: { Upgrade: "websocket", Origin: "http://localhost:3000" },
      }),
      env,
    );
    expect(prodLocalhostOriginRes.status).toBe(403);
  });

  it("strips all mixed-case inbound x-presence-* headers before forwarding to DO", async () => {
    const headers = new Headers({
      Upgrade: "websocket",
      Origin: "https://jsonlee12138.com",
      "X-Presence-Auth-User": '{"userId":"spoofed","displayName":"Admin"}',
      "x-presence-ip-hash": "0000000000000000",
      "X-PRESENCE-SPOOF": "true",
      "X-Custom-Keep": "ok",
    });

    const stripped = stripPresenceHeaders(headers);
    expect(stripped.has("X-Presence-Auth-User")).toBe(false);
    expect(stripped.has("x-presence-ip-hash")).toBe(false);
    expect(stripped.has("X-PRESENCE-SPOOF")).toBe(false);
    expect(stripped.get("X-Custom-Keep")).toBe("ok");

    const { namespace, calls, idFromName } = createMockNamespace();
    const env: BlogEnv = {
      CURSOR_ROOM: namespace,
      SITE_ORIGIN: "https://jsonlee12138.com",
      IP_HASH_SECRET: "unit-test-secret",
    };

    const req = new Request("https://jsonlee12138.com/api/presence/ws", {
      headers: {
        Upgrade: "WebSocket",
        Origin: "https://jsonlee12138.com",
        "CF-Connecting-IP": "203.0.113.42",
        "X-Presence-Auth-User": '{"userId":"evil","displayName":"FakeOwner"}',
        "x-presence-ip-hash": "deadbeefdeadbeef",
        "X-PRESENCE-EXTRA": "spoof",
      },
    });

    const res = await handlePresenceUpgrade(req, env);
    expect(res.status).toBe(200);
    expect(idFromName).toHaveBeenCalledWith(PRESENCE_ROOM_NAME);
    expect(calls).toHaveLength(1);

    const forwarded = calls[0].headers;
    const expectedHash = await computePresenceIpHash("203.0.113.42", "unit-test-secret");
    expect(expectedHash).toMatch(/^[0-9a-f]{16}$/);
    expect(forwarded.get(HEADER_PRESENCE_IP_HASH)).toBe(expectedHash);
    expect(forwarded.get(HEADER_PRESENCE_AUTH_USER)).toBeNull();
    expect(forwarded.get("X-PRESENCE-EXTRA")).toBeNull();
  });

  it("injects X-Presence-Auth-User only when server session resolver succeeds", async () => {
    const { namespace, calls } = createMockNamespace();
    const env: BlogEnv = {
      CURSOR_ROOM: namespace,
      SITE_ORIGIN: "https://jsonlee12138.com",
      IP_HASH_SECRET: "unit-test-secret",
    };

    await handlePresenceUpgrade(
      new Request("http://localhost:4321/api/presence/ws", {
        headers: {
          Upgrade: "websocket",
          Origin: "http://localhost:4321",
          "X-Presence-Auth-User": '{"userId":"spoof","displayName":"Spoof"}',
        },
      }),
      env,
      {
        resolveAuthUser: async () => ({ userId: "usr_01", displayName: "Json\u200BLee" }),
      },
    );

    expect(calls).toHaveLength(1);
    expect(calls[0].headers.get(HEADER_PRESENCE_AUTH_USER)).toBe(
      JSON.stringify({ userId: "usr_01", displayName: "JsonLee" }),
    );
  });

  it("returns 503 when CURSOR_ROOM binding is missing", async () => {
    const res = await handlePresenceUpgrade(
      new Request("https://jsonlee12138.com/api/presence/ws", {
        headers: { Upgrade: "websocket", Origin: "https://jsonlee12138.com" },
      }),
      { SITE_ORIGIN: "https://jsonlee12138.com" },
    );
    expect(res.status).toBe(503);
  });

  it("intercepts /api/presence/ws in Worker fetch before Astro handle()", async () => {
    mockHandle.mockClear();
    const { namespace, idFromName } = createMockNamespace();
    const env = {
      CURSOR_ROOM: namespace,
      SITE_ORIGIN: "https://jsonlee12138.com",
    } as unknown as Env;

    const res = await worker.fetch(
      new Request("https://jsonlee12138.com/api/presence/ws", {
        headers: { Upgrade: "websocket", Origin: "https://jsonlee12138.com" },
      }),
      env,
      {} as ExecutionContext,
    );

    expect(res.status).toBe(200);
    expect(idFromName).toHaveBeenCalledWith(PRESENCE_ROOM_NAME);
    expect(mockHandle).not.toHaveBeenCalled();
  });
});
