import DOMPurify from "dompurify";
import { marked } from "marked";

let configured = false;

export function rewriteLocalPath(p: string): string {
  if (!p) return p;
  if (/^(https?|data):/i.test(p)) return p;
  let s = p;
  if (/^pm-files:\/\//i.test(s)) {
    s = s.replace(/^pm-files:\/\//i, "");
  } else if (/^file:\/\/\//i.test(s)) {
    s = decodeURIComponent(s.replace(/^file:\/\/\//i, ""));
  }
  const m = /^([A-Za-z]):[\\/](.*)$/.exec(s);
  if (m) {
    const letter = m[1].toLowerCase();
    const rest = m[2].replace(/\\/g, "/");
    return `https://pm-files-${letter}.local/${rest}`;
  }
  if (s.startsWith("/")) {
    return "file://" + s;
  }
  return "file:///" + s.replace(/\\/g, "/").replace(/^\/+/, "");
}

/**
 * Inverse of rewriteLocalPath for markdown `<a href>`.
 * marked emits Windows paths / file:// / pm-files URLs; DOMPurify then drops
 * `file:` and `C:\` as forbidden URIs, leaving a blue underline with no click.
 */
export function localPathFromHref(href: string): string | null {
  const raw = String(href ?? "").trim();
  if (!raw || raw === "#") return null;
  if (/^(mailto:|tel:|javascript:)/i.test(raw)) return null;
  if (/^https?:\/\//i.test(raw) && !/^https:\/\/pm-files-[a-z]\.local\//i.test(raw))
    return null;

  const pm = /^https:\/\/pm-files-([a-z])\.local\/(.*)$/i.exec(raw);
  if (pm) {
    const rest = safeDecodeURIComponent(pm[2] ?? "").replace(/\//g, "\\");
    return `${pm[1]!.toUpperCase()}:\\${rest}`;
  }

  let s = raw;
  if (/^file:\/\/\//i.test(s)) {
    s = safeDecodeURIComponent(s.replace(/^file:\/\/\//i, ""));
  } else if (/^file:\/\//i.test(s)) {
    s = safeDecodeURIComponent(s.replace(/^file:\/\//i, ""));
  } else if (/^pm-files:\/\//i.test(s)) {
    s = s.replace(/^pm-files:\/\//i, "");
  } else {
    s = safeDecodeURIComponent(s);
  }
  s = s.replace(/\//g, "\\");
  const m = /^([A-Za-z]):\\(.*)$/.exec(s);
  if (!m) return null;
  return `${m[1]!.toUpperCase()}:\\${m[2]}`;
}

function safeDecodeURIComponent(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function markLocalFileAnchor(el: Element, path: string): void {
  el.classList.add("pm-local-link");
  el.setAttribute("data-path", encodeURIComponent(path));
  el.setAttribute("href", "#");
}

/** Convert leftover markdown file anchors into `.pm-local-link` (click + cursor). */
function promoteLocalMarkdownAnchors(root: Element): void {
  let n = 0;
  for (const a of root.querySelectorAll("a[href]")) {
    if (a.classList.contains("pm-local-link") && a.getAttribute("data-path")) continue;
    const path = localPathFromHref(a.getAttribute("href") ?? "");
    if (!path) continue;
    markLocalFileAnchor(a, path);
    n++;
  }
  if (n > 0) {
    console.log(`[pm-chat] promoteLocalMarkdownAnchors: ${n} markdown file link(s)`);
  }
}

const MEDIA_EXT = "mp4|mov|avi|mkv|webm|jpg|jpeg|png|gif|webp|tiff?|cr2|cr3|raw|arw|nef|dng|heic|pdf|svg|psd|ai|eps|zip|mp3|wav|aac";
const MEDIA_EXT_AT_END = new RegExp(`\\.(?:${MEDIA_EXT})$`, "i");

/**
 * Windows paths, including ones with spaces when they end in a media extension,
 * then space-free paths of any extension, then a bare filename. The filename
 * class keeps title characters (`!`, brackets) so a name is not cut at the
 * first space or punctuation mark.
 */
const LOCAL_PATH_REGEX = new RegExp(
  [
    `/(?:[^/\\s<>"|]+/)+[^/\\s<>"|]+`,
    `[A-Za-z]:[\\\\/][^\\n<>"|]{0,240}?\\.(?:${MEDIA_EXT})`,
    `[A-Za-z]:[\\\\/][^\\s<>"{}|\\\\]+(?:[\\\\/][^\\s<>"{}|\\\\]*)*`,
    `[\\w][\\w .!'\\[\\]()-]{2,180}?\\.(?:${MEDIA_EXT})`,
  ].join("|"),
  "gi",
);

/** Returns true if the matched text is a bare filename (no path separator) */
function isBareFilename(p: string): boolean {
  return !p.includes("\\") && !p.includes("/");
}

function resolveLinkedPath(rawMatch: string, folderHint?: string): string {
  return isBareFilename(rawMatch) && folderHint
    ? folderHint.replace(/[\\/]+$/, "") + "\\" + rawMatch
    : rawMatch;
}

function makeLocalPathAnchor(rawMatch: string, folderHint?: string): HTMLAnchorElement {
  const a = document.createElement("a");
  a.className = "pm-local-link";
  a.setAttribute("data-path", encodeURIComponent(resolveLinkedPath(rawMatch, folderHint)));
  a.setAttribute("href", "#");
  a.textContent = rawMatch;
  return a;
}

/**
 * An inline `code` span that is one filename (`UN walkout … [id].mp4`) is a
 * single path. The text regex used to stop at the first character outside a
 * short class, so the backtick name never became a link.
 */
function linkifyInlineCodeFiles(root: Element, folderHint?: string): number {
  let n = 0;
  for (const code of Array.from(root.querySelectorAll("code"))) {
    if (code.closest("pre") || code.closest("a") || code.querySelector("a")) continue;
    const raw = (code.textContent ?? "").trim();
    if (!raw || /[\r\n]/.test(raw) || raw.length > 300) continue;
    if (raw.includes("\uFFFD")) continue;
    if (raw.includes("*") || raw.includes("--") || /^(https?:|mailto:)/i.test(raw)) continue;
    const isPath = /^[A-Za-z]:[\\/]/.test(raw) || raw.startsWith("/");
    if (!isPath && !MEDIA_EXT_AT_END.test(raw)) continue;
    code.textContent = "";
    code.appendChild(makeLocalPathAnchor(raw, folderHint));
    n++;
  }
  return n;
}

/**
 * Walk DOM text nodes and linkify local paths within them (safe - never touches existing tags).
 * @param folderHint  Optional folder context (from the chat entry's folderHint) used to
 *                    resolve bare filenames into absolute paths for ShellExecuteW.
 */
function linkifyLocalPathsInDom(root: Element, folderHint?: string): void {
  promoteLocalMarkdownAnchors(root);
  let linkCount = linkifyInlineCodeFiles(root, folderHint);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_SKIP;
      // Skip inside existing local-path links (already processed)
      if (parent.closest("a")) return NodeFilter.FILTER_SKIP;
      // Skip <pre> only when it's inside .pm-md (markdown fenced code blocks)
      // Tool-call <pre> elements are outside .pm-md and should be linkified.
      const pre = parent.closest("pre");
      if (pre && pre.closest(".pm-md")) return NodeFilter.FILTER_SKIP;
      // Skip <code> only when inside a markdown <pre> block
      const code = parent.closest("code");
      if (code && code.closest("pre.pm-md, .pm-md pre")) return NodeFilter.FILTER_SKIP;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);

  for (const textNode of nodes) {
    const text = textNode.textContent ?? "";
    LOCAL_PATH_REGEX.lastIndex = 0;
    if (!LOCAL_PATH_REGEX.test(text)) continue;
    LOCAL_PATH_REGEX.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = LOCAL_PATH_REGEX.exec(text)) !== null) {
      if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
      const prev = m.index > 0 ? text[m.index - 1] : "";
      const unixInUrl = m[0].startsWith("/") && (prev === ":" || /[A-Za-z0-9]/.test(prev));
      if (m[0].includes("\uFFFD") || unixInUrl) {
        frag.appendChild(document.createTextNode(m[0]));
      } else {
        frag.appendChild(makeLocalPathAnchor(m[0], folderHint));
        linkCount++;
      }
      last = m.index + m[0].length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    textNode.parentNode?.replaceChild(frag, textNode);
  }
  if (linkCount > 0 && typeof localStorage !== "undefined" && localStorage.getItem("pm-chat-debug") === "1") {
    console.log(`[pm-chat] linkifyLocalPathsInDom: created ${linkCount} path link(s) in`, root);
  }
}

/** Linkify paths in an HTML string so the first paint already has the anchors. */
export function linkifyLocalPathsInHtml(html: string, folderHint?: string): string {
  if (!html || typeof document === "undefined") return html;
  const root = document.createElement("div");
  root.innerHTML = html;
  linkifyLocalPathsInDom(root, folderHint);
  return root.innerHTML;
}

export function ensureMarkdownConfigured(): void {
  if (configured) return;
  configured = true;
  marked.setOptions({
    gfm: true,
    breaks: false,
    pedantic: false,
  });
  DOMPurify.addHook("uponSanitizeAttribute", (node, hookEvent) => {
    if (!node) return;
    const el = node as Element;
    if (hookEvent.attrName === "src" && el.tagName === "IMG") {
      hookEvent.attrValue = rewriteLocalPath(String(hookEvent.attrValue ?? ""));
      return;
    }
    if (hookEvent.attrName === "href" && el.tagName === "A") {
      const path = localPathFromHref(String(hookEvent.attrValue ?? ""));
      if (!path) return;
      // Rewrite before DOMPurify's URI check drops file: / C:\ hrefs.
      markLocalFileAnchor(el, path);
      hookEvent.attrValue = "#";
      hookEvent.keepAttr = true;
    }
  });
  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    const el = node as Element;
    if (el.tagName !== "A" || !el.getAttribute("data-path")) return;
    el.classList.add("pm-local-link");
    if (!el.getAttribute("href")) el.setAttribute("href", "#");
  });
}

/**
 * Host streams prefix assistant text with `[run-name] ` (timestamp display name or `agent`).
 * That sits on the same line as the first content token, which breaks GFM fenced code
 * blocks when the answer starts with ```. Strip before markdown parse / copy.
 */
export function stripAssistantRunPrefix(text: string): { label: string | null; body: string } {
  const src = String(text ?? "");
  const m = /^\[([^\]\n]{1,64})\][ \t]+/.exec(src);
  if (!m) return { label: null, body: src };
  return { label: m[1] ?? null, body: src.slice(m[0].length) };
}

export function renderAssistantMarkdownToHtml(text: string): string {
  ensureMarkdownConfigured();
  const { body } = stripAssistantRunPrefix(text);
  const raw = marked.parse(body) as string;
  return DOMPurify.sanitize(raw);
}

/** Call this after mounting the HTML into the DOM to linkify local paths safely. */
export { linkifyLocalPathsInDom };
