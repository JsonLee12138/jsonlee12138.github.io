import { $createCodeNode } from "@lexical/code";
import { INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND } from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $createQuoteNode } from "@lexical/rich-text";
import { $setBlocksType } from "@lexical/selection";
import {
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  COMMAND_PRIORITY_HIGH,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND,
} from "lexical";
import { useEffect, useState } from "react";

export interface SlashCommandLabels {
  quote: string;
  codeBlock: string;
  bulletList: string;
  orderedList: string;
}

type SlashOptionId = "quote" | "code" | "ul" | "ol";

export function SlashCommandMenu({ labels }: { labels: SlashCommandLabels }) {
  const [editor] = useLexicalComposerContext();
  const [query, setQuery] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const allOptions: Array<{ id: SlashOptionId; label: string; token: string }> = [
    { id: "quote", label: labels.quote, token: "quote" },
    { id: "code", label: labels.codeBlock, token: "code" },
    { id: "ul", label: labels.bulletList, token: "list" },
    { id: "ol", label: labels.orderedList, token: "numbered" },
  ];
  const options = allOptions.filter((item) => {
    if (!query) {
      return true;
    }
    const q = query.toLowerCase();
    return item.token.includes(q) || item.label.toLowerCase().includes(q);
  });

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
          setQuery(null);
          return;
        }
        const anchorNode = selection.anchor.getNode();
        if (!$isTextNode(anchorNode)) {
          setQuery(null);
          return;
        }
        const textBefore = anchorNode.getTextContent().slice(0, selection.anchor.offset);
        const match = textBefore.match(/(?:^|\s)\/([A-Za-z0-9_-]{0,16})$/);
        if (match) {
          setQuery(match[1] ?? "");
          setSelectedIndex(0);
        } else {
          setQuery(null);
        }
      });
    });
  }, [editor]);

  const applyOption = (optionId: SlashOptionId) => {
    editor.update(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
        return;
      }
      const anchorNode = selection.anchor.getNode();
      if ($isTextNode(anchorNode)) {
        const text = anchorNode.getTextContent();
        const before = text.slice(0, selection.anchor.offset);
        const match = before.match(/\/[A-Za-z0-9_-]{0,16}$/);
        if (match && match.index !== undefined) {
          const nextText = text.slice(0, match.index) + text.slice(selection.anchor.offset);
          anchorNode.setTextContent(nextText);
          anchorNode.select(match.index, match.index);
        }
      }
      const nextSelection = $getSelection();
      if (!$isRangeSelection(nextSelection)) {
        return;
      }
      if (optionId === "quote") {
        $setBlocksType(nextSelection, () => $createQuoteNode());
      } else if (optionId === "code") {
        $setBlocksType(nextSelection, () => $createCodeNode());
      }
    });

    if (optionId === "ul") {
      editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined);
    } else if (optionId === "ol") {
      editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined);
    }
    setQuery(null);
  };

  useEffect(() => {
    if (query === null || options.length === 0) {
      return;
    }

    const unregDown = editor.registerCommand(
      KEY_ARROW_DOWN_COMMAND,
      (event) => {
        event?.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % options.length);
        return true;
      },
      COMMAND_PRIORITY_HIGH,
    );

    const unregUp = editor.registerCommand(
      KEY_ARROW_UP_COMMAND,
      (event) => {
        event?.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + options.length) % options.length);
        return true;
      },
      COMMAND_PRIORITY_HIGH,
    );

    const unregEnter = editor.registerCommand(
      KEY_ENTER_COMMAND,
      (event) => {
        const selected = options[selectedIndex];
        if (!selected) {
          return false;
        }
        event?.preventDefault();
        applyOption(selected.id);
        return true;
      },
      COMMAND_PRIORITY_HIGH,
    );

    const unregEsc = editor.registerCommand(
      KEY_ESCAPE_COMMAND,
      (event) => {
        event?.preventDefault();
        setQuery(null);
        return true;
      },
      COMMAND_PRIORITY_HIGH,
    );

    return () => {
      unregDown();
      unregUp();
      unregEnter();
      unregEsc();
    };
  }, [editor, query, options, selectedIndex]);

  if (query === null || options.length === 0) {
    return null;
  }

  return (
    <div
      data-lexical-slash-menu="true"
      className="border-t border-plat-shadow bg-plat-face px-2 py-1.5 flex flex-wrap gap-1.5"
    >
      {options.map((opt, idx) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => applyOption(opt.id)}
          className={`mac-btn px-2 py-1 font-mono text-[11px] ${
            idx === selectedIndex ? "bg-plat-recess text-ink font-semibold" : "text-ink-secondary"
          }`}
        >
          /{opt.token} · {opt.label}
        </button>
      ))}
    </div>
  );
}
