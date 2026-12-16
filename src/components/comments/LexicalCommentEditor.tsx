import { $convertToMarkdownString } from "@lexical/markdown";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { LinkPlugin } from "@lexical/react/LexicalLinkPlugin";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { MarkdownShortcutPlugin } from "@lexical/react/LexicalMarkdownShortcutPlugin";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { $getRoot, COMMAND_PRIORITY_HIGH, KEY_ENTER_COMMAND, type EditorState } from "lexical";
import { useEffect, useMemo, useState } from "react";
import { sanitizeSafeUrl } from "../../lib/security/sanitize";
import { CommentEditorToolbar, type CommentToolbarLabels } from "./lexical/CommentEditorToolbar";
import { SlashCommandMenu } from "./lexical/SlashCommandMenu";
import { commentEditorTheme } from "./lexical/comment-editor-theme";
import { COMMENT_EDITOR_NODES, COMMENT_MARKDOWN_TRANSFORMERS } from "./lexical/transformers";

export interface LexicalCommentEditorLabels extends CommentToolbarLabels {
  slashHint: string;
}

export interface LexicalCommentEditorProps {
  id: string;
  resetCounter: number;
  maxLength: number;
  placeholder: string;
  charCountText: string;
  disabled?: boolean;
  labels: LexicalCommentEditorLabels;
  onChange: (markdown: string) => void;
  onSubmitShortcut: () => void;
}

function canSupportLexicalDom(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  if (typeof window.getSelection !== "function" || typeof document.createElement !== "function") {
    return false;
  }
  try {
    const probe = document.createElement("div");
    return Boolean(probe && probe.style && typeof probe.addEventListener === "function");
  } catch {
    return false;
  }
}

function SubmitShortcutPlugin({ disabled, onSubmit }: { disabled: boolean; onSubmit: () => void }) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    return editor.registerCommand(
      KEY_ENTER_COMMAND,
      (event: KeyboardEvent | null) => {
        if (!disabled && event && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          onSubmit();
          return true;
        }
        return false;
      },
      COMMAND_PRIORITY_HIGH,
    );
  }, [editor, disabled, onSubmit]);

  return null;
}

function ClearEditorPlugin({ resetCounter }: { resetCounter: number }) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    if (resetCounter <= 0) {
      return;
    }
    editor.update(() => {
      const root = $getRoot();
      root.clear();
    });
  }, [editor, resetCounter]);

  return null;
}

function EditableSyncPlugin({ disabled }: { disabled: boolean }) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    editor.setEditable(!disabled);
  }, [editor, disabled]);

  return null;
}

export function LexicalCommentEditor({
  id,
  resetCounter,
  maxLength,
  placeholder,
  charCountText,
  disabled = false,
  labels,
  onChange,
  onSubmitShortcut,
}: LexicalCommentEditorProps) {
  const [mounted, setMounted] = useState(false);
  const [fallbackValue, setFallbackValue] = useState("");

  useEffect(() => {
    if (canSupportLexicalDom()) {
      setMounted(true);
    }
  }, []);

  useEffect(() => {
    if (resetCounter > 0) {
      setFallbackValue("");
    }
  }, [resetCounter]);

  const initialConfig = useMemo(
    () => ({
      namespace: "JsonLeeBlogCommentEditor",
      theme: commentEditorTheme,
      nodes: COMMENT_EDITOR_NODES,
      editable: !disabled,
      onError(error: Error) {
        throw error;
      },
    }),
    [],
  );

  const handleEditorChange = (editorState: EditorState) => {
    editorState.read(() => {
      const markdown = $convertToMarkdownString(COMMENT_MARKDOWN_TRANSFORMERS).trimEnd();
      onChange(markdown.slice(0, maxLength));
    });
  };

  if (!mounted) {
    return (
      <div data-lexical-comment-editor="true" className="mac-inset overflow-hidden bg-plat-input">
        <div className="border-b border-plat-shadow bg-plat-face px-2 py-1.5 font-mono text-[11px] text-ink-muted">
          {labels.toolbarLabel}
        </div>
        <textarea
          id={id}
          rows={4}
          value={fallbackValue}
          maxLength={maxLength}
          disabled={disabled}
          onChange={(event) => {
            const next = event.target.value;
            setFallbackValue(next);
            onChange(next);
          }}
          placeholder={placeholder}
          className="min-h-[120px] w-full resize-y bg-transparent px-3 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none"
        />
        <div className="flex items-center justify-between gap-2 border-t border-plat-shadow bg-plat-face px-2.5 py-1 font-mono text-[10px] text-ink-muted">
          <span>{labels.slashHint}</span>
          <span>{charCountText}</span>
        </div>
      </div>
    );
  }

  return (
    <div data-lexical-comment-editor="true" className="mac-inset overflow-hidden bg-plat-input">
      <LexicalComposer initialConfig={initialConfig}>
        <CommentEditorToolbar labels={labels} disabled={disabled} />

        <div className="relative">
          <RichTextPlugin
            contentEditable={
              <ContentEditable
                id={id}
                aria-placeholder={placeholder}
                placeholder={
                  <div className="pointer-events-none absolute left-3 top-2.5 select-none text-xs text-ink-muted">
                    {placeholder}
                  </div>
                }
                className="min-h-[120px] px-3 py-2.5 text-xs text-ink outline-none"
              />
            }
            ErrorBoundary={LexicalErrorBoundary}
          />
          <HistoryPlugin />
          <ListPlugin />
          <LinkPlugin validateUrl={(url) => sanitizeSafeUrl(url) !== null} />
          <MarkdownShortcutPlugin transformers={COMMENT_MARKDOWN_TRANSFORMERS} />
          <OnChangePlugin onChange={handleEditorChange} ignoreSelectionChange />
          <SlashCommandMenu labels={labels} />
          <SubmitShortcutPlugin disabled={disabled} onSubmit={onSubmitShortcut} />
          <ClearEditorPlugin resetCounter={resetCounter} />
          <EditableSyncPlugin disabled={disabled} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-plat-shadow bg-plat-face px-2.5 py-1 font-mono text-[10px] text-ink-muted">
          <span>{labels.slashHint}</span>
          <span>{charCountText}</span>
        </div>
      </LexicalComposer>
    </div>
  );
}
