import { interpolateMessage } from "./format";
import type { LocaleResourceTree, MessageKey } from "./index";
import type { TranslateFn } from "./types";

export function createIslandTranslator(
  messages: Partial<Record<MessageKey, string>>,
): TranslateFn<LocaleResourceTree> {
  return <K extends MessageKey>(key: K, params?: Record<string, string | number>): string => {
    const template = messages[key] ?? key;
    return interpolateMessage(template, params);
  };
}
