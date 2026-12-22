import { describe, expect, it } from "vitest";
import {
  BOT_MARKER,
  evaluateWeeklyMergeGate,
  extractWeeklyIssueNumber,
  parseWeeklyControlCommand,
} from "../scripts/weekly-merge-gate.mjs";

function makeBasePr(overrides = {}) {
  return {
    number: 42,
    title: "[Weekly #001] Calm Everyday AI Tools",
    state: "OPEN",
    mergeable: "MERGEABLE",
    headSha: "abcdef1234567890abcdef1234567890abcdef12",
    headBranch: "weekly/issue-001",
    headCommittedAt: "2026-12-23T10:00:00.000Z",
    labels: ["weekly-publish"],
    files: ["src/content/weekly/001-calm-tools.mdx", "src/content/weekly/001-calm-tools-zh.mdx"],
    checks: [{ name: "verify", status: "completed", conclusion: "success" }],
    comments: [
      {
        author: "JsonLee12138",
        body: "/confirm-publish",
        createdAt: "2026-12-24T08:00:00.000Z",
      },
    ],
    ...overrides,
  };
}

describe("weekly-merge-gate safety invariants", () => {
  it("approves when owner confirms strictly after HEAD commit with passing verify check", () => {
    const result = evaluateWeeklyMergeGate(makeBasePr());
    expect(result.eligible).toBe(true);
    expect(result.confirmedAt).toBe("2026-12-24T08:00:00.000Z");
  });

  it("supports Chinese confirmation command 确认发布", () => {
    const result = evaluateWeeklyMergeGate(
      makeBasePr({
        comments: [
          {
            author: "JsonLee12138",
            body: "确认发布",
            createdAt: "2026-12-24T08:00:00.000Z",
          },
        ],
      }),
    );
    expect(result.eligible).toBe(true);
  });

  it("rejects confirmation from a non-owner account", () => {
    const result = evaluateWeeklyMergeGate(
      makeBasePr({
        comments: [
          {
            author: "random-stranger",
            body: "/confirm-publish",
            createdAt: "2026-12-24T08:00:00.000Z",
          },
        ],
      }),
    );
    expect(result.eligible).toBe(false);
    expect(result.reason).toContain("JsonLee12138");
  });

  it("rejects stale confirmation posted before the latest HEAD commit", () => {
    const result = evaluateWeeklyMergeGate(
      makeBasePr({
        headCommittedAt: "2026-12-24T09:00:00.000Z",
        comments: [
          {
            author: "JsonLee12138",
            body: "/confirm-publish",
            createdAt: "2026-12-24T08:00:00.000Z",
          },
        ],
      }),
    );
    expect(result.eligible).toBe(false);
    expect(result.reason).toContain("predates HEAD commit");
  });

  it("rejects when owner posts /hold after confirmation", () => {
    const result = evaluateWeeklyMergeGate(
      makeBasePr({
        comments: [
          {
            author: "JsonLee12138",
            body: "/confirm-publish",
            createdAt: "2026-12-24T08:00:00.000Z",
          },
          {
            author: "JsonLee12138",
            body: "/hold 先等等，还有个工具要换",
            createdAt: "2026-12-24T09:00:00.000Z",
          },
        ],
      }),
    );
    expect(result.eligible).toBe(false);
    expect(result.reason).toContain("Hold command");
  });

  it("rejects when owner posts a non-command follow-up comment after confirmation", () => {
    const result = evaluateWeeklyMergeGate(
      makeBasePr({
        comments: [
          {
            author: "JsonLee12138",
            body: "/confirm-publish",
            createdAt: "2026-12-24T08:00:00.000Z",
          },
          {
            author: "JsonLee12138",
            body: "第二款工具的定价好像改成 freemium 了，麻烦再确认一下",
            createdAt: "2026-12-24T09:00:00.000Z",
          },
        ],
      }),
    );
    expect(result.eligible).toBe(false);
    expect(result.reason).toContain("follow-up comment");
  });

  it("rejects blocked labels weekly-triage, do-not-merge, and weekly-hold", () => {
    for (const label of ["weekly-triage", "do-not-merge", "weekly-hold"]) {
      const result = evaluateWeeklyMergeGate(makeBasePr({ labels: ["weekly-publish", label] }));
      expect(result.eligible).toBe(false);
      expect(result.reason).toContain(label);
    }
  });

  it("rejects PRs that touch .github/ workflows or templates", () => {
    const result = evaluateWeeklyMergeGate(
      makeBasePr({
        files: ["src/content/weekly/001-calm-tools.mdx", ".github/workflows/ci-deploy.yml"],
      }),
    );
    expect(result.eligible).toBe(false);
    expect(result.reason).toContain(".github/");
  });

  it("rejects failing or pending verify check", () => {
    const failing = evaluateWeeklyMergeGate(
      makeBasePr({
        checks: [{ name: "verify", status: "completed", conclusion: "failure" }],
      }),
    );
    expect(failing.eligible).toBe(false);

    const pending = evaluateWeeklyMergeGate(
      makeBasePr({
        checks: [{ name: "verify", status: "in_progress", conclusion: null }],
      }),
    );
    expect(pending.eligible).toBe(false);

    const missing = evaluateWeeklyMergeGate(makeBasePr({ checks: [] }));
    expect(missing.eligible).toBe(false);
  });

  it("ignores bot comments even if they quote /confirm-publish", () => {
    const body = `${BOT_MARKER}\n请回复：\n/confirm-publish`;
    expect(parseWeeklyControlCommand(body)).toBeNull();
    const fenced = "示例：\n```\n/confirm-publish\n```";
    expect(parseWeeklyControlCommand(fenced)).toBeNull();
    expect(parseWeeklyControlCommand("/confirm-publish\n/hold")).toBe("hold");
  });

  it("extracts weekly issue numbers from both PR #1 and PR #2 conventions", () => {
    expect(extractWeeklyIssueNumber("Candidate shortlist", "weekly/triage-issue-001")).toBe(1);
    expect(extractWeeklyIssueNumber("Issue 12", "weekly/issue-012")).toBe(12);
    expect(extractWeeklyIssueNumber("[Weekly #007] Calm Tools", "feature/foo")).toBe(7);
    expect(extractWeeklyIssueNumber("第 003 期：日常 AI 好物", "feature/bar")).toBe(3);
    expect(extractWeeklyIssueNumber("Unrelated PR", "fix/header")).toBeNull();
  });
});
