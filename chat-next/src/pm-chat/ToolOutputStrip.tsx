import { useMemo, useState } from "react";
import { X } from "lucide-react";

import { usePmChatStore } from "./pmChatStore";
import { isContextPathRemoved } from "./contextRemovedPaths";
import { pathKey } from "./pathUtils";
import { CATEGORY_STYLE, getPathMimeCategory, pathFileName } from "./selectionPathIcons";

/** A single file chip — icon + truncated name, clickable to preview in explorer. */
function FileChip({
  path,
  onClick,
  onRemove,
}: {
  path: string;
  onClick: () => void;
  onRemove: (path: string) => void;
}) {
  const name = pathFileName(path);
  const cat = getPathMimeCategory(path);
  const { icon: TypeIcon, color } = CATEGORY_STYLE[cat];
  return (
    <span className="group/chip flex shrink-0 items-center gap-0.5 rounded-md border border-slate-200/80 bg-white pl-1.5 pr-0.5 py-0.5 text-[11px] leading-tight text-slate-700 shadow-sm dark:border-slate-600/70 dark:bg-slate-800/80 dark:text-slate-300">
      <button
        type="button"
        title={path}
        onClick={onClick}
        className="flex min-w-0 items-center gap-1 transition-colors hover:text-violet-800 dark:hover:text-violet-200"
      >
        <TypeIcon size={12} strokeWidth={1.75} className="shrink-0" style={{ color }} aria-hidden />
        <span className="max-w-[120px] truncate font-medium">{name}</span>
      </button>
      <button
        type="button"
        title="Remove from context"
        aria-label={`Remove ${name}`}
        onClick={(e) => {
          e.stopPropagation();
          onRemove(path);
        }}
        className="rounded p-0.5 text-slate-400 opacity-0 transition-opacity hover:bg-red-100 hover:text-red-600 group-hover/chip:opacity-100 focus-visible:opacity-100 dark:hover:bg-red-950/50 dark:hover:text-red-300"
      >
        <X size={11} strokeWidth={2} aria-hidden />
      </button>
    </span>
  );
}

/**
 * Compact strip that shows files written/created by agent tools during this session.
 * Appears between the filmstrip and the composer dock.
 * Click a chip → select in explorer + open preview.
 * × → dismiss (entries stay in transcript, strip just hides until next tool write).
 */
export function ToolOutputStrip() {
  const entries = usePmChatStore((s) => s.entries);
  const dismissedContextPaths = usePmChatStore((s) => s.dismissedContextPaths);
  const openContextPath = usePmChatStore((s) => s.openContextPath);
  const removeSelectionPath = usePmChatStore((s) => s.removeSelectionPath);

  // ID watermark: entries at or below this id are hidden after "clear".
  const [clearedBelowId, setClearedBelowId] = useState(0);

  // Collect unique file paths from tool-output entries (role:'file') above the watermark.
  const filePaths = useMemo(() => {
    const seen = new Set<string>();
    const dismissedKeys = new Set(
      dismissedContextPaths.map((p) => pathKey(p)).filter((k) => k.length > 0),
    );
    const result: string[] = [];
    for (const e of entries) {
      if (e.id <= clearedBelowId) continue;
      if (e.role !== "file" && e.role !== "image") continue;
      const p = (e.text ?? "").trim();
      if (!p || seen.has(p)) continue;
      const key = pathKey(p);
      if (dismissedKeys.has(key) || isContextPathRemoved(p)) continue;
      seen.add(p);
      result.push(p);
    }
    return result;
  }, [entries, clearedBelowId, dismissedContextPaths]);

  if (filePaths.length === 0) return null;

  const maxId = entries.reduce((m, e) => (e.id > m ? e.id : m), 0);

  return (
    <div className="flex shrink-0 items-start gap-1.5 border-t border-slate-200/70 bg-slate-50/60 px-2 py-1 dark:border-slate-700/60 dark:bg-surface-dark/60">
      {/* Label */}
      <span className="mt-0.5 shrink-0 text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
        Changed
      </span>

      {/* Wrap chips onto up to four rows, then scroll. */}
      <div
        className="pm-scroll flex min-w-0 flex-1 flex-wrap content-start gap-1 overflow-x-hidden overflow-y-auto"
        style={{ maxHeight: "6.25rem" }}
      >
        {filePaths.map((p) => (
          <FileChip
            key={p}
            path={p}
            onClick={() => openContextPath(p, { shiftKey: false, ctrlKey: false, metaKey: false }, { gallery: filePaths })}
            onRemove={removeSelectionPath}
          />
        ))}
      </div>

      {/* Clear button */}
      <button
        type="button"
        title="Dismiss changed-files strip"
        aria-label="Dismiss changed-files strip"
        onClick={() => setClearedBelowId(maxId)}
        className="mt-0.5 ml-0.5 shrink-0 rounded p-0.5 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-slate-700/60 dark:hover:text-slate-300"
      >
        <X size={13} strokeWidth={2} aria-hidden />
      </button>
    </div>
  );
}
