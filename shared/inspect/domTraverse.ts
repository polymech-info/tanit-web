import { cleanElementForMarkdown } from "./cleanHtml";
import { cloneWithInlinedIframes } from "./iframeInline";
import type { DomElementSnapshot, DomRect, DomSelectors } from "./domTypes";

const SENSITIVE_INPUT_TYPES = new Set(["password", "hidden"]);

export interface SerializeOptions {
  textMaxChars?: number;
  markdownMaxChars?: number;
  htmlMaxChars?: number;
  maxAttributes?: number;
}

const DEFAULT_OPTS: Required<SerializeOptions> = {
  // 0 = unlimited plain-text (innerText/speakText/text fields).
  textMaxChars: 0,
  // Multi‑MB caps so large ZK/AEAT trees are not cut mid‑form (e.g. around row 128).
  markdownMaxChars: 2 * 1024 * 1024,
  htmlMaxChars: 8 * 1024 * 1024,
  maxAttributes: 64,
};

const INTERACTIVE_TAGS = new Set([
  "input",
  "button",
  "select",
  "textarea",
  "a",
  "label",
  "option",
  "summary",
]);

const STRUCTURAL_CLASS_MARKERS = [
  "z-panelchildren",
  "z-tabbox",
  "z-tabpanels",
  "z-tabs",
  "z-vlayout",
  "z-include",
  "z-grid-body",
  "z-panel-body",
] as const;

function clampText(value: string, max: number): string {
  if (max <= 0 || value.length <= max) return value;
  return `${value.slice(0, max)}…`;
}

function rectFromDomRect(rect: DOMRect): DomRect {
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    top: rect.top,
    left: rect.left,
    right: rect.right,
    bottom: rect.bottom,
  };
}

function cssEscape(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/[^a-zA-Z0-9_-]/g, "\\$&");
}

function buildCssPath(element: Element): string {
  const parts: string[] = [];
  let current: Element | null = element;
  while (current !== null) {
    let part = current.tagName.toLowerCase();
    if (current.id) {
      part += `#${cssEscape(current.id)}`;
      parts.unshift(part);
      break;
    }
    const testId = current.getAttribute("data-testid");
    if (testId) {
      part += `[data-testid="${cssEscape(testId)}"]`;
      parts.unshift(part);
      break;
    }
    const parent: Element | null = current.parentElement;
    if (parent !== null) {
      const siblings = Array.from(parent.children).filter(
        (child): child is Element => child.tagName === current!.tagName,
      );
      if (siblings.length > 1) {
        const index = siblings.indexOf(current) + 1;
        part += `:nth-of-type(${index})`;
      }
    }
    parts.unshift(part);
    current = parent;
  }
  return parts.join(" > ");
}

function buildXPath(element: Element): string {
  const segments: string[] = [];
  let current: Element | null = element;
  while (current && current.nodeType === Node.ELEMENT_NODE) {
    let index = 1;
    let sibling = current.previousElementSibling;
    while (sibling) {
      if (sibling.tagName === current.tagName) index += 1;
      sibling = sibling.previousElementSibling;
    }
    segments.unshift(`${current.tagName.toLowerCase()}[${index}]`);
    current = current.parentElement;
  }
  return `/${segments.join("/")}`;
}

function collectSelectors(element: Element): DomSelectors {
  const selectors: DomSelectors = {
    css: buildCssPath(element),
    xpath: buildXPath(element),
  };
  if (element.id) selectors.id = `#${cssEscape(element.id)}`;
  const testId = element.getAttribute("data-testid");
  if (testId) selectors.dataTestId = `[data-testid="${cssEscape(testId)}"]`;
  const name = element.getAttribute("name");
  if (name) selectors.name = `${element.tagName.toLowerCase()}[name="${cssEscape(name)}"]`;
  const aria = element.getAttribute("aria-label");
  if (aria) {
    selectors.aria = `${element.tagName.toLowerCase()}[aria-label="${cssEscape(aria)}"]`;
  }
  return selectors;
}

function readAttributes(element: Element, maxAttributes: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (const attr of Array.from(element.attributes)) {
    if (Object.keys(out).length >= maxAttributes) break;
    if (attr.name.startsWith("on")) continue;
    out[attr.name] = attr.value;
  }
  return out;
}

