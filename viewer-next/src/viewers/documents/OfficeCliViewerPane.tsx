import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ViewerWebStatus } from "@/bridge/hostBridge";
import { postViewerWebHostLog } from "@/bridge/hostBridge";
import { FileCode, Loader2 } from "lucide-react";
import {
  useViewerToolbarActions,
  viewerToolbarToggleButtonClass,
} from "@/shell/ViewerToolbarContext";
import { MarkdownRenderer } from "@/viewers/markdown/MarkdownRenderer";
import { useViewerDomCaret } from "@/viewers/markdown/useViewerDomCaret";
import { OfficeDocument, officeSheetGrids, type OfficeCell } from "@/viewers/documents/OfficeDocument";
import type { SheetGrid } from "@/viewers/documents/sheetGrid";
import {
  usePublishSheetSelection,
  type SheetSelection,
} from "@/viewers/documents/sheetSelection";
import type { DocSelection } from "@/viewers/documents/UniverDocPane";

const UniverSheetPane = lazy(() =>
  import(/* webpackChunkName: "sheet-rich" */ "@/viewers/documents/UniverSheetPane").then((m) => ({
    default: m.UniverSheetPane,
  })),
);

const UniverDocPane = lazy(() =>
  import(/* webpackChunkName: "doc-rich" */ "@/viewers/documents/UniverDocPane").then((m) => ({
    default: m.UniverDocPane,
  })),
);

const MAX_ROWS = 500;
const MAX_COLS = 64;

function officeKindLabel(kind: unknown): string {
  if (kind === "docx" || kind === "odt") return "Word";
  if (kind === "xlsx" || kind === "ods") return "Excel";
  if (kind === "pptx" || kind === "odp") return "PowerPoint";
  return "Office";
}

function officeCells(value: unknown): OfficeCell[] {
  if (!Array.isArray(value)) return [];
  const cells: OfficeCell[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const cell = item as { sheet?: unknown; ref?: unknown; value?: unknown };
    if (typeof cell.ref !== "string") continue;
    cells.push({
      sheet: typeof cell.sheet === "string" ? cell.sheet : "",
      ref: cell.ref,
      value: typeof cell.value === "string" ? cell.value : cell.value == null ? "" : String(cell.value),
    });
  }
  return cells;
}

function sheetGrids(cells: OfficeCell[]): SheetGrid[] {
  return officeSheetGrids(cells).map((sheet, index) => ({
    id: `sheet-${index}`,
    name: sheet.name,
    rows: sheet.rows.slice(0, MAX_ROWS).map((row) => row.slice(0, MAX_COLS)),
  }));
}

const OFFICE_IMAGE_RE = /!\[([^\]]*)\]\((data:image\/[^)]+)\)/g;

function dataUrlToBlob(src: string): Blob | null {
  const comma = src.indexOf(",");
  if (comma < 0) return null;
  const mime = src.slice(5, comma).split(";")[0] || "application/octet-stream";
  const payload = src.slice(comma + 1);
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Replace embedded data URLs with blob URLs the webview can paint. */
function materializeOfficePictures(markdown: string): { markdown: string; revoke: () => void } {
  const urls: string[] = [];
  const next = markdown.replace(OFFICE_IMAGE_RE, (full, alt: string, src: string) => {
    try {
      const blob = dataUrlToBlob(src);
      if (!blob) return full;
      const url = URL.createObjectURL(blob);
      urls.push(url);
      return `![${alt}](${url})`;
    } catch (error) {
      postViewerWebHostLog("warn", `[office-img] blob-fail ${error instanceof Error ? error.message : "failed"}`);
      return full;
    }
  });
  return {
    markdown: next,
    revoke: () => {
      for (const url of urls) URL.revokeObjectURL(url);
    },
  };
}

function OfficeMarkdownPreview({ path, markdown }: { path: string; markdown: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useViewerDomCaret(ref, path, markdown);
  return (
    <div ref={ref} className="h-full overflow-auto">
      <MarkdownRenderer content={markdown} documentPath={path} className="px-6 py-4" math={false} />
    </div>
  );
}

function OfficeRichSheet({ path, grids }: { path: string; grids: SheetGrid[] }) {
  const [selection, setSelection] = useState<SheetSelection | null>(null);
  usePublishSheetSelection(path, selection);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1">
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm">Loading rich sheet…</span>
            </div>
          }
        >
          <UniverSheetPane grids={grids} onSelect={setSelection} />
        </Suspense>
      </div>
      <div
        className="flex h-6 shrink-0 items-center gap-3 border-t bg-slate-50 px-2 text-[11px] text-slate-600 dark:bg-[#252526] dark:text-slate-300"
        style={{ borderColor: "var(--border)" }}
      >
        {selection ? (
          <>
            <span className="shrink-0 tabular-nums">{selection.sheet} · {selection.ref}</span>
            <span className="shrink-0 tabular-nums">{selection.cells} sel</span>
            <span className="min-w-0 truncate" title={selection.text}>
              {selection.text.replace(/\s+/g, " ")}
            </span>
          </>
        ) : (
          <span>No selection</span>
        )}
      </div>
    </div>
  );
}

