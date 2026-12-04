import { handle } from "@astrojs/cloudflare/handler";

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
    return handle(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
