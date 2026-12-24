import type { DurableLocator } from "./types";

export function buildDurableLocator(el: Element): DurableLocator {
  const testId = el.getAttribute("data-testid") || undefined;
  const ariaLabel = el.getAttribute("aria-label") || undefined;
  const role = el.getAttribute("role") || undefined;
  const id = el.id || undefined;
  const tag = el.tagName.toLowerCase();
  const textSig = (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 48).toLowerCase() || undefined;
  let cssHint: string | undefined;
  if (testId) cssHint = `[data-testid="${cssEscape(testId)}"]`;
  else if (id) cssHint = `#${cssEscape(id)}`;
  else if (ariaLabel) cssHint = `${tag}[aria-label="${cssEscape(ariaLabel)}"]`;
  return { testId, ariaLabel, role, tag, id, textSig, cssHint };
}

function cssEscape(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/** Re-ground a durable locator in the live document (V3). */
export function reGround(locator: DurableLocator): Element | null {
  try {
    if (locator.cssHint) {
      const hit = document.querySelector(locator.cssHint);
      if (hit instanceof Element && hit.isConnected) return hit;
    }
  } catch {
    /* bad selector */
  }
  if (locator.testId) {
    const hit = document.querySelector(`[data-testid="${cssEscape(locator.testId)}"]`);
    if (hit instanceof Element && hit.isConnected) return hit;
  }
  if (locator.id) {
    const hit = document.getElementById(locator.id);
    if (hit && hit.isConnected) return hit;
  }
  if (locator.ariaLabel) {
    const candidates = document.querySelectorAll(
      `${locator.tag || "*"}[aria-label="${cssEscape(locator.ariaLabel)}"]`,
    );
    for (const c of Array.from(candidates)) {
      if (c instanceof Element && c.isConnected) return c;
    }
  }
  if (locator.role && locator.textSig) {
    const candidates = document.querySelectorAll(`[role="${cssEscape(locator.role)}"]`);
    for (const c of Array.from(candidates)) {
      if (!(c instanceof Element) || !c.isConnected) continue;
      const t = (c.textContent || "").replace(/\s+/g, " ").trim().slice(0, 48).toLowerCase();
      if (t === locator.textSig) return c;
    }
  }
  return null;
}
