import React, { useRef, useState, useCallback, useEffect, useMemo } from "react";
import { Loader2 } from "lucide-react";
import { htmlTableToMarkdown } from "@/lib/htmlTableToMarkdown";
import { MonacoTextEditor } from "@/viewers/editor/MonacoTextEditor";
import {
  assessRichTextEditorSupport,
  richTextUnsupportedMessage,
} from "@/viewers/markdown/assessRichTextEditorSupport";
import { useViewerDomCaret } from "@/viewers/markdown/useViewerDomCaret";

// ChangeStore review lives in viewers/editor/changeReview, opted into
// MonacoEditorPane only. MDX rich text does not review.

const MDXEditorInternal = React.lazy(() => import("./lazy-editors/MDXEditorInternal"));

const MARKDOWN_MONACO_OPTIONS = {
  wordWrap: "on" as const,
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  lineNumbers: "on" as const,
  fontSize: 13,
  fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', Consolas, 'Courier New', monospace",
  padding: { top: 8, bottom: 8 },
  automaticLayout: true,
  tabSize: 2,
  insertSpaces: true,
  folding: true,
  renderLineHighlight: "all" as const,
  smoothScrolling: true,
};

type EditorTab = "editor" | "source";

interface ErrorBoundaryProps {
  children: React.ReactNode;
  onFallback: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class MDXEditorErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error("[MDXEditor] Parse error caught by boundary:", error);
    this.props.onFallback();
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

export interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  editorRef?: React.RefObject<unknown>;
  isDarkTheme?: boolean;
  baseUrl?: string;
  /** Host `requestEpoch` — cache-busts vhost image previews in the rich editor. */
  assetEpoch?: number;
  /** Changes when the backing file changes (resets MDXEditor view mode hints). */
  documentKey?: string;
  /** Hide Editor/Source tabs (outer toolbar controls mode). */
  hideTabBar?: boolean;
  /** Lock to one tab when `hideTabBar` is set. */
  forcedTab?: EditorTab;
  /** Rich-text parse/load failed; parent should switch to Monaco. */
  onRichTextUnavailable?: (reason: string) => void;
  /** Host path for `vw_editor_caret` (MDX DOM selection). */
  path?: string;
}

