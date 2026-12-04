import enCommon from "../locales/en/common.json";
import enHome from "../locales/en/home.json";
import zhCommon from "../locales/zh/common.json";
import zhHome from "../locales/zh/home.json";
import type { DotPaths, Locale, TranslateFn } from "./types";

export type { Locale, TranslateFn };

export const LOCALES: readonly Locale[] = ["en", "zh"] as const;

const RESOURCES = {
  en: { common: enCommon, home: enHome },
  zh: { common: zhCommon, home: zhHome },
} as const;

export type LocaleResourceTree = typeof RESOURCES.en;
export type Namespace = keyof LocaleResourceTree;
export type MessageKey = DotPaths<LocaleResourceTree>;

function resolveRawMessage(tree: Record<string, unknown>, key: string): string {
  const parts = key.split(".");
  let current: unknown = tree;
  for (const part of parts) {
    if (current && typeof current === "object" && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return key;
    }
  }
  return typeof current === "string" ? current : key;
}

export function interpolateMessage(
  template: string,
  params?: Record<string, string | number>,
): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : match,
  );
}

export function createTranslator(locale: Locale): TranslateFn<LocaleResourceTree> {
  const dict = RESOURCES[locale] ?? RESOURCES.en;
  return <K extends MessageKey>(key: K, params?: Record<string, string | number>): string => {
    const raw = resolveRawMessage(dict as Record<string, unknown>, key);
    return interpolateMessage(raw, params);
  };
}

function flattenNamespace(
  obj: Record<string, unknown>,
  prefix: string,
  out: Record<string, string>,
): void {
  for (const [k, v] of Object.entries(obj)) {
    const next = `${prefix}.${k}`;
    if (typeof v === "string") {
      out[next] = v;
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      flattenNamespace(v as Record<string, unknown>, next, out);
    }
  }
}

export function pickNamespaceMessages<N extends Namespace>(
  locale: Locale,
  namespace: N,
): Partial<Record<MessageKey, string>> {
  const dict = RESOURCES[locale] ?? RESOURCES.en;
  const section = dict[namespace] as Record<string, unknown>;
  const out: Record<string, string> = {};
  flattenNamespace(section, namespace, out);
  return out as Partial<Record<MessageKey, string>>;
}

export function localePath(locale: Locale, subpath = ""): string {
  const clean = subpath.replace(/^\/+/, "").replace(/\/+$/, "");
  const prefix = locale === "en" ? "" : `/${locale}`;
  if (!clean) {
    return prefix || "/";
  }
  return `${prefix}/${clean}`;
}
