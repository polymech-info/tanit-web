/** Blocks settings-window Esc-close while a nested overlay (popover, etc.) is open. */
let trapDepth = 0;

const OPEN_OVERLAY_SELECTOR = [
  '[role="dialog"][data-state="open"]',
  '[role="alertdialog"][data-state="open"]',
  '[role="listbox"][data-state="open"]',
  '[role="menu"][data-state="open"]',
  ".pm-variable-inline-menu",
].join(",");

export function pushOverlayTrap(): void {
  trapDepth += 1;
  if (typeof document !== "undefined") {
    document.body.dataset.pmOverlayTrap = "1";
  }
}

export function popOverlayTrap(): void {
  trapDepth = Math.max(0, trapDepth - 1);
  if (typeof document !== "undefined" && trapDepth === 0) {
    delete document.body.dataset.pmOverlayTrap;
  }
}

export function hasOpenDismissableLayer(doc: Document = document): boolean {
  if (typeof document === "undefined") return false;
  return !!doc.querySelector(OPEN_OVERLAY_SELECTOR);
}

function hasTransientEscTarget(doc: Document = document): boolean {
  const active = doc.activeElement;
  if (!active) return false;
  return active.classList.contains("pm-custom-inline-rename");
}

/** True while Esc should dismiss an overlay/local editor, not close settings. */
export function shouldDeferSettingsEscClose(event: KeyboardEvent): boolean {
  if (event.key !== "Escape") return false;
  if (trapDepth > 0) return true;
  if (typeof document !== "undefined" && document.body?.dataset.pmOverlayTrap === "1") return true;
  if (hasOpenDismissableLayer()) return true;
  if (hasTransientEscTarget()) return true;
  return false;
}

/** True when Esc should close the settings shell (one press, no key-repeat cascade). */
export function shouldCloseSettingsOnEscape(event: KeyboardEvent): boolean {
  if (event.key !== "Escape") return false;
  if (event.repeat) return false;
  return !shouldDeferSettingsEscClose(event);
}

/** @deprecated Prefer shouldDeferSettingsEscClose / shouldCloseSettingsOnEscape. */
export function isOverlayTrapActive(): boolean {
  return trapDepth > 0 || hasOpenDismissableLayer() || hasTransientEscTarget();
}
