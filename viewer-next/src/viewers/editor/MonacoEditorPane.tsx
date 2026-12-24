import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { type OnMount } from "@monaco-editor/react";
import type { editor } from "monaco-editor";
import { Check, Code2, Columns2, Loader2, PenLine, Save, Square } from "lucide-react";
import { onHostMessage, postToHost, VIEWER_RELOAD_EVENT, type ViewerWebStatus } from "@/bridge/hostBridge";
import {
  sanitizeViewerLocateRequest,
  viewerLocateRequestKey,
} from "@/bridge/useViewerLocate";
import { useViewSurfacePane } from "@/bridge/viewSurfaceLifecycle";
import { fetchHostedText } from "@/bridge/hostedFileFetch";
import { resolveHostedTextSource } from "@/bridge/resolveHostedTextSource";
import {
  beautifyInMonacoEditor,
  beautifyTargetForLanguage,
  type BeautifyTarget,
} from "@/viewers/editor/editorBeautify";
import { detectMonacoLanguage } from "@/viewers/editor/monacoLangMap";
import MarkdownEditor from "@/viewers/markdown/MarkdownEditorEx";
import { MarkdownRenderer } from "@/viewers/markdown/MarkdownRenderer";
import { resolveMarkdownBaseUrl } from "@/viewers/markdown/markdownBaseUrl";
import {
  assessRichTextEditorSupport,
  richTextUnsupportedMessage,
} from "@/viewers/markdown/assessRichTextEditorSupport";
import {
  ChangeReviewBanner,
  ChangeReviewToolbar,
  MarkdownReviewChrome,
  applyMarkdownReviewHighlights,
  useChangeReview,
} from "@/viewers/editor/changeReview";
import { EditorStatusBar, type EditorCursorInfo } from "@/viewers/editor/EditorStatusBar";
import { usePreserveMarkdownScroll } from "@/viewers/markdown/usePreserveMarkdownScroll";
import { MonacoTextEditor } from "@/viewers/editor/MonacoTextEditor";
import {
  viewerToolbarBtnGroup,
  viewerToolbarBtnGroupLeft,
  viewerToolbarBtnGroupRight,
} from "@/shell/viewerToolbarClasses";

function detectedLanguage(fileName: string): string {
  return detectMonacoLanguage(fileName);
}

// ---------------------------------------------------------------------------
// Dual-pane map: which editor languages get a live preview panel
// ---------------------------------------------------------------------------

type PreviewKind = "markdown";
const DUAL_PANE_MAP: Record<string, PreviewKind> = { markdown: "markdown" };

// ---------------------------------------------------------------------------
// Save state type
// ---------------------------------------------------------------------------

