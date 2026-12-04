import { handle } from "@astrojs/cloudflare/handler";
import type { BlogEnv } from "./lib/db/env";
import { runScheduledMaintenance } from "./lib/moderation/scheduled";
import { handlePresenceUpgrade, type PresenceUpgradeEnv } from "./lib/presence/upgrade";
import { resolvePresenceAuthUser } from "./lib/security/session";

export { CursorRoom } from "./durable-objects/cursor-room";

export function isAdminBlockedPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (isAdminBlockedPath(url.pathname)) {
      return new Response("Not Found", {
        status: 404,
        headers: {
          "X-Robots-Tag": "noindex",
          "Cache-Control": "no-store",
        },
      });
    }

    if (url.pathname === "/api/presence/ws") {
      return handlePresenceUpgrade(request, env as Env & PresenceUpgradeEnv, {
        resolveAuthUser: resolvePresenceAuthUser,
      });
    }

    return handle(request, env, ctx);
  },

  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runScheduledMaintenance(controller, env as Env & BlogEnv));
  },
} satisfies ExportedHandler<Env>;
