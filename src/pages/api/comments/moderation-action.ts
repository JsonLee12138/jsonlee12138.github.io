import type { APIRoute } from "astro";
import { env as workerEnv } from "cloudflare:workers";
import type { BlogEnv } from "../../../lib/db/env";
import {
  type EmailActionPostInput,
  executeEmailModerationAction,
  inspectEmailModerationAction,
  type InspectEmailActionSuccess,
} from "../../../lib/moderation/actions";
import { escapeHtml } from "../../../lib/moderation/resend";
import { verifySameOrigin } from "../../../lib/security/csrf";

export const prerender = false;

const ACTION_SECURITY_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
};

function htmlResponse(html: string, status: number): Response {
  return new Response(html, {
    status,
    headers: {
      ...ACTION_SECURITY_HEADERS,
      "Content-Type": "text/html; charset=utf-8",
    },
  });
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...ACTION_SECURITY_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

function renderMirrorPage(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100dvh;
      display: grid;
      place-items: center;
      padding: 24px;
      background: #000000;
      color: #f7f7f8;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .panel {
      width: 100%;
      max-width: 560px;
      padding: 28px;
      background: #050507;
      border: 1px solid rgba(255, 255, 255, 0.22);
      border-radius: 14px;
      box-shadow: 0 24px 64px -24px rgba(0, 0, 0, 0.92), inset 0 1px 0 0 rgba(255, 255, 255, 0.22);
    }
    .eyebrow {
      margin: 0 0 8px;
      font-size: 11px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: #58f2b6;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    h1 {
      margin: 0 0 14px;
      font-size: 22px;
      font-weight: 600;
      letter-spacing: -0.01em;
    }
    .meta {
      margin: 0 0 16px;
      font-size: 13px;
      line-height: 1.6;
      color: #a6a8b1;
    }
    .excerpt {
      margin: 0 0 20px;
      padding: 14px;
      background: #0a0a0e;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 8px;
      font-size: 14px;
      line-height: 1.6;
      white-space: pre-wrap;
      word-break: break-word;
      color: #f7f7f8;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 11px 20px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.22);
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn-approve { background: #58f2b6; color: #000000; border-color: #58f2b6; }
    .btn-reject { background: #18181b; color: #f7f7f8; }
    .btn-delete { background: #450a0a; color: #fecaca; border-color: rgba(248, 113, 113, 0.45); }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      border: 1px solid rgba(255, 255, 255, 0.2);
      color: #58f2b6;
    }
  </style>
</head>
<body>
  <main class="panel">
    ${bodyHtml}
  </main>
</body>
</html>`;
}

function renderConfirmationHtml(result: InspectEmailActionSuccess): string {
  const { payload, comment } = result;
  const actionLabel =
    payload.action === "approve"
      ? "Approve Comment"
      : payload.action === "reject"
        ? "Reject Comment"
        : "Soft Delete Comment";
  const btnClass =
    payload.action === "approve"
      ? "btn btn-approve"
      : payload.action === "reject"
        ? "btn btn-reject"
        : "btn btn-delete";

  return renderMirrorPage(
    `Confirm ${actionLabel} · jsonlee12138.com`,
    `<p class="eyebrow">jsonlee12138.com · Moderation Confirmation</p>
    <h1>${escapeHtml(actionLabel)}</h1>
    <p class="meta">
      Article: <strong>${escapeHtml(comment.contentSlug)}</strong><br />
      Author: <strong>${escapeHtml(comment.authorName)}</strong> (${escapeHtml(comment.authorType)})<br />
      Current state: <span class="badge">${escapeHtml(comment.status)} / ${escapeHtml(comment.moderationState)}</span>
    </p>
    <div class="excerpt">${escapeHtml(comment.bodyMarkdown)}</div>
    <form method="POST" action="/api/comments/moderation-action">
      <input type="hidden" name="tid" value="${escapeHtml(payload.tid)}" />
      <input type="hidden" name="commentId" value="${escapeHtml(payload.commentId)}" />
      <input type="hidden" name="action" value="${escapeHtml(payload.action)}" />
      <input type="hidden" name="exp" value="${escapeHtml(payload.exp)}" />
      <input type="hidden" name="nonce" value="${escapeHtml(payload.nonce)}" />
      <input type="hidden" name="sig" value="${escapeHtml(payload.sig)}" />
      <input type="hidden" name="confirmExp" value="${escapeHtml(payload.confirmExp)}" />
      <input type="hidden" name="confirmSig" value="${escapeHtml(payload.confirmSig)}" />
      <button type="submit" class="${btnClass}">Confirm ${escapeHtml(actionLabel)}</button>
    </form>`,
  );
}

function renderStatusHtml(title: string, heading: string, detail: string): string {
  return renderMirrorPage(
    title,
    `<p class="eyebrow">jsonlee12138.com · Moderation</p>
    <h1>${escapeHtml(heading)}</h1>
    <p class="meta">${escapeHtml(detail)}</p>`,
  );
}

function prefersJson(request: Request): boolean {
  const accept = request.headers.get("Accept") ?? "";
  const contentType = request.headers.get("Content-Type") ?? "";
  return accept.includes("application/json") || contentType.includes("application/json");
}

async function parsePostBody(request: Request): Promise<Partial<EmailActionPostInput>> {
  const contentType = (request.headers.get("Content-Type") ?? "").toLowerCase();
  if (contentType.includes("application/json")) {
    const raw = await request.json().catch(() => null);
    const parsed =
      raw !== null && typeof raw === "object" && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : {};
    return {
      tid: typeof parsed.tid === "string" ? parsed.tid : undefined,
      commentId: typeof parsed.commentId === "string" ? parsed.commentId : undefined,
      action: typeof parsed.action === "string" ? parsed.action : undefined,
      exp: typeof parsed.exp === "string" ? parsed.exp : undefined,
      nonce: typeof parsed.nonce === "string" ? parsed.nonce : undefined,
      sig: typeof parsed.sig === "string" ? parsed.sig : undefined,
      confirmExp: typeof parsed.confirmExp === "string" ? parsed.confirmExp : undefined,
      confirmSig: typeof parsed.confirmSig === "string" ? parsed.confirmSig : undefined,
    };
  }

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const text = await request.text();
    const params = new URLSearchParams(text);
    return {
      tid: params.get("tid") ?? undefined,
      commentId: params.get("commentId") ?? undefined,
      action: params.get("action") ?? undefined,
      exp: params.get("exp") ?? undefined,
      nonce: params.get("nonce") ?? undefined,
      sig: params.get("sig") ?? undefined,
      confirmExp: params.get("confirmExp") ?? undefined,
      confirmSig: params.get("confirmSig") ?? undefined,
    };
  }

  const form = await request.formData().catch(() => null);
  if (!form) {
    return {};
  }
  const str = (key: string): string | undefined => {
    const val = form.get(key);
    return typeof val === "string" ? val : undefined;
  };
  return {
    tid: str("tid"),
    commentId: str("commentId"),
    action: str("action"),
    exp: str("exp"),
    nonce: str("nonce"),
    sig: str("sig"),
    confirmExp: str("confirmExp"),
    confirmSig: str("confirmSig"),
  };
}

export async function handleModerationActionGet(
  request: Request,
  env: BlogEnv,
  options?: { now?: () => Date },
): Promise<Response> {
  const url = new URL(request.url);
  const result = await inspectEmailModerationAction(
    {
      tid: url.searchParams.get("tid") ?? undefined,
      commentId: url.searchParams.get("commentId") ?? undefined,
      action: url.searchParams.get("action") ?? undefined,
      exp: url.searchParams.get("exp") ?? undefined,
      nonce: url.searchParams.get("nonce") ?? undefined,
      sig: url.searchParams.get("sig") ?? undefined,
    },
    env,
    options,
  );

  if (!result.ok) {
    const heading = result.status === 403 ? "Forbidden" : "Link No Longer Available";
    return htmlResponse(renderStatusHtml(heading, heading, result.message), result.status);
  }

  return htmlResponse(renderConfirmationHtml(result), 200);
}

export async function handleModerationActionPost(
  request: Request,
  env: BlogEnv,
  options?: { now?: () => Date; generateId?: () => string },
): Promise<Response> {
  const wantJson = prefersJson(request);
  const originCheck = verifySameOrigin(request, env);
  if (!originCheck.ok) {
    if (wantJson) {
      return jsonResponse(
        { ok: false, code: "invalid_origin", message: originCheck.reason ?? "Forbidden origin." },
        403,
      );
    }
    return htmlResponse(
      renderStatusHtml("Forbidden", "Forbidden Origin", originCheck.reason ?? "Forbidden origin."),
      403,
    );
  }

  const body = await parsePostBody(request);
  const result = await executeEmailModerationAction(body, env, options);

  if (!result.ok) {
    if (wantJson) {
      return jsonResponse(result, result.status);
    }
    const heading = result.status === 403 ? "Forbidden" : "Link No Longer Available";
    return htmlResponse(renderStatusHtml(heading, heading, result.message), result.status);
  }

  if (wantJson) {
    return jsonResponse(result, 200);
  }

  return htmlResponse(
    renderStatusHtml(
      "Moderation Applied · jsonlee12138.com",
      "Moderation Decision Recorded",
      `Action "${result.action}" applied to comment ${result.commentId} (${result.commentStatus} / ${result.moderationState}).`,
    ),
    200,
  );
}

export const GET: APIRoute = async ({ request }) => {
  return handleModerationActionGet(request, workerEnv as unknown as BlogEnv);
};

export const POST: APIRoute = async ({ request }) => {
  return handleModerationActionPost(request, workerEnv as unknown as BlogEnv);
};
