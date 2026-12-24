import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { ViewerWebStatus } from "@/bridge/hostBridge";
import {
  sanitizeViewerLocateRequest,
  viewerLocateRequestKey,
  viewerTextPositionToOffset,
} from "@/bridge/useViewerLocate";
import { useViewSurfacePane } from "@/bridge/viewSurfaceLifecycle";
import { fetchHostedText } from "@/bridge/hostedFileFetch";
import { resolveHostedTextSource } from "@/bridge/resolveHostedTextSource";
import { MarkdownRenderer } from "@/viewers/markdown/MarkdownRenderer";
import { markdownBaseFromHostedUrl } from "@/viewers/markdown/markdownBaseUrl";
import { TEXT_LANGUAGE_OPTIONS, useTextViewerToolbar } from "@/viewers/text/useTextViewerToolbar";

import Prism from "prismjs";
import "prismjs/components/prism-clike";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-typescript";
import "prismjs/components/prism-c";
import "prismjs/components/prism-cpp";
import "prismjs/components/prism-json";
import "prismjs/components/prism-bash";
import "prismjs/components/prism-css";
import "prismjs/components/prism-markup";
import "prismjs/components/prism-python";
import "prismjs/components/prism-rust";
import "prismjs/components/prism-go";
import "prismjs/components/prism-sql";
import "prismjs/components/prism-yaml";
import "prismjs/components/prism-toml";
import "prismjs/components/prism-markdown";

/** Base font size for code display */
const BASE_FONT_SIZE_PX = 14;

/** DOM `textContent` always uses LF; Windows sources often keep CRLF. */
function normalizeNewlines(value: string): string {
  return value.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

/** Pane surface background by theme — empty until a dedicated bg is chosen. */
const TEXT_PANE_BG = {
  dark: "",
  light: "",
} as const;

const LOCATE_PRIMARY_HIGHLIGHT = "pm-viewer-locate-primary";
const LOCATE_EXTRA_HIGHLIGHT = "pm-viewer-locate-extra";

type CssHighlightRegistry = {
  set(name: string, highlight: unknown): void;
  delete(name: string): void;
};

function getCssHighlightApi(): {
  registry: CssHighlightRegistry;
  Highlight: new (...ranges: Range[]) => unknown;
} | null {
  const registry = (CSS as unknown as { highlights?: CssHighlightRegistry }).highlights;
  const Highlight = (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
  return registry && Highlight ? { registry, Highlight } : null;
}

function scrollContainerForHost(host: HTMLElement): HTMLElement {
  return host.closest<HTMLElement>(".pm-scroll") ?? host;
}

function scrollLocateTarget(host: HTMLElement, range: Range, line: number, lineHeightPx: number): void {
  const target = (range.startContainer.parentElement ?? host) as HTMLElement;
  target.scrollIntoView({ block: "center", inline: "nearest" });
  const scrollContainer = scrollContainerForHost(host);
  if (scrollContainer !== host) {
    const targetRect = target.getBoundingClientRect();
    const containerRect = scrollContainer.getBoundingClientRect();
    const delta = targetRect.top - containerRect.top - containerRect.height / 2 + targetRect.height / 2;
    if (Math.abs(delta) > 2) scrollContainer.scrollTop += delta;
    return;
  }
  scrollContainer.scrollTop = Math.max(
    0,
    (line - 1) * lineHeightPx - scrollContainer.clientHeight / 2,
  );
}

function domRangeForOffsets(root: HTMLElement, startOffset: number, endOffset: number): Range | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) nodes.push(node as Text);
  if (nodes.length === 0) return null;

  const pointAt = (target: number): { node: Text; offset: number } => {
    let consumed = 0;
    for (const textNode of nodes) {
      const next = consumed + textNode.data.length;
      if (target <= next) return { node: textNode, offset: Math.max(0, target - consumed) };
      consumed = next;
    }
    const last = nodes[nodes.length - 1];
    return { node: last, offset: last.data.length };
  };

  const start = pointAt(Math.max(0, startOffset));
  const end = pointAt(Math.max(startOffset, endOffset));
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  return range;
}

