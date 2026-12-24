import { useState } from "react";
import {
  isLikelyImagePath,
  postPathCommand,
  thumbSrc,
  useHomeXbloxArtifactsData,
  type XbloxArtifactRow,
} from "./home-widget-shared";

interface Props {
  title?: string;
  maxItems?: number;
  isEditMode?: boolean;
  onPropsChange?: (props: Record<string, unknown>) => void;
}

function artifactSubtitle(row: XbloxArtifactRow): string {
  const parts: string[] = [];
  const origin = row.block || row.src || row.cli || row.source || row.stem;
  if (origin) parts.push(origin);
  if (row.op && row.op !== "write") parts.push(row.op);
  if (parts.length > 0) return parts.join(" · ");
  return row.path;
}

export function HomeWidgetXbloxFiles({ title = "Recent Outputs", maxItems = 8, isEditMode }: Props) {
  const { loading, artifacts } = useHomeXbloxArtifactsData(maxItems);
  const rows = artifacts.slice(0, maxItems);

  return (
    <div className="flex flex-col gap-0.5 p-1">
      {title && (
        <p className="px-1 pb-0.5 text-xs font-semibold uppercase tracking-wide text-neutral-500">
          {title}
        </p>
      )}
      {loading && rows.length === 0 && (
        <p className="text-sm text-neutral-400 px-2 py-4 text-center">Loading…</p>
      )}
      {!loading && rows.length === 0 && (
        <p className="text-sm text-neutral-400 px-2 py-4 text-center">
          Files written by commands will appear here.
        </p>
      )}
      {rows.map((row) => (
        <FileRow key={row.path} row={row} isEditMode={isEditMode} />
      ))}
    </div>
  );
}

function FileRow({ row, isEditMode }: { row: XbloxArtifactRow; isEditMode?: boolean }) {
  const [imgFailed, setImgFailed] = useState(false);
  const isImage = isLikelyImagePath(row.path) && !imgFailed;

  return (
    <div
      className="group flex items-center gap-2 rounded-lg border border-slate-300/55 bg-white/80 px-2 py-1.5 transition-colors hover:border-sky-300/60 hover:bg-slate-100/80 dark:border-white/12 dark:bg-white/[0.04] dark:hover:border-sky-300/35 dark:hover:bg-white/[0.07]"
      title={row.path}
    >
      {isImage ? (
        <img
          src={thumbSrc(row.path)}
          alt=""
          draggable={false}
          onError={() => setImgFailed(true)}
          className="h-8 w-8 shrink-0 rounded object-cover border border-slate-300/40 bg-slate-200/40 dark:border-white/12 dark:bg-white/8"
        />
      ) : (
        <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-violet-600/75 dark:text-violet-300/75" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M4 2h5.5L12 4.5V14H4V2Z" />
          <path d="M9.5 2v2.5H12" />
        </svg>
      )}
      <button
        type="button"
        disabled={isEditMode}
        onClick={() => postPathCommand("openPathInternal", row.path)}
        className="flex-1 min-w-0 text-left"
      >
        <span className="block truncate text-sm text-slate-900 dark:text-slate-100">{row.label}</span>
        <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{artifactSubtitle(row)}</span>
      </button>
      <button
        type="button"
        disabled={isEditMode}
        title="Reveal in Explorer"
        onClick={() => postPathCommand("selectPathInExplorer", row.path)}
        className="shrink-0 rounded border border-slate-300/40 bg-white/45 px-1.5 py-0.5 text-xs text-slate-600 opacity-0 transition-all hover:border-sky-300/45 hover:bg-slate-200/55 hover:text-slate-900 group-hover:opacity-100 dark:border-white/0 dark:bg-transparent dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100"
      >
        Reveal
      </button>
    </div>
  );
}
