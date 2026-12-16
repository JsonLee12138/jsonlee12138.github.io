import { $createCodeNode, $isCodeNode } from "@lexical/code";
import { $isLinkNode } from "@lexical/link";
import {
  $isListNode,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  REMOVE_LIST_COMMAND,
} from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $createQuoteNode, $isQuoteNode } from "@lexical/rich-text";
import { $setBlocksType } from "@lexical/selection";
import { $findMatchingParent, $getNearestNodeOfType } from "@lexical/utils";
import {
  $createParagraphNode,
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_LOW,
  FORMAT_TEXT_COMMAND,
  SELECTION_CHANGE_COMMAND,
} from "lexical";
import { useCallback, useEffect, useState } from "react";
import { FloatingLinkPopover } from "./FloatingLinkPopover";

export interface CommentToolbarLabels {
  toolbarLabel: string;
  bold: string;
  italic: string;
  inlineCode: string;
  codeBlock: string;
  quote: string;
  bulletList: string;
  orderedList: string;
  link: string;
  linkPlaceholder: string;
  linkApply: string;
  linkRemove: string;
}

export function CommentEditorToolbar({
  labels,
  disabled = false,
}: {
  labels: CommentToolbarLabels;
  disabled?: boolean;
}) {
  const [editor] = useLexicalComposerContext();
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [isCode, setIsCode] = useState(false);
  const [isLink, setIsLink] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [blockType, setBlockType] = useState<"paragraph" | "quote" | "code" | "ul" | "ol">(
    "paragraph",
  );
  const [linkOpen, setLinkOpen] = useState(false);

  const syncToolbar = useCallback(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) {
      return;
    }

    setIsBold(selection.hasFormat("bold"));
    setIsItalic(selection.hasFormat("italic"));
    setIsCode(selection.hasFormat("code"));

    const anchorNode = selection.anchor.getNode();
    const linkParent = $findMatchingParent(anchorNode, $isLinkNode);
    if ($isLinkNode(anchorNode)) {
      setIsLink(true);
      setLinkUrl(anchorNode.getURL());
    } else if (linkParent) {
      setIsLink(true);
      setLinkUrl(linkParent.getURL());
    } else {
      setIsLink(false);
      setLinkUrl("");
    }

    const topElement =
      anchorNode.getKey() === "root"
        ? anchorNode
        : $findMatchingParent(anchorNode, (node) => {
            const parent = node.getParent();
            return parent !== null && parent.getKey() === "root";
          });

    if (!topElement) {
      setBlockType("paragraph");
      return;
    }

    if ($isQuoteNode(topElement)) {
      setBlockType("quote");
    } else if ($isCodeNode(topElement)) {
      setBlockType("code");
    } else if ($isListNode(topElement)) {
      const parentList =
        $getNearestNodeOfType(anchorNode, topElement.constructor as never) ?? topElement;
      const listType = $isListNode(parentList) ? parentList.getListType() : "bullet";
      setBlockType(listType === "number" ? "ol" : "ul");
    } else {
      setBlockType("paragraph");
    }
  }, []);

  useEffect(() => {
    return editor.registerCommand(
      SELECTION_CHANGE_COMMAND,
      () => {
        syncToolbar();
        return false;
      },
      COMMAND_PRIORITY_LOW,
    );
  }, [editor, syncToolbar]);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        syncToolbar();
      });
    });
  }, [editor, syncToolbar]);

  const toggleBlock = (target: "quote" | "code") => {
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) {
        return;
      }
      if (blockType === target) {
        $setBlocksType(selection, () => $createParagraphNode());
      } else if (target === "quote") {
        $setBlocksType(selection, () => $createQuoteNode());
      } else {
        $setBlocksType(selection, () => $createCodeNode());
      }
    });
  };

  const toggleList = (target: "ul" | "ol") => {
    if (blockType === target) {
      editor.dispatchCommand(REMOVE_LIST_COMMAND, undefined);
      return;
    }
    editor.dispatchCommand(
      target === "ul" ? INSERT_UNORDERED_LIST_COMMAND : INSERT_ORDERED_LIST_COMMAND,
      undefined,
    );
  };

  const btnClass = (active: boolean) =>
    `mac-btn h-[26px] min-w-[26px] px-2 font-mono text-[11px] leading-none ${
      active ? "bg-plat-recess text-ink font-semibold" : "text-ink-secondary hover:text-ink"
    }`;

  return (
    <div className="border-b border-plat-shadow bg-plat-face">
      <div
        role="toolbar"
        aria-label={labels.toolbarLabel}
        className="flex flex-wrap items-center gap-1 px-2 py-1.5"
      >
        <button
          type="button"
          disabled={disabled}
          aria-pressed={isBold}
          aria-label={labels.bold}
          title={labels.bold}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "bold")}
          className={btnClass(isBold)}
        >
          B
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={isItalic}
          aria-label={labels.italic}
          title={labels.italic}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "italic")}
          className={`${btnClass(isItalic)} italic`}
        >
          I
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={isCode}
          aria-label={labels.inlineCode}
          title={labels.inlineCode}
          onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "code")}
          className={btnClass(isCode)}
        >
          {"`c`"}
        </button>

        <span className="mx-0.5 h-3.5 w-px bg-plat-shadow" aria-hidden="true" />

        <button
          type="button"
          disabled={disabled}
          aria-pressed={blockType === "quote"}
          aria-label={labels.quote}
          title={labels.quote}
          onClick={() => toggleBlock("quote")}
          className={btnClass(blockType === "quote")}
        >
          &ldquo;
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={blockType === "code"}
          aria-label={labels.codeBlock}
          title={labels.codeBlock}
          onClick={() => toggleBlock("code")}
          className={btnClass(blockType === "code")}
        >
          {"</>"}
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={blockType === "ul"}
          aria-label={labels.bulletList}
          title={labels.bulletList}
          onClick={() => toggleList("ul")}
          className={btnClass(blockType === "ul")}
        >
          &bull;
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={blockType === "ol"}
          aria-label={labels.orderedList}
          title={labels.orderedList}
          onClick={() => toggleList("ol")}
          className={btnClass(blockType === "ol")}
        >
          1.
        </button>

        <span className="mx-0.5 h-3.5 w-px bg-plat-shadow" aria-hidden="true" />

        <button
          type="button"
          disabled={disabled}
          aria-pressed={isLink || linkOpen}
          aria-label={labels.link}
          title={labels.link}
          onClick={() => setLinkOpen((prev) => !prev)}
          className={btnClass(isLink || linkOpen)}
        >
          {labels.link}
        </button>
      </div>

      <FloatingLinkPopover
        open={linkOpen}
        initialUrl={linkUrl}
        placeholder={labels.linkPlaceholder}
        applyLabel={labels.linkApply}
        removeLabel={labels.linkRemove}
        onClose={() => setLinkOpen(false)}
      />
    </div>
  );
}
