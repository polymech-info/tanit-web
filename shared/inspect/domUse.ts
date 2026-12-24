import { serializeElement, type SerializeOptions } from "./domTraverse";
import { flashInteraction, isInteractionChrome } from "./interactionHighlight";
import { createPageModel } from "./pageModel";
import { TANIT_BROWSER_USE_PROTOCOL_VERSION } from "./protocol";

const VERSION = TANIT_BROWSER_USE_PROTOCOL_VERSION;
const DEFAULT_LIMIT = 24;
const MAX_LIMIT = 40;
const MAX_NAME = 240;
const MAX_PAGE_TEXT = 3000;
const MAX_INDEX_CHARS = 40000;
const DEFAULT_VIEWPORT_THRESHOLD = 1000;
const MAX_BATCH_READ_ITEMS = 24;
const MAX_ZONE_HINTS = 5;
const MIN_ZONE_INTERACTIVES = 2;
const MAX_ZONE_INTERACTIVES = 40;
const MIN_ZONE_CONFIDENCE = 0.45;
const IGNORED_MUTATION_ATTRS = new Set(["style", "class"]);
const RELEVANT_MUTATION_ATTRS = new Set([
  "aria-label",
  "aria-expanded",
  "aria-selected",
  "aria-checked",
  "aria-disabled",
  "aria-hidden",
  "disabled",
  "hidden",
  "value",
  "role",
  "href",
  "open",
  "checked",
  "selected",
]);
const STRUCTURAL_ROLES = new Set([
  "row",
  "gridcell",
  "cell",
  "none",
  "presentation",
  "rowgroup",
  "rowheader",
  "columnheader",
  "generic",
  "group",
]);
const LANDMARK_ROLES = new Set([
  "main",
  "navigation",
  "banner",
  "contentinfo",
  "complementary",
]);
const CSS_NAME_PATTERN = /\{|\}|;\s*$|^\.\w|(?:margin|padding|font-size|box-shadow|overflow|display|width|height)\s*:/i;
const SENSITIVE_INPUT_TYPES = new Set(["password", "hidden"]);
const ACTIONABLE_SELECTOR = [
  "a[href]",
  "button",
  "input:not([type=hidden])",
  "select",
  "textarea",
  "summary",
  "[role]",
  "[tabindex]",
  "[contenteditable=true]",
].join(",");

type BrowserUseCommand =
  | "status"
  | "read"
  | "find"
  | "click"
  | "type"
  | "select"
  | "scope"
  | "reset"
  | "batch";

interface SessionScope {
  ref: string;
  epoch: string;
  url: string;
  name?: string;
  selector?: string;
}
type BatchAction = BrowserUseCommand | "wait";

export interface BrowserUseRequest {
  v?: number;
  id?: string;
  cmd: BrowserUseCommand;
  epoch?: string;
  args?: Record<string, unknown>;
}

interface LiteIndexItem {
  ref: string;
  role: string;
  name: string;
  disabled?: boolean;
  checked?: boolean;
  type?: string;
  value?: string;
}

interface FullIndexItem extends LiteIndexItem {
  tag: string;
  selector: string;
  viewport: boolean;
  bounds: { x: number; y: number; width: number; height: number };
}

type IndexItem = LiteIndexItem | FullIndexItem;

interface ZoneHint {
  ref: string;
  role: string;
  name: string;
  interactiveCount: number;
  confidence: number;
  roles?: Record<string, number>;
}

interface BrowserUseApi {
  readonly version: number;
  rpc(request: BrowserUseRequest): unknown;
}

declare global {
  interface Window {
    __tanitBrowserUse?: BrowserUseApi;
  }
}

function clamp(value: string, max = MAX_NAME): string {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : `${clean.slice(0, max)}…`;
}

/** Hamming distance; returns > maxDist early for same-length strings. */
function hammingDistance(a: string, b: string, maxDist: number): number {
  if (a.length !== b.length) return maxDist + 1;
  let dist = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      dist += 1;
      if (dist > maxDist) return dist;
    }
  }
  return dist;
}

/**
 * Accept missing/empty epoch as current, and recover near-miss UUID typos
 * (models often transpose 1–2 hex chars). Hard mismatch still fails.
 */
function epochAccepted(requested: unknown, current: string): { ok: true; recovered: boolean } | { ok: false } {
  if (requested == null || requested === "") return { ok: true, recovered: false };
  if (typeof requested !== "string") return { ok: false };
  if (requested === current) return { ok: true, recovered: false };
  if (hammingDistance(requested.toLowerCase(), current.toLowerCase(), 2) <= 2) {
    return { ok: true, recovered: true };
  }
  return { ok: false };
}

