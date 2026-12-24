const SITE_HOSTS = new Set(["jsonlee12138.com", "www.jsonlee12138.com"]);

export function isExternalHttpHref(href: string | undefined | null): boolean {
  if (!href) return false;
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith("#")) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return false;

  try {
    const parsed = new URL(trimmed, "https://jsonlee12138.com");
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    return !SITE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function mergeExternalRel(existingRel?: string | null): string {
  const tokens = new Set<string>();
  if (existingRel) {
    for (const token of existingRel.split(/\s+/)) {
      if (token) tokens.add(token);
    }
  }
  tokens.add("noopener");
  tokens.add("noreferrer");
  return [...tokens].join(" ");
}
