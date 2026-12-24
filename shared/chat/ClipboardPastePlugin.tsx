import { useEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { COMMAND_PRIORITY_HIGH, PASTE_COMMAND } from "lexical";

type ClipboardPastePluginProps = {
  onPaste?: (event: ClipboardEvent) => void | boolean | Promise<void | boolean>;
};

/** Forward native paste events (e.g. image → chat context) before Lexical handles them. */
export function ClipboardPastePlugin({ onPaste }: ClipboardPastePluginProps) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    if (!onPaste) return;

    return editor.registerCommand(
      PASTE_COMMAND,
      (event: ClipboardEvent) => {
        const result = onPaste(event);
        if (result instanceof Promise) {
          // Async handlers must call preventDefault synchronously when they handle paste.
          void result.then((handled) => {
            if (handled) event.preventDefault();
          });
          return false;
        }
        if (result) {
          event.preventDefault();
          return true;
        }
        return false;
      },
      COMMAND_PRIORITY_HIGH,
    );
  }, [editor, onPaste]);

  return null;
}
