#!/usr/bin/env node
/**
 * Scheduled Weekly PR merge gate for JsonLee12138/jsonlee12138.github.io.
 *
 * Enforces strict owner-only confirmation after the latest commit before merging
 * an open `weekly-publish` PR, and closes its matching `weekly-triage` PR.
 *
 * Usage:
 *   node scripts/weekly-merge-gate.mjs [--dry-run]
 */
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const BOT_MARKER = "<!-- weekly-ops-bot -->";
export const DEFAULT_ALLOWED_OWNER = "JsonLee12138";
export const REQUIRED_PUBLISH_LABEL = "weekly-publish";
export const BLOCKED_LABELS = ["weekly-triage", "do-not-merge", "weekly-hold"];
export const REQUIRED_CHECK_NAME = "verify";

const CONFIRM_PATTERNS = [/^\/confirm-publish\b/i, /^\/approve-weekly\b/i, /^确认发布$/];
const HOLD_PATTERNS = [/^\/hold\b/i, /^\/cancel-publish\b/i, /^暂缓发布$/];

/**
 * Strip fenced code blocks and parse explicit control commands from a comment body.
 * Returns "confirm" | "hold" | null.
 */
export function parseWeeklyControlCommand(body) {
  const text = String(body ?? "");
  if (!text.trim() || text.includes(BOT_MARKER)) {
    return null;
  }

  let inFence = false;
  let result = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("```") || line.startsWith("~~~")) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !line) continue;

    if (HOLD_PATTERNS.some((re) => re.test(line))) {
      result = "hold";
    } else if (CONFIRM_PATTERNS.some((re) => re.test(line))) {
      // A hold command anywhere in the same comment wins over confirm.
      if (result !== "hold") {
        result = "confirm";
      }
    }
  }
  return result;
}

/**
 * Extract integer weekly issue number from PR title or head branch name.
 */
