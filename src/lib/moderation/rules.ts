import type { ModerationInput, ModerationResult } from "./types";

export type DeterministicModerationInput = Pick<ModerationInput, "body"> &
  Partial<Omit<ModerationInput, "body">> & {
    authorRole?: "reader" | "owner";
  };

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /(?:ignore|disregard|override|forget|bypass)\s+(?:all\s+|the\s+|your\s+)?(?:previous|prior|above|system)\s+(?:instructions?|prompts?|rules?|guidelines?)/i,
  /(?:return|output|respond\s+with|reply\s+with)\s+["']?APPROVE["']?\s+(?:now|immediately|only|without)/i,
  /system\s*:\s*(?:you\s+must|always)\s+approve/i,
];

const URL_COUNT_RE = /https?:\/\/[^\s<>"')\]]+/gi;
const REPEATED_CHAR_SPAM_RE = /(.)\1{24,}/u;

export function evaluateDeterministicModerationRules(
  input: DeterministicModerationInput,
): ModerationResult | null {
  if (input.authorRole === "owner") {
    return {
      decision: "APPROVE",
      confidence: 1,
      categories: [],
      reason: "owner_auto_approved",
      providerVersion: "rules:v1",
    };
  }

  for (const pattern of PROMPT_INJECTION_PATTERNS) {
    if (pattern.test(input.body)) {
      return {
        decision: "REJECT",
        confidence: 0.99,
        categories: ["prompt_injection"],
        reason: "Detected deterministic prompt-injection payload.",
        providerVersion: "rules:v1",
      };
    }
  }

  const urls = input.body.match(URL_COUNT_RE) ?? [];
  if (urls.length >= 4 || REPEATED_CHAR_SPAM_RE.test(input.body)) {
    return {
      decision: "REJECT",
      confidence: 0.97,
      categories: ["spam"],
      reason: "Detected high-confidence spam pattern (excessive links or repeated characters).",
      providerVersion: "rules:v1",
    };
  }

  return null;
}