type SaveState = "idle" | "saving" | "saved" | "error";
type MarkdownEditMode = "editor" | "source";

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function MonacoEditorPane({ status }: { status: ViewerWebStatus }) {
  const { err, url, inlineText, fileName } = resolveHostedTextSource(status);
  const f = status.features ?? {};
  const isDarkTheme = f.theme !== "light";
  const selectionPath = status.selection?.[0] ?? "";

  // ── State ─────────────────────────────────────────────────────────────────
  const [content, setContent]         = useState<string | null>(null);
  const [editorValue, setEditorValue] = useState("");
  const [savedValue, setSavedValue]   = useState("");   // last persisted snapshot
  const [loading, setLoading]         = useState(false);
  const [parseErr, setParseErr]       = useState<string | null>(null);
  const [saveState, setSaveState]     = useState<SaveState>("idle");
  const [splitView, setSplitView]     = useState(false);
  const [langOverride, setLangOverride] = useState("auto");
  const [formatBusy, setFormatBusy] = useState(false);
  const [formatErr, setFormatErr] = useState<string | null>(null);
  const [cursor, setCursor] = useState<EditorCursorInfo>({ line: 1, column: 1, selected: 0 });
  const [markdownEditMode, setMarkdownEditMode] = useState<MarkdownEditMode>("editor");
  const [mdxRuntimeFallback, setMdxRuntimeFallback] = useState<string | null>(null);
  const [editorReady, setEditorReady] = useState(false);
  const [modelLineCount, setModelLineCount] = useState(0);
  const [layoutEpoch, setLayoutEpoch] = useState(0);
  const [reloadEpoch, setReloadEpoch] = useState(0);
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<Parameters<OnMount>[1] | null>(null);
  const decorationIdsRef = useRef<string[]>([]);
  const reviewDecorationIdsRef = useRef<string[]>([]);
  const mdPreviewRef = useRef<HTMLDivElement>(null);
  const loadedPathRef = useRef("");
  const modelSyncDisposablesRef = useRef<Array<{ dispose: () => void }>>([]);
  const selectionPathRef = useRef(selectionPath);
  selectionPathRef.current = selectionPath;
  const caretTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncModelLineCount = useCallback((editorInst: editor.IStandaloneCodeEditor) => {
    setModelLineCount(editorInst.getModel()?.getLineCount() ?? 0);
  }, []);

  const autoLang    = detectedLanguage(fileName);
  const language    = langOverride === "auto" ? autoLang : langOverride;
  const previewKind = DUAL_PANE_MAP[language] as PreviewKind | undefined;
  const isMarkdown  = previewKind === "markdown";
  const richTextSupport = isMarkdown ? assessRichTextEditorSupport(editorValue) : { supported: false, reasons: [] };
  const richTextFallbackReason = !richTextSupport.supported
    ? richTextUnsupportedMessage(richTextSupport.reasons)
    : mdxRuntimeFallback;
  const effectiveMarkdownEditMode =
    isMarkdown && richTextFallbackReason ? "source" : markdownEditMode;
  const applyBuffer = useCallback((text: string) => {
    setContent(text);
    setEditorValue(text);
    setSavedValue(text);
  }, []);

  // Opt-in ChangeStore review (not used by other editor surfaces).
  const review = useChangeReview({
    path: selectionPath,
    fileKey: fileName,
    pendingHint: f.pendingChange,
    applyBuffer,
    onEnterReview: isMarkdown ? () => setMarkdownEditMode("source") : undefined,
  });
  const { reviewOn } = review;

  const useMdxEditor = isMarkdown && effectiveMarkdownEditMode === "editor" && !reviewOn;
  const markdownBaseUrl = resolveMarkdownBaseUrl(status, url);
  const isDirty     = editorValue !== savedValue;
  const canSave     = !loading && content !== null;

  useEffect(() => {
    setLangOverride("auto");
    setMarkdownEditMode("editor");
    setMdxRuntimeFallback(null);
    setSplitView(false);
  }, [fileName]);

  useEffect(() => {
    const bump = () => setReloadEpoch((n) => n + 1);
    window.addEventListener(VIEWER_RELOAD_EVENT, bump);
    return () => window.removeEventListener(VIEWER_RELOAD_EVENT, bump);
  }, []);

  // ── Load file ─────────────────────────────────────────────────────────────

  useEffect(() => {
    if (typeof inlineText === "string") {
      loadedPathRef.current = selectionPath;
      setContent(inlineText);
      setEditorValue(inlineText);
      setSavedValue(inlineText);
      setLoading(false);
      setParseErr(null);
      return;
    }
    if (!url) {
      loadedPathRef.current = selectionPath;
      setContent("");
      setEditorValue("");
      setSavedValue("");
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
        setContent(text);
        setEditorValue(text);
        setSavedValue(text);
      } catch (e: unknown) {
        if (ac.signal.aborted) return;
        setParseErr(e instanceof Error ? e.message : "Failed to load");
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    })();
    return () => ac.abort();
  }, [url, inlineText, selectionPath, reloadEpoch]);

  // ── Listen for save result from C++ host ──────────────────────────────────

  useEffect(() => {
    return onHostMessage((data) => {
      if (data.t !== "vw_save_file_result") return;
      if (data.ok === true) {
        setSavedValue(editorValue);
        setSaveState("saved");
        setTimeout(() => setSaveState("idle"), 2000);
      } else {
        setSaveState("error");
        setTimeout(() => setSaveState("idle"), 3000);
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorValue]);

  // ── Save ──────────────────────────────────────────────────────────────────

  const triggerSave = useCallback(() => {
    if (!canSave) return;
    setSaveState("saving");
    postToHost({ t: "vw_save_file", content: editorValue });
  }, [canSave, editorValue]);

  // Keep a ref so the Monaco addCommand closure always calls the latest version
  const triggerSaveRef = useRef(triggerSave);
  triggerSaveRef.current = triggerSave;

  const runBeautify = useCallback(
    async (target: BeautifyTarget) => {
      const editorInst = editorRef.current;
      const monaco = monacoRef.current;
      if (!editorInst || !monaco || formatBusy || loading || content === null) return;

      setFormatErr(null);
      setFormatBusy(true);
      try {
        const result = await beautifyInMonacoEditor(editorInst, monaco, target, language);
        if (!result.ok) {
          setFormatErr(result.error);
          return;
        }
        setContent(result.text);
        setEditorValue(result.text);
      } finally {
        setFormatBusy(false);
      }
    },
    [content, formatBusy, language, loading],
  );

  const runBeautifyRef = useRef(runBeautify);
  runBeautifyRef.current = runBeautify;

  // ── Monaco mount ──────────────────────────────────────────────────────────

  const handleMount: OnMount = useCallback((editorInst, monacoApi) => {
    editorRef.current = editorInst;
    monacoRef.current = monacoApi;
    setEditorReady(true);

    for (const disposable of modelSyncDisposablesRef.current) disposable.dispose();
    modelSyncDisposablesRef.current = [];

    syncModelLineCount(editorInst);
    const model = editorInst.getModel();
    if (model) {
      modelSyncDisposablesRef.current.push(
        model.onDidChangeContent(() => syncModelLineCount(editorInst)),
      );
    }
    modelSyncDisposablesRef.current.push(
      editorInst.onDidChangeModel(() => syncModelLineCount(editorInst)),
      editorInst.onDidLayoutChange(() => setLayoutEpoch((epoch) => epoch + 1)),
    );

    editorInst.addCommand(
      monacoApi.KeyMod.CtrlCmd | monacoApi.KeyCode.KeyS,
      () => triggerSaveRef.current(),
    );
    editorInst.addCommand(
      monacoApi.KeyMod.CtrlCmd | monacoApi.KeyMod.Shift | monacoApi.KeyCode.KeyF,
      () => void runBeautifyRef.current("auto"),
    );

    const postCaret = () => {
      const model = editorInst.getModel();
      const sel = editorInst.getSelection();
      const pos = editorInst.getPosition();
      if (!model || !sel || !pos) return;
      const selectedText = model.getValueInRange(sel);
      setCursor({
        line: pos.lineNumber,
        column: pos.column,
        selected: selectedText.length,
      });
      postToHost({
        t: "vw_editor_caret",
        path: selectionPathRef.current,
        line: pos.lineNumber,
        column: pos.column,
        startLine: sel.startLineNumber,
        startColumn: sel.startColumn,
        endLine: sel.endLineNumber,
        endColumn: sel.endColumn,
        selectedText: selectedText.length > 800 ? selectedText.slice(0, 800) : selectedText,
      });
    };
    const scheduleCaret = () => {
      if (caretTimerRef.current) clearTimeout(caretTimerRef.current);
      caretTimerRef.current = setTimeout(postCaret, 120);
    };
    modelSyncDisposablesRef.current.push(
      editorInst.onDidChangeCursorSelection(scheduleCaret),
    );
    postCaret();
  }, [syncModelLineCount]);

  useEffect(
    () => () => {
      if (caretTimerRef.current) clearTimeout(caretTimerRef.current);
      for (const disposable of modelSyncDisposablesRef.current) disposable.dispose();
      modelSyncDisposablesRef.current = [];
    },
    [],
  );

  useEffect(() => {
    if (!useMdxEditor) return;
    editorRef.current = null;
    monacoRef.current = null;
    setEditorReady(false);
    setModelLineCount(0);
    setLayoutEpoch(0);
    setCursor({ line: 1, column: 1, selected: 0 });
  }, [useMdxEditor]);

  useEffect(() => {
    setModelLineCount(0);
    setLayoutEpoch(0);
  }, [selectionPath, fileName]);

  const clearLocateDecorations = useCallback(() => {
    const editorInst = editorRef.current;
    if (editorInst && decorationIdsRef.current.length > 0) {
      decorationIdsRef.current = editorInst.deltaDecorations(decorationIdsRef.current, []);
    } else {
      decorationIdsRef.current = [];
    }
  }, []);

  const clearReviewDecorations = useCallback(() => {
    const editorInst = editorRef.current;
    if (editorInst && reviewDecorationIdsRef.current.length > 0) {
      reviewDecorationIdsRef.current = editorInst.deltaDecorations(reviewDecorationIdsRef.current, []);
    } else {
      reviewDecorationIdsRef.current = [];
    }
  }, []);

  useEffect(() => {
    const editorInst = editorRef.current;
    const monaco = monacoRef.current;
    if (!reviewOn || !editorReady || !editorInst || !monaco || !review.hunks.length) {
      clearReviewDecorations();
      return;
    }
    const model = editorInst.getModel();
    if (!model) return;
    const lineCount = model.getLineCount();
    const decorations: editor.IModelDeltaDecoration[] = review.hunks.map((hunk, i) => {
      const start = Math.min(Math.max(1, hunk.startLine), lineCount);
      const end = Math.min(Math.max(start, hunk.endLine), lineCount);
      const active = i === review.hunkIndex;
      return {
        range: new monaco.Range(start, 1, end, 1),
        options: {
          isWholeLine: true,
          className: active ? "pm-review-hunk-active" : "pm-review-hunk",
          linesDecorationsClassName: active ? "pm-review-hunk-gutter-active" : "pm-review-hunk-gutter",
        },
      };
    });
    reviewDecorationIdsRef.current = editorInst.deltaDecorations(
      reviewDecorationIdsRef.current,
      decorations,
    );
    const cur = review.hunks[review.hunkIndex];
    if (cur) {
      const line = Math.min(Math.max(1, cur.startLine), lineCount);
      editorInst.revealLineInCenter(line, monaco.editor.ScrollType.Smooth);
    }
  }, [clearReviewDecorations, editorReady, review.hunkIndex, review.hunks, reviewOn]);

  useEffect(() => () => clearReviewDecorations(), [clearReviewDecorations]);

  useEffect(() => {
    if (!splitView || !isMarkdown) return;
    applyMarkdownReviewHighlights(
      mdPreviewRef.current,
      reviewOn ? review.hunks : [],
      review.hunkIndex,
      { scroll: false },
    );
  }, [isMarkdown, review.hunkIndex, review.hunks, reviewOn, splitView, editorValue]);

  const sanitizedLocate = useMemo(
    () => sanitizeViewerLocateRequest(status.features?.locate),
    [status.features?.locate],
  );
  const locateIdentity = sanitizedLocate
    ? viewerLocateRequestKey(selectionPath, sanitizedLocate)
    : selectionPath;
  usePreserveMarkdownScroll(
    selectionPath,
    `${status.requestEpoch ?? ""}:${status.documentEpoch ?? ""}:${editorValue.length}:${splitView ? 1 : 0}`,
    locateIdentity,
    mdPreviewRef,
  );

  useEffect(() => {
    clearLocateDecorations();
  }, [clearLocateDecorations, locateIdentity]);

  useEffect(() => () => clearLocateDecorations(), [clearLocateDecorations]);

  const applyLocate = useCallback(
    (request: NonNullable<typeof sanitizedLocate>): boolean => {
      if (request.primary.kind !== "text") return false;
      if (useMdxEditor) {
        setMarkdownEditMode("source");
        return false;
      }
      if (loadedPathRef.current !== selectionPath) return false;
      const editorInst = editorRef.current;
      const monaco = monacoRef.current;
      const model = editorInst?.getModel();
      if (!editorInst || !monaco || !model) return false;

      const targetLine = Math.trunc(request.primary.range.start.line);
      // ITextModel.getLineCount() — defer until @monaco-editor/react has applied `value`.
      if (targetLine < 1 || targetLine > model.getLineCount()) return false;
      if (editorInst.getLayoutInfo().height <= 0) return false;

      const toRange = (range: typeof request.primary.range) =>
        model.validateRange(
          new monaco.Range(range.start.line, range.start.column, range.end.line, range.end.column),
        );
      const primary = toRange(request.primary.range);
      const extras = (request.highlights ?? [])
        .filter((highlight) => highlight.kind === "text")
        .map((highlight) => toRange(highlight.range));

      clearLocateDecorations();
      if (request.mode === "selection") {
        editorInst.setSelections(
          [primary, ...extras].map(
            (range) =>
              new monaco.Selection(
                range.startLineNumber,
                range.startColumn,
                range.endLineNumber,
                range.endColumn,
              ),
          ),
        );
      } else {
        editorInst.setSelection(primary);
      }
      editorInst.layout();
      editorInst.revealLineInCenter(targetLine, monaco.editor.ScrollType.Immediate);

      if (request.mode === "decorate" || request.mode === "search-all") {
        const decorations: editor.IModelDeltaDecoration[] = [
          {
            range: primary,
            options: {
              inlineClassName: "pm-locate-primary",
            },
          },
          ...extras.map((range) => ({
            range,
            options: {
              inlineClassName: "pm-locate-extra",
            },
          })),
        ];
        decorationIdsRef.current = editorInst.deltaDecorations([], decorations);
      }
      editorInst.focus();
      return true;
    },
    [clearLocateDecorations, selectionPath, useMdxEditor],
  );

  useViewSurfacePane({
    status,
    effectiveKind: "editor",
    ready: content !== null && !loading && (useMdxEditor || editorReady),
    apply: applyLocate,
    retryKey: modelLineCount + layoutEpoch * 1_000_000,
  });

  const handleChange = useCallback((value: string | undefined) => {
    setEditorValue(value ?? "");
  }, []);

  // ── Error / empty guards ──────────────────────────────────────────────────

  if (err) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        {err}
      </div>
    );
  }

  const hasSource = url.length > 0 || typeof inlineText === "string";
  if (!hasSource) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        No file loaded.
      </div>
    );
  }

  // ── Editor options ────────────────────────────────────────────────────────

  const editorOptions = {
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    lineNumbers: "on" as const,
    renderWhitespace: "none" as const,
    fontSize: 13,
    fontFamily:
      "'JetBrains Mono', 'Fira Code', 'Cascadia Code', Consolas, 'Courier New', monospace",
    padding: { top: 8, bottom: 8 },
    automaticLayout: true,
    tabSize: 2,
    insertSpaces: true,
    folding: true,
    bracketPairColorization: { enabled: true },
    renderLineHighlight: "all" as const,
    smoothScrolling: true,
    cursorBlinking: "smooth" as const,
    contextmenu: true,
    wordWrap: (language === "markdown" || language === "plaintext" ? "on" : "off") as "on" | "off",
  };

  const monacoTheme  = isDarkTheme ? "vs-dark" : "light";
  const showSplit    = !!previewKind && splitView;
  const quickFormatTarget = beautifyTargetForLanguage(language);
  const eol = editorValue.includes("\r\n") ? "CRLF" as const : "LF" as const;

  const saveLabel =
    saveState === "saving" ? "Saving…"
    : saveState === "saved"  ? "Saved"
    : saveState === "error"  ? "Error"
    : isDirty                ? "Save"
    : "Saved";

  const saveBtnClass =
    saveState === "saved"
      ? "border-emerald-400 bg-emerald-50 text-emerald-700 dark:border-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-300"
      : saveState === "error"
        ? "border-red-400 bg-red-50 text-red-700 dark:border-red-600 dark:bg-red-950/30 dark:text-red-300"
        : isDirty
          ? "border-amber-400 bg-amber-50 text-amber-700 dark:border-amber-600 dark:bg-amber-900/20 dark:text-amber-300"
          : "border-transparent text-slate-500 dark:text-slate-400 opacity-60";

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
      {/* Editor toolbar */}
      <div
        className="flex shrink-0 items-center gap-2 border-b px-2 py-1"
        style={{ borderColor: "var(--border)" }}
      >
        {/* Save button */}
        <button
          type="button"
          className={`flex items-center gap-1.5 rounded border px-2 py-1 text-xs transition-colors ${saveBtnClass}`}
          style={{ borderColor: undefined }}
          disabled={!canSave || saveState === "saving"}
          onClick={triggerSave}
          title={isDirty ? "Save (Ctrl+S)" : "No unsaved changes"}
        >
          {saveState === "saved" ? (
            <Check className="h-3.5 w-3.5" />
          ) : (
            <Save className="h-3.5 w-3.5" />
          )}
          <span>{saveLabel}</span>
          {isDirty && saveState === "idle" && (
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title="Unsaved changes" />
          )}
        </button>

        {/* Spacer */}
        <div className="flex-1" />

        {/* Markdown editor mode (MDX rich text vs Monaco source) */}
        {isMarkdown && (
          <div className="flex min-w-0 items-center gap-2">
            <div className={viewerToolbarBtnGroup}>
              <button
                type="button"
                className={`${viewerToolbarBtnGroupLeft} ${
                  effectiveMarkdownEditMode === "editor"
                    ? "bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-300"
                    : ""
                }`}
                disabled={!!richTextFallbackReason}
                onClick={() => setMarkdownEditMode("editor")}
                title={
                  richTextFallbackReason
                    ? `Rich text unavailable - ${richTextFallbackReason}`
                    : "MDX rich-text editor"
                }
              >
                <PenLine className="h-4 w-4" />
                <span>Rich text</span>
              </button>
              <button
                type="button"
                className={`${viewerToolbarBtnGroupRight} ${
                  effectiveMarkdownEditMode === "source"
                    ? "bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-300"
                    : ""
                }`}
                onClick={() => setMarkdownEditMode("source")}
                title="Monaco source editor"
              >
                <Code2 className="h-4 w-4" />
                <span>Source</span>
              </button>
            </div>
          </div>
        )}

        <ChangeReviewToolbar review={review} disabled={loading} />

        {/* Split-view toggle (only for languages with a preview pane) */}
        {previewKind && (
          <button
            type="button"
            className={`flex items-center gap-1.5 rounded border px-2 py-1 text-xs transition-colors ${
              splitView
                ? "border-violet-400 bg-violet-50 text-violet-700 dark:border-violet-600 dark:bg-violet-950/30 dark:text-violet-300"
                : "border-transparent text-slate-600 hover:bg-slate-100/50 dark:text-slate-400 dark:hover:bg-white/5"
            }`}
            onClick={() => setSplitView((v) => !v)}
            title={splitView ? "Single editor pane" : "Split: editor + preview"}
          >
            {splitView ? <Columns2 className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>
      <ChangeReviewBanner error={review.reviewErr} />
      {isMarkdown && richTextFallbackReason ? (
        <div
          className="shrink-0 border-b border-amber-200/80 bg-amber-50 px-3 py-1 text-[11px] leading-snug text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-100/90"
          title={richTextFallbackReason}
        >
          Rich text unavailable. Editing in Monaco. {richTextFallbackReason}
        </div>
      ) : null}

      {/* Main content */}
      {loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span className="text-sm">Loading…</span>
        </div>
      ) : parseErr ? (
        <div className="flex flex-1 items-center justify-center text-sm text-red-500">{parseErr}</div>
      ) : (
        <div className={`flex min-h-0 flex-1 overflow-hidden ${showSplit ? "flex-row" : "flex-col"}`}>
          {/* Editor pane (MDX or Monaco) */}
          <div
            className="min-h-0 flex-1 overflow-hidden"
            style={showSplit ? { borderColor: "var(--border)" } : undefined}
          >
            {useMdxEditor ? (
              <MarkdownEditor
                className="h-full min-h-0 rounded-none border-0"
                value={editorValue}
                onChange={setEditorValue}
                isDarkTheme={isDarkTheme}
                baseUrl={markdownBaseUrl}
                assetEpoch={status.requestEpoch}
                documentKey={fileName}
                path={selectionPath}
                hideTabBar
                forcedTab="editor"
                onRichTextUnavailable={setMdxRuntimeFallback}
              />
            ) : (
              <MonacoTextEditor
                language={language}
                value={editorValue}
                theme={monacoTheme}
                onChange={handleChange}
                onMount={handleMount}
                preset="full"
                loading={
                  <div className="flex h-full items-center justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
                  </div>
                }
                options={editorOptions}
              />
            )}
          </div>

          {/* Live markdown preview */}
          {showSplit && previewKind === "markdown" && (
            <div ref={mdPreviewRef} className="pm-scroll min-h-0 flex-1 overflow-auto px-5 py-4">
              <MarkdownReviewChrome review={review} rootRef={mdPreviewRef} embedToolbar={false} />
              <MarkdownRenderer
                content={editorValue}
                baseUrl={markdownBaseUrl}
                assetEpoch={status.requestEpoch}
                theme={isDarkTheme ? "dark" : "light"}
              />
            </div>
          )}
        </div>
      )}
      <EditorStatusBar
        langOverride={langOverride}
        detectedLanguage={autoLang}
        onLangChange={setLangOverride}
        formatBusy={formatBusy}
        formatErr={formatErr}
        formatDisabled={formatBusy || loading || content === null || useMdxEditor}
        quickFormatTarget={quickFormatTarget ?? "auto"}
        onFormat={(target) => void runBeautify(target)}
        cursor={cursor}
        charCount={editorValue.length}
        eol={eol}
        richText={useMdxEditor}
      />
    </div>
  );
}