function displayLanguageLabel(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower === "dockerfile") return "Dockerfile";
  if (lower === "makefile") return "Makefile";
  const dot = lower.lastIndexOf(".");
  if (dot < 0) return "Text";
  const ext = lower.slice(dot + 1);
  const map: Record<string, string> = {
    ts: "TypeScript",
    tsx: "TypeScript (JSX)",
    js: "JavaScript",
    mjs: "JavaScript",
    cjs: "JavaScript",
    jsx: "JavaScript (JSX)",
    py: "Python",
    rs: "Rust",
    go: "Go",
    json: "JSON",
    md: "Markdown",
    markdown: "Markdown",
    txt: "Text",
    log: "Log",
    yaml: "YAML",
    yml: "YAML",
    toml: "TOML",
    html: "HTML",
    htm: "HTML",
    css: "CSS",
    c: "C",
    cpp: "C++",
    h: "C Header",
    hpp: "C++ Header",
    sql: "SQL",
  };
  return map[ext] ?? "Text";
}

function prismLanguageForFile(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower === "dockerfile") return "docker";
  if (lower === "makefile") return "makefile";
  const dot = lower.lastIndexOf(".");
  if (dot < 0) return "none";
  const ext = lower.slice(dot + 1);
  const map: Record<string, string> = {
    ts: "typescript",
    tsx: "typescript",
    js: "javascript",
    jsx: "javascript",
    json: "json",
    sh: "bash",
    bash: "bash",
    zsh: "bash",
    css: "css",
    c: "c",
    cpp: "cpp",
    h: "c",
    hpp: "cpp",
    py: "python",
    rs: "rust",
    go: "go",
    sql: "sql",
    yaml: "yaml",
    yml: "yaml",
    toml: "toml",
    md: "markdown",
    markdown: "markdown",
    html: "markup",
    htm: "markup",
  };
  return map[ext] ?? "none";
}

