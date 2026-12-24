import { useEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $getRoot,
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_HIGH,
  COPY_COMMAND,
  CUT_COMMAND,
  PASTE_COMMAND,
} from "lexical";

import {
  $insertPlainTextAtSelection,
  $replaceEditorWithPlainText,
  $selectionCoversWholeComposer,
  $serializeSelectionToPlainText,
  $selectionCoversWholeComposer,
} from "./chatComposerCodec";

function writePlainTextToClipboard(event: ClipboardEvent, text: string): void {
  event.preventDefault();
  event.clipboardData?.setData("text/plain", text);
}

/** Copy/cut/paste using collect wire format (`@[kind:label](path)`). */
export function CollectClipboardPlugin() {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    const copyCut = (event: ClipboardEvent | KeyboardEvent | null, isCut: boolean) => {
      let text = "";
      editor.getEditorState().read(() => {
        text = $serializeSelectionToPlainText();
      });
      if (!text) return false;

      if (event && "clipboardData" in event && event.clipboardData) {
        writePlainTextToClipboard(event as ClipboardEvent, text);
      } else if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(text);
      }

      if (isCut) {
        editor.update(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) return;
          if ($selectionCoversWholeComposer()) {
            $getRoot().clear();
            $replaceEditorWithPlainText("");
            return;
          }
          selection.removeText();
        });
      }

      return true;
    };

    const unregisterCopy = editor.registerCommand(
      COPY_COMMAND,
      (event) => copyCut(event, false),
      COMMAND_PRIORITY_HIGH,
    );

    const unregisterCut = editor.registerCommand(
      CUT_COMMAND,
      (event) => copyCut(event, true),
      COMMAND_PRIORITY_HIGH,
    );

    const unregisterPaste = editor.registerCommand(
      PASTE_COMMAND,
      (event: ClipboardEvent) => {
        const raw = event.clipboardData?.getData("text/plain") ?? "";
        if (!raw) return false;

        event.preventDefault();
        editor.update(() => {
          const selection = $getSelection();
          if ($isRangeSelection(selection) && !selection.isCollapsed()) {
            if ($selectionCoversWholeComposer()) {
              $replaceEditorWithPlainText(raw);
              return;
            }
            selection.removeText();
          }
          $insertPlainTextAtSelection(raw);
        });
        return true;
      },
      COMMAND_PRIORITY_HIGH,
    );

    return () => {
      unregisterCopy();
      unregisterCut();
      unregisterPaste();
    };
  }, [editor]);

  return null;
}
