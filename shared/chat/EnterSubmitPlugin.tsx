import { useEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { COMMAND_PRIORITY_LOW, KEY_ENTER_COMMAND } from "lexical";

type EnterSubmitPluginProps = {
  onSubmit?: () => void;
  /** When true, Enter submits and Shift+Enter inserts a newline. */
  enabled?: boolean;
};

/** Multiline composer: Enter submits, Shift+Enter inserts a newline. */
export function EnterSubmitPlugin({ onSubmit, enabled = true }: EnterSubmitPluginProps) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    if (!enabled || !onSubmit) return;

    return editor.registerCommand(
      KEY_ENTER_COMMAND,
      (event: KeyboardEvent | null) => {
        if (event?.shiftKey) return false;
        event?.preventDefault();
        onSubmit();
        return true;
      },
      COMMAND_PRIORITY_LOW,
    );
  }, [editor, enabled, onSubmit]);

  return null;
}
