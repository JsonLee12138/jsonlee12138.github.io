import {
  detectOsHintFromUserAgent,
  generateAnonymousName,
  sanitizeName,
} from "./presence/protocol";
import { uuidv7 } from "./uuid7";

export const VISITOR_SEED_STORAGE_KEY = "blog:visitor:seed:v1";
export const VISITOR_PROFILE_UPDATED_EVENT = "blog:auth:profile-updated";

export interface VisitorProfileDetail {
  displayName: string;
}

export function getOrCreateVisitorSeed(): string {
  if (typeof window === "undefined") {
    return "ssr-visitor-seed";
  }

  try {
    const existing = window.localStorage.getItem(VISITOR_SEED_STORAGE_KEY);
    if (existing && existing.trim().length > 0) {
      return existing.trim();
    }
    const created = uuidv7();
    window.localStorage.setItem(VISITOR_SEED_STORAGE_KEY, created);
    return created;
  } catch {
    return "browser-visitor-seed";
  }
}

export function getDefaultBrowserVisitorName(userAgent?: string): string {
  const ua =
    typeof userAgent === "string"
      ? userAgent
      : typeof navigator !== "undefined"
        ? navigator.userAgent
        : "";
  const osHint = detectOsHintFromUserAgent(ua);
  const seed = getOrCreateVisitorSeed();
  return generateAnonymousName(osHint, seed);
}

export function resolveActiveVisitorName(options: {
  authDisplayName?: string | null;
  prefName?: string | null;
  selfName?: string | null;
  userAgent?: string;
}): string {
  const authName = sanitizeName(options.authDisplayName);
  if (authName) {
    return authName;
  }
  const prefName = sanitizeName(options.prefName);
  if (prefName) {
    return prefName;
  }
  const selfName = sanitizeName(options.selfName);
  if (selfName) {
    return selfName;
  }
  return getDefaultBrowserVisitorName(options.userAgent);
}

export function dispatchVisitorProfileUpdated(displayName: string): void {
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(
    new CustomEvent<VisitorProfileDetail>(VISITOR_PROFILE_UPDATED_EVENT, {
      detail: { displayName },
    }),
  );
}
