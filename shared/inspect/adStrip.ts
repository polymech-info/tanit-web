/**
 * Strip advertising / sponsored / affiliate blocks before speakText/markdown extraction.
 *
 * Inspired by EasyList generic cosmetic filters (easylist_general_hide.txt) and
 * uBlock Origin patterns. We only use plain CSS + light heuristics — no procedural
 * :has-text engine — so this stays safe inside content-script querySelectorAll.
 *
 * @see https://github.com/easylist/easylist/blob/master/easylist/easylist_general_hide.txt
 * @see https://github.com/gorhill/uBlock/wiki/Static-filter-syntax
 */

/** High-confidence generic selectors (EasyList ## rules that work as plain CSS). */
const GENERIC_AD_CSS = [
  "ins.adsbygoogle",
  "[data-ad]",
  "[data-ad-slot]",
  "[data-advertisement]",
  "[data-ad-module]",
  "[data-ad-name]",
  "[data-ad-manager-id]",
  "[data-ad-cls]",
  "[data-block-type='ad']",
  "[data-template-type='nativead']",
  "[data-type='ad-vertical']",
  "[data-testid='adBanner-wrapper']",
  "[data-testid='prism-ad-wrapper']",
  "[data-testid^='section-AdRowBillboard']",
  "[class^='div-gpt-ad']",
  "[class^='amp-ad-']",
  "[id^='div-gpt-ad']",
  "[data-id^='div-gpt-ad']",
  ".OUTBRAIN",
  ".outbrain",
  ".taboola",
  ".Taboola",
  ".teads-inread",
  ".criteo",
  ".AdContainer",
  ".AdUnit",
  ".ad-container",
  ".ad-wrapper",
  ".ad-slot",
  ".ad-banner",
  ".ad-banner-container",
  ".advertisement",
  ".advert",
  ".advertorial",
  ".sponsored-content",
  ".sponsored-post",
  ".native-ad",
  ".nativead",
  ".promoted-content",
  ".dfp-ad",
  ".dfp-slot",
  ".google-ad",
  ".affiliate-box",
  ".asset-affiliatebox",
  "iframe[src*='doubleclick.net']",
  "iframe[src*='googlesyndication.com']",
  "iframe[src*='securepubads.g.doubleclick.net']",
  "iframe[src*='outbrain.com']",
  "iframe[src*='taboola.com']",
] as const;

/** Per-host extras from uBlock/uAssets community lists (site-specific ## rules). */
const HOST_AD_CSS: Record<string, readonly string[]> = {
  "spiegel.de": [
    ".nativead",
    ".asset-affiliatebox",
    "[data-area='vouchers']",
    "#spOasTop",
    "#spColumnAd",
    ".innerwrapad",
    ".gutscheine-widget",
    "a[href*='paid.outbrain.com/network/redir']",
  ],
};

/** Word-boundary match on id/class tokens (avoids header/thread/shadow false positives). */
const AD_NAME_TOKEN =
  /(?:^|[\s_-])(ads?|advert(?:isement|ising|orial)?|sponsored|promo(?:ted|tion)?|anzeige|werbung|outbrain|taboola|teads|criteo|adsbygoogle|affiliate|nativead|gpt-ad|adslot|ad-slot|adbox|ad-box|adunit|ad-unit)(?:[\s_-]|$)/i;

const AD_DATA_ATTRS = new Set([
  "data-ad",
  "data-ad-slot",
  "data-advertisement",
  "data-ad-manager-id",
  "data-ad-module",
  "data-ad-name",
  "data-ad-cls",
  "data-ad-width",
  "data-google-query-id",
  "data-dynamic-ads",
  "data-desktop-ad-id",
  "data-mobile-ad-id",
  "data-m-ad-id",
  "data-d-ad-id",
  "data-freestar-ad",
  "data-revive-zoneid",
  "data-block-type",
  "data-template-type",
  "data-type",
  "data-testid",
  "data-role",
  // data-area omitted — editorial markers like data-area="text" must not be stripped.
]);

const AD_DATA_VALUE = /^(ad|ads|nativead|advert|advertisement|ad-vertical|tile-ads-module|vouchers)$/i;
const AD_DATA_VALUE_PARTIAL = /ad/i;

/** Short standalone labels (uBlock :has-text lite). */
const AD_LABEL_TEXT =
  /^(advertisement|advertising|sponsored|promoted|paid post|paid content|anzeige|werbung|publicité|publicidad|in partnership with|presented by)\b/i;

function normalizeHost(hostname: string): string {
  const lower = hostname.toLowerCase();
  const parts = lower.split(".");
  if (parts.length >= 2) return parts.slice(-2).join(".");
  return lower;
}

