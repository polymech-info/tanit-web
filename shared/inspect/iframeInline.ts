/**
 * Expand iframes inside a serialize clone before cleaning.
 *
 * Same-origin / srcdoc frames: inline body content (LLMFeeder-style) so parent
 * picks don't lose nested form UI when cleanHtml strips <iframe>.
 * Cross-origin / inaccessible: leave a readable placeholder with src + title.
 */

const MAX_IFRAME_DEPTH = 4;

function isFrameElement(element: Element): element is HTMLIFrameElement | HTMLFrameElement {
  const tag = element.tagName.toLowerCase();
  return tag === "iframe" || tag === "frame";
}

function frameSrc(iframe: HTMLIFrameElement | HTMLFrameElement): string {
  return iframe.src || iframe.getAttribute("src") || "";
}

function frameTitle(iframe: HTMLIFrameElement | HTMLFrameElement): string {
  return (
    iframe.title ||
    iframe.getAttribute("aria-label") ||
    iframe.getAttribute("name") ||
    iframe.name ||
    "Embedded content"
  );
}

function tryContentBody(
  iframe: HTMLIFrameElement | HTMLFrameElement,
): HTMLElement | null {
  try {
    return iframe.contentDocument?.body ?? null;
  } catch {
    return null;
  }
}

export function makeIframePlaceholder(
  doc: Document,
  src: string,
  title: string,
  reason: "cross-origin" | "empty" | "inaccessible" | "depth",
): HTMLElement {
  const el = doc.createElement("aside");
  el.className = "tanit-iframe-placeholder";
  el.setAttribute("data-iframe-src", src);
  el.setAttribute("data-iframe-title", title);
  el.setAttribute("data-iframe-access", reason);

  const label =
    reason === "cross-origin"
      ? "Cross-origin iframe (content not accessible due to browser security)"
      : reason === "empty"
        ? "Empty iframe"
        : reason === "depth"
          ? "Iframe (nested too deep to inline)"
          : "Iframe (content not accessible)";

  if (src && /^https?:/i.test(src)) {
    const p = doc.createElement("p");
    p.append(`${label}: `);
    const a = doc.createElement("a");
    a.href = src;
    a.textContent = title || src;
    p.appendChild(a);
    el.appendChild(p);
  } else {
    el.textContent = src ? `${label}: ${title} — ${src}` : `${label}: ${title}`;
  }
  return el;
}

function materializeIframe(
  iframe: HTMLIFrameElement | HTMLFrameElement,
  depth: number,
): HTMLElement {
  const doc = iframe.ownerDocument;
  const src = frameSrc(iframe);
  const title = frameTitle(iframe);

  if (depth > MAX_IFRAME_DEPTH) {
    return makeIframePlaceholder(doc, src, title, "depth");
  }

  const body = tryContentBody(iframe);
  if (body) {
    const text = body.textContent?.trim() ?? "";
    const hasElements = body.childElementCount > 0;
    if (!text && !hasElements) {
      return makeIframePlaceholder(doc, src || "about:blank", title, "empty");
    }

    const wrapper = doc.createElement("div");
    wrapper.className = "tanit-iframe-content";
    wrapper.setAttribute("data-iframe-src", src);
    wrapper.setAttribute("data-iframe-title", title);
    wrapper.setAttribute("data-iframe-access", "same-origin");

    const bodyClone = body.cloneNode(true) as HTMLElement;
    expandIframesInClone(body, bodyClone, depth + 1);
    while (bodyClone.firstChild) {
      wrapper.appendChild(bodyClone.firstChild);
    }
    return wrapper;
  }

  if (!src || src === "about:blank") {
    return makeIframePlaceholder(doc, src || "about:blank", title, "empty");
  }
  return makeIframePlaceholder(doc, src, title, "cross-origin");
}

/**
 * Replace every iframe/frame under cloneRoot with inlined content or a
 * placeholder, matching liveRoot's iframe list (same document tree order).
 */
export function expandIframesInClone(
  liveRoot: Element | Document,
  cloneRoot: Element,
  depth = 0,
): void {
  const liveFrames = Array.from(liveRoot.querySelectorAll("iframe, frame")).filter(
    isFrameElement,
  );
  const cloneFrames = Array.from(cloneRoot.querySelectorAll("iframe, frame"));

  // Replace from the end so earlier indices stay valid if the tree mutates oddly.
  for (let i = cloneFrames.length - 1; i >= 0; i -= 1) {
    const cloned = cloneFrames[i]!;
    const live = liveFrames[i];
    const replacement = live
      ? materializeIframe(live, depth)
      : makeIframePlaceholder(
          cloned.ownerDocument,
          cloned.getAttribute("src") || "",
          cloned.getAttribute("title") || "Embedded content",
          "inaccessible",
        );
    cloned.replaceWith(replacement);
  }
}

/** Clone element (or materialize a lone iframe) with nested frames expanded. */
export function cloneWithInlinedIframes(element: Element): Element {
  if (isFrameElement(element)) {
    return materializeIframe(element, 0);
  }
  const clone = element.cloneNode(true) as Element;
  expandIframesInClone(element, clone, 0);
  return clone;
}
