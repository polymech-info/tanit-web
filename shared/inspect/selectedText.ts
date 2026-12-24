const TEXT_INPUT = /^(text|search|url|tel)$/i;

/** Current window/input selection. Password fields are never returned. */
export function readSelectedText(root: Document = document): string {
  const active = root.activeElement;
  if (active instanceof HTMLInputElement && /^password$/i.test(active.type)) {
    return "";
  }

  const selection =
    root.getSelection?.() ??
    root.defaultView?.getSelection() ??
    null;
  if (selection && !selection.isCollapsed) {
    const text = selection.toString();
    if (text) return text;
  }

  if (active instanceof HTMLTextAreaElement) {
    const start = active.selectionStart ?? 0;
    const end = active.selectionEnd ?? 0;
    return end > start ? active.value.substring(start, end) : "";
  }
  if (active instanceof HTMLInputElement && TEXT_INPUT.test(active.type || "text")) {
    const start = active.selectionStart ?? 0;
    const end = active.selectionEnd ?? 0;
    return end > start ? active.value.substring(start, end) : "";
  }
  return "";
}
