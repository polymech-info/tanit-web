import { postPathCommand, useHomeMruData } from "./home-widget-shared";

interface Props {
  title?: string;
  maxItems?: number;
  isEditMode?: boolean;
  onPropsChange?: (props: Record<string, unknown>) => void;
}

export function HomeWidgetMruFolders({ title = "Recent Folders", maxItems = 6, isEditMode }: Props) {
  const { loading, mruFolders } = useHomeMruData(maxItems);
  const rows = mruFolders.slice(0, maxItems);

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
          Recent folders will appear as you browse in Explorer.
        </p>
      )}
      {rows.map((row) => (
        <div
          key={row.path}
          className="group flex items-center gap-1 rounded-lg border border-slate-300/55 bg-white/80 px-2 py-1.5 transition-colors hover:border-sky-300/60 hover:bg-slate-100/80 dark:border-white/12 dark:bg-white/[0.04] dark:hover:border-sky-300/35 dark:hover:bg-white/[0.07]"
          title={row.path}
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-amber-500/80 dark:text-amber-300/75" fill="currentColor">
            <path d="M1.5 3A1.5 1.5 0 0 1 3 1.5h3.586a1.5 1.5 0 0 1 1.06.44l.915.914A1.5 1.5 0 0 0 9.62 3.5H13A1.5 1.5 0 0 1 14.5 5v7A1.5 1.5 0 0 1 13 13.5H3A1.5 1.5 0 0 1 1.5 12V3Z" />
          </svg>
          <button
            type="button"
            disabled={isEditMode}
            onClick={() => postPathCommand("openFolderInExplorer", row.path)}
            className="flex-1 min-w-0 text-left"
          >
            <span className="block truncate text-sm text-slate-900 dark:text-slate-100">{row.label}</span>
            <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{row.path}</span>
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
      ))}
    </div>
  );
}
