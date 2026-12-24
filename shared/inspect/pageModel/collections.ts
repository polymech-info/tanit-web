import type { CollectionItem } from "./types";

const MIN_ITEMS = 3;
const MAX_ITEMS = 40;

function itemKey(el: Element, index: number): string {
  const sku = el.getAttribute("data-sku") || el.getAttribute("data-key") || el.getAttribute("data-id");
  if (sku) return sku;
  const name = (
    el.getAttribute("aria-label") ||
    (el instanceof HTMLElement ? el.innerText : "") ||
    ""
  )
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 40);
  if (name) return `n:${name.toLowerCase()}`;
  return `i:${index}`;
}

function controlName(el: Element): string {
  return (
    el.getAttribute("aria-label") ||
    (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
      ? el.name || el.placeholder || el.type
      : "") ||
    (el instanceof HTMLElement ? el.innerText : "") ||
    ""
  )
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 48);
}

/** Form/fields as actionable items (email, submit, …) — yield without a second read. */
function extractFormControls(
  root: Element,
  refFor: (el: Element) => string,
): CollectionItem[] {
  const controls = root.querySelectorAll(
    'input:not([type="hidden"]), select, textarea, button, [role="button"]',
  );
  const items: CollectionItem[] = [];
  for (let i = 0; i < controls.length && items.length < MAX_ITEMS; i++) {
    const el = controls[i];
    if (!(el instanceof Element) || !el.isConnected) continue;
    const name = controlName(el);
    items.push({
      key: itemKey(el, i),
      liveRef: refFor(el),
      name: name || undefined,
    });
  }
  return items;
}

/** Lite V2: extract stable-ish keys for list/table/grid/form children. */
export function extractCollectionItems(
  root: Element,
  refFor: (el: Element) => string,
): CollectionItem[] | undefined {
  const role = (root.getAttribute("role") || "").toLowerCase();
  const tag = root.tagName.toLowerCase();
  let children: Element[] = [];

  if (tag === "form" || root.querySelector(":scope > form, :scope form")) {
    const formItems = extractFormControls(root, refFor);
    if (formItems.length >= 2) return formItems;
  }

  // Settings/panels: real fields beat dense-button heuristic (Save tabs otherwise win).
  const fieldCount = root.querySelectorAll(
    'input:not([type="hidden"]), select, textarea',
  ).length;
  if (fieldCount >= 1) {
    const formItems = extractFormControls(root, refFor);
    if (formItems.length >= 2) return formItems;
  }

  if (tag === "table" || role === "table") {
    children = Array.from(root.querySelectorAll("tbody tr, tr")).filter(
      (row) => row.querySelector("td, th, button"),
    );
  } else if (role === "list" || tag === "ul" || tag === "ol") {
    children = Array.from(root.children).filter((c) => c instanceof Element) as Element[];
  } else if (role === "grid" || role === "listbox") {
    children = Array.from(
      root.querySelectorAll('[role="row"], [role="option"], [role="gridcell"]'),
    );
  } else {
    // Dense button groups (e.g. tic-tac-toe) — treat as collection when many peers.
    const buttons = Array.from(root.querySelectorAll("button, [role='button']"));
    if (buttons.length >= MIN_ITEMS) children = buttons;
  }

  if (children.length < MIN_ITEMS) {
    const formItems = extractFormControls(root, refFor);
    return formItems.length >= 2 ? formItems : undefined;
  }
  const items: CollectionItem[] = [];
  for (let i = 0; i < children.length && items.length < MAX_ITEMS; i++) {
    const el = children[i];
    const name = controlName(el);
    items.push({
      key: itemKey(el, i),
      liveRef: refFor(el),
      name: name || undefined,
    });
  }
  return items.length >= MIN_ITEMS ? items : undefined;
}

export function collectionKeysSig(items: CollectionItem[] | undefined): string {
  if (!items?.length) return "";
  return items.map((i) => i.key).join("|");
}