const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  value,
  onChange,
  placeholder = "Enter markdown…",
  className = "",
  editorRef: externalEditorRef,
  isDarkTheme = false,
  baseUrl,
  assetEpoch,
  documentKey = "",
  hideTabBar = false,
  forcedTab,
  onRichTextUnavailable,
  path = "",
}) => {
  const richTextSupport = useMemo(() => assessRichTextEditorSupport(value), [value]);
  const [activeTab, setActiveTab] = useState<EditorTab>(() => forcedTab ?? "editor");
  const [forceSourceView, setForceSourceView] = useState(false);
  const lastEmittedValue = useRef<string>(value);
  const internalEditorRef = useRef<unknown>(null);
  const editorRef = externalEditorRef || internalEditorRef;
  const monacoTheme = isDarkTheme ? "vs-dark" : "light";

  const mdxRootRef = useRef<HTMLDivElement>(null);
  const useMdxRichText = richTextSupport.supported && !forceSourceView;
  const editorHint = !useMdxRichText
    ? !richTextSupport.supported
      ? richTextUnsupportedMessage(richTextSupport.reasons)
      : "Rich-text view unavailable for this document. Editing in source mode."
    : "";

  useEffect(() => {
    if (forcedTab) setActiveTab(forcedTab);
    setForceSourceView(false);
  }, [documentKey, forcedTab]);

  const resolvedTab = forcedTab ?? activeTab;
  useViewerDomCaret(
    mdxRootRef,
    path,
    value,
    resolvedTab === "editor" && useMdxRichText && Boolean(path),
  );

  useEffect(() => {
    if (value !== lastEmittedValue.current) {
      lastEmittedValue.current = value;
      if (editorRef.current && resolvedTab === "editor" && useMdxRichText) {
        const api = editorRef.current as { setMarkdown?: (v: string) => void };
        try {
          api.setMarkdown?.(value);
        } catch (error) {
          console.warn("Failed to update MDXEditor:", error);
          setForceSourceView(true);
          onRichTextUnavailable?.("Rich-text view could not apply the updated document.");
        }
      }
    }
  }, [value, resolvedTab, editorRef, useMdxRichText, onRichTextUnavailable]);

  const handleEditorChange = useCallback(
    (markdown: string) => {
      if (markdown !== lastEmittedValue.current) {
        lastEmittedValue.current = markdown;
        onChange(markdown);
      }
    },
    [onChange],
  );

  const handleMarkdownChange = useCallback(
    (newValue: string) => {
      if (newValue !== lastEmittedValue.current) {
        lastEmittedValue.current = newValue;
        onChange(newValue);
      }
    },
    [onChange],
  );

  const handlePasteCapture = useCallback(
    (e: React.ClipboardEvent) => {
      const html = e.clipboardData?.getData("text/html");
      if (!html) return;

      const md = htmlTableToMarkdown(html);
      if (!md) return;

      e.preventDefault();
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();

      const api = editorRef.current as { insertMarkdown?: (v: string) => void } | null;
      if (resolvedTab === "editor" && api?.insertMarkdown) {
        api.insertMarkdown(md);
      } else {
        const newValue = lastEmittedValue.current ? `${lastEmittedValue.current}\n\n${md}` : md;
        lastEmittedValue.current = newValue;
        onChange(newValue);
      }
    },
    [resolvedTab, editorRef, onChange],
  );

  return (
    <div
      onPasteCapture={handlePasteCapture}
      className={`flex min-h-0 flex-col overflow-hidden ${className}`}
    >
      {!hideTabBar ? (
        <>
          <div className="flex shrink-0 items-center border-b">
            <button
              type="button"
              onClick={() => setActiveTab("editor")}
              className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
                resolvedTab === "editor"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
              }`}
            >
              Editor
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("source")}
              className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
                resolvedTab === "source"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
              }`}
            >
              Source
            </button>
            {resolvedTab === "editor" && editorHint ? (
              <p className="ml-auto hidden max-w-[min(48rem,50vw)] truncate px-3 text-xs text-muted-foreground sm:block" title={editorHint}>
                {editorHint}
              </p>
            ) : null}
          </div>
          {resolvedTab === "editor" && editorHint ? (
            <div className="border-b border-amber-200/80 bg-amber-50/80 px-3 py-2 text-xs text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-100 sm:hidden">
              {editorHint}
            </div>
          ) : null}
        </>
      ) : null}

      {resolvedTab === "editor" && useMdxRichText ? (
        <div ref={mdxRootRef} className="mdx-editor-wrapper min-h-0 flex-1">
          <React.Suspense
            fallback={<div className="p-4 text-center text-muted-foreground">Loading editor…</div>}
          >
            <MDXEditorErrorBoundary
              onFallback={() => {
                setForceSourceView(true);
                onRichTextUnavailable?.(
                  "Rich-text view crashed while parsing this document.",
                );
              }}
            >
              <MDXEditorInternal
                key={documentKey}
                value={value}
                onChange={handleEditorChange}
                placeholder={placeholder}
                isDarkTheme={isDarkTheme}
                baseUrl={baseUrl}
                assetEpoch={assetEpoch}
                editorRef={editorRef as React.MutableRefObject<unknown>}
              />
            </MDXEditorErrorBoundary>
          </React.Suspense>
        </div>
      ) : (
        <div className="min-h-[120px] flex-1">
          <MonacoTextEditor
            language="markdown"
            value={value || ""}
            theme={monacoTheme}
            onChange={handleMarkdownChange}
            options={MARKDOWN_MONACO_OPTIONS}
            loading={
              <div className="flex h-full min-h-[120px] items-center justify-center text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            }
          />
        </div>
      )}
    </div>
  );
};

MarkdownEditor.displayName = "MarkdownEditor";

export default React.memo(MarkdownEditor);
