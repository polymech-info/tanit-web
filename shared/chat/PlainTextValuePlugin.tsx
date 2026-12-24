import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { $getSelection, $isRangeSelection, $isTextNode, type EditorState } from "lexical";

import { extractAtTriggerInSegment, type AtTriggerMatch } from "../search/searchCollectDocument";
import {
  $getComposerPlainTextOffset,
  $initializeFromPlainText,
  $selectComposerPlainTextOffset,
  $serializeToPlainText,
} from "./chatComposerCodec";

type PlainTextValuePluginProps = {
  value: string;
  onChange: (plainText: string) => void;
  onAtTriggerChange?: (match: AtTriggerMatch | null) => void;
};

function atTriggerKey(match: AtTriggerMatch | null): string {
  return match ? `${match.trigger}:${match.start}:${match.end}:${match.query}` : "";
}

/** Keep Lexical state in sync with external wire-format plain text. */
export function PlainTextValuePlugin({ value, onChange, onAtTriggerChange }: PlainTextValuePluginProps) {
  const [editor] = useLexicalComposerContext();
  const lastEmittedRef = useRef(value);
  const pendingExternalRef = useRef<string | null>(null);
  const onChangeRef = useRef(onChange);
  const onAtTriggerChangeRef = useRef(onAtTriggerChange);
  const lastAtTriggerKeyRef = useRef<string | null>(null);
  onChangeRef.current = onChange;
  onAtTriggerChangeRef.current = onAtTriggerChange;

  const applyExternalValue = useCallback((nextValue: string) => {
    lastEmittedRef.current = nextValue;
    editor.update(() => {
      const current = $serializeToPlainText();
      if (current === nextValue) return;

      const caret = $getComposerPlainTextOffset();
      const appended = nextValue.startsWith(current) && nextValue.length > current.length;
      $initializeFromPlainText(nextValue);
      if (appended) {
        $selectComposerPlainTextOffset(nextValue.length);
      } else if (caret != null) {
        $selectComposerPlainTextOffset(Math.min(caret, nextValue.length));
      } else {
        $selectComposerPlainTextOffset(nextValue.length);
      }
    });
  }, [editor]);

  // Apply external value updates without dropping the caret to offset 0.
  useLayoutEffect(() => {
    if (value === lastEmittedRef.current) {
      pendingExternalRef.current = null;
      return;
    }
    if (editor.isComposing()) {
      pendingExternalRef.current = value;
      return;
    }
    pendingExternalRef.current = null;
    applyExternalValue(value);
  }, [applyExternalValue, editor, value]);

  // Flush a value that arrived during IME composition once composition ends.
  useEffect(() => {
    return editor.registerUpdateListener(() => {
      if (editor.isComposing()) return;
      const pending = pendingExternalRef.current;
      if (pending == null || pending === lastEmittedRef.current) return;
      pendingExternalRef.current = null;
      applyExternalValue(pending);
    });
  }, [applyExternalValue, editor]);

  // Selection-only updates still need @-trigger tracking; text sync uses ignoreSelectionChange.
  useEffect(() => {
    if (!onAtTriggerChange) return;
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const notify = onAtTriggerChangeRef.current;
        if (!notify) return;

        const selection = $getSelection();
        let next: AtTriggerMatch | null = null;
        if ($isRangeSelection(selection) && selection.isCollapsed()) {
          const anchorNode = selection.anchor.getNode();
          if ($isTextNode(anchorNode)) {
            next = extractAtTriggerInSegment(anchorNode.getTextContent(), selection.anchor.offset);
          }
        }

        const key = atTriggerKey(next);
        if (lastAtTriggerKeyRef.current === key) return;
        lastAtTriggerKeyRef.current = key;
        notify(next);
      });
    });
  }, [editor, onAtTriggerChange]);

  const handleEditorChange = useCallback((editorState: EditorState) => {
    editorState.read(() => {
      const next = $serializeToPlainText();
      if (next !== lastEmittedRef.current) {
        lastEmittedRef.current = next;
        onChangeRef.current(next);
      }
    });
  }, []);

  return (
    <OnChangePlugin
      ignoreSelectionChange
      onChange={handleEditorChange}
    />
  );
}

/** Read the active `@` trigger from the current Lexical selection. */
export function readAtTriggerFromLexicalEditor(): AtTriggerMatch | null {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) return null;
  const anchorNode = selection.anchor.getNode();
  if (!$isTextNode(anchorNode)) return null;
  return extractAtTriggerInSegment(anchorNode.getTextContent(), selection.anchor.offset);
}