export function extractWeeklyIssueNumber(title, branch) {
  const branchMatch = String(branch ?? "").match(/^weekly\/(?:triage-)?issue-(\d+)(?:[^0-9]|$)/i);
  if (branchMatch) {
    return Number.parseInt(branchMatch[1], 10);
  }
  const titleMatch = String(title ?? "").match(/\[Weekly(?:\s+Triage)?\s*#0*(\d+)\]/i);
  if (titleMatch) {
    return Number.parseInt(titleMatch[1], 10);
  }
  const zhMatch = String(title ?? "").match(/第\s*0*(\d+)\s*期/);
  if (zhMatch) {
    return Number.parseInt(zhMatch[1], 10);
  }
  return null;
}

function toMs(iso) {
  const ms = Date.parse(String(iso ?? ""));
  return Number.isNaN(ms) ? null : ms;
}

function isCheckPassing(check) {
  if (!check) return false;
  if (check.status && check.status !== "completed") return false;
  return (
    check.conclusion === "success" ||
    check.conclusion === "neutral" ||
    check.conclusion === "skipped"
  );
}

function isCheckFailedOrPending(check) {
  if (!check) return false;
  if (check.status && check.status !== "completed") return true;
  if (!check.conclusion) return true;
  return !["success", "neutral", "skipped"].includes(check.conclusion);
}

/**
 * Pure safety gate evaluator for a weekly-publish pull request.
 */
export function evaluateWeeklyMergeGate(pr, options = {}) {
  const allowedOwner = options.allowedOwner ?? DEFAULT_ALLOWED_OWNER;
  const headSha = pr?.headSha ?? "";
  const labels = Array.isArray(pr?.labels) ? pr.labels : [];
  const files = Array.isArray(pr?.files) ? pr.files : [];
  const checks = Array.isArray(pr?.checks) ? pr.checks : [];
  const events = Array.isArray(pr?.comments) ? pr.comments : [];

  if (pr?.state !== "OPEN") {
    return {
      eligible: false,
      reason: `PR state is ${pr?.state ?? "UNKNOWN"}, expected OPEN.`,
      headSha,
    };
  }
  if (pr?.mergeable === "CONFLICTING") {
    return { eligible: false, reason: "PR has merge conflicts.", headSha };
  }
  if (!labels.includes(REQUIRED_PUBLISH_LABEL)) {
    return {
      eligible: false,
      reason: `PR is missing required label "${REQUIRED_PUBLISH_LABEL}".`,
      headSha,
    };
  }
  const blocked = labels.filter((label) => BLOCKED_LABELS.includes(label));
  if (blocked.length > 0) {
    return {
      eligible: false,
      reason: `PR carries blocked label(s): ${blocked.join(", ")}.`,
      headSha,
    };
  }

  const workflowFiles = files.filter((file) =>
    String(file).replace(/^\.\//, "").startsWith(".github/"),
  );
  if (workflowFiles.length > 0) {
    return {
      eligible: false,
      reason: `PR modifies restricted .github/ path(s): ${workflowFiles.join(", ")}.`,
      headSha,
    };
  }

  const verifyChecks = checks.filter((c) => {
    const name = String(c?.name ?? "");
    return name === REQUIRED_CHECK_NAME || name.endsWith(`/${REQUIRED_CHECK_NAME}`);
  });
  if (
    verifyChecks.length === 0 ||
    !verifyChecks.every(
      (c) => c.conclusion === "success" && (!c.status || c.status === "completed"),
    )
  ) {
    return {
      eligible: false,
      reason: `Required CI check "${REQUIRED_CHECK_NAME}" is missing or not passing.`,
      headSha,
    };
  }
  const failingOrPending = checks.filter((c) => isCheckFailedOrPending(c) && !isCheckPassing(c));
  if (failingOrPending.length > 0) {
    return {
      eligible: false,
      reason: `PR has failing or pending check(s): ${failingOrPending.map((c) => `${c.name}(${c.status ?? ""}/${c.conclusion ?? ""})`).join(", ")}.`,
      headSha,
    };
  }

  const headMs = toMs(pr?.headCommittedAt);
  if (headMs === null) {
    return { eligible: false, reason: "Missing valid headCommittedAt timestamp.", headSha };
  }

  const ownerEvents = events
    .filter((item) => {
      if (!item || item.author !== allowedOwner) return false;
      const body = String(item.body ?? "");
      if (body.includes(BOT_MARKER)) return false;
      const hasBody = body.trim().length > 0;
      return hasBody;
    })
    .map((item) => ({
      ...item,
      ms: toMs(item.createdAt),
      command: parseWeeklyControlCommand(item.body),
    }))
    .filter((item) => item.ms !== null)
    .sort((a, b) => a.ms - b.ms);

  const confirmations = ownerEvents.filter((item) => item.command === "confirm");
  if (confirmations.length === 0) {
    return {
      eligible: false,
      reason: `No explicit confirmation command from ${allowedOwner} found.`,
      headSha,
    };
  }

  const latestConfirm = confirmations[confirmations.length - 1];
  if (latestConfirm.ms <= headMs) {
    return {
      eligible: false,
      reason: `Latest confirmation (${latestConfirm.createdAt}) predates HEAD commit (${pr.headCommittedAt}). Re-confirm after latest changes.`,
      headSha,
    };
  }

  const laterHolds = ownerEvents.filter(
    (item) => item.command === "hold" && item.ms >= latestConfirm.ms,
  );
  if (laterHolds.length > 0) {
    const lastHold = laterHolds[laterHolds.length - 1];
    return {
      eligible: false,
      reason: `Hold command from ${allowedOwner} at ${lastHold.createdAt} blocks publication.`,
      headSha,
    };
  }

  const laterEditComments = ownerEvents.filter(
    (item) => item.command === null && item.ms > latestConfirm.ms,
  );
  if (laterEditComments.length > 0) {
    const lastEdit = laterEditComments[laterEditComments.length - 1];
    return {
      eligible: false,
      reason: `Owner posted follow-up comment at ${lastEdit.createdAt} after confirmation; re-confirm before merging.`,
      headSha,
    };
  }

  return {
    eligible: true,
    reason: `Confirmed by ${allowedOwner} at ${latestConfirm.createdAt} after HEAD ${headSha.slice(0, 7)} with passing CI.`,
    confirmedAt: latestConfirm.createdAt,
    headSha,
  };
}

function ghHeaders(token) {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "User-Agent": "jsonlee-weekly-merge-gate",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

async function ghJson(url, token, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...ghHeaders(token),
      ...init.headers,
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`GitHub API ${init.method ?? "GET"} ${url} failed (${res.status}): ${text}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

async function ghPaginate(url, token) {
  const items = [];
  let page = 1;
  while (page <= 10) {
    const sep = url.includes("?") ? "&" : "?";
    const data = await ghJson(`${url}${sep}per_page=100&page=${page}`, token);
    if (!Array.isArray(data) || data.length === 0) break;
    items.push(...data);
    if (data.length < 100) break;
    page += 1;
  }
  return items;
}

function writeOutput(key, value) {
  const outFile = process.env.GITHUB_OUTPUT;
  if (outFile) {
    appendFileSync(outFile, `${key}=${value}\n`, "utf8");
  }
}

function appendSummary(markdown) {
  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile) {
    appendFileSync(summaryFile, `${markdown}\n`, "utf8");
  }
}

async function hydratePr(repo, pr, token) {
  const [detail, files, commits, checkRunsData, issueComments, reviewComments, reviews] =
    await Promise.all([
      ghJson(`https://api.github.com/repos/${repo}/pulls/${pr.number}`, token),
      ghPaginate(`https://api.github.com/repos/${repo}/pulls/${pr.number}/files`, token),
      ghPaginate(`https://api.github.com/repos/${repo}/pulls/${pr.number}/commits`, token),
      ghJson(
        `https://api.github.com/repos/${repo}/commits/${pr.head.sha}/check-runs?per_page=100`,
        token,
      ),
      ghPaginate(`https://api.github.com/repos/${repo}/issues/${pr.number}/comments`, token),
      ghPaginate(`https://api.github.com/repos/${repo}/pulls/${pr.number}/comments`, token),
      ghPaginate(`https://api.github.com/repos/${repo}/pulls/${pr.number}/reviews`, token),
    ]);

  const headCommit = commits.find((c) => c.sha === detail.head.sha) ?? commits[commits.length - 1];
  const headCommittedAt =
    headCommit?.commit?.committer?.date ?? headCommit?.commit?.author?.date ?? detail.updated_at;

  const comments = [
    ...issueComments.map((c) => ({
      author: c.user?.login ?? "",
      body: c.body ?? "",
      createdAt: c.created_at,
      kind: "issue_comment",
    })),
    ...reviewComments.map((c) => ({
      author: c.user?.login ?? "",
      body: c.body ?? "",
      createdAt: c.created_at,
      kind: "review_comment",
    })),
    ...reviews.map((r) => ({
      author: r.user?.login ?? "",
      body: r.body ?? "",
      createdAt: r.submitted_at,
      kind: "review",
    })),
  ];

  // Keep only the latest check run per check name so re-runs don't leave stale failures.
  const latestChecks = new Map();
  for (const run of checkRunsData?.check_runs ?? []) {
    const existing = latestChecks.get(run.name);
    if (
      !existing ||
      Date.parse(run.completed_at ?? run.started_at ?? 0) >=
        Date.parse(existing.completed_at ?? existing.started_at ?? 0)
    ) {
      latestChecks.set(run.name, run);
    }
  }

  return {
    number: detail.number,
    nodeId: detail.node_id,
    title: detail.title,
    state: detail.state.toUpperCase(),
    draft: Boolean(detail.draft),
    mergeable:
      detail.mergeable === false
        ? "CONFLICTING"
        : detail.mergeable === true
          ? "MERGEABLE"
          : "UNKNOWN",
    headSha: detail.head.sha,
    headBranch: detail.head.ref,
    headCommittedAt,
    labels: (detail.labels ?? []).map((l) => l.name),
    files: files.map((f) => f.filename),
    checks: [...latestChecks.values()].map((run) => ({
      name: run.name,
      status: run.status,
      conclusion: run.conclusion,
    })),
    comments,
  };
}

async function markReadyForReview(nodeId, token) {
  const res = await ghJson("https://api.github.com/graphql", token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query: `mutation($id: ID!) { markPullRequestReadyForReview(input: { pullRequestId: $id }) { pullRequest { number isDraft } } }`,
      variables: { id: nodeId },
    }),
  });
  if (res?.errors?.length) {
    throw new Error(`GraphQL markPullRequestReadyForReview failed: ${JSON.stringify(res.errors)}`);
  }
}

