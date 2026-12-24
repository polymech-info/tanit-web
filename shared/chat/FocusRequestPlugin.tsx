import { useRef, useEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";

type FocusRequestPluginProps = {
  focusRequestToken?: number;
};

/** Focus the editor when an external token bumps (e.g. after typeahead insert). */
export function FocusRequestPlugin({ focusRequestToken = 0 }: FocusRequestPluginProps) {
  const [editor] = useLexicalComposerContext();
  const lastTokenRef = useRef(focusRequestToken);

  useEffect(() => {
    if (focusRequestToken === lastTokenRef.current) return;
    lastTokenRef.current = focusRequestToken;
    // Prefer end over Lexical's default rootStart when selection was cleared.
    editor.focus(undefined, { defaultSelection: "rootEnd" });
  }, [editor, focusRequestToken]);

  return null;
}
