/**
 * Cloudflare Workers dual Cron Trigger dispatcher:
 * - every 15 minutes (`ORPHAN_RESCUE_CRON`): rescue stale queued comments past 5m and send Resend alert (never sends digest)
 * - daily 01:00 UTC (`DAILY_DIGEST_CRON`): purge expired tokens/sessions/rate-limit windows, and send 1 daily digest
 *   ONLY when `DIGEST_CRON_ENABLED === "true"` AND there is 24h activity or pending comments.
 */

import { type BlogEnv, requireDatabase } from "../db/env";
import { getModerationStats } from "./actions";
import { type RescueStaleQueuedResult, rescueStaleQueuedComments } from "./pipeline";
import {
  createResendHumanNotifier,
  type ResendSendOptions,
  type SendDailyDigestResult,
  sendDailyDigestEmail,
} from "./resend";

export const ORPHAN_RESCUE_CRON = "*/15 * * * *";
export const DAILY_DIGEST_CRON = "0 1 * * *";

export interface ScheduledMaintenanceOptions extends ResendSendOptions {
  staleAfterMs?: number;
}

export type ScheduledMaintenanceOutcome =
  | {
      cron: string;
      kind: "orphan_rescue";
      rescue: RescueStaleQueuedResult;
    }
  | {
      cron: string;
      kind: "daily_cleanup_and_digest";
      purged: {
        moderationActionTokens: number;
        userSessions: number;
        rateLimitWindows: number;
      };
      digest: SendDailyDigestResult;
    }
  | {
      cron: string;
      kind: "ignored";
    };

export async function runScheduledMaintenance(
  controller: Pick<ScheduledController, "cron" | "scheduledTime">,
  env: BlogEnv,
  options: ScheduledMaintenanceOptions = {},
): Promise<ScheduledMaintenanceOutcome> {
  const nowFn =
    options.now ??
    (() =>
      Number.isFinite(controller.scheduledTime) && controller.scheduledTime > 0
        ? new Date(controller.scheduledTime)
        : new Date());

  if (controller.cron === ORPHAN_RESCUE_CRON) {
    const rescue = await rescueStaleQueuedComments(env, {
      now: nowFn,
      staleAfterMs: options.staleAfterMs,
      generateId: options.generateId,
      onNotifyHuman: createResendHumanNotifier(env, {
        fetch: options.fetch,
        now: nowFn,
        generateId: options.generateId,
        generateNonce: options.generateNonce,
        timeoutMs: options.timeoutMs,
      }),
    });

    return {
      cron: controller.cron,
      kind: "orphan_rescue",
      rescue,
    };
  }

  if (controller.cron === DAILY_DIGEST_CRON) {
    const db = requireDatabase(env);
    const now = nowFn();
    const nowIso = now.toISOString();
    const windowStartIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

    const cleanupResults = await db.batch([
      db.prepare("DELETE FROM moderation_action_tokens WHERE expires_at <= ?").bind(nowIso),
      db.prepare("DELETE FROM user_sessions WHERE expires_at <= ?").bind(nowIso),
      db.prepare("DELETE FROM rate_limit_windows WHERE expires_at <= ?").bind(nowIso),
    ]);

    const purged = {
      moderationActionTokens: Number(cleanupResults[0]?.meta?.changes ?? 0),
      userSessions: Number(cleanupResults[1]?.meta?.changes ?? 0),
      rateLimitWindows: Number(cleanupResults[2]?.meta?.changes ?? 0),
    };

    if (env.DIGEST_CRON_ENABLED !== "true") {
      return {
        cron: controller.cron,
        kind: "daily_cleanup_and_digest",
        purged,
        digest: { sent: false, skippedReason: "disabled" },
      };
    }

    const stats = await getModerationStats(env, {
      now: () => now,
      staleAfterMs: options.staleAfterMs,
    });

    const digest = await sendDailyDigestEmail(
      env,
      {
        windowStartIso,
        windowEndIso: nowIso,
        newComments24h: stats.last24h.total,
        aiApproved24h: stats.last24h.aiApproved,
        aiRejected24h: stats.last24h.aiRejected,
        humanDecided24h: stats.last24h.humanDecided,
        pendingNeedHuman: stats.pendingBreakdown.needHuman,
        pendingDegraded: stats.pendingBreakdown.degradedPending,
        pendingQueued: stats.pendingBreakdown.queued,
      },
      {
        fetch: options.fetch,
        timeoutMs: options.timeoutMs,
      },
    );

    return {
      cron: controller.cron,
      kind: "daily_cleanup_and_digest",
      purged,
      digest,
    };
  }

  return {
    cron: controller.cron,
    kind: "ignored",
  };
}