function OfficeRichDoc({ path, markdown, title }: { path: string; markdown: string; title: string }) {
  const [selection, setSelection] = useState<DocSelection | null>(null);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1">
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm">Loading rich document…</span>
            </div>
          }
        >
          <UniverDocPane key={path} markdown={markdown} path={path} title={title} onSelect={setSelection} />
        </Suspense>
      </div>
      <div
        className="flex h-6 shrink-0 items-center gap-3 border-t bg-slate-50 px-2 text-[11px] text-slate-600 dark:bg-[#252526] dark:text-slate-300"
        style={{ borderColor: "var(--border)" }}
      >
        {selection ? (
          <span className="min-w-0 truncate" title={selection.text}>
            Line {selection.line} · {selection.text.replace(/\s+/g, " ")}
          </span>
        ) : (
          <span>No selection</span>
        )}
      </div>
    </div>
  );
}
function OfficeToolbarButtons({
  kindLabel,
  hasMarkdown,
  showMarkdown,
  onToggleMarkdown,
  hasRich,
  rich,
  onToggleRich,
}: {
  kindLabel: string;
  hasMarkdown: boolean;
  showMarkdown: boolean;
  onToggleMarkdown: () => void;
  hasRich: boolean;
  rich: boolean;
  onToggleRich: () => void;
}) {
  return (
    <>
      <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">{kindLabel}</span>
      {hasRich ? (
        <button
          type="button"
          className={`${viewerToolbarToggleButtonClass(rich)} gap-1 px-2`}
          aria-pressed={rich}
          title={rich ? "Show the rendered document" : "Show the rich document"}
          onClick={onToggleRich}
        >
          Rich
        </button>
      ) : null}
      {hasMarkdown ? (
        <button
          type="button"
          className={`${viewerToolbarToggleButtonClass(showMarkdown)} gap-1 px-2`}
          aria-pressed={showMarkdown}
          title="Show the rendered document"
          onClick={onToggleMarkdown}
        >
          <FileCode className="h-3.5 w-3.5" />
          <span>md</span>
        </button>
      ) : null}
    </>
  );
}

