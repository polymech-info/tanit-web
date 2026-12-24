import { Search } from "lucide-react";
import { useState } from "react";

import { useT, formatT } from "@pm/shared/i18n/I18nContext";
import type { AppPathDirectory } from "@pm/shared/settings/appPathDirectories";
import {
  appDirectoryFromResolved,
  sameAppPath,
} from "@pm/shared/settings/appPathDirectories";
import type {
  ResolveApplicationReply,
  ResolveApplicationRequest,
  ResolvedApplication,
} from "@pm/shared/settings/appResolver";
import { hasWebviewHost, postToHost } from "@pm/shared/web/hostBridge";

function openFolder(path: string) {
  const trimmed = path.trim();
  if (!trimmed) return;
  if (hasWebviewHost()) {
    postToHost({ kind: "openFolderInExplorer", path: trimmed });
    return;
  }
  if (typeof window !== "undefined") {
    window.open(`file:///${trimmed.replace(/\\/g, "/")}`, "_blank", "noopener,noreferrer");
  }
}

export type FindApplicationCardProps = {
  busy?: boolean;
  directories: AppPathDirectory[];
  onAddDirectory: (row: AppPathDirectory) => void;
  onResolve: (request: ResolveApplicationRequest) => Promise<ResolveApplicationReply>;
};

const pathInputClassName =
  "h-8 min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100";
const sectionHintClassName = "m-0 text-[11px] leading-4 text-zinc-500 dark:text-zinc-400";
const monoClassName =
  "m-0 break-all font-mono text-[11px] leading-4 text-zinc-600 dark:text-zinc-300";

function sourceLabel(source: string): string {
  return source.replace(/-/g, " ");
}

function ResultRow({
  app,
  alreadyAdded,
  copyLabel,
  openFolderLabel,
  executableLabel,
  directoryLabel,
  addLabel,
  addedLabel,
  onAdd,
}: {
  app: ResolvedApplication;
  alreadyAdded: boolean;
  copyLabel: string;
  openFolderLabel: string;
  executableLabel: string;
  directoryLabel: string;
  addLabel: string;
  addedLabel: string;
  onAdd: () => void;
}) {
  async function copy(text: string) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard may be unavailable in the hosted WebView.
    }
  }

  const folder = appDirectoryFromResolved(app);

  return (
    <li className="grid gap-2 rounded-md border border-zinc-200 px-2.5 py-2 dark:border-zinc-700">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
        <strong className="text-[13px] font-semibold text-zinc-800 dark:text-zinc-100">
          {app.displayName || app.executable}
        </strong>
        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
          {sourceLabel(app.source)} · {app.kind}
          {app.launchName ? ` · ${app.launchName}` : ""}
        </span>
      </div>
      <div className="grid gap-1.5">
        <div className="grid gap-0.5">
          <span className="text-[10px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
            {executableLabel}
          </span>
          <div className="flex min-w-0 items-start justify-between gap-2">
            <p className={monoClassName}>{app.executable || "—"}</p>
            {app.executable ? (
              <button
                type="button"
                className="shrink-0 text-[11px] text-zinc-500 underline-offset-2 hover:underline dark:text-zinc-400"
                onClick={() => void copy(app.executable)}
              >
                {copyLabel}
              </button>
            ) : null}
          </div>
        </div>
        {folder ? (
          <div className="grid gap-0.5">
            <span className="text-[10px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
              {directoryLabel}
            </span>
            <div className="flex min-w-0 items-start justify-between gap-2">
              <button
                type="button"
                className={`${monoClassName} text-left text-sky-700 underline underline-offset-2 hover:text-sky-800 dark:text-sky-400 dark:hover:text-sky-300`}
                title={openFolderLabel}
                onClick={() => openFolder(folder.path)}
              >
                {folder.path}
              </button>
              <button
                type="button"
                className="shrink-0 text-[11px] text-zinc-500 underline-offset-2 hover:underline dark:text-zinc-400"
                onClick={() => void copy(folder.path)}
              >
                {copyLabel}
              </button>
            </div>
          </div>
        ) : null}
      </div>
      {folder ? (
        alreadyAdded ? (
          <p className={sectionHintClassName}>{addedLabel}</p>
        ) : (
          <div className="flex justify-end">
            <button
              type="button"
              className="inline-flex h-8 items-center rounded-md border border-zinc-300 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-800 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
              onClick={onAdd}
            >
              {addLabel}
            </button>
          </div>
        )
      ) : null}
    </li>
  );
}

