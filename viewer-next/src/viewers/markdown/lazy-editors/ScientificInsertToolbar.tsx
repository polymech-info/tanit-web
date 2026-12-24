import { ButtonWithTooltip, insertMarkdown$, usePublisher } from "@mdxeditor/editor";
import { FunctionSquare, StickyNote } from "lucide-react";

const DIRECTIVE_SNIPPETS: Record<string, string> = {
  note: ":::note\nImportant information.\n:::",
  tip: ":::tip\nHelpful suggestion.\n:::",
  warning: ":::warning\nProceed with caution.\n:::",
  exercise: ":::exercise\nSolve for x.\n:::",
  theorem: ":::theorem\nFor all x, ...\n:::",
};

export function InsertDirectiveButton({ kind }: { kind: keyof typeof DIRECTIVE_SNIPPETS }) {
  const insert = usePublisher(insertMarkdown$);
  return (
    <ButtonWithTooltip
      title={`Insert ${kind} block`}
      onClick={() => insert(DIRECTIVE_SNIPPETS[kind])}
    >
      <StickyNote className="h-4 w-4" />
    </ButtonWithTooltip>
  );
}

export function InsertInlineMathButton() {
  const insert = usePublisher(insertMarkdown$);
  return (
    <ButtonWithTooltip title="Insert inline math" onClick={() => insert("$E = mc^2$")}>
      <FunctionSquare className="h-4 w-4" />
    </ButtonWithTooltip>
  );
}

export function InsertDisplayMathButton() {
  const insert = usePublisher(insertMarkdown$);
  return (
    <ButtonWithTooltip
      title="Insert display math"
      onClick={() => insert("$$\n\\int_0^\\infty e^{-x^2}\\,dx\n$$")}
    >
      <span className="text-xs font-semibold">∫</span>
    </ButtonWithTooltip>
  );
}

export function InsertCitationButton() {
  const insert = usePublisher(insertMarkdown$);
  return (
    <ButtonWithTooltip title="Insert citation" onClick={() => insert("[@reference2025]")}>
      <span className="text-xs font-semibold">@</span>
    </ButtonWithTooltip>
  );
}

export function InsertFootnoteButton() {
  const insert = usePublisher(insertMarkdown$);
  return (
    <ButtonWithTooltip title="Insert footnote" onClick={() => insert("Footnote text[^note1]\n\n[^note1]: Source details.")}>
      <span className="text-xs font-semibold">fn</span>
    </ButtonWithTooltip>
  );
}
