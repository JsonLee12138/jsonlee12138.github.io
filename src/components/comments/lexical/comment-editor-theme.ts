import type { EditorThemeClasses } from "lexical";

export const commentEditorTheme: EditorThemeClasses = {
  paragraph: "my-1.5 first:mt-0 last:mb-0 leading-relaxed text-xs text-ink",
  quote:
    "my-2 border-l-2 border-editorial pl-3 py-0.5 text-xs italic text-ink-secondary bg-plat-recess/40",
  code: "my-2 block rounded-[2px] border border-plat-shadow bg-plat-recess px-2.5 py-2 font-mono text-[11px] leading-relaxed text-ink overflow-x-auto",
  list: {
    ul: "my-1.5 list-disc pl-5 text-xs text-ink space-y-0.5",
    ol: "my-1.5 list-decimal pl-5 text-xs text-ink space-y-0.5",
    listitem: "leading-relaxed",
    nested: {
      listitem: "list-none",
    },
  },
  link: "underline decoration-editorial/70 text-editorial hover:text-ink cursor-pointer",
  text: {
    bold: "font-semibold text-ink",
    italic: "italic",
    code: "rounded-[2px] border border-plat-shadow bg-plat-recess px-1 py-0.5 font-mono text-[11px] text-ink",
  },
};
