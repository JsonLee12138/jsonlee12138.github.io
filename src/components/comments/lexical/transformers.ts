import {
  BOLD_ITALIC_STAR,
  BOLD_STAR,
  CODE,
  INLINE_CODE,
  ITALIC_STAR,
  LINK,
  ORDERED_LIST,
  QUOTE,
  type Transformer,
  UNORDERED_LIST,
} from "@lexical/markdown";
import { CodeHighlightNode, CodeNode } from "@lexical/code";
import { AutoLinkNode, LinkNode } from "@lexical/link";
import { ListItemNode, ListNode } from "@lexical/list";
import { QuoteNode } from "@lexical/rich-text";
import type { Klass, LexicalNode } from "lexical";

/**
 * Strictly matches the HTML element whitelist in `src/lib/security/sanitize.ts`:
 * p, br, strong, em, code, pre, blockquote, ul, ol, li, a (https? only).
 */
export const COMMENT_MARKDOWN_TRANSFORMERS: Transformer[] = [
  QUOTE,
  CODE,
  UNORDERED_LIST,
  ORDERED_LIST,
  BOLD_ITALIC_STAR,
  BOLD_STAR,
  ITALIC_STAR,
  INLINE_CODE,
  LINK,
];

export const COMMENT_EDITOR_NODES: Array<Klass<LexicalNode>> = [
  QuoteNode,
  CodeNode,
  CodeHighlightNode,
  ListNode,
  ListItemNode,
  LinkNode,
  AutoLinkNode,
];