export function FindApplicationCard({
  busy,
  directories,
  onAddDirectory,
  onResolve,
}: FindApplicationCardProps) {
  const tr = useT();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ResolvedApplication[] | null>(null);
  const [error, setError] = useState("");
  const [searching, setSearching] = useState(false);

  async function runSearch() {
    const q = query.trim();
    if (!q || searching) return;
    setSearching(true);
    setError("");
    try {
      const reply = await onResolve({
        query: q,
        intent: "application",
        all: true,
        extraPaths: directories.map((row) => row.path),
      });
      setResults(Array.isArray(reply.results) ? reply.results : []);
    } catch (err) {
      setResults([]);
      setError(err instanceof Error ? err.message : tr.msgFindApplicationError);
    } finally {
      setSearching(false);
    }
  }

  return (
    <section className="pm-provider-card" style={{ marginTop: 12 }}>
      <h2 className="pm-section-title" style={{ fontSize: 14, margin: "0 0 4px" }}>
        {tr.secFindApplication}
      </h2>
      <p className={sectionHintClassName} style={{ marginBottom: 12 }}>
        {tr.descFindApplication}
      </p>

      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch();
        }}
      >
        <div className="grid gap-1.5">
          <label className="text-[12px] font-medium text-zinc-600 dark:text-zinc-300" htmlFor="pm-find-app-query">
            {tr.lblFindApplicationQuery}
          </label>
          <div className="flex min-w-0 items-center gap-1.5">
            <input
              id="pm-find-app-query"
              type="text"
              className={pathInputClassName}
              value={query}
              disabled={busy || searching}
              placeholder={tr.placeholderFindApplication}
              onChange={(e) => setQuery(e.currentTarget.value)}
            />
            <button
              type="submit"
              className="inline-flex h-8 items-center gap-1 rounded-md border border-zinc-300 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-800 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
              disabled={busy || searching || !query.trim()}
            >
              {searching ? (
                <span className="pm-wizard-spin" aria-hidden />
              ) : (
                <Search size={13} />
              )}
              {tr.btnFindApplication}
            </button>
          </div>
        </div>
      </form>

      {searching ? (
        <p className={`${sectionHintClassName} mt-3 flex items-center gap-2`}>
          <span className="pm-wizard-spin" aria-hidden />
          {formatT(tr.wizardSearchingFor, query.trim())}
        </p>
      ) : null}

      {error ? <p className="pm-error mt-3">{error}</p> : null}

      {results ? (
        results.length === 0 ? (
          <p className={`${sectionHintClassName} mt-3`}>{tr.msgFindApplicationEmpty}</p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {results.map((app, index) => {
              const folder = appDirectoryFromResolved(app);
              return (
                <ResultRow
                  key={`${app.source}:${app.executable}:${index}`}
                  app={app}
                  alreadyAdded={!!folder && directories.some((row) => sameAppPath(row.path, folder.path))}
                  copyLabel={tr.btnCopyPath}
                  openFolderLabel={tr.btnOpenFolder}
                  executableLabel={tr.lblFindApplicationExecutable}
                  directoryLabel={tr.lblFindApplicationDir}
                  addLabel={tr.btnAddAppSearchFolder}
                  addedLabel={tr.btnAppSearchFolderAdded}
                  onAdd={() => {
                    if (folder) onAddDirectory(folder);
                  }}
                />
              );
            })}
          </ul>
        )
      ) : null}
    </section>
  );
}