export function TextViewerPane({ status }: { status: ViewerWebStatus }) {
  const { err, url, inlineText, fileName } = resolveHostedTextSource(status);
  const f = status.features ?? {};
  const selectionPath = status.selection?.[0] ?? "";

  // Determine initial theme from host status (default dark if not specified)
  const hostTheme = f.theme;
  const showAppToolbar = f.showToolbar !== false;
  const initialDark = hostTheme !== "light";

  const [content, setContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [parseErr, setParseErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [mdShowPreview, setMdShowPreview] = useState(true);
  const [showLineNumbers, setShowLineNumbers] = useState(false);
  const [isDarkTheme, setIsDarkTheme] = useState(initialDark);
  const [languageOverride, setLanguageOverride] = useState<string>("auto");
  const codeHostRef = useRef<HTMLDivElement>(null);
  const loadedPathRef = useRef("");
  const [syntaxRenderKey, setSyntaxRenderKey] = useState(0);

  const isMarkdown = /\.md$/i.test(fileName) || /\.markdown$/i.test(fileName);
  const langLabel = displayLanguageLabel(fileName);
  const detectedPrismLang = prismLanguageForFile(fileName);
  const prismLang = languageOverride === "auto" ? detectedPrismLang : languageOverride;

  // Sync theme when host status changes (e.g., during global theme switch)
  useEffect(() => {
    if (hostTheme === "dark" || hostTheme === "light") {
      setIsDarkTheme(hostTheme === "dark");
    }
  }, [hostTheme]);

  useEffect(() => {
    if (typeof inlineText === "string") {
      loadedPathRef.current = selectionPath;
      setLoading(false);
      setParseErr(null);
      setContent(normalizeNewlines(inlineText));
      return;
    }
    if (!url) {
      loadedPathRef.current = selectionPath;
      setContent(null);
      setLoading(false);
      setParseErr(null);
      return;
    }
    const ac = new AbortController();
    loadedPathRef.current = "";
    (async () => {
      setLoading(true);
      setParseErr(null);
      setContent(null);
      try {
        const text = await fetchHostedText(url, ac.signal);
        loadedPathRef.current = selectionPath;
        // Normalize before Prism so locate offsets match host.textContent (LF).
        setContent(normalizeNewlines(text));
        setParseErr(null);
      } catch (e: unknown) {
        if (ac.signal.aborted) return;
        setParseErr(e instanceof Error ? e.message : "Failed to load");
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [url, inlineText, selectionPath]);

  useEffect(() => {
    const host = codeHostRef.current;
    if (!host || loading || content === null) return;
    if (isMarkdown && mdShowPreview) return;
    const effectivePrism = isMarkdown ? "markdown" : (prismLang === "none" ? "text" : prismLang);
    host.innerHTML = "";
    const pre = document.createElement("pre");
    pre.className = "!m-0 !bg-transparent !p-0";
    pre.style.whiteSpace = "pre";
    pre.style.tabSize = "4";
    pre.style.fontSize = `${BASE_FONT_SIZE_PX}px`;
    const code = document.createElement("code");
    code.className = `language-${effectivePrism} !bg-transparent !p-0`;
    code.textContent = content;
    pre.appendChild(code);
    host.appendChild(pre);
    try {
      Prism.highlightElement(code);
    } catch {
      /* keep unhighlighted text */
    }
    setSyntaxRenderKey((value) => value + 1);
    return () => {
      host.innerHTML = "";
    };
  }, [content, loading, isMarkdown, mdShowPreview, prismLang]);

  const clearLocateHighlights = useCallback(() => {
    const api = getCssHighlightApi();
    api?.registry.delete(LOCATE_PRIMARY_HIGHLIGHT);
    api?.registry.delete(LOCATE_EXTRA_HIGHLIGHT);
    window.getSelection()?.removeAllRanges();
  }, []);

  const sanitizedLocate = useMemo(
    () => sanitizeViewerLocateRequest(status.features?.locate),
    [status.features?.locate],
  );
  const locateIdentity = sanitizedLocate
    ? viewerLocateRequestKey(selectionPath, sanitizedLocate)
    : selectionPath;

  useEffect(() => {
    clearLocateHighlights();
  }, [clearLocateHighlights, locateIdentity]);

  useEffect(() => () => clearLocateHighlights(), [clearLocateHighlights]);

  const applyLocate = useCallback(
    (request: NonNullable<typeof sanitizedLocate>): boolean => {
      if (request.primary.kind !== "text" || content === null) return false;
      if (isMarkdown && mdShowPreview) {
        setMdShowPreview(false);
        return false;
      }
      if (loadedPathRef.current !== selectionPath) return false;
      const host = codeHostRef.current;
      if (!host) return false;
      // Prism/DOM expose LF-only text; compare on normalized form so CRLF sources
      // (typical for .c/.cpp/.h on Windows) still locate in the text pane.
      const sourceText = normalizeNewlines(content);
      const domText = normalizeNewlines(host.textContent ?? "");
      if (!domText || domText !== sourceText) return false;

      const rangeFor = (range: typeof request.primary.range) =>
        domRangeForOffsets(
          host,
          viewerTextPositionToOffset(sourceText, range.start),
          viewerTextPositionToOffset(sourceText, range.end),
        );
      const primary = rangeFor(request.primary.range);
      const lineHeight = BASE_FONT_SIZE_PX * 1.625;
      if (!primary) {
        // Offset mapping failed — still scroll by line so search jumps aren't stuck.
        const line = request.primary.range.start.line;
        if (line < 1) return false;
        const scrollContainer = scrollContainerForHost(host);
        scrollContainer.scrollTop = Math.max(
          0,
          (line - 1) * lineHeight - scrollContainer.clientHeight / 2,
        );
        return true;
      }
      const extras = (request.highlights ?? [])
        .filter((highlight) => highlight.kind === "text")
        .map((highlight) => rangeFor(highlight.range))
        .filter((range): range is Range => range !== null);

      clearLocateHighlights();
      const highlightApi = getCssHighlightApi();
      if (highlightApi) {
        highlightApi.registry.set(LOCATE_PRIMARY_HIGHLIGHT, new highlightApi.Highlight(primary));
        if (extras.length > 0) {
          highlightApi.registry.set(LOCATE_EXTRA_HIGHLIGHT, new highlightApi.Highlight(...extras));
        }
      }
      scrollLocateTarget(
        host,
        primary,
        request.primary.range.start.line,
        lineHeight,
      );
      if (request.mode === "selection") {
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(primary.cloneRange());
      }
      return true;
    },
    [clearLocateHighlights, content, isMarkdown, mdShowPreview, selectionPath],
  );

  useViewSurfacePane({
    status,
    effectiveKind: "text",
    ready: content !== null && !loading && syntaxRenderKey > 0,
    retryKey: syntaxRenderKey,
    apply: applyLocate,
  });

  const lineCount = content ? content.split("\n").length : 0;
  const displayLang =
    languageOverride === "auto"
      ? langLabel
      : TEXT_LANGUAGE_OPTIONS.find((opt) => opt.value === languageOverride)?.label ?? langLabel;
  const onToggleLineNumbers = useCallback(() => setShowLineNumbers((value) => !value), []);
  const onToggleTheme = useCallback(() => setIsDarkTheme((value) => !value), []);
  const onToggleMarkdownPreview = useCallback(() => setMdShowPreview((value) => !value), []);
  const onCopy = useCallback(() => {
    if (content == null) return;
    void navigator.clipboard.writeText(content).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  }, [content]);

  const { actions: fallbackToolbarActions } = useTextViewerToolbar({
    showAppToolbar,
    displayLang,
    lineCount,
    showLineCount: !(isMarkdown && mdShowPreview),
    languageOverride,
    onLanguageOverride: setLanguageOverride,
    showLineNumbers,
    onToggleLineNumbers,
    isDarkTheme,
    onToggleTheme,
    isMarkdown,
    mdShowPreview,
    onToggleMarkdownPreview,
    canCopy: content != null,
    copied,
    onCopy,
  });

  if (err) {
    const fsz = typeof f.hostedFileSizeBytes === "number" ? f.hostedFileSizeBytes : 0;
    const maxB = typeof f.hostedFileMaxBytes === "number" ? f.hostedFileMaxBytes : 0;
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col items-center justify-center text-center text-slate-600 dark:text-slate-400">
        <p className="mb-2 text-sm">{err}</p>
        {fsz > 0 && maxB > 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-500">
            ({(fsz / (1024 * 1024)).toFixed(2)} MB / max {(maxB / (1024 * 1024)).toFixed(0)} MB)
          </p>
        ) : null}
      </div>
    );
  }

  const hasTextSource = url.length > 0 || typeof inlineText === "string";
  if (!hasTextSource) {
    return (
      <div className="flex h-full min-h-0 flex-1 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        No text file loaded.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-transparent">
      {/* Dynamic theme styles for Prism */}
      <style>{`
        /* Base code rendering: keep anti-aliased font clean and effect-free */
        [data-theme] code[class*="language-"],
        [data-theme] pre[class*="language-"],
        [data-theme] .token {
          text-shadow: none !important;
          filter: none !important;
        }

        /* Light theme: use the same high-contrast white code style as dark mode */
        [data-theme="light"] code[class*="language-"],
        [data-theme="light"] pre[class*="language-"] {
          color: #0f172a;
          background: transparent;
          text-shadow: none;
        }
        /* Ensure no background on any tokens */
        [data-theme="light"] .token {
          background: transparent !important;
        }
        [data-theme="light"] .token.comment,
        [data-theme="light"] .token.prolog,
        [data-theme="light"] .token.doctype,
        [data-theme="light"] .token.cdata {
          color: #64748b;
        }
        [data-theme="light"] .token.punctuation {
          color: #334155;
        }
        [data-theme="light"] .token.property,
        [data-theme="light"] .token.tag,
        [data-theme="light"] .token.constant,
        [data-theme="light"] .token.symbol,
        [data-theme="light"] .token.deleted {
          color: #dc2626;
        }
        [data-theme="light"] .token.boolean,
        [data-theme="light"] .token.number {
          color: #2563eb;
        }
        [data-theme="light"] .token.selector,
        [data-theme="light"] .token.attr-name,
        [data-theme="light"] .token.string,
        [data-theme="light"] .token.char,
        [data-theme="light"] .token.builtin,
        [data-theme="light"] .token.inserted {
          color: #059669;
        }
        [data-theme="light"] .token.operator,
        [data-theme="light"] .token.entity,
        [data-theme="light"] .token.url,
        [data-theme="light"] .language-css .token.string,
        [data-theme="light"] .style .token.string {
          color: #7c3aed;
        }
        [data-theme="light"] .token.atrule,
        [data-theme="light"] .token.attr-value,
        [data-theme="light"] .token.keyword {
          color: #1d4ed8;
        }
        [data-theme="light"] .token.function,
        [data-theme="light"] .token.class-name {
          color: #7e22ce;
        }
        [data-theme="light"] .token.regex,
        [data-theme="light"] .token.important,
        [data-theme="light"] .token.variable {
          color: #c2410c;
        }
        /* Dark theme token colors - high contrast on dark background */
        [data-theme="dark"] code[class*="language-"],
        [data-theme="dark"] pre[class*="language-"] {
          color: #f8f8f2;
          background: transparent;
          text-shadow: none;
        }
        /* Ensure no background on any tokens */
        [data-theme="dark"] .token {
          background: transparent !important;
        }
        [data-theme="dark"] .token.comment,
        [data-theme="dark"] .token.prolog,
        [data-theme="dark"] .token.doctype,
        [data-theme="dark"] .token.cdata {
          color: #a0a0a0;
        }
        [data-theme="dark"] .token.punctuation {
          color: #d4d4d4;
        }
        [data-theme="dark"] .token.property,
        [data-theme="dark"] .token.tag,
        [data-theme="dark"] .token.constant,
        [data-theme="dark"] .token.symbol,
        [data-theme="dark"] .token.deleted {
          color: #ff6b6b;
        }
        [data-theme="dark"] .token.boolean,
        [data-theme="dark"] .token.number {
          color: #bd93f9;
        }
        [data-theme="dark"] .token.selector,
        [data-theme="dark"] .token.attr-name,
        [data-theme="dark"] .token.string,
        [data-theme="dark"] .token.char,
        [data-theme="dark"] .token.builtin,
        [data-theme="dark"] .token.inserted {
          color: #a6e22e;
        }
        [data-theme="dark"] .token.operator,
        [data-theme="dark"] .token.entity,
        [data-theme="dark"] .token.url,
        [data-theme="dark"] .language-css .token.string,
        [data-theme="dark"] .style .token.string {
          color: #f8f8f2;
        }
        [data-theme="dark"] .token.atrule,
        [data-theme="dark"] .token.attr-value,
        [data-theme="dark"] .token.keyword {
          color: #66d9ef;
        }
        [data-theme="dark"] .token.function,
        [data-theme="dark"] .token.class-name {
          color: #e6db74;
        }
        [data-theme="dark"] .token.regex,
        [data-theme="dark"] .token.important,
        [data-theme="dark"] .token.variable {
          color: #fd971f;
        }
      `}</style>
      {!showAppToolbar ? (
        <div
          className="flex shrink-0 items-center justify-end gap-1 border-b py-1 px-2"
          style={{ borderColor: "var(--border)" }}
        >
          {fallbackToolbarActions}
        </div>
      ) : null}
      <div className="pm-scroll min-h-0 flex-1 overflow-auto">
        {loading ? (
          <div className="flex h-full items-center justify-center gap-2 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span className="text-sm">Loading…</span>
          </div>
        ) : parseErr ? (
          <div className="flex h-full items-center justify-center text-sm text-red-500">{parseErr}</div>
        ) : content !== null && isMarkdown && mdShowPreview ? (
          <div className="pm-scroll">
            <MarkdownRenderer
              content={content}
              baseUrl={markdownBaseFromHostedUrl(url)}
              assetEpoch={status.requestEpoch}
            />
          </div>
        ) : content !== null && isMarkdown && !mdShowPreview ? (
          <div
            className={`flex min-h-0 font-mono leading-relaxed ${
              isDarkTheme ? `${TEXT_PANE_BG.dark} text-slate-100` : `${TEXT_PANE_BG.light} text-slate-900`
            }`}
            style={{ fontSize: `${BASE_FONT_SIZE_PX}px` }}
            data-theme={isDarkTheme ? "dark" : "light"}
          >
            {showLineNumbers && (
              <div
                className={`sticky left-0 shrink-0 select-none border-r py-2 text-right ${
                  isDarkTheme
                    ? "border-slate-700 bg-slate-900 text-slate-400"
                    : "border-slate-200 bg-slate-50 text-slate-500"
                }`}
                style={{ minWidth: "3rem", fontSize: `${BASE_FONT_SIZE_PX}px` }}
              >
                {content.split("\n").map((_, i) => (
                  <div key={i} className="px-2 leading-relaxed" style={{ lineHeight: "1.625" }}>
                    {i + 1}
                  </div>
                ))}
              </div>
            )}
            <div ref={codeHostRef} className="pm-scroll min-w-0 flex-1 overflow-auto px-4 py-2" />
          </div>
        ) : content !== null ? (
          <div
            className={`flex min-h-0 font-mono leading-relaxed ${
              isDarkTheme ? `${TEXT_PANE_BG.dark} text-slate-100` : `${TEXT_PANE_BG.light} text-slate-900`
            }`}
            style={{ fontSize: `${BASE_FONT_SIZE_PX}px` }}
            data-theme={isDarkTheme ? "dark" : "light"}
          >
            {showLineNumbers && (
              <div
                className={`sticky left-0 shrink-0 select-none border-r py-2 text-right ${
                  isDarkTheme
                    ? "border-slate-700 bg-slate-900 text-slate-400"
                    : "border-slate-200 bg-slate-50 text-slate-500"
                }`}
                style={{ minWidth: "3rem", fontSize: `${BASE_FONT_SIZE_PX}px` }}
              >
                {content.split("\n").map((_, i) => (
                  <div key={i} className="px-2 leading-relaxed" style={{ lineHeight: "1.625" }}>
                    {i + 1}
                  </div>
                ))}
              </div>
            )}
            <div ref={codeHostRef} className="pm-scroll min-w-0 flex-1 overflow-auto px-4 py-2" />
          </div>
        ) : null}
      </div>
    </div>
  );
}
