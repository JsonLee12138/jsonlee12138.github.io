/**
 * Zero-DOM edge XSS firewall and restricted inline Markdown renderer.
 *
 * Security & performance invariants:
 * 1. Normalize line endings and strip dangerous control characters.
 * 2. Escape ALL HTML entities (`&`, `<`, `>`, `"`, `'`) FIRST so raw HTML tags
 *    or event-handler attributes in untrusted input can never become DOM nodes.
 * 3. Parse only a strict tag whitelist:
 *    `p, br, strong, em, code, pre, blockquote, ul, ol, li, a`
 * 4. Restrict `a[href]` strictly to `^https?://` and force
 *    `target="_blank" rel="noopener noreferrer ugc nofollow"`.
 * 5. Linear O(n) inline scanning via dead-delimiter/close-token short-circuiting
 *    to prevent quadratic CPU DoS on adversarial payloads.
 */

const MAX_COMMENT_LENGTH = 50_000;
const MAX_URL_LENGTH = 2048;

export function stripControlChars(input: string, preserveNewlineAndTab = false): string {
  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (preserveNewlineAndTab && (code === 0x09 || code === 0x0a)) {
      out += input[i];
      continue;
    }
    if ((code >= 0x00 && code <= 0x1f) || code === 0x7f) {
      continue;
    }
    out += input[i];
  }
  return out;
}

function hasUnsafeUrlChar(input: string): boolean {
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if ((code >= 0x00 && code <= 0x20) || code === 0x7f) {
      return true;
    }
    const ch = input[i];
    if (ch === '"' || ch === "'" || ch === "<" || ch === ">" || ch === "`" || ch === "\\") {
      return true;
    }
  }
  return false;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function decodeBasicEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/**
 * Validate and normalize an external URL so only `http://` and `https://`
 * URLs without whitespace, quotes, or control characters are permitted.
 */