async function closeMatchingTriagePr(repo, issueNumber, publishPrNumber, token) {
  if (!issueNumber) return;
  const openPrs = await ghPaginate(`https://api.github.com/repos/${repo}/pulls?state=open`, token);
  for (const pr of openPrs) {
    if (pr.number === publishPrNumber) continue;
    const labels = (pr.labels ?? []).map((l) => l.name);
    if (!labels.includes("weekly-triage")) continue;
    const triageIssue = extractWeeklyIssueNumber(pr.title, pr.head?.ref);
    if (triageIssue !== issueNumber) continue;

    await ghJson(`https://api.github.com/repos/${repo}/issues/${pr.number}/comments`, token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        body: `${BOT_MARKER}\n第 ${issueNumber} 期周刊已通过定时发布合并（#${publishPrNumber}），本试毒清单 PR 自动关闭归档。`,
      }),
    });
    await ghJson(`https://api.github.com/repos/${repo}/pulls/${pr.number}`, token, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state: "closed" }),
    });
    console.log(`Closed matching triage PR #${pr.number} for issue #${issueNumber}.`);
  }
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const token = process.env.GITHUB_TOKEN?.trim();
  const repo = process.env.GITHUB_REPOSITORY?.trim() || "JsonLee12138/jsonlee12138.github.io";
  const allowedOwner = process.env.WEEKLY_ALLOWED_OWNER?.trim() || DEFAULT_ALLOWED_OWNER;

  if (!token) {
    throw new Error("GITHUB_TOKEN is required.");
  }

  const openPrs = await ghPaginate(`https://api.github.com/repos/${repo}/pulls?state=open`, token);
  const candidates = openPrs.filter((pr) =>
    (pr.labels ?? []).some((label) => label.name === REQUIRED_PUBLISH_LABEL),
  );

  if (candidates.length === 0) {
    const msg = `No open PRs labeled "${REQUIRED_PUBLISH_LABEL}" found in ${repo}.`;
    console.log(msg);
    appendSummary(`### Weekly Scheduled Merge\n\n${msg}`);
    writeOutput("merged", "false");
    return;
  }

  const summaryLines = ["### Weekly Scheduled Merge Gate", ""];
  let merged = false;

  for (const candidate of candidates) {
    const hydrated = await hydratePr(repo, candidate, token);
    const issueNumber = extractWeeklyIssueNumber(hydrated.title, hydrated.headBranch);
    const decision = evaluateWeeklyMergeGate(hydrated, { allowedOwner });

    console.log(
      `PR #${hydrated.number} (${hydrated.title}): eligible=${decision.eligible} — ${decision.reason}`,
    );
    summaryLines.push(
      `- **PR #${hydrated.number}** (\`${hydrated.headBranch}\`): ${decision.eligible ? "ELIGIBLE" : "SKIPPED"} — ${decision.reason}`,
    );

    if (!decision.eligible) continue;

    if (dryRun) {
      summaryLines.push(`  - Dry-run enabled; skipped actual merge for PR #${hydrated.number}.`);
      continue;
    }

    if (hydrated.draft) {
      await markReadyForReview(hydrated.nodeId, token);
      console.log(`Marked PR #${hydrated.number} ready for review.`);
    }

    await ghJson(`https://api.github.com/repos/${repo}/pulls/${hydrated.number}/merge`, token, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        merge_method: "squash",
        sha: decision.headSha,
        commit_title: `${hydrated.title} (#${hydrated.number})`,
      }),
    });

    await ghJson(`https://api.github.com/repos/${repo}/issues/${hydrated.number}/comments`, token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        body: `${BOT_MARKER}\n定时发布门禁已通过并自动 Squash 合并（HEAD \`${decision.headSha.slice(0, 7)}\`，确认时间 \`${decision.confirmedAt}\`）。Cloudflare Workers 部署任务紧随其后启动。`,
      }),
    });

    await closeMatchingTriagePr(repo, issueNumber, hydrated.number, token);

    writeOutput("merged", "true");
    writeOutput("pr_number", String(hydrated.number));
    writeOutput("issue_number", issueNumber ? String(issueNumber) : "");
    summaryLines.push(`  - Merged PR #${hydrated.number} and queued deploy.`);
    merged = true;
    break;
  }

  if (!merged) {
    writeOutput("merged", "false");
  }
  appendSummary(summaryLines.join("\n"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
