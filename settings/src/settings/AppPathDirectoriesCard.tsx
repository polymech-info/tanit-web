import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

import { useT } from "@pm/shared/i18n/I18nContext";
import type { AppPathDirectory } from "@pm/shared/settings/appPathDirectories";
import {
  moveAppPathDirectory,
  normalizeAppPathDirectory,
  upsertAppPathDirectory,
} from "@pm/shared/settings/appPathDirectories";
import { PickerIconBtn } from "@/settings/customCommands/FormControls";
import { useState } from "react";

export type AppPathDirectoriesCardProps = {
  directories: AppPathDirectory[];
  busy?: boolean;
  onChange: (next: AppPathDirectory[]) => void;
  onPickPath?: (kind: "file" | "folder") => Promise<string | undefined>;
};

const sectionHintClassName = "m-0 text-[11px] leading-4 text-zinc-500 dark:text-zinc-400";
const pathInputClassName =
  "h-8 min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100";

export function AppPathDirectoriesCard({
  directories,
  busy,
  onChange,
  onPickPath,
}: AppPathDirectoriesCardProps) {
  const tr = useT();
  const [draftPath, setDraftPath] = useState("");
  const [draftLabel, setDraftLabel] = useState("");

  function addDraft() {
    const next = normalizeAppPathDirectory({ path: draftPath, label: draftLabel });
    if (!next) return;
    onChange(upsertAppPathDirectory(directories, next));
    setDraftPath("");
    setDraftLabel("");
  }

  async function pickDraftFolder() {
    const picked = await onPickPath?.("folder");
    if (picked) setDraftPath(picked);
  }

  function patchRow(index: number, patch: Partial<AppPathDirectory>) {
    const copy = directories.slice();
    const next = normalizeAppPathDirectory({ ...copy[index], ...patch });
    if (!next) return;
    copy[index] = next;
    onChange(copy);
  }

  return (
    <section className="pm-provider-card" style={{ marginTop: 12 }}>
      <h2 className="pm-section-title" style={{ fontSize: 14, margin: "0 0 4px" }}>
        {tr.secAppSearchFolders}
      </h2>
      <p className={sectionHintClassName} style={{ marginBottom: 12 }}>
        {tr.descAppSearchFolders}
      </p>

      {directories.length === 0 ? (
        <p className={sectionHintClassName} style={{ marginBottom: 12 }}>
          {tr.msgAppSearchFoldersEmpty}
        </p>
      ) : (
        <ul className="mb-3 grid gap-3">
          {directories.map((row, index) => (
            <li
              key={`${row.path}:${index}`}
              className="flex items-center gap-1.5 rounded-md border border-zinc-200 px-2 py-3 dark:border-zinc-700"
            >
              <input
                type="text"
                className={`${pathInputClassName} w-28 shrink-0`}
                value={row.label || ""}
                disabled={busy}
                placeholder={tr.placeholderAppSearchFolderLabel}
                title={tr.lblAppSearchFolderLabel}
                onChange={(e) => patchRow(index, { label: e.currentTarget.value })}
              />
              <input
                type="text"
                className={pathInputClassName}
                value={row.path}
                disabled={busy}
                placeholder={tr.placeholderAppSearchFolder}
                title={tr.lblAppSearchFolderPath}
                onChange={(e) => patchRow(index, { path: e.currentTarget.value })}
              />
              {onPickPath ? (
                <PickerIconBtn
                  kind="folder"
                  title={tr.dirPermBrowseFolder}
                  onClick={() => {
                    void onPickPath("folder").then((picked) => {
                      if (picked) patchRow(index, { path: picked });
                    });
                  }}
                />
              ) : null}
              <button
                type="button"
                className="pm-picker-icon-btn"
                disabled={busy || index === 0}
                title={tr.btnAppSearchFolderMoveUp}
                aria-label={tr.btnAppSearchFolderMoveUp}
                onClick={() => onChange(moveAppPathDirectory(directories, index, -1))}
              >
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                className="pm-picker-icon-btn"
                disabled={busy || index === directories.length - 1}
                title={tr.btnAppSearchFolderMoveDown}
                aria-label={tr.btnAppSearchFolderMoveDown}
                onClick={() => onChange(moveAppPathDirectory(directories, index, 1))}
              >
                <ArrowDown size={13} />
              </button>
              <button
                type="button"
                className="pm-picker-icon-btn"
                disabled={busy}
                title={tr.btnAppSearchFolderRemove}
                aria-label={tr.btnAppSearchFolderRemove}
                onClick={() => onChange(directories.filter((_, i) => i !== index))}
              >
                <Trash2 size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-3 rounded-md border border-dashed border-zinc-300 px-2.5 py-3 dark:border-zinc-700">
        <div className="grid gap-1.5 sm:grid-cols-[8rem_minmax(0,1fr)]">
          <input
            type="text"
            className={pathInputClassName}
            value={draftLabel}
            disabled={busy}
            placeholder={tr.placeholderAppSearchFolderLabel}
            onChange={(e) => setDraftLabel(e.currentTarget.value)}
          />
          <div className="flex min-w-0 items-center gap-1.5">
            <input
              type="text"
              className={pathInputClassName}
              value={draftPath}
              disabled={busy}
              placeholder={tr.placeholderAppSearchFolder}
              onChange={(e) => setDraftPath(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addDraft();
                }
              }}
            />
            {onPickPath ? (
              <PickerIconBtn kind="folder" title={tr.dirPermBrowseFolder} onClick={() => void pickDraftFolder()} />
            ) : null}
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-zinc-300 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-800 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
            disabled={busy || !draftPath.trim()}
            onClick={addDraft}
          >
            <Plus size={13} />
            {tr.btnAppSearchFolderAdd}
          </button>
        </div>
      </div>
    </section>
  );
}