function shadowState(element: Element): DomElementSnapshot["shadow"] {
  if (!element.shadowRoot) return "none";
  return element.shadowRoot.mode === "closed" ? "closed" : "open";
}

function elementText(element: Element, max: number): { text: string; innerText: string } {
  const text = clampText(element.textContent?.trim() ?? "", max);
  const innerText = clampText(
    element instanceof HTMLElement ? element.innerText.trim() : text,
    max,
  );
  return { text, innerText };
}

function inputValue(element: Element): string {
  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
    return "";
  }
  if (element instanceof HTMLInputElement && SENSITIVE_INPUT_TYPES.has(element.type)) {
    return "[redacted]";
  }
  return element.value ?? "";
}

/** Clone with same-origin iframe bodies inlined (placeholders for the rest), then clean. */
function prepareCleanClone(element: Element): Element {
  const clone = cloneWithInlinedIframes(element);
  cleanElementForMarkdown(clone);
  return clone;
}

function elementToMarkdown(
  element: Element,
  cleaned: Element,
  opts: Required<SerializeOptions>,
): string {
  const tag = element.tagName.toLowerCase();
  const heading = `# ${tag}${element.id ? `#${element.id}` : ""}`;
  const lines = [heading, ""];

  // Prefer cleaned clone text so inlined iframe bodies / placeholders appear.
  const cleanedText = clampText(cleaned.textContent?.trim() ?? "", opts.textMaxChars);
  const { text, innerText } = elementText(element, opts.textMaxChars);
  if (cleanedText) lines.push(cleanedText);
  else if (text) lines.push(text);
  if (innerText && innerText !== text && innerText !== cleanedText) {
    lines.push(`innerText: ${innerText}`);
  }

  if (element instanceof HTMLAnchorElement && element.href) {
    lines.push(`[link](${element.href})`);
  }
  if (element instanceof HTMLImageElement && element.src) {
    lines.push(`![${element.alt || "image"}](${element.src})`);
  }

  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    const value = inputValue(element);
    if (value) lines.push(`value: ${value}`);
  }

  const listItems = cleaned.querySelectorAll(":scope > li");
  if (tag === "ul" || tag === "ol") {
    for (const li of Array.from(listItems)) {
      lines.push(`- ${li.textContent?.trim() ?? ""}`);
    }
  }

  const rows = cleaned.querySelectorAll(":scope > tr, :scope > tbody > tr");
  if (tag === "table" && rows.length > 0) {
    for (const row of Array.from(rows)) {
      const cells = Array.from(row.querySelectorAll("th,td")).map((cell) =>
        cell.textContent?.trim() ?? "",
      );
      lines.push(`| ${cells.join(" | ")} |`);
    }
  }

  return clampText(lines.join("\n").trim(), opts.markdownMaxChars);
}

export function serializeElement(
  element: Element,
  options: SerializeOptions = {},
): DomElementSnapshot {
  const opts = { ...DEFAULT_OPTS, ...options };
  const { text, innerText } = elementText(element, opts.textMaxChars);
  const href =
    element instanceof HTMLAnchorElement ? element.href : element.getAttribute("href") ?? "";
  const src =
    element instanceof HTMLImageElement ? element.src : element.getAttribute("src") ?? "";

  const cleaned = prepareCleanClone(element);
  const html = clampText(cleaned.outerHTML.trim(), opts.htmlMaxChars);
  const speakText = clampText(
    cleaned instanceof HTMLElement
      ? cleaned.innerText.trim()
      : cleaned.textContent?.trim() ?? "",
    opts.textMaxChars,
  );

  return {
    tag: element.tagName.toLowerCase(),
    id: element.id ?? "",
    classes: Array.from(element.classList),
    name: element.getAttribute("name") ?? "",
    role: element.getAttribute("role") ?? "",
    ariaLabel: element.getAttribute("aria-label") ?? "",
    text,
    innerText,
    value: inputValue(element),
    href,
    src,
    placeholder: element.getAttribute("placeholder") ?? "",
    type: element instanceof HTMLInputElement ? element.type : "",
    bounds: rectFromDomRect(element.getBoundingClientRect()),
    selectors: collectSelectors(element),
    attributes: readAttributes(element, opts.maxAttributes),
    shadow: shadowState(element),
    childCount: element.childElementCount,
    html,
    markdown: elementToMarkdown(element, cleaned, opts),
    speakText,
  };
}

