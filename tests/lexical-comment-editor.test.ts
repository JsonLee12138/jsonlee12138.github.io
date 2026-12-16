import { $convertFromMarkdownString, $convertToMarkdownString } from "@lexical/markdown";
import { createEditor } from "lexical";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LexicalCommentEditor } from "../src/components/comments/LexicalCommentEditor";
import {
  COMMENT_EDITOR_NODES,
  COMMENT_MARKDOWN_TRANSFORMERS,
} from "../src/components/comments/lexical/transformers";
import { pickNamespaceMessages } from "../src/i18n";
import { createIslandTranslator } from "../src/i18n/react";
import { sanitizeCommentMarkdown } from "../src/lib/security/sanitize";
import { UUID_V7_REGEX, uuidv7 } from "../src/lib/uuid7";

describe("Lexical comment editor + UUID v7 integration", () => {
  it("renders SSR-safe Mac Platinum shell in Node without crashing", () => {
    const t = createIslandTranslator(pickNamespaceMessages("zh", "comments"));
    const html = renderToStaticMarkup(
      createElement(LexicalCommentEditor, {
        id: "comment-body-test",
        resetCounter: 0,
        maxLength: 2000,
        placeholder: t("comments.compose.bodyPlaceholder"),
        charCountText: "0 / 2000",
        labels: {
          toolbarLabel: t("comments.compose.toolbarLabel"),
          bold: t("comments.compose.bold"),
          italic: t("comments.compose.italic"),
          inlineCode: t("comments.compose.inlineCode"),
          codeBlock: t("comments.compose.codeBlock"),
          quote: t("comments.compose.quote"),
          bulletList: t("comments.compose.bulletList"),
          orderedList: t("comments.compose.orderedList"),
          link: t("comments.compose.link"),
          linkPlaceholder: t("comments.compose.linkPlaceholder"),
          linkApply: t("comments.compose.linkApply"),
          linkRemove: t("comments.compose.linkRemove"),
          slashHint: t("comments.compose.slashHint"),
        },
        onChange: () => {},
        onSubmitShortcut: () => {},
      }),
    );

    expect(html).toContain('data-lexical-comment-editor="true"');
    expect(html).toContain("0 / 2000");
  });

  it("round-trips comment markdown matching sanitizeCommentMarkdown whitelist and uses UUID v7 keys", () => {
    const editor = createEditor({
      namespace: "LexicalCommentTest",
      nodes: COMMENT_EDITOR_NODES,
      onError(err) {
        throw err;
      },
    });

    const source = [
      "**Bold**, *italic*, and `inline()`.",
      "",
      "> Quoted insight from the essay.",
      "",
      "- First note with [JsonLee](https://jsonlee12138.com)",
      "- Second note",
    ].join("\n");

    let exported = "";
    editor.update(
      () => {
        $convertFromMarkdownString(source, COMMENT_MARKDOWN_TRANSFORMERS);
        exported = $convertToMarkdownString(COMMENT_MARKDOWN_TRANSFORMERS);
      },
      { discrete: true },
    );

    expect(exported).toContain("**Bold**");
    expect(exported).toContain("*italic*");
    expect(exported).toContain("`inline()`");
    expect(exported).toContain("> Quoted insight");
    expect(exported).toContain("[JsonLee](https://jsonlee12138.com)");

    const html = sanitizeCommentMarkdown(exported);
    expect(html).toContain("<strong>Bold</strong>");
    expect(html).toContain("<blockquote>");
    expect(html).toContain('href="https://jsonlee12138.com"');

    const generatedKey = `c_${uuidv7()}`;
    expect(generatedKey.slice(2)).toMatch(UUID_V7_REGEX);
  });
});
