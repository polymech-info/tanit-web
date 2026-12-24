const HIGHLIGHT_MS = 2200;

export function flashPropertyFieldHighlight(element: HTMLElement | null | undefined): void {
  if (!element) return;
  element.classList.add("xblox-param-field--highlight");
  window.setTimeout(() => {
    element.classList.remove("xblox-param-field--highlight");
  }, HIGHLIGHT_MS);
}

export function focusXbloxPropertyField(
  container: HTMLElement | null | undefined,
  propertyKey: string,
): boolean {
  if (!container || !propertyKey) return false;
  const field = container.querySelector<HTMLElement>(
    `[data-xblox-param="${CSS.escape(propertyKey)}"]`,
  );
  if (!field) return false;

  const focusTarget = field.matches("input, select, textarea, button")
    ? field
    : field.querySelector<HTMLElement>("input, select, textarea, button");
  // Re-focusing an already-active text field resets the caret (WebView2 / Chromium).
  if (focusTarget && document.activeElement === focusTarget) {
    flashPropertyFieldHighlight(field);
    return true;
  }

  field.closest<HTMLDetailsElement>("details.xblox-prop-group")?.setAttribute("open", "");
  field.scrollIntoView({ block: "nearest", behavior: "smooth" });
  flashPropertyFieldHighlight(field);
  focusTarget?.focus({ preventScroll: true });
  return true;
}