function isOverlayElement(element: Element | null): boolean {
  if (!element) return true;
  const id = element.id ?? "";
  if (id.startsWith("tanit-")) return true;
  return false;
}

function querySelectorDeep(
  selector: string,
  root: Document | ShadowRoot | Element = document,
): Element | null {
  const direct = root.querySelector(selector);
  if (direct) return direct;

  for (const host of Array.from(root.querySelectorAll("*"))) {
    if (!host.shadowRoot) continue;
    const found = querySelectorDeep(selector, host.shadowRoot);
    if (found) return found;
  }

  return null;
}

function deepestElementAtPoint(
  x: number,
  y: number,
  root: Document | ShadowRoot,
): Element | null {
  for (const element of root.elementsFromPoint(x, y)) {
    if (isOverlayElement(element)) continue;
    if (element.shadowRoot) {
      const inner = deepestElementAtPoint(x, y, element.shadowRoot);
      if (inner) return inner;
    }
    return element;
  }
  return null;
}

function isFrameElement(element: Element): element is HTMLIFrameElement | HTMLFrameElement {
  const tag = element.tagName.toLowerCase();
  return tag === "iframe" || tag === "frame";
}

export interface InspectPageResult {
  url: string;
  title: string;
  element: DomElementSnapshot;
}

/** Hit-test result for one frame: either a leaf element or an iframe to descend into. */
export type FrameHitProbe =
  | {
      kind: "element";
      page: InspectPageResult;
    }
  | {
      kind: "iframe";
      src: string;
      name: string;
      bounds: DomRect;
      clientLeft: number;
      clientTop: number;
      localX: number;
      localY: number;
    }
  | { kind: "none" };

export function physicalToCssPoint(
  x: number,
  y: number,
  devicePixelRatio = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
): { x: number; y: number; devicePixelRatio: number } {
  const dpr = devicePixelRatio > 0 ? devicePixelRatio : 1;
  return { x: x / dpr, y: y / dpr, devicePixelRatio: dpr };
}

export function elementAtPoint(x: number, y: number): Element | null {
  return deepestElementAtPoint(x, y, document);
}

export function inspectAtPoint(
  x: number,
  y: number,
  options: SerializeOptions = {},
): DomElementSnapshot | null {
  const element = elementAtPoint(x, y);
  if (!element) return null;
  return serializeElement(element, options);
}

export function probeHitAtPoint(
  x: number,
  y: number,
  options: SerializeOptions = {},
): FrameHitProbe {
  const element = elementAtPoint(x, y);
  if (!element) return { kind: "none" };

  if (isFrameElement(element)) {
    const bounds = rectFromDomRect(element.getBoundingClientRect());
    const clientLeft = "clientLeft" in element ? element.clientLeft : 0;
    const clientTop = "clientTop" in element ? element.clientTop : 0;
    return {
      kind: "iframe",
      src: element.src || element.getAttribute("src") || "",
      name: element.name || element.getAttribute("name") || "",
      bounds,
      clientLeft,
      clientTop,
      localX: x - bounds.left - clientLeft,
      localY: y - bounds.top - clientTop,
    };
  }

  const snapshot = serializeElement(element, options);
  snapshot.frame = {
    url: location.href,
    crossOrigin: false,
  };
  return {
    kind: "element",
    page: { ...pageContext(), element: snapshot },
  };
}

export function inspectSelector(
  selector: string,
  options: SerializeOptions = {},
): DomElementSnapshot | null {
  const element = querySelectorDeep(selector);
  if (!element) return null;
  return serializeElement(element, options);
}

export function pageContext(): Pick<InspectPageResult, "url" | "title"> {
  return {
    url: location.href,
    title: document.title,
  };
}

export function inspectAtPointPage(
  x: number,
  y: number,
  options: SerializeOptions = {},
): InspectPageResult | null {
  const element = inspectAtPoint(x, y, options);
  if (!element) return null;
  return { ...pageContext(), element };
}

export function inspectSelectorPage(
  selector: string,
  options: SerializeOptions = {},
): InspectPageResult | null {
  const element = inspectSelector(selector, options);
  if (!element) return null;
  return { ...pageContext(), element };
}
