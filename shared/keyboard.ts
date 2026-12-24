/** True when the user is typing in a field — global shortcuts should stand down. */
export function isKeyboardTypingContext(target: EventTarget | null = document.activeElement): boolean {
  const candidates = new Set<HTMLElement>();
  if (target instanceof HTMLElement) candidates.add(target);
  if (document.activeElement instanceof HTMLElement) candidates.add(document.activeElement);

  for (const el of candidates) {
    if (el.isContentEditable) return true;

    const tag = el.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;

    const role = el.getAttribute("role");
    if (role === "textbox" || role === "combobox" || role === "searchbox") return true;

    if (el.closest(".monaco-editor")) return true;
    if (el.closest(".pm-variable-builder-overlay")) return true;
    if (el.closest(".pm-variable-field")) return true;
    if (el.closest(".xblox-variables-panel input, .xblox-variables-panel textarea, .xblox-variables-panel select")) return true;
  }

  return false;
}
