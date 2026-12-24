import { forwardRef, useImperativeHandle, useMemo, useRef, type MutableRefObject } from "react";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { $getRoot, type LexicalEditor } from "lexical";
import { ParagraphNode } from "lexical";

import type { AtTriggerMatch } from "../search/searchCollectDocument";
import type { SearchCollectedEntity } from "../search/searchCollect";
import type { SearchExtraItem } from "../search/searchExtraItems";
import type { SearchHit } from "../search/SearchResults";
import { CollectPillNode } from "./CollectPillNode";
import { ChatComposerEditorProvider } from "./ChatComposerEditorContext";
import { $initializeFromPlainText } from "./chatComposerCodec";
import { EnterSubmitPlugin } from "./EnterSubmitPlugin";
import { FocusRequestPlugin } from "./FocusRequestPlugin";
import { EditableSyncPlugin } from "./EditableSyncPlugin";
import { ClipboardPastePlugin } from "./ClipboardPastePlugin";
import { CollectClipboardPlugin } from "./CollectClipboardPlugin";
import {
  insertCollectExtraItem,
  insertCollectHit,
  InsertCollectEntityPlugin,
  removeAtTrigger,
} from "./InsertCollectEntityPlugin";
import { PlainTextValuePlugin } from "./PlainTextValuePlugin";
import { LexicalComposerBridge } from "./LexicalComposerBridge";
import "./chat-composer.css";

export type ChatComposerEditorProps = {
  /** Wire-format plain text (`@[kind:label](path)` tokens + free text). */
  value: string;
  onChange: (plainText: string) => void;
  placeholder?: string;
  className?: string;
  /** Anchor ref for typeahead placement (contenteditable root). */
  editorRef?: MutableRefObject<HTMLDivElement | null>;
  onSubmit?: () => void;
  onAtTriggerChange?: (match: AtTriggerMatch | null) => void;
  onPillClick?: (entity: SearchCollectedEntity, event?: { detail?: number }) => void;
  focusRequestToken?: number;
  disabled?: boolean;
  /** When set, editor fills a drag-resized shell and scrolls internally. */
  resized?: boolean;
  /** Native paste hook (e.g. image → context). Return true when handled. */
  onPaste?: (event: ClipboardEvent) => void | boolean | Promise<void | boolean>;
};

export type ChatComposerEditorHandle = {
  getEditor: () => LexicalEditor | null;
  focus: () => void;
  insertHit: (hit: SearchHit) => void;
  insertExtraItem: (item: SearchExtraItem) => void;
  removeAtTrigger: () => void;
  clear: () => void;
};

function onEditorError(error: Error) {
  console.error("[chat-composer]", error);
}

export const ChatComposerEditor = forwardRef<ChatComposerEditorHandle, ChatComposerEditorProps>(
  function ChatComposerEditor(props, ref) {
    const {
      value,
      onChange,
      placeholder = "Message…",
      className,
      editorRef: externalEditorRef,
      onSubmit,
      onAtTriggerChange,
      onPillClick,
      focusRequestToken,
      disabled = false,
      resized = false,
      onPaste,
    } = props;

    const lexicalEditorRef = useRef<LexicalEditor | null>(null);
    const shellRef = useRef<HTMLDivElement | null>(null);

    const initialConfig = useMemo(
      () => ({
        namespace: "pm-chat-composer",
        editable: !disabled,
        theme: {
          paragraph: "chat-composer-paragraph",
        },
        nodes: [ParagraphNode, CollectPillNode],
        onError: onEditorError,
        editorState: () => {
          $initializeFromPlainText(value);
        },
      }),
      // Seed only on first mount; external updates go through PlainTextValuePlugin.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [],
    );

    useImperativeHandle(ref, () => ({
      getEditor: () => lexicalEditorRef.current,
      focus: () => lexicalEditorRef.current?.focus(),
      insertHit: (hit) => {
        const editor = lexicalEditorRef.current;
        if (editor) insertCollectHit(editor, hit);
      },
      insertExtraItem: (item) => {
        const editor = lexicalEditorRef.current;
        if (editor) insertCollectExtraItem(editor, item);
      },
      removeAtTrigger: () => {
        const editor = lexicalEditorRef.current;
        if (editor) removeAtTrigger(editor);
      },
      clear: () => {
        lexicalEditorRef.current?.update(() => {
          $getRoot().clear();
          $initializeFromPlainText("");
          $getRoot().selectEnd();
        });
        onChange("");
      },
    }), [onChange]);

    const rootClassName = [
      "chat-composer-editor",
      resized ? "chat-composer-editor--resized" : "",
      className ?? "",
    ].filter(Boolean).join(" ");

    return (
      <div
        ref={(node) => {
          shellRef.current = node;
          if (externalEditorRef) externalEditorRef.current = node;
        }}
        className={rootClassName}
        data-placeholder={placeholder}
      >
        <LexicalComposer
          initialConfig={initialConfig}
        >
          <ChatComposerEditorProvider onPillClick={onPillClick}>
            <LexicalComposerBridge editorRef={lexicalEditorRef} />
            <RichTextPlugin
              contentEditable={(
                <ContentEditable className="chat-composer-input" />
              )}
              placeholder={(
                <div className="chat-composer-placeholder">{placeholder}</div>
              )}
              ErrorBoundary={LexicalErrorBoundary}
            />
            <HistoryPlugin />
            <PlainTextValuePlugin
              value={value}
              onChange={onChange}
              onAtTriggerChange={onAtTriggerChange}
            />
            <EnterSubmitPlugin onSubmit={onSubmit} enabled={Boolean(onSubmit)} />
            <InsertCollectEntityPlugin />
            <ClipboardPastePlugin onPaste={onPaste} />
            <CollectClipboardPlugin />
            <FocusRequestPlugin focusRequestToken={focusRequestToken} />
            <EditableSyncPlugin editable={!disabled} />
          </ChatComposerEditorProvider>
        </LexicalComposer>
      </div>
    );
  },
);