function hasAdDataAttribute(element: Element): boolean {
  for (const name of element.getAttributeNames()) {
    if (!AD_DATA_ATTRS.has(name)) continue;
    const value = element.getAttribute(name) ?? "";
    if (!value) {
      if (name.startsWith("data-ad")) return true;
      continue;
    }
    if (AD_DATA_VALUE.test(value)) return true;
    if (name === "data-testid" && AD_DATA_VALUE_PARTIAL.test(value)) return true;
    if (name === "data-area" && value === "vouchers") return true;
    if (name === "data-template-type" && value === "nativead") return true;
    if (name === "data-block-type" && value === "ad") return true;
    if (name === "data-type" && value === "ad-vertical") return true;
    if (name === "data-role" && value === "tile-ads-module") return true;
  }
  return false;
}

/** Match whole id / class tokens only — avoids `-ad-` substring false positives. */
function hasAdNameToken(element: Element): boolean {
  const id = element.id;
  if (id && AD_NAME_TOKEN.test(id)) return true;
  const cls = element.className;
  if (typeof cls === "string" && cls) {
    for (const token of cls.split(/\s+/)) {
      if (token && AD_NAME_TOKEN.test(token)) return true;
    }
  } else if (element.classList.length > 0) {
    for (const token of element.classList) {
      if (AD_NAME_TOKEN.test(token)) return true;
    }
  }
  return false;
}

/** Editorial / article body markers — never treat as ad inventory. */
const EDITORIAL_DATA_AREA = /^(text|body|article|content|main|story|lead)$/i;

function isEditorialContent(element: Element): boolean {
  const tag = element.tagName.toLowerCase();
  if (tag === "article" || tag === "main") return true;
  const role = element.getAttribute("role");
  if (role === "article" || role === "main") return true;
  const area = element.getAttribute("data-area");
  if (area && EDITORIAL_DATA_AREA.test(area)) return true;
  return false;
}

function isInsideEditorialContent(element: Element, root: Element): boolean {
  let cur: Element | null = element;
  while (cur && cur !== root) {
    if (isEditorialContent(cur)) return true;
    cur = cur.parentElement;
  }
  return false;
}

function isAdLabelElement(element: Element): boolean {
  const text = (element.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 160) return false;
  if (!AD_LABEL_TEXT.test(text)) return false;
  // Require the label to dominate the subtree (not a whole article mentioning "sponsored").
  const childElements = element.querySelectorAll("*").length;
  if (childElements > 8) return false;
  return true;
}

function shouldStripAsAd(element: Element, root: Element): boolean {
  if (element === root) return false;
  if (isEditorialContent(element)) return false;
  if (element.tagName === "IFRAME") {
    const src = element.getAttribute("src") ?? "";
    if (/doubleclick|googlesyndication|outbrain|taboola|criteo|adserver/i.test(src)) return true;
  }
  if (hasAdDataAttribute(element)) return true;
  if (hasAdNameToken(element)) return true;
  if (isAdLabelElement(element)) return true;
  const role = element.getAttribute("role");
  if (role === "complementary" && hasAdNameToken(element)) return true;
  return false;
}

function collectSelectorMatches(root: Element, selectors: readonly string[]): Element[] {
  const found: Element[] = [];
  const seen = new Set<Element>();
  for (const selector of selectors) {
    try {
      for (const node of root.querySelectorAll(selector)) {
        if (!(node instanceof Element) || node === root || seen.has(node)) continue;
        seen.add(node);
        found.push(node);
      }
    } catch {
      // Invalid selector in older engines — skip.
    }
  }
  return found;
}

/** Hard ad embeds — safe to remove even inside editorial body copy. */
const EMBEDDED_AD_SELECTOR =
  "ins.adsbygoogle, [data-ad-slot], [data-ad], iframe[src*='doubleclick'], iframe[src*='googlesyndication'], iframe[src*='outbrain.com'], iframe[src*='taboola.com']";

function isEmbeddedAd(element: Element): boolean {
  try {
    return element.matches(EMBEDDED_AD_SELECTOR);
  } catch {
    return false;
  }
}

function removeElements(elements: Element[], root: Element): void {
  for (const element of elements) {
    if (!element.isConnected || element === root) continue;
    if (isInsideEditorialContent(element, root) && !isEmbeddedAd(element)) continue;
    element.remove();
  }
}

/**
 * Remove ad / sponsored / affiliate nodes from a cloned subtree before text extraction.
 * Safe to call on the cleanHtml clone (never pass the live DOM root document.body).
 */
export function stripAdvertising(root: Element, hostname = ""): void {
  const host = normalizeHost(hostname);
  const hostSelectors = HOST_AD_CSS[host] ?? [];
  const selectorHits = collectSelectorMatches(root, [...GENERIC_AD_CSS, ...hostSelectors]);
  removeElements(selectorHits, root);

  // Heuristic pass: id/class/data + short sponsored labels (deepest first).
  const candidates = Array.from(root.querySelectorAll("*"));
  for (let i = candidates.length - 1; i >= 0; i -= 1) {
    const element = candidates[i]!;
    if (isInsideEditorialContent(element, root) && !isEmbeddedAd(element)) continue;
    if (shouldStripAsAd(element, root)) element.remove();
  }
}