export function sanitizeSafeUrl(rawUrl: string | null | undefined): string | null {
  if (typeof rawUrl !== "string") {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) {
    return null;
  }
  if (hasUnsafeUrlChar(trimmed)) {
    return null;
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (!parsed.hostname) {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

function findClosingInlineCode(
  text: string,
  openIndex: number,
): { closeIdx: number; noMoreBackticks: boolean } {
  const closeIdx = text.indexOf("`", openIndex + 1);
  if (closeIdx === -1) {
    return { closeIdx: -1, noMoreBackticks: true };
  }
  if (closeIdx === openIndex + 1) {
    return { closeIdx: -1, noMoreBackticks: false };
  }
  return { closeIdx, noMoreBackticks: false };
}

interface MarkdownLinkMatch {
  label: string;
  rawUrlEscaped: string;
  endIndex: number;
}

function findMarkdownLink(
  text: string,
  startIndex: number,
  flags: { noMoreCloseBracket: boolean; noMoreCloseParen: boolean; nextCloseParenIdx: number },
): MarkdownLinkMatch | null {
  if (text[startIndex] !== "[" || flags.noMoreCloseBracket || flags.noMoreCloseParen) {
    return null;
  }

  let closeBracket = -1;
  for (let i = startIndex + 1; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "[") {
      return null;
    }
    if (ch === "]") {
      closeBracket = i;
      break;
    }
  }
  if (closeBracket === -1) {
    flags.noMoreCloseBracket = true;
    return null;
  }
  if (text[closeBracket + 1] !== "(") {
    return null;
  }

  const urlStart = closeBracket + 2;
  if (flags.nextCloseParenIdx < urlStart) {
    flags.nextCloseParenIdx = text.indexOf(")", urlStart);
    if (flags.nextCloseParenIdx === -1) {
      flags.noMoreCloseParen = true;
      return null;
    }
  }
  if (flags.nextCloseParenIdx - urlStart > MAX_URL_LENGTH) {
    return null;
  }

  let depth = 1;
  let closeParen = -1;

  for (let i = urlStart; i < text.length; i += 1) {
    if (i - urlStart > MAX_URL_LENGTH) {
      break;
    }
    const ch = text[i];
    if (ch === "(") {
      depth += 1;
    } else if (ch === ")") {
      depth -= 1;
      if (depth === 0) {
        closeParen = i;
        break;
      }
    }
  }

  if (closeParen === -1) {
    return null;
  }

  const label = text.slice(startIndex + 1, closeBracket);
  const rawUrlEscaped = text.slice(urlStart, closeParen);
  if (!label) {
    return null;
  }
  return { label, rawUrlEscaped, endIndex: closeParen + 1 };
}

function findWrappedDelimiter(
  text: string,
  startIndex: number,
  delimiter: "**" | "__" | "*" | "_",
): { closeIdx: number; noMoreClosing: boolean } {
  const len = delimiter.length;
  const contentStart = startIndex + len;
  if (contentStart >= text.length || /\s/.test(text[contentStart])) {
    return { closeIdx: -1, noMoreClosing: false };
  }
  let pos = contentStart;
  while (pos < text.length) {
    const idx = text.indexOf(delimiter, pos);
    if (idx === -1) {
      return { closeIdx: -1, noMoreClosing: true };
    }
    if (idx > contentStart && !/\s/.test(text[idx - 1])) {
      // Avoid matching `**` as single `*`
      if (len === 1 && text[idx + 1] === delimiter) {
        pos = idx + 2;
        continue;
      }
      // For `_` or `__`, avoid splitting snake_case identifiers
      if (delimiter[0] === "_" && idx + len < text.length && /[a-zA-Z0-9]/.test(text[idx + len])) {
        pos = idx + len;
        continue;
      }
      return { closeIdx: idx, noMoreClosing: false };
    }
    pos = idx + len;
  }
  return { closeIdx: -1, noMoreClosing: true };
}

function isWordBoundaryBefore(text: string, index: number): boolean {
  if (index === 0) {
    return true;
  }
  return !/[a-zA-Z0-9]/.test(text[index - 1]);
}

function renderInline(escapedText: string, depth = 0, insideLink = false): string {
  if (depth > 8) {
    return escapedText;
  }
  const out: string[] = [];
  const deadDelimiters = new Set<string>();
  const linkFlags = { noMoreCloseBracket: false, noMoreCloseParen: false, nextCloseParenIdx: -1 };
  let noMoreBackticks = false;
  let i = 0;

  while (i < escapedText.length) {
    const ch = escapedText[i];

    // 1. Inline code
    if (ch === "`" && !noMoreBackticks) {
      const codeMatch = findClosingInlineCode(escapedText, i);
      if (codeMatch.noMoreBackticks) {
        noMoreBackticks = true;
      } else if (codeMatch.closeIdx !== -1) {
        out.push(`<code>${escapedText.slice(i + 1, codeMatch.closeIdx)}</code>`);
        i = codeMatch.closeIdx + 1;
        continue;
      }
    }

    // 2. Markdown link [label](url) (never nested inside another link)
    if (ch === "[" && !insideLink) {
      const link = findMarkdownLink(escapedText, i, linkFlags);
      if (link) {
        const decodedUrl = decodeBasicEntities(link.rawUrlEscaped).trim();
        const safeUrl = sanitizeSafeUrl(decodedUrl);
        if (safeUrl) {
          out.push(
            `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer ugc nofollow">${renderInline(link.label, depth + 1, true)}</a>`,
          );
        } else {
          out.push(`[${renderInline(link.label, depth + 1, true)}](${link.rawUrlEscaped})`);
        }
        i = link.endIndex;
        continue;
      }
    }

    // 3. Bold (**text** or __text__)
    if (escapedText.startsWith("**", i) && !deadDelimiters.has("**")) {
      const boldMatch = findWrappedDelimiter(escapedText, i, "**");
      if (boldMatch.noMoreClosing) {
        deadDelimiters.add("**");
      } else if (boldMatch.closeIdx !== -1) {
        out.push(
          `<strong>${renderInline(escapedText.slice(i + 2, boldMatch.closeIdx), depth + 1, insideLink)}</strong>`,
        );
        i = boldMatch.closeIdx + 2;
        continue;
      }
    }
    if (
      escapedText.startsWith("__", i) &&
      !deadDelimiters.has("__") &&
      isWordBoundaryBefore(escapedText, i)
    ) {
      const boldMatch = findWrappedDelimiter(escapedText, i, "__");
      if (boldMatch.noMoreClosing) {
        deadDelimiters.add("__");
      } else if (boldMatch.closeIdx !== -1) {
        out.push(
          `<strong>${renderInline(escapedText.slice(i + 2, boldMatch.closeIdx), depth + 1, insideLink)}</strong>`,
        );
        i = boldMatch.closeIdx + 2;
        continue;
      }
    }

    // 4. Italic (*text* or _text_)
    if (ch === "*" && escapedText[i + 1] !== "*" && !deadDelimiters.has("*")) {
      const emMatch = findWrappedDelimiter(escapedText, i, "*");
      if (emMatch.noMoreClosing) {
        deadDelimiters.add("*");
      } else if (emMatch.closeIdx !== -1) {
        out.push(
          `<em>${renderInline(escapedText.slice(i + 1, emMatch.closeIdx), depth + 1, insideLink)}</em>`,
        );
        i = emMatch.closeIdx + 1;
        continue;
      }
    }
    if (
      ch === "_" &&
      escapedText[i + 1] !== "_" &&
      !deadDelimiters.has("_") &&
      isWordBoundaryBefore(escapedText, i)
    ) {
      const emMatch = findWrappedDelimiter(escapedText, i, "_");
      if (emMatch.noMoreClosing) {
        deadDelimiters.add("_");
      } else if (emMatch.closeIdx !== -1) {
        out.push(
          `<em>${renderInline(escapedText.slice(i + 1, emMatch.closeIdx), depth + 1, insideLink)}</em>`,
        );
        i = emMatch.closeIdx + 1;
        continue;
      }
    }

    // 5. Bare https?:// autolink at whitespace/start/open-paren boundary (not inside links)
    if (
      !insideLink &&
      (escapedText.startsWith("https://", i) || escapedText.startsWith("http://", i)) &&
      (i === 0 || /[\s(]/.test(escapedText[i - 1]))
    ) {
      let end = i;
      while (end < escapedText.length && !/\s/.test(escapedText[end])) {
        if (
          escapedText.startsWith("&lt;", end) ||
          escapedText.startsWith("&gt;", end) ||
          escapedText.startsWith("&quot;", end) ||
          escapedText.startsWith("&#39;", end)
        ) {
          break;
        }
        end += 1;
      }
      let candidateEscaped = escapedText.slice(i, end);
      while (candidateEscaped.length > 0 && /[.,;:!?)]$/.test(candidateEscaped)) {
        if (candidateEscaped.endsWith("&amp;")) {
          break;
        }
        if (candidateEscaped.endsWith(")")) {
          const opens = (candidateEscaped.match(/\(/g) ?? []).length;
          const closes = (candidateEscaped.match(/\)/g) ?? []).length;
          if (closes <= opens) {
            break;
          }
        }
        candidateEscaped = candidateEscaped.slice(0, -1);
      }
      const safeBare = sanitizeSafeUrl(decodeBasicEntities(candidateEscaped));
      if (safeBare) {
        const hrefEscaped = escapeHtml(safeBare);
        out.push(
          `<a href="${hrefEscaped}" target="_blank" rel="noopener noreferrer ugc nofollow">${hrefEscaped}</a>`,
        );
        i += candidateEscaped.length;
        continue;
      }
    }

    out.push(ch);
    i += 1;
  }

  return out.join("");
}

const FENCE_RE = /^```/;
const BLOCKQUOTE_RE = /^&gt; ?(.*)$/;
const UL_ITEM_RE = /^[-*+]\s+(.+)$/;
const OL_ITEM_RE = /^\d+\.\s+(.+)$/;
const HEADING_RE = /^#{1,6}\s+(.+)$/;

function isSpecialBlockStart(line: string): boolean {
  return (
    FENCE_RE.test(line) ||
    BLOCKQUOTE_RE.test(line) ||
    UL_ITEM_RE.test(line) ||
    OL_ITEM_RE.test(line)
  );
}

function renderEscapedBlocks(lines: string[], depth = 0): string {
  const blocks: string[] = [];
  let idx = 0;

  while (idx < lines.length) {
    const line = lines[idx];
    const trimmed = line.trim();

    if (!trimmed) {
      idx += 1;
      continue;
    }

    // Fenced code block
    if (FENCE_RE.test(trimmed)) {
      idx += 1;
      const codeLines: string[] = [];
      while (idx < lines.length && !FENCE_RE.test(lines[idx].trim())) {
        codeLines.push(lines[idx]);
        idx += 1;
      }
      if (idx < lines.length && FENCE_RE.test(lines[idx].trim())) {
        idx += 1;
      }
      blocks.push(`<pre><code>${codeLines.join("\n")}</code></pre>`);
      continue;
    }

    // Blockquote
    if (BLOCKQUOTE_RE.test(line)) {
      const quoteLines: string[] = [];
      while (idx < lines.length) {
        const match = BLOCKQUOTE_RE.exec(lines[idx]);
        if (!match) {
          break;
        }
        quoteLines.push(match[1]);
        idx += 1;
      }
      const inner =
        depth < 4 ? renderEscapedBlocks(quoteLines, depth + 1) : quoteLines.join("<br />");
      blocks.push(`<blockquote>${inner || "<p></p>"}</blockquote>`);
      continue;
    }

    // Unordered list
    if (UL_ITEM_RE.test(line)) {
      const items: string[] = [];
      while (idx < lines.length) {
        const match = UL_ITEM_RE.exec(lines[idx]);
        if (!match) {
          break;
        }
        items.push(`<li>${renderInline(match[1])}</li>`);
        idx += 1;
      }
      blocks.push(`<ul>${items.join("")}</ul>`);
      continue;
    }

    // Ordered list
    if (OL_ITEM_RE.test(line)) {
      const items: string[] = [];
      while (idx < lines.length) {
        const match = OL_ITEM_RE.exec(lines[idx]);
        if (!match) {
          break;
        }
        items.push(`<li>${renderInline(match[1])}</li>`);
        idx += 1;
      }
      blocks.push(`<ol>${items.join("")}</ol>`);
      continue;
    }

    // Paragraph (convert Markdown headings into bold paragraph lines to honor strict whitelist)
    const paraLines: string[] = [];
    while (idx < lines.length) {
      const current = lines[idx];
      if (!current.trim() || isSpecialBlockStart(current)) {
        break;
      }
      const headingMatch = HEADING_RE.exec(current.trim());
      if (headingMatch) {
        paraLines.push(`<strong>${renderInline(headingMatch[1])}</strong>`);
      } else {
        paraLines.push(renderInline(current));
      }
      idx += 1;
    }
    if (paraLines.length > 0) {
      blocks.push(`<p>${paraLines.join("<br />")}</p>`);
    }
  }

  return blocks.join("");
}

/**
 * Convert untrusted Markdown comment input into strictly sanitized HTML containing
 * only `p, br, strong, em, code, pre, blockquote, ul, ol, li, a`.
 */
export function sanitizeCommentMarkdown(raw: string): string {
  if (typeof raw !== "string") {
    return "";
  }
  const normalized = stripControlChars(raw.replace(/\r\n?/g, "\n"), true).slice(
    0,
    MAX_COMMENT_LENGTH,
  );

  if (!normalized.trim()) {
    return "";
  }

  const escaped = escapeHtml(normalized);
  return renderEscapedBlocks(escaped.split("\n"));
}