export function OfficeCliViewerPane({ status }: { status: ViewerWebStatus }) {
  const f = status.features ?? {};
  const rawMarkdown = typeof f.officeMarkdown === "string" ? f.officeMarkdown : "";
  const fileName =
    (typeof f.officeFileName === "string" && f.officeFileName) ||
    (typeof f.hostedFileName === "string" && f.hostedFileName) ||
    status.selection?.[0]?.split(/[/\\]/).pop() ||
    "Office document";
  const pictures = useMemo(() => materializeOfficePictures(rawMarkdown), [rawMarkdown]);
  const markdown = pictures.markdown;
  const picturesRef = useRef(pictures);
  useEffect(() => {
    const previous = picturesRef.current;
    picturesRef.current = pictures;
    if (previous !== pictures) previous.revoke();
  }, [pictures]);
  const cells = useMemo(() => officeCells(f.officeCells), [f.officeCells]);
  const grids = useMemo(() => sheetGrids(cells), [cells]);
  const err = typeof f.officeError === "string" ? f.officeError : "";
  const ready = f.officeReady === true;
  const path = status.selection?.[0] ?? "";
  const kindLabel = officeKindLabel(f.officeSourceKind);
  const hostKind = status.viewerKind || "";
  const missingOfficePayload = !err && !ready && hostKind !== "office";
  const showAppToolbar = f.showToolbar !== false;
  const model = useMemo(
    () => ({ markdown, cells, format: typeof f.officeSourceKind === "string" ? f.officeSourceKind : undefined }),
    [markdown, cells, f.officeSourceKind],
  );
  const kind = typeof f.officeSourceKind === "string" ? f.officeSourceKind : "";
  const isWord = kind === "docx" || kind === "odt";
  const [richOn, setRichOn] = useState(false);
  const hasSheet = grids.length > 0;
  const hasRich = hasSheet || (isWord && markdown.length > 0);
  const rich = richOn && hasRich;
  const showMarkdown = !rich && markdown.length > 0;

  useEffect(() => {
    setRichOn(false);
  }, [path]);

  const onToggleMarkdown = useCallback(() => setRichOn(false), []);
  const onToggleRich = useCallback(() => setRichOn((current) => !current), []);
  const toolbarActions = useMemo(
    () => (
      <OfficeToolbarButtons
        kindLabel={kindLabel}
        hasMarkdown={markdown.length > 0}
        showMarkdown={showMarkdown}
        onToggleMarkdown={onToggleMarkdown}
        hasRich={hasRich}
        rich={rich}
        onToggleRich={onToggleRich}
      />
    ),
    [hasRich, kindLabel, markdown, onToggleMarkdown, onToggleRich, rich, showMarkdown],
  );
  useViewerToolbarActions(showAppToolbar ? toolbarActions : null);
  const hasBody = markdown.length > 0 || cells.length > 0;
  useEffect(() => {
    postViewerWebHostLog(
      "warn",
      `[office] ready=${ready ? 1 : 0} markdown=${markdown.length} cells=${cells.length} err=${err ? 1 : 0} file=${fileName}`,
    );
  }, [ready, markdown, cells, err, fileName]);

  let body = null;
  if (err || missingOfficePayload) {
    body = (
      <div className="flex h-full items-center justify-center px-4 text-center text-sm text-red-600 dark:text-red-400">
        {err || `Office preview data was not provided by the host (viewerKind=${hostKind || "unknown"}).`}
      </div>
    );
  } else if (!(ready || hasBody)) {
    body = (
      <div className="flex h-full items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span className="text-sm">Reading document...</span>
      </div>
    );
  } else if (showMarkdown) {
    body = <OfficeMarkdownPreview path={path} markdown={markdown} />;
  } else if (rich && hasSheet) {
    body = <OfficeRichSheet path={path} grids={grids} />;
  } else if (rich) {
    body = <OfficeRichDoc path={path} markdown={markdown} title={fileName} />;
  } else {
    body = <OfficeDocument model={model} />;
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-transparent">
      {!showAppToolbar ? (
        <div
          className="flex shrink-0 items-center gap-2 border-b px-2 py-1"
          style={{ borderColor: "var(--border)" }}
        >
          <span className="min-w-0 max-w-[70%] truncate text-sm font-medium text-slate-800 dark:text-slate-100">
            {fileName}
          </span>
          <OfficeToolbarButtons
            kindLabel={kindLabel}
            hasMarkdown={markdown.length > 0}
            showMarkdown={showMarkdown}
            onToggleMarkdown={onToggleMarkdown}
            hasRich={hasRich}
            rich={rich}
            onToggleRich={onToggleRich}
          />
        </div>
      ) : null}
      <div className={`min-h-0 flex-1 ${rich ? "overflow-hidden" : "overflow-auto"}`}>{body}</div>
    </div>
  );
}