function randomEpoch(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function postDebug(message: string, data: Record<string, unknown> = {}): void {
  try {
    const chromeHost = (
      window as unknown as {
        chrome?: { webview?: { postMessage(message: unknown): void } };
      }
    ).chrome?.webview;
    chromeHost?.postMessage(
      JSON.stringify({
        t: "browser_use_debug",
        message,
        ...data,
      }),
    );
  } catch {
    // Diagnostics must never affect the page.
  }
}

function cssEscape(value: string): string {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") return CSS.escape(value);
  return value.replace(/[^a-zA-Z0-9_-]/g, "\\$&");
}

function cssPath(element: Element): string {
  if (element.id) return `#${cssEscape(element.id)}`;
  const testId = element.getAttribute("data-testid");
  if (testId) return `[data-testid="${cssEscape(testId)}"]`;
  const parts: string[] = [];
  let current: Element | null = element;
  while (current && parts.length < 6) {
    let part = current.tagName.toLowerCase();
    const name = current.getAttribute("name");
    if (name) {
      part += `[name="${cssEscape(name)}"]`;
      parts.unshift(part);
      break;
    }
    const parent: Element | null = current.parentElement;
    if (parent) {
      const same = Array.from(parent.children).filter((child) => child.tagName === current!.tagName);
      if (same.length > 1) part += `:nth-of-type(${same.indexOf(current) + 1})`;
    }
    parts.unshift(part);
    current = parent;
  }
  return parts.join(" > ");
}

/** Same-origin iframe document, or null when cross-origin / not ready. */
function frameDocument(frame: HTMLIFrameElement): Document | null {
  try {
    const doc = frame.contentDocument;
    if (!doc?.documentElement) return null;
    // Touching documentElement is enough to trip cross-origin in some hosts.
    void doc.documentElement.tagName;
    return doc;
  } catch {
    return null;
  }
}

function sameOriginIframes(root: Document | ShadowRoot = document): HTMLIFrameElement[] {
  const frames: HTMLIFrameElement[] = [];
  for (const element of Array.from(root.querySelectorAll("iframe"))) {
    if (!(element instanceof HTMLIFrameElement)) continue;
    if (!frameDocument(element)) continue;
    frames.push(element);
  }
  for (const element of Array.from(root.querySelectorAll("*"))) {
    if (!element.shadowRoot) continue;
    frames.push(...sameOriginIframes(element.shadowRoot));
  }
  return frames;
}

function queryDeep(selector: string, root: Document | ShadowRoot = document): Element | null {
  try {
    const found = root.querySelector(selector);
    if (found) return found;
  } catch {
    return null;
  }
  for (const element of Array.from(root.querySelectorAll("*"))) {
    if (element.shadowRoot) {
      const nested = queryDeep(selector, element.shadowRoot);
      if (nested) return nested;
    }
    if (element instanceof HTMLIFrameElement) {
      const doc = frameDocument(element);
      if (!doc) continue;
      const nested = queryDeep(selector, doc);
      if (nested) return nested;
    }
  }
  return null;
}

function collectDeep(selector: string, root: Document | ShadowRoot = document, out: Element[] = []): Element[] {
  try {
    out.push(...Array.from(root.querySelectorAll(selector)));
  } catch {
    return out;
  }
  for (const element of Array.from(root.querySelectorAll("*"))) {
    if (element.shadowRoot) collectDeep(selector, element.shadowRoot, out);
    if (element instanceof HTMLIFrameElement) {
      const doc = frameDocument(element);
      if (doc) collectDeep(selector, doc, out);
    }
  }
  return out;
}

function visible(element: Element): boolean {
  if (!(element instanceof HTMLElement || element instanceof SVGElement)) return false;
  const view = element.ownerDocument.defaultView;
  if (!view) return false;
  const style = view.getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

const MAX_DOWNLOAD_IMAGES = 8;
const MAX_DOWNLOAD_LINKS = 4;
const MIN_IMAGE_EDGE = 64;
const DOWNLOAD_FILE_EXTS = new Set([
  "jpg", "jpeg", "png", "gif", "webp", "avif", "bmp",
  "pdf", "zip", "csv", "txt",
  "mp3", "mp4", "webm", "wav",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx",
]);

function httpUrl(raw: string, base: string): string | null {
  const text = raw.trim();
  if (!text || text.startsWith("data:") || text.startsWith("blob:")) return null;
  try {
    const url = new URL(text, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.href;
  } catch {
    return null;
  }
}

/** Last path segment when it looks like a file (`name.ext`), not a page route. */
function downloadFileName(href: string): string | null {
  try {
    const path = new URL(href).pathname;
    const base = decodeURIComponent(path.split("/").pop() || "");
    const dot = base.lastIndexOf(".");
    if (dot <= 0 || dot >= base.length - 1) return null;
    const ext = base.slice(dot + 1).toLowerCase();
    if (!DOWNLOAD_FILE_EXTS.has(ext)) return null;
    return base.slice(0, 80);
  } catch {
    return null;
  }
}

function inViewport(element: Element): boolean {
  return inViewportWithThreshold(element, 0);
}

/** Map an element's viewport box into the top-level window (iframe-aware). */
function topLevelClientRect(element: Element): DOMRect {
  const rect = element.getBoundingClientRect();
  let top = rect.top;
  let left = rect.left;
  let bottom = rect.bottom;
  let right = rect.right;
  let view: Window | null = element.ownerDocument.defaultView;
  while (view && view !== window) {
    const frame = view.frameElement;
    if (!(frame instanceof Element)) break;
    const frameRect = frame.getBoundingClientRect();
    top += frameRect.top;
    left += frameRect.left;
    bottom += frameRect.top;
    right += frameRect.left;
    view = frame.ownerDocument.defaultView;
  }
  return new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
}

function inViewportWithThreshold(element: Element, threshold: number): boolean {
  const rect = topLevelClientRect(element);
  return (
    rect.bottom >= -threshold &&
    rect.right >= -threshold &&
    rect.top <= innerHeight + threshold &&
    rect.left <= innerWidth + threshold
  );
}

/**
 * When the top document is a sparse shell (viewer chrome) and a same-origin
 * iframe owns the real UI, prefer that frame for url/title/pageText.
 */
function preferredContentFrame(): HTMLIFrameElement | null {
  const frames = sameOriginIframes(document);
  if (!frames.length) return null;

  const shellOnly = Array.from(document.querySelectorAll(ACTIONABLE_SELECTOR)).filter((el) => {
    if (!(el instanceof Element) || !visible(el)) return false;
    // Exclude nodes that live inside a same-origin iframe document.
    return el.ownerDocument === document;
  }).length;

  let best: HTMLIFrameElement | null = null;
  let bestCount = 0;
  for (const frame of frames) {
    if (!visible(frame)) continue;
    const doc = frameDocument(frame);
    if (!doc) continue;
    let count = 0;
    try {
      count = Array.from(doc.querySelectorAll(ACTIONABLE_SELECTOR)).filter(
        (el) => el instanceof Element && visible(el),
      ).length;
    } catch {
      count = 0;
    }
    if (count > bestCount) {
      best = frame;
      bestCount = count;
    }
  }
  if (best && bestCount >= 4 && bestCount > shellOnly) return best;
  return null;
}

function resolveViewportFilter(args: Record<string, unknown>): { enabled: boolean; threshold: number } {
  if (args.viewportOnly === false) return { enabled: false, threshold: 0 };
  const threshold =
    typeof args.viewportThreshold === "number"
      ? Math.max(0, Math.trunc(args.viewportThreshold))
      : DEFAULT_VIEWPORT_THRESHOLD;
  return { enabled: true, threshold };
}

function argString(args: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = args[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function argBool(args: Record<string, unknown>, ...keys: string[]): boolean | undefined {
  for (const key of keys) {
    if (typeof args[key] === "boolean") return args[key] as boolean;
  }
  return undefined;
}

function composedParent(node: Node): Node | null {
  if (node.parentNode) return node.parentNode;
  const root = node.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

function isDescendantOf(element: Element, root: Element): boolean {
  let current: Node | null = element;
  while (current) {
    if (current === root) return true;
    current = composedParent(current);
  }
  // Scope root may be the <iframe> hosting the element's document.
  if (root instanceof HTMLIFrameElement) {
    const doc = frameDocument(root);
    if (doc && (element === doc.documentElement || doc.documentElement.contains(element)))
      return true;
  }
  return false;
}

function zoneParent(element: Element): Element | null {
  const parent = composedParent(element);
  return parent instanceof Element ? parent : null;
}

function explicitZoneName(element: Element): string {
  const aria = element.getAttribute("aria-label");
  if (aria) return clamp(aria, 120);
  const labelledBy = element.getAttribute("aria-labelledby");
  if (labelledBy) {
    const owner = element.ownerDocument;
    const text = labelledBy
      .split(/\s+/)
      .map((id) => owner.getElementById(id)?.textContent ?? "")
      .join(" ");
    if (text.trim()) return clamp(text, 120);
  }
  const title = element.getAttribute("title");
  return title ? clamp(title, 120) : "";
}

function inferredZoneName(element: Element): string {
  const explicit = explicitZoneName(element);
  if (explicit) return explicit;
  try {
    const heading = element.querySelector(
      ":scope > h1, :scope > h2, :scope > h3, :scope > h4, " +
        ":scope > header h1, :scope > header h2, :scope > legend, " +
        ":scope > [role='heading']",
    );
    const text = heading?.textContent?.trim();
    if (text) return clamp(text, 120);
  } catch {
    // :scope unsupported in some hosts — fall through.
  }
  const prev = element.previousElementSibling;
  if (prev?.matches("h1, h2, h3, h4, [role='heading']")) {
    const text = prev.textContent?.trim();
    if (text) return clamp(text, 120);
  }
  return "";
}

function memberOverlap(a: Set<Element>, b: Set<Element>): number {
  const min = Math.min(a.size, b.size);
  if (min === 0) return 0;
  let inter = 0;
  const smaller = a.size <= b.size ? a : b;
  const larger = a.size <= b.size ? b : a;
  for (const element of smaller) {
    if (larger.has(element)) inter += 1;
  }
  return inter / min;
}

function mutationIsRelevant(records: MutationRecord[]): boolean {
  for (const record of records) {
    if (record.type === "childList") {
      // Ignore interaction-highlight host attach/detach (closed-shadow chrome).
      const added = Array.from(record.addedNodes).filter((n) => !isInteractionChrome(n));
      const removed = Array.from(record.removedNodes).filter((n) => !isInteractionChrome(n));
      if (added.length > 0 || removed.length > 0) return true;
      continue;
    }
    if (record.type === "characterData") return true;
    if (record.type !== "attributes") continue;
    if (isInteractionChrome(record.target)) continue;
    const name = record.attributeName ?? "";
    if (!name || IGNORED_MUTATION_ATTRS.has(name)) continue;
    if (RELEVANT_MUTATION_ATTRS.has(name) || name.startsWith("aria-")) return true;
  }
  return false;
}

/** Visual interaction flash — default ON (browser-use highlight_elements). Pass highlight:false to disable. */
function wantsHighlight(args: Record<string, unknown>): boolean {
  const v = argBool(args, "highlight", "highlight_elements");
  return v !== false;
}

function zoneSemanticScore(element: Element): number {
  const role = elementRole(element).toLowerCase();
  const tag = element.tagName.toLowerCase();
  if (role === "grid" || role === "dialog" || role === "form" || tag === "form") return 1;
  if (
    role === "listbox" ||
    role === "menu" ||
    role === "toolbar" ||
    role === "tree" ||
    role === "table" ||
    tag === "fieldset"
  ) {
    return 0.75;
  }
  if (role === "region" || role === "group" || role === "main" || tag === "section") return 0.45;
  return 0;
}

function isAlwaysInteractive(element: Element): boolean {
  const tag = element.tagName.toLowerCase();
  return tag === "a" || tag === "button" || tag === "input" || tag === "select" || tag === "textarea";
}

function isCssLikeName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  return CSS_NAME_PATTERN.test(trimmed);
}

function isOversizedForIndex(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  return innerHeight > 0 && rect.height > innerHeight * 2;
}

function shouldSkipIndex(element: Element, name: string, role: string): boolean {
  if (isCssLikeName(name)) return true;
  if (isOversizedForIndex(element)) return true;
  if (LANDMARK_ROLES.has(role.toLowerCase()) && !isAlwaysInteractive(element)) return true;
  if (isAlwaysInteractive(element)) return false;
  if (name.trim()) return false;
  return STRUCTURAL_ROLES.has(role.toLowerCase());
}

function summarizeSelectOptions(element: HTMLSelectElement): Record<string, unknown> {
  const options = Array.from(element.options);
  const preview = options
    .slice(0, 4)
    .map((option) => clamp(option.label || option.text || option.value))
    .filter(Boolean);
  return {
    count: options.length,
    selectedIndex: element.selectedIndex,
    selectedLabel: clamp(element.options[element.selectedIndex]?.label ?? ""),
    preview,
  };
}

function summarizeBatchReadData(data: unknown, includeItems = false): unknown {
  if (!data || typeof data !== "object") return data;
  const record = data as Record<string, unknown>;
  if (Array.isArray(record.items)) {
    const items = includeItems
      ? record.items.slice(0, MAX_BATCH_READ_ITEMS)
      : [];
    const summary: Record<string, unknown> = {
      count: record.count,
      truncated:
        record.truncated === true ||
        (includeItems && record.items.length > items.length),
      pageInfo: record.pageInfo,
      itemsReturned: includeItems ? items.length : record.items.length,
      pageTextOmitted: record.pageTextOmitted === true,
    };
    if (includeItems) summary.items = items;
    if (record.scope !== undefined) summary.scope = record.scope;
    if (record.zoneHints !== undefined) summary.zoneHints = record.zoneHints;
    return summary;
  }
  if (record.element && typeof record.element === "object") {
    const element = record.element as Record<string, unknown>;
    return {
      ref: record.ref,
      role: element.role,
      name: element.name,
      options: element.options,
      text: clamp(String(element.innerText ?? element.text ?? ""), 240),
    };
  }
  if (record.pageText !== undefined || record.count !== undefined) {
    const summary: Record<string, unknown> = {
      count: record.count,
      truncated: record.truncated,
      pageInfo: record.pageInfo,
      pageTextOmitted: record.pageTextOmitted === true,
    };
    if (record.scope !== undefined) summary.scope = record.scope;
    if (record.zoneHints !== undefined) summary.zoneHints = record.zoneHints;
    return summary;
  }
  return record;
}

function dedupeIndexElements(elements: Element[]): Element[] {
  const drop = new Set<Element>();
  const byName = new Map<string, Element[]>();
  for (const element of elements) {
    const name = accessibleName(element).toLowerCase().trim();
    if (!name) continue;
    const group = byName.get(name) ?? [];
    group.push(element);
    byName.set(name, group);
  }
  for (const group of byName.values()) {
    if (group.length < 2) continue;
    const structural = group.filter((element) => {
      const role = elementRole(element).toLowerCase();
      return role === "row" || role === "gridcell" || role === "cell";
    });
    const actionable = group.filter((element) => !structural.includes(element));
    if (actionable.length > 0) {
      for (const element of structural) drop.add(element);
      continue;
    }
    const rows = structural.filter((element) => elementRole(element).toLowerCase() === "row");
    const cells = structural.filter((element) => {
      const role = elementRole(element).toLowerCase();
      return role === "gridcell" || role === "cell";
    });
    if (rows.length && cells.length) {
      for (const row of rows) drop.add(row);
    }
  }
  return elements.filter((element) => !drop.has(element));
}

function pageScrollInfo(doc: Document = document, win: Window = window): {
  pagesAbove: number;
  pagesBelow: number;
} {
  const root = doc.documentElement;
  const scrollTop = win.scrollY || root.scrollTop;
  const scrollHeight = root.scrollHeight;
  const viewportHeight = win.innerHeight || innerHeight;
  const pixelsAbove = scrollTop;
  const pixelsBelow = Math.max(0, scrollHeight - scrollTop - viewportHeight);
  return {
    pagesAbove: viewportHeight > 0 ? pixelsAbove / viewportHeight : 0,
    pagesBelow: viewportHeight > 0 ? pixelsBelow / viewportHeight : 0,
  };
}

function truncateItemsByCharBudget(items: IndexItem[], maxChars: number): { items: IndexItem[]; truncated: boolean } {
  if (items.length === 0) return { items, truncated: false };
  let serialized = JSON.stringify(items);
  if (serialized.length <= maxChars) return { items, truncated: false };
  let end = items.length;
  while (end > 1) {
    end -= 1;
    serialized = JSON.stringify(items.slice(0, end));
    if (serialized.length <= maxChars) {
      return { items: items.slice(0, end), truncated: true };
    }
  }
  return { items: items.slice(0, 1), truncated: true };
}

function accessibleName(element: Element): string {
  const aria = element.getAttribute("aria-label");
  if (aria) return clamp(aria);
  const labelledBy = element.getAttribute("aria-labelledby");
  if (labelledBy) {
    const owner = element.ownerDocument;
    const text = labelledBy
      .split(/\s+/)
      .map((id) => owner.getElementById(id)?.textContent ?? "")
      .join(" ");
    if (text.trim()) return clamp(text);
  }
  if (element instanceof HTMLInputElement && element.labels?.length) {
    return clamp(Array.from(element.labels).map((label) => label.innerText).join(" "));
  }
  const title = element.getAttribute("title");
  if (title) return clamp(title);
  const placeholder = element.getAttribute("placeholder");
  if (placeholder) return clamp(placeholder);
  const alt = element.getAttribute("alt");
  if (alt) return clamp(alt);
  return clamp(element.textContent ?? "");
}

function elementRole(element: Element): string {
  const explicit = element.getAttribute("role");
  if (explicit) return explicit;
  const tag = element.tagName.toLowerCase();
  if (tag === "a") return "link";
  if (tag === "button") return "button";
  if (tag === "select") return "combobox";
  if (tag === "textarea") return "textbox";
  if (tag === "summary") return "button";
  if (tag === "input") {
    const type = (element as HTMLInputElement).type;
    if (type === "checkbox") return "checkbox";
    if (type === "radio") return "radio";
    if (type === "button" || type === "submit" || type === "reset") return "button";
    return "textbox";
  }
  return tag;
}

function safeSnapshot(element: Element, options: SerializeOptions): ReturnType<typeof serializeElement> {
  const snapshot = serializeElement(element, options);
  if (element instanceof HTMLInputElement && SENSITIVE_INPUT_TYPES.has(element.type)) {
    if ("value" in snapshot.attributes) snapshot.attributes.value = "[redacted]";
  }
  snapshot.html = snapshot.html.replace(
    /(<input\b(?=[^>]*\btype\s*=\s*["']?(?:password|hidden)\b)[^>]*\bvalue\s*=\s*)(["'])[^"']*\2/gi,
    "$1$2[redacted]$2",
  );
  return snapshot;
}

class LiveMirror {
  private nodeToId = new WeakMap<Node, number>();
  private idToNode = new Map<number, Node>();
  private nextId = 1;

  id(node: Node): number {
    const current = this.nodeToId.get(node);
    if (current !== undefined) return current;
    const id = this.nextId++;
    this.nodeToId.set(node, id);
    this.idToNode.set(id, node);
    return id;
  }

  node(id: number): Node | null {
    return this.idToNode.get(id) ?? null;
  }

  removeDetached(root: Node): number {
    let removed = 0;
    const visit = (node: Node) => {
      if (node.isConnected) return;
      const id = this.nodeToId.get(node);
      if (id !== undefined) {
        this.idToNode.delete(id);
        this.nodeToId.delete(node);
        removed += 1;
      }
      for (const child of Array.from(node.childNodes)) visit(child);
      if (node instanceof Element && node.shadowRoot) visit(node.shadowRoot);
      if (node instanceof HTMLIFrameElement) {
        const doc = frameDocument(node);
        if (doc?.documentElement) visit(doc.documentElement);
      }
    };
    visit(root);
    return removed;
  }

  reset(): void {
    this.nodeToId = new WeakMap<Node, number>();
    this.idToNode.clear();
    this.nextId = 1;
  }

  get size(): number {
    return this.idToNode.size;
  }
}

class BrowserUseRuntime implements BrowserUseApi {
  readonly version = VERSION;
  private mirror = new LiveMirror();
  private epoch = randomEpoch();
  private revision = 0;
  private sessionScope: SessionScope | null = null;
  private lastPageTextKey = "";
  private lastPageText = "";
  private lastPageTextRevision = -1;
  private lastChanges: { textChanged: boolean; childList: boolean } | null = null;
  private pageModel = createPageModel();
  private observer: MutationObserver;
  private observedDocs = new WeakSet<Document>();
  private frameLoadBound = new WeakSet<HTMLIFrameElement>();

  constructor() {
    this.observer = new MutationObserver((records) => {
      this.ingestMutationRecords(records);
    });
    this.observeDocument(document);
    this.ensureFrameObservers();
    postDebug("module ready", { epoch: this.epoch });
  }

  /** Apply observer records (callback or takeRecords flush after sync DOM actions). */
  private ingestMutationRecords(records: MutationRecord[]): void {
    if (!records.length) return;
    const removed: Node[] = [];
    for (const record of records) removed.push(...Array.from(record.removedNodes));
    if (removed.length) {
      queueMicrotask(() => {
        let count = 0;
        for (const node of removed) count += this.mirror.removeDetached(node);
        if (count) postDebug("detached refs removed", { count, revision: this.revision });
      });
    }
    for (const record of records) {
      if (record.type !== "childList") continue;
      for (const node of Array.from(record.addedNodes)) {
        if (node instanceof HTMLIFrameElement) this.watchFrame(node);
        else if (node instanceof Element)
          node.querySelectorAll?.("iframe").forEach((frame) => {
            if (frame instanceof HTMLIFrameElement) this.watchFrame(frame);
          });
      }
    }
    if (!mutationIsRelevant(records)) return;
    this.revision += 1;
    let textChanged = false;
    let childList = false;
    const targets: Node[] = [];
    for (const record of records) {
      if (record.type === "characterData") textChanged = true;
      if (record.type === "childList") {
        childList = true;
        textChanged = true;
      }
      if (record.target) targets.push(record.target);
      for (const n of Array.from(record.addedNodes)) targets.push(n);
    }
    this.lastChanges = { textChanged, childList };
    this.pageModel.onMutations(this.revision, { textChanged, childList, targets });
  }

  /**
   * Sync actions run inside ExecuteScript — MutationObserver callbacks are deferred.
   * Flush pending records so click/type/select can attach a current model slice.
   */
  private flushPendingMutations(): void {
    this.ingestMutationRecords(this.observer.takeRecords());
  }

  /** Action payload: ref + page-model slice after flushing sync DOM mutations. */
  private actionResultData(element: Element, action: string): Record<string, unknown> {
    this.flushPendingMutations();
    return {
      ref: this.refFor(element),
      action,
      model: this.modelSlice(),
    };
  }

  private observeDocument(doc: Document): void {
    if (this.observedDocs.has(doc)) return;
    try {
      this.observer.observe(doc, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
        attributeFilter: Array.from(RELEVANT_MUTATION_ATTRS),
      });
      this.observedDocs.add(doc);
    } catch {
      // Cross-origin or detached.
    }
  }

  private watchFrame(frame: HTMLIFrameElement): void {
    if (this.frameLoadBound.has(frame)) {
      const doc = frameDocument(frame);
      if (doc) this.observeDocument(doc);
      return;
    }
    this.frameLoadBound.add(frame);
    let attached = false;
    const onReady = () => {
      const doc = frameDocument(frame);
      if (!doc) return;
      this.observeDocument(doc);
      if (!attached) {
        attached = true;
        return;
      }
      // Subsequent iframe loads are navigations — reset epoch like a top-level page change.
      this.epoch = randomEpoch();
      this.revision += 1;
      this.pageModel.onEpochReset();
      this.lastPageTextKey = "";
      this.lastPageText = "";
      this.lastPageTextRevision = -1;
      this.lastChanges = { textChanged: true, childList: true };
      this.clearSessionScope();
      postDebug("frame navigated", {
        epoch: this.epoch,
        url: frame.contentWindow?.location.href ?? "",
      });
    };
    frame.addEventListener("load", onReady);
    const existing = frameDocument(frame);
    if (existing) {
      attached = true;
      this.observeDocument(existing);
    }
  }

  private ensureFrameObservers(): void {
    for (const frame of sameOriginIframes(document)) this.watchFrame(frame);
  }

  /** Top document, or preferred same-origin content iframe when the shell is sparse. */
  private pageContext(): {
    doc: Document;
    win: Window;
    url: string;
    title: string;
    frame: HTMLIFrameElement | null;
  } {
    this.ensureFrameObservers();
    const frame = preferredContentFrame();
    const doc = frame ? frameDocument(frame) : null;
    const win = frame?.contentWindow ?? null;
    if (frame && doc && win) {
      try {
        // srcdoc frames report about:srcdoc — prefer the logical hosted URL.
        const contentUrl = frame.getAttribute("data-tanit-content-url")?.trim();
        const href = win.location.href;
        const url =
          contentUrl ||
          (href === "about:srcdoc" || href.startsWith("about:")
            ? frame.src || location.href
            : href);
        return {
          doc,
          win,
          url,
          title: doc.title || document.title,
          frame,
        };
      } catch {
        // fall through
      }
    }
    return {
      doc: document,
      win: window,
      url: location.href,
      title: document.title,
      frame: null,
    };
  }

  private base(): Record<string, unknown> {
    const ctx = this.pageContext();
    const out: Record<string, unknown> = {
      v: VERSION,
      epoch: this.epoch,
      revision: this.revision,
      url: ctx.url,
      title: ctx.title,
    };
    if (ctx.frame) {
      out.frame = {
        ref: this.refFor(ctx.frame),
        src: ctx.frame.getAttribute("src") || "",
      };
    }
    const scope = this.scopeSnapshot();
    if (scope) out.scope = scope;
    if (this.lastChanges) {
      out.changes = {
        revision: this.revision,
        textChanged: this.lastChanges.textChanged,
        childList: this.lastChanges.childList,
      };
    }
    return out;
  }

  private clearSessionScope(): void {
    this.sessionScope = null;
  }

  private setSessionScope(root: Element, selector?: string): void {
    const name = accessibleName(root);
    const docUrl =
      root.ownerDocument.defaultView?.location.href ?? location.href;
    this.sessionScope = {
      ref: this.refFor(root),
      epoch: this.epoch,
      url: docUrl,
      name: name || undefined,
      selector: selector || undefined,
    };
  }

  private getSessionScopeRoot(): Element | null {
    if (!this.sessionScope || this.sessionScope.epoch !== this.epoch) {
      this.sessionScope = null;
      return null;
    }
    const node = this.mirror.node(Number(this.sessionScope.ref.slice(1)));
    if (!(node instanceof Element) || !node.isConnected) {
      this.sessionScope = null;
      return null;
    }
    const docUrl = node.ownerDocument.defaultView?.location.href ?? location.href;
    if (this.sessionScope.url !== docUrl) {
      this.sessionScope = null;
      return null;
    }
    return node;
  }

  private scopeSnapshot(): Record<string, unknown> | null {
    if (!this.sessionScope) return null;
    const root = this.getSessionScopeRoot();
    if (!root) return { active: false, cleared: true, reason: "stale" };
    return {
      active: true,
      ref: this.sessionScope.ref,
      epoch: this.sessionScope.epoch,
      url: this.sessionScope.url,
      name: this.sessionScope.name,
      selector: this.sessionScope.selector,
    };
  }

  private resolveEpoch(requested: unknown): string | null {
    const accepted = epochAccepted(requested, this.epoch);
    return accepted.ok ? this.epoch : null;
  }

  private resolveWithinRoot(
    withinRef: string,
    withinSelector: string,
    requestEpoch: unknown,
  ): Element | null {
    if (withinRef) {
      const epoch = this.resolveEpoch(requestEpoch);
      if (!epoch) return null;
      return this.resolve({ ref: withinRef, epoch }, epoch);
    }
    if (!withinSelector) return null;
    try {
      const found = queryDeep(withinSelector);
      return found instanceof Element && found.isConnected ? found : null;
    } catch {
      return null;
    }
  }

  private resolveIndexScope(
    args: Record<string, unknown>,
    requestEpoch: unknown,
  ):
    | { scopeRoot: Element | null; scopeInfo: Record<string, unknown> }
    | { error: { code: string; message: string } } {
    const scopeMode = argString(args, "scope").toLowerCase();
    const clearScope = argBool(args, "clearScope", "clear_scope") === true || scopeMode === "clear";
    const fullPage = argBool(args, "fullPage", "full_page") === true || scopeMode === "full";
    const persistScope = argBool(args, "persistScope", "persist_scope") === true || scopeMode === "set";
    const withinRef = argString(args, "withinRef", "within_ref");
    const withinSelector = argString(args, "withinSelector", "within_selector");

    if (clearScope) this.clearSessionScope();

    // scope=set without a root is a silent no-op that burns rounds — fail loud.
    if (persistScope && !withinRef && !withinSelector) {
      return {
        error: {
          code: "SCOPE_REQUIRED",
          message:
            "scope=set requires within_ref or within_selector (on browser_read, ref/selector + scope=set also works).",
        },
      };
    }

    let explicitRoot: Element | null = null;
    if (withinRef || withinSelector) {
      explicitRoot = this.resolveWithinRoot(withinRef, withinSelector, requestEpoch);
      if (!explicitRoot) {
        return {
          error: {
            code: "SCOPE_NOT_FOUND",
            message: "within_ref/within_selector did not match a connected element.",
          },
        };
      }
      if (persistScope) this.setSessionScope(explicitRoot, withinSelector || undefined);
    }

    if (explicitRoot) {
      return {
        scopeRoot: explicitRoot,
        scopeInfo: {
          active: true,
          ref: this.refFor(explicitRoot),
          name: accessibleName(explicitRoot),
          source: persistScope ? "session" : "call",
        },
      };
    }

    if (fullPage) {
      const session = this.scopeSnapshot();
      return {
        scopeRoot: null,
        scopeInfo: session?.active
          ? { active: false, bypass: "full", sessionRef: session.ref, sessionPersists: true }
          : clearScope
            ? { active: false, cleared: true, bypass: "full" }
            : { active: false, bypass: "full" },
      };
    }

    if (clearScope) {
      return { scopeRoot: null, scopeInfo: { active: false, cleared: true } };
    }

    const sessionRoot = this.getSessionScopeRoot();
    if (sessionRoot) {
      return {
        scopeRoot: sessionRoot,
        scopeInfo: {
          active: true,
          ref: this.sessionScope!.ref,
          name: this.sessionScope!.name,
          selector: this.sessionScope!.selector,
          source: "session",
        },
      };
    }

    return { scopeRoot: null, scopeInfo: { active: false } };
  }

  private ok(id: string, data: unknown): Record<string, unknown> {
    return { ok: true, id, ...this.base(), data };
  }

  private fail(id: string, code: string, message: string): Record<string, unknown> {
    return { ok: false, id, ...this.base(), error: { code, message } };
  }

  private refFor(element: Element): string {
    return `e${this.mirror.id(element)}`;
  }

  private resolve(args: Record<string, unknown>, requestEpoch: unknown): Element | null {
    const selector = typeof args.selector === "string" ? args.selector.trim() : "";
    if (selector) {
      try {
        const found = queryDeep(selector);
        return found instanceof Element && found.isConnected ? found : null;
      } catch {
        return null;
      }
    }
    const ref = typeof args.ref === "string" ? args.ref : "";
    if (!/^e\d+$/.test(ref)) return null;
    if (!this.resolveEpoch(requestEpoch)) return null;
    const node = this.mirror.node(Number(ref.slice(1)));
    return node instanceof Element && node.isConnected ? node : null;
  }

  /** Visible images and filename-like links only. Not attached to every index row. */
  private downloadableFiles(scopeRoot: Element | null): Array<{
    kind: "image" | "file";
    url: string;
    name: string;
    ref: string;
  }> {
    const base = this.pageContext().doc.defaultView?.location.href ?? location.href;
    const inScope = (element: Element) => !scopeRoot || isDescendantOf(element, scopeRoot);
    const seen = new Set<string>();
    const images: Array<{ area: number; item: { kind: "image" | "file"; url: string; name: string; ref: string } }> = [];
    for (const element of collectDeep("img[src], img[srcset]")) {
      if (!(element instanceof HTMLImageElement)) continue;
      if (!element.isConnected || isInteractionChrome(element) || !visible(element)) continue;
      if (!inScope(element)) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width < MIN_IMAGE_EDGE || rect.height < MIN_IMAGE_EDGE) continue;
      const url = httpUrl(element.currentSrc || element.src, base);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      const name = (element.alt || downloadFileName(url) || "image").trim().slice(0, 80);
      images.push({
        area: rect.width * rect.height,
        item: { kind: "image", url, name, ref: this.refFor(element) },
      });
    }
    images.sort((a, b) => b.area - a.area);
    const out = images.slice(0, MAX_DOWNLOAD_IMAGES).map((row) => row.item);
    let links = 0;
    for (const element of collectDeep("a[href]")) {
      if (links >= MAX_DOWNLOAD_LINKS) break;
      if (!(element instanceof HTMLAnchorElement)) continue;
      if (!element.isConnected || isInteractionChrome(element) || !visible(element)) continue;
      if (!inScope(element)) continue;
      const url = httpUrl(element.href, base);
      if (!url || seen.has(url)) continue;
      const name = downloadFileName(url);
      if (!name) continue;
      seen.add(url);
      links += 1;
      out.push({ kind: "file", url, name, ref: this.refFor(element) });
    }
    return out;
  }

  private indexItem(element: Element, lite = true): IndexItem {
    const role = elementRole(element);
    const name = accessibleName(element);
    const item: LiteIndexItem = {
      ref: this.refFor(element),
      role,
      name,
    };
    if ("disabled" in element && typeof (element as HTMLButtonElement).disabled === "boolean") {
      item.disabled = (element as HTMLButtonElement).disabled;
    }
    if (element instanceof HTMLInputElement) {
      item.type = element.type;
      if (element.type === "checkbox" || element.type === "radio") item.checked = element.checked;
      if (SENSITIVE_INPUT_TYPES.has(element.type)) item.value = "[redacted]";
      else if (element.value) item.value = clamp(element.value);
    } else if (element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
      if (element.value) item.value = clamp(element.value);
    }
    if (lite) return item;

    const rect = topLevelClientRect(element);
    return {
      ...item,
      tag: element.tagName.toLowerCase(),
      selector: cssPath(element),
      viewport: inViewport(element),
      bounds: {
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
    };
  }

  private collectActionableElements(
    args: Record<string, unknown>,
    scopeRoot: Element | null = null,
  ): Element[] {
    const viewport = resolveViewportFilter(args);
    const elements = collectDeep(ACTIONABLE_SELECTOR)
      .filter((element, index, all) => all.indexOf(element) === index)
      .filter(visible)
      .filter((element) => {
        if (scopeRoot && !isDescendantOf(element, scopeRoot)) return false;
        if (!viewport.enabled) return true;
        return inViewportWithThreshold(element, viewport.threshold);
      })
      .filter((element) => !shouldSkipIndex(element, accessibleName(element), elementRole(element)));
    elements.sort((a, b) => Number(inViewport(b)) - Number(inViewport(a)));
    return dedupeIndexElements(elements);
  }

  private zoneHints(elements: Element[], scopeRoot: Element | null): ZoneHint[] {
    if (elements.length < MIN_ZONE_INTERACTIVES) return [];

    const memberships = new Map<Element, Set<Element>>();
    for (const actionable of elements) {
      let candidate = zoneParent(actionable);
      let depth = 0;
      while (candidate && depth < 8) {
        const owner = candidate.ownerDocument;
        if (candidate === owner.body || candidate === owner.documentElement) break;
        if (scopeRoot && !isDescendantOf(candidate, scopeRoot)) break;
        const members = memberships.get(candidate) ?? new Set<Element>();
        members.add(actionable);
        memberships.set(candidate, members);
        if (candidate === scopeRoot) break;
        candidate = zoneParent(candidate);
        depth += 1;
      }
    }

    const viewportArea = Math.max(1, innerWidth * innerHeight);
    const elementOrder = new Map(elements.map((element, index) => [element, index]));
    const ranked: Array<{ element: Element; members: Set<Element>; hint: ZoneHint }> = [];

    for (const [candidate, members] of memberships) {
      const count = members.size;
      if (
        count < MIN_ZONE_INTERACTIVES ||
        count > MAX_ZONE_INTERACTIVES ||
        !visible(candidate)
      ) {
        continue;
      }

      const rect = candidate.getBoundingClientRect();
      const areaRatio = Math.max(0, (rect.width * rect.height) / viewportArea);
      if (areaRatio > 1.5) continue;

      const roleCounts = new Map<string, number>();
      for (const member of members) {
        const role = elementRole(member).toLowerCase();
        roleCounts.set(role, (roleCounts.get(role) ?? 0) + 1);
      }
      const repeatedRoleCount = Math.max(...roleCounts.values());
      const cohesion = repeatedRoleCount / count;
      const descendantCount = Math.max(count, candidate.querySelectorAll("*").length);
      const density = Math.sqrt(count / descendantCount);
      const coverage = Math.min(1, count / elements.length);
      const countFitness =
        count <= 12 ? Math.min(1, 0.3 + count / 12) : Math.max(0.25, 1 - (count - 12) / 40);
      const compactness = 1 - Math.min(1, areaRatio / 0.9);
      const semantic = zoneSemanticScore(candidate);
      const name = inferredZoneName(candidate);
      const nameQuality = name ? 1 : 0;
      const confidence =
        semantic * 0.22 +
        countFitness * 0.18 +
        density * 0.15 +
        cohesion * 0.15 +
        coverage * 0.1 +
        compactness * 0.08 +
        nameQuality * 0.12;
      if (confidence < MIN_ZONE_CONFIDENCE) continue;

      const roles = Object.fromEntries(
        Array.from(roleCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4),
      );
      ranked.push({
        element: candidate,
        members,
        hint: {
          ref: this.refFor(candidate),
          role: elementRole(candidate),
          name,
          interactiveCount: count,
          confidence: Number(confidence.toFixed(2)),
          roles,
        },
      });
    }

    ranked.sort((a, b) => {
      if (b.hint.confidence !== a.hint.confidence) {
        return b.hint.confidence - a.hint.confidence;
      }
      if (Boolean(b.hint.name) !== Boolean(a.hint.name)) {
        return Number(Boolean(b.hint.name)) - Number(Boolean(a.hint.name));
      }
      return a.members.size - b.members.size;
    });

    const selected: typeof ranked = [];
    for (const candidate of ranked) {
      const signature = Array.from(candidate.members)
        .map((element) => elementOrder.get(element) ?? -1)
        .sort((a, b) => a - b)
        .join(",");
      let dominated = false;
      for (let i = 0; i < selected.length; i += 1) {
        const current = selected[i];
        const currentSignature = Array.from(current.members)
          .map((element) => elementOrder.get(element) ?? -1)
          .sort((a, b) => a - b)
          .join(",");
        if (signature === currentSignature) {
          dominated = true;
          break;
        }
        const overlap = memberOverlap(candidate.members, current.members);
        if (overlap <= 0.85) continue;
        const candidateBetter =
          (candidate.hint.name ? 1 : 0) > (current.hint.name ? 1 : 0) ||
          ((candidate.hint.name ? 1 : 0) === (current.hint.name ? 1 : 0) &&
            candidate.members.size < current.members.size);
        if (candidateBetter) {
          selected.splice(i, 1);
          i -= 1;
          continue;
        }
        dominated = true;
        break;
      }
      if (dominated) continue;
      selected.push(candidate);
      if (selected.length >= MAX_ZONE_HINTS) break;
    }
    return selected.map(({ hint }) => hint);
  }

  private pageTextForDump(
    args: Record<string, unknown>,
    scopeRoot: Element | null = null,
  ): { pageText?: string; pageTextOmitted?: boolean } {
    const force = args.forcePageText === true || args.includePageText === true;
    const ctx = this.pageContext();
    const scopeKey = scopeRoot ? this.refFor(scopeRoot) : "";
    const key = `${this.epoch}|${ctx.url}|${scopeKey}`;
    if (
      !force &&
      key === this.lastPageTextKey &&
      this.lastPageTextRevision === this.revision &&
      this.lastPageText
    ) {
      return { pageTextOmitted: true };
    }
    const textSource = scopeRoot ?? ctx.doc.body;
    const bodyText = clamp((textSource as HTMLElement | null)?.innerText ?? "", MAX_PAGE_TEXT);
    this.lastPageTextKey = key;
    this.lastPageText = bodyText;
    this.lastPageTextRevision = this.revision;
    return { pageText: bodyText };
  }

  private trimElementSnapshot(
    snapshot: ReturnType<typeof serializeElement>,
    element: Element,
    includeHtml: boolean,
    includeGeometry: boolean,
  ): Record<string, unknown> {
    const out: Record<string, unknown> = { ...snapshot };
    delete out.classes;
    delete out.attributes;
    delete out.childCount;
    delete out.shadow;
    delete out.frame;
    if (!includeHtml) {
      delete out.html;
      delete out.markdown;
    }
    if (!includeGeometry) {
      delete out.bounds;
      delete out.selectors;
    }
    if (element instanceof HTMLSelectElement) {
      out.options = summarizeSelectOptions(element);
      delete out.html;
      delete out.markdown;
    }
    return out;
  }

  private pageHasActionableContent(): boolean {
    if (this.collectActionableElements({}, null).length > 0) return true;
    return (this.pageContext().doc.body?.innerText ?? "").trim().length > 0;
  }

  private dump(
    args: Record<string, unknown>,
    requestEpoch: unknown,
  ): Record<string, unknown> | { error: { code: string; message: string } } {
    const scoped = this.resolveIndexScope(args, requestEpoch);
    if ("error" in scoped) return scoped;
    const { scopeRoot, scopeInfo } = scoped;
    const requested = typeof args.limit === "number" ? Math.trunc(args.limit) : DEFAULT_LIMIT;
    const limit = Math.max(1, Math.min(MAX_LIMIT, requested));
    const includeGeometry = args.includeGeometry === true;
    const elements = this.collectActionableElements(args, scopeRoot);
    const zoneHints = this.zoneHints(elements, scopeRoot);
    const lite = includeGeometry !== true;
    const indexSource = elements.slice(0, Math.max(limit, 80));
    let items = indexSource.map((element) => this.indexItem(element, lite));
    const charBudget =
      typeof args.maxIndexChars === "number"
        ? Math.max(1000, Math.trunc(args.maxIndexChars))
        : MAX_INDEX_CHARS;
    const capped = truncateItemsByCharBudget(items, charBudget);
    items = capped.items;
    const ctx = this.pageContext();
    const scroll = pageScrollInfo(ctx.doc, ctx.win);
    const pageTextPayload = this.pageTextForDump(args, scopeRoot);
    const files = this.downloadableFiles(scopeRoot);
    const built = {
      items,
      ...pageTextPayload,
      pageInfo: {
        pagesAbove: Number(scroll.pagesAbove.toFixed(1)),
        pagesBelow: Number(scroll.pagesBelow.toFixed(1)),
      },
      count: elements.length,
      truncated: elements.length > items.length || capped.truncated,
      scope: scopeInfo,
      zoneHints,
      model: this.modelSlice(),
      ...(files.length ? { files } : {}),
    };
    const pageText = typeof built.pageText === "string" ? built.pageText : "";
    if (
      scopeInfo.source === "session" &&
      elements.length === 0 &&
      built.pageTextOmitted !== true &&
      !pageText.trim() &&
      this.pageHasActionableContent()
    ) {
      const droppedRef = scopeInfo.ref;
      this.clearSessionScope();
      const again = this.dump({ ...args, scope: "full" }, requestEpoch);
      if (!("error" in again) && again.scope && typeof again.scope === "object") {
        const scope = again.scope as Record<string, unknown>;
        scope.cleared = true;
        scope.reason = "empty-session-scope";
        scope.droppedRef = droppedRef;
      }
      return again;
    }
    return built;
  }

  private modelSlice() {
    return this.pageModel.statusSlice({
      revision: this.revision,
      refFor: (el) => this.refFor(el),
    });
  }

  private read(args: Record<string, unknown>, requestEpoch: unknown, batchMode = false): unknown {
    const scopeMode = argString(args, "scope").toLowerCase();
    const refSetsScope =
      scopeMode === "set" &&
      typeof args.ref === "string" &&
      Boolean(args.ref) &&
      !argString(args, "withinRef", "within_ref");
    const selectorSetsScope =
      scopeMode === "set" &&
      typeof args.selector === "string" &&
      Boolean(args.selector) &&
      !argString(args, "withinSelector", "within_selector");
    const readArgs: Record<string, unknown> =
      refSetsScope || selectorSetsScope ? { ...args } : args;
    if (refSetsScope) {
      readArgs.withinRef = args.ref;
      delete readArgs.ref;
    }
    if (selectorSetsScope) {
      readArgs.withinSelector = args.selector;
      delete readArgs.selector;
    }

    if (!readArgs.ref && !readArgs.selector) {
      const dump = this.dump(readArgs, requestEpoch);
      if ("error" in dump) return dump;
      const useCompact =
        readArgs.compact === true || (batchMode && readArgs.compact !== false);
      if (useCompact) {
        // Keep a capped lite index — omitting items forced a second non-compact
        // read just to get refs for click/type (round tax).
        const items = Array.isArray(dump.items)
          ? (dump.items as unknown[]).slice(0, MAX_BATCH_READ_ITEMS)
          : [];
        return {
          pageText: dump.pageText,
          pageInfo: dump.pageInfo,
          count: dump.count,
          truncated: dump.truncated === true || items.length < Number(dump.count || 0),
          pageTextOmitted: dump.pageTextOmitted === true,
          scope: dump.scope,
          zoneHints: dump.zoneHints,
          model: dump.model,
          items,
        };
      }
      return dump;
    }
    const element = this.resolve(readArgs, requestEpoch);
    if (!element) return null;
    const includeHtml = readArgs.includeHtml === true;
    const includeGeometry = readArgs.includeGeometry === true;
    const options: SerializeOptions = {
      textMaxChars: typeof readArgs.textMaxChars === "number" ? readArgs.textMaxChars : 8000,
      markdownMaxChars:
        typeof readArgs.markdownMaxChars === "number" ? readArgs.markdownMaxChars : 8000,
      htmlMaxChars:
        includeHtml && typeof readArgs.htmlMaxChars === "number" ? readArgs.htmlMaxChars : 8000,
    };
    const snapshot = safeSnapshot(element, options);
    if (readArgs.compact === true || (batchMode && readArgs.compact !== false)) {
      return {
        ref: this.refFor(element),
        role: elementRole(element),
        name: accessibleName(element),
        value:
          element instanceof HTMLInputElement ||
          element instanceof HTMLTextAreaElement ||
          element instanceof HTMLSelectElement
            ? clamp(element.value)
            : undefined,
        options: element instanceof HTMLSelectElement ? summarizeSelectOptions(element) : undefined,
        text: clamp(snapshot.text ?? snapshot.innerText ?? ""),
      };
    }
    return {
      ref: this.refFor(element),
      element: this.trimElementSnapshot(snapshot, element, includeHtml, includeGeometry),
    };
  }

  private find(
    args: Record<string, unknown>,
    requestEpoch: unknown,
  ):
    | { matchCount: number; items: IndexItem[]; scope: Record<string, unknown> }
    | { error: { code: string; message: string } } {
    const scoped = this.resolveIndexScope(args, requestEpoch);
    if ("error" in scoped) return scoped;
    const { scopeRoot, scopeInfo } = scoped;
    const selector = typeof args.selector === "string" ? args.selector.trim() : "";
    const role = typeof args.role === "string" ? args.role.toLowerCase().trim() : "";
    const name = typeof args.name === "string" ? args.name.toLowerCase().trim() : "";
    let elements: Element[];
    try {
      if (selector) {
        const viewport = resolveViewportFilter(args);
        elements = collectDeep(selector)
          .filter(visible)
          .filter((element) => {
            if (scopeRoot && !isDescendantOf(element, scopeRoot)) return false;
            if (!viewport.enabled) return true;
            return inViewportWithThreshold(element, viewport.threshold);
          });
      } else {
        elements = this.collectActionableElements(args, scopeRoot);
      }
    } catch {
      return { matchCount: 0, items: [], scope: scopeInfo };
    }
    const limit = Math.max(
      1,
      Math.min(100, typeof args.limit === "number" ? Math.trunc(args.limit) : 20),
    );
    const includeGeometry = args.includeGeometry === true;
    if (scopeInfo.source === "session" && elements.length === 0 && this.pageHasActionableContent()) {
      const droppedRef = scopeInfo.ref;
      this.clearSessionScope();
      const again = this.find({ ...args, scope: "full" }, requestEpoch);
      if (!("error" in again)) {
        again.scope.cleared = true;
        again.scope.reason = "empty-session-scope";
        again.scope.droppedRef = droppedRef;
      }
      return again;
    }
    const matched = elements
      .filter((element) => !role || elementRole(element).toLowerCase() === role)
      .filter((element) => !name || accessibleName(element).toLowerCase().includes(name));
    const items = matched.slice(0, limit).map((element) => this.indexItem(element, !includeGeometry));
    return {
      matchCount: matched.length,
      items,
      scope: scopeInfo,
    };
  }

  private scopeCommand(
    args: Record<string, unknown>,
    requestEpoch: unknown,
  ): Record<string, unknown> | { error: { code: string; message: string } } {
    const action = argString(args, "action").toLowerCase() || "status";
    if (action === "clear") {
      this.clearSessionScope();
      return { scope: { active: false, cleared: true } };
    }
    if (action === "status") {
      return { scope: this.scopeSnapshot() ?? { active: false } };
    }
    if (action === "set") {
      const ref = argString(args, "ref");
      const selector = argString(args, "selector", "within_selector", "withinSelector");
      if (!ref && !selector) {
        return {
          error: {
            code: "INVALID_SCOPE",
            message: "browser_scope set requires ref or selector/within_selector.",
          },
        };
      }
      const root = this.resolveWithinRoot(ref, selector, requestEpoch);
      if (!root) {
        return {
          error: {
            code: "SCOPE_NOT_FOUND",
            message: "Scope root ref/selector did not match a connected element.",
          },
        };
      }
      this.setSessionScope(root, selector || undefined);
      return { scope: this.scopeSnapshot() ?? { active: false } };
    }
    return {
      error: {
        code: "INVALID_SCOPE",
        message: "browser_scope action must be set, clear, or status.",
      },
    };
  }

  private ensureActionable(
    id: string,
    args: Record<string, unknown>,
    requestEpoch: unknown,
  ): Element | Record<string, unknown> {
    if (args.ref && !this.resolveEpoch(requestEpoch)) {
      return this.fail(
        id,
        "EPOCH_MISMATCH",
        "Page changed (epoch no longer matches); call browser_read again.",
      );
    }
    const element = this.resolve(args, requestEpoch);
    if (!element) return this.fail(id, "STALE_REF", "Element is missing or stale.");
    if (!visible(element)) return this.fail(id, "NOT_VISIBLE", "Element is not visible.");
    if ("disabled" in element && (element as HTMLButtonElement).disabled) {
      return this.fail(id, "DISABLED", "Element is disabled.");
    }
    element.scrollIntoView({ block: "center", inline: "center", behavior: "auto" });
    return element;
  }

  private maybeFlash(element: Element, kind: string, args: Record<string, unknown>): void {
    if (!wantsHighlight(args)) return;
    flashInteraction(element, kind);
  }

  private click(element: Element, args: Record<string, unknown> = {}): void {
    if (!(element instanceof HTMLElement)) throw new Error("Element cannot be clicked.");
    this.maybeFlash(element, "click", args);
    element.focus({ preventScroll: true });
    element.click();
  }

  private type(element: Element, args: Record<string, unknown>): void {
    const text = typeof args.text === "string" ? args.text : "";
    const clear = args.clear !== false;
    if (
      !(element instanceof HTMLInputElement) &&
      !(element instanceof HTMLTextAreaElement) &&
      !(element instanceof HTMLElement && element.isContentEditable)
    ) {
      throw new Error("Element does not accept text.");
    }
    this.maybeFlash(element, "type", args);
    (element as HTMLElement).focus({ preventScroll: true });
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
      const prototype =
        element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
      setter?.call(element, clear ? text : `${element.value}${text}`);
    } else {
      element.textContent = clear ? text : `${element.textContent ?? ""}${text}`;
    }
    element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    if (args.submit === true) {
      const form = element.closest("form");
      if (form instanceof HTMLFormElement) form.requestSubmit();
    }
  }

  /** Short inter-step pause only. Long waits are handled natively (ExecuteScript cannot await Promises). */
  private sleepMs(ms: number): void {
    const capped = Math.max(0, Math.min(ms, 100));
    if (capped <= 0) return;
    const deadline = performance.now() + capped;
    while (performance.now() < deadline) {
      /* brief yield-less pause for defaultDelay between non-wait steps */
    }
  }

  private stepArgs(raw: Record<string, unknown>, currentEpoch: string): Record<string, unknown> {
    const args: Record<string, unknown> = { ...raw };
    delete args.action;
    delete args.type;
    delete args.delayMs;
    delete args.delay_ms;
    delete args.ms;
    delete args.until_revision_gt;
    delete args.untilRevisionGt;
    delete args.until_selector;
    delete args.untilSelector;
    if (typeof args.ref === "string" && args.ref && args.epoch === undefined) args.epoch = currentEpoch;
    return args;
  }

  private runStep(
    action: BatchAction,
    rawStep: Record<string, unknown>,
    currentEpoch: string,
    id: string,
  ): Record<string, unknown> {
    if (action === "wait") {
      // Host (C++) executes wait steps with a message-pumping Sleep so the page can update.
      return {
        ok: true,
        action: "wait",
        waited_ms: 0,
        note: "wait handled natively",
      };
    }

    const args = this.stepArgs(rawStep, currentEpoch);
    if (typeof args.ref === "string" && args.ref) args.epoch = this.epoch;
    const requestEpoch = this.epoch;

    switch (action) {
      case "read": {
        const data = this.read(args, requestEpoch, true);
        if (data && typeof data === "object" && "error" in data) {
          return {
            ok: false,
            action,
            error: (data as { error: { code: string; message: string } }).error,
          };
        }
        if (data === null) {
          return {
            ok: false,
            action,
            error: {
              code: args.ref ? "STALE_REF" : "NOT_FOUND",
              message: "No matching element.",
            },
          };
        }
        return {
          ok: true,
          action,
          data: summarizeBatchReadData(data, args.compact === false),
        };
      }
      case "find": {
        const found = this.find(args, requestEpoch);
        if ("error" in found) {
          return {
            ok: false,
            action,
            error: found.error,
          };
        }
        return {
          ok: true,
          action,
          data: { matchCount: found.items.length, items: found.items.slice(0, 8), scope: found.scope },
        };
      }
      case "click":
      case "type":
      case "select": {
        const resolved = this.ensureActionable(id, args, requestEpoch);
        if (!(resolved instanceof Element)) {
          return {
            ok: false,
            action,
            error:
              "error" in resolved && resolved.error && typeof resolved.error === "object"
                ? resolved.error
                : { code: "ACTION_FAILED", message: "Browser action failed." },
          };
        }
        if (action === "click") this.click(resolved, args);
        else if (action === "type") this.type(resolved, args);
        else this.select(resolved, args);
        // Batch attaches one model slice on the envelope; flush so revision is current.
        this.flushPendingMutations();
        return { ok: true, action, data: { ref: this.refFor(resolved), action } };
      }
      default:
        return {
          ok: false,
          action,
          error: { code: "UNKNOWN_ACTION", message: `Unknown batch action: ${action}` },
        };
    }
  }

  private batch(args: Record<string, unknown>, id: string): Record<string, unknown> {
    const steps = Array.isArray(args.steps)
      ? args.steps
      : Array.isArray(args.actions)
        ? args.actions
        : [];
    if (steps.length === 0) {
      return this.fail(
        id,
        "EMPTY_BATCH",
        "browser_batch requires at least one step in steps or actions.",
      );
    }
    const stopOnError = args.continueOnError !== true;
    const defaultDelayMs =
      typeof args.defaultDelayMs === "number"
        ? Math.max(0, Math.min(Math.trunc(args.defaultDelayMs), 100))
        : 50;
    if (!this.resolveEpoch(args.epoch)) {
      return this.fail(
        id,
        "EPOCH_MISMATCH",
        "Page changed before batch started; call browser_read again.",
      );
    }

    const rows: Record<string, unknown>[] = [];
    let allOk = true;
    let firstFailure: Record<string, unknown> | null = null;

    for (let index = 0; index < steps.length; index += 1) {
      const rawStep = steps[index];
      if (!rawStep || typeof rawStep !== "object" || Array.isArray(rawStep)) {
        const row = {
          index,
          ok: false,
          action: "invalid",
          error: { code: "INVALID_STEP", message: "Step must be an object." },
        };
        rows.push(row);
        allOk = false;
        if (!firstFailure) firstFailure = row;
        if (stopOnError) break;
        continue;
      }

      const step = rawStep as Record<string, unknown>;
      const rawAction = step.action ?? step.type;
      const action =
        typeof rawAction === "string"
          ? (rawAction.toLowerCase().trim() as BatchAction)
          : ("" as BatchAction);
      const started = performance.now();
      const result = this.runStep(action, step, this.epoch, id);
      const row: Record<string, unknown> = {
        index,
        action,
        ok: result.ok === true,
        epoch: this.epoch,
        revision: this.revision,
        url: location.href,
        title: document.title,
        duration_ms: Math.round(performance.now() - started),
      };
      if (result.data !== undefined) row.data = result.data;
      if (result.error !== undefined) row.error = result.error;
      if (result.waited_ms !== undefined) row.waited_ms = result.waited_ms;
      rows.push(row);

      if (result.ok !== true) {
        allOk = false;
        if (!firstFailure) firstFailure = row;
        if (stopOnError) break;
      }

      const delay =
        typeof step.delayMs === "number"
          ? Math.trunc(step.delayMs)
          : typeof step.delay_ms === "number"
            ? Math.trunc(step.delay_ms)
            : defaultDelayMs;
      if (delay > 0 && index + 1 < steps.length) this.sleepMs(delay);
    }

    this.flushPendingMutations();
    const payload: Record<string, unknown> = {
      steps: rows,
      all_ok: allOk,
      epoch: this.epoch,
      revision: this.revision,
      url: location.href,
      title: document.title,
      model: this.modelSlice(),
    };
    if (firstFailure) payload.first_failure = firstFailure;
    return this.ok(id, payload);
  }

  private select(element: Element, args: Record<string, unknown>): void {
    if (!(element instanceof HTMLSelectElement)) throw new Error("Element is not a select.");
    this.maybeFlash(element, "select", args);
    if (typeof args.value === "string") {
      element.value = args.value;
    } else if (typeof args.label === "string") {
      const option = Array.from(element.options).find((candidate) => candidate.label === args.label);
      if (!option) throw new Error("Select option label was not found.");
      element.value = option.value;
    } else if (typeof args.index === "number") {
      element.selectedIndex = Math.trunc(args.index);
    } else {
      throw new Error("select requires value, label, or index.");
    }
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }

  rpc(request: BrowserUseRequest): unknown {
    const started = performance.now();
    const id = typeof request?.id === "string" ? request.id : "";
    const args = request?.args && typeof request.args === "object" ? request.args : {};
    if (!request || (request.v !== VERSION && request.v !== 1 && request.v !== 2)) {
      return this.fail(id, "PROTOCOL_MISMATCH", `Expected browser-use protocol ${VERSION}.`);
    }
    try {
      let result: Record<string, unknown>;
      switch (request.cmd) {
        case "status":
          result = this.ok(id, {
            observerActive: true,
            mappedNodes: this.mirror.size,
            scope: this.scopeSnapshot() ?? { active: false },
            model: this.modelSlice(),
          });
          break;
        case "read": {
          const epoch = args.ref ? this.resolveEpoch(request.epoch) : this.epoch;
          if (args.ref && !epoch) {
            result = this.fail(
              id,
              "EPOCH_MISMATCH",
              "Page changed (epoch no longer matches); call browser_read again.",
            );
            break;
          }
          const data = this.read(args, epoch ?? this.epoch);
          if (data && typeof data === "object" && "error" in data) {
            const err = (data as { error: { code: string; message: string } }).error;
            result = this.fail(id, err.code, err.message);
            break;
          }
          result =
            data === null
              ? this.fail(id, args.ref ? "STALE_REF" : "NOT_FOUND", "No matching element.")
              : this.ok(id, data);
          break;
        }
        case "find": {
          const epoch = this.resolveEpoch(request.epoch);
          if (!epoch) {
            result = this.fail(
              id,
              "EPOCH_MISMATCH",
              "Page changed (epoch no longer matches); call browser_read again.",
            );
            break;
          }
          const found = this.find(args, epoch);
          if ("error" in found) {
            result = this.fail(id, found.error.code, found.error.message);
            break;
          }
          result = this.ok(id, found);
          break;
        }
        case "scope": {
          const epoch = this.resolveEpoch(request.epoch);
          if (!epoch) {
            result = this.fail(
              id,
              "EPOCH_MISMATCH",
              "Page changed (epoch no longer matches); call browser_read again.",
            );
            break;
          }
          const scopeData = this.scopeCommand(args, epoch);
          if ("error" in scopeData) {
            const err = scopeData.error as { code: string; message: string };
            result = this.fail(id, err.code, err.message);
            break;
          }
          result = this.ok(id, scopeData);
          break;
        }
        case "reset":
          this.mirror.reset();
          this.epoch = randomEpoch();
          this.revision += 1;
          this.pageModel.onEpochReset();
          this.lastPageTextKey = "";
          this.lastPageText = "";
          this.lastPageTextRevision = -1;
          this.lastChanges = null;
          this.clearSessionScope();
          result = this.ok(id, { reset: true, scope: { active: false, cleared: true } });
          break;
        case "click":
        case "type":
        case "select": {
          const epoch = this.resolveEpoch(request.epoch);
          if (args.ref && !epoch) {
            result = this.fail(
              id,
              "EPOCH_MISMATCH",
              "Page changed (epoch no longer matches); call browser_read again.",
            );
            break;
          }
          const resolved = this.ensureActionable(id, args, epoch ?? this.epoch);
          if (!(resolved instanceof Element)) return resolved;
          if (request.cmd === "click") this.click(resolved, args);
          else if (request.cmd === "type") this.type(resolved, args);
          else this.select(resolved, args);
          result = this.ok(id, this.actionResultData(resolved, request.cmd));
          break;
        }
        case "batch":
          result = this.batch(args, id);
          break;
        default:
          result = this.fail(id, "UNKNOWN_COMMAND", "Unknown browser-use command.");
      }
      postDebug("rpc complete", {
        command: request.cmd,
        ok: result.ok === true,
        durationMs: Math.round(performance.now() - started),
        revision: this.revision,
      });
      return result;
    } catch (error) {
      postDebug("rpc failed", { command: request.cmd, revision: this.revision });
      return this.fail(
        id,
        "INTERNAL_ERROR",
        error instanceof Error ? error.message : "Browser-use command failed.",
      );
    }
  }
}

export function installBrowserUse(): BrowserUseApi {
  const existing = window.__tanitBrowserUse;
  if (existing?.version === VERSION) return existing;
  const runtime = new BrowserUseRuntime();
  window.__tanitBrowserUse = runtime;
  return runtime;
}
