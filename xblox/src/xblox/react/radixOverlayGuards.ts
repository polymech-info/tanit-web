/** Radix Select renders its listbox in a portal; keep parent popovers/dialogs open. */
export function isNestedRadixSelectTarget(target: EventTarget | null): boolean {
  const node = target as HTMLElement | null;
  if (!node) return false;
  return Boolean(
    node.closest(".pm-radix-select-content")
    || node.closest("[data-radix-select-content]")
    || node.closest("[data-radix-select-viewport]")
    || node.closest("[data-radix-popper-content-wrapper]")
  );
}

export function preventDismissOnNestedSelect(event: Event): void {
  if (isNestedRadixSelectTarget(event.target)) {
    event.preventDefault();
  }
}
