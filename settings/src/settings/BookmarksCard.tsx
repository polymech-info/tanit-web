import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Search, Share2, Trash2 } from "lucide-react";

import { useT } from "@pm/shared/i18n/I18nContext";
import {
  applyBookmarkSurface,
  BOOKMARK_SURFACES,
  bookmarkSurface,
  moveSettingsBookmark,
  normalizeSettingsBookmark,
  type BookmarkSurface,
  type SettingsBookmark,
} from "@pm/shared/settings/bookmarks";
import { PickerIconBtn } from "@/settings/customCommands/FormControls";

export type BookmarksCardProps = {
  bookmarks: SettingsBookmark[];
  busy?: boolean;
  onChange: (next: SettingsBookmark[]) => void;
  onPickPath?: (kind: "file" | "folder") => Promise<string | undefined>;
};

const sectionHintClassName = "m-0 text-[11px] leading-4 text-zinc-500 dark:text-zinc-400";
const fieldClassName =
  "h-8 min-w-0 rounded-md border border-zinc-300 bg-white px-2.5 text-xs text-zinc-900 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100";

function SearchableToggle({
  pressed,
  disabled,
  onPressedChange,
}: {
  pressed: boolean;
  disabled?: boolean;
  onPressedChange: (next: boolean) => void;
}) {
  const tr = useT();
  const tip = pressed ? tr.tipBookmarkSearchableOn : tr.tipBookmarkSearchableOff;
  return (
    <button
      type="button"
      className={`pm-picker-icon-btn${pressed ? " is-active" : ""}`}
      disabled={disabled}
      title={tip}
      aria-label={tr.lblBookmarkSearchable}
      aria-pressed={pressed}
      onClick={() => onPressedChange(!pressed)}
    >
      <Search size={13} aria-hidden="true" />
    </button>
  );
}

function ShareToggle({
  pressed,
  disabled,
  onPressedChange,
}: {
  pressed: boolean;
  disabled?: boolean;
  onPressedChange: (next: boolean) => void;
}) {
  const tr = useT();
  const tip = pressed ? tr.tipBookmarkShareOn : tr.tipBookmarkShareOff;
  return (
    <button
      type="button"
      className={`pm-picker-icon-btn${pressed ? " is-active" : ""}`}
      disabled={disabled}
      title={tip}
      aria-label={tr.lblBookmarkShare}
      aria-pressed={pressed}
      onClick={() => onPressedChange(!pressed)}
    >
      <Share2 size={13} aria-hidden="true" />
    </button>
  );
}

function surfaceLabel(tr: ReturnType<typeof useT>, surface: BookmarkSurface): string {
  switch (surface) {
    case "vfs": return tr.optBookmarkVfs;
    case "mtp": return tr.optBookmarkMtp;
    case "ssh": return tr.optBookmarkSsh;
    case "ftp": return tr.optBookmarkFtp;
    case "url": return tr.optBookmarkUrl;
    default: return tr.optBookmarkFolder;
  }
}

export function BookmarksCard({
  bookmarks,
  busy,
  onChange,
  onPickPath,
}: BookmarksCardProps) {
  const tr = useT();
  const [draftPath, setDraftPath] = useState("");
  const [draftLabel, setDraftLabel] = useState("");
  const [draftSurface, setDraftSurface] = useState<BookmarkSurface>("folder");
  const [draftSearchable, setDraftSearchable] = useState(true);
  const [draftShare, setDraftShare] = useState(false);

  function addDraft() {
    const next = normalizeSettingsBookmark(applyBookmarkSurface({
      kind: "node",
      node_kind: "folder",
      path: draftPath,
      label: draftLabel,
      searchable: draftSearchable,
      share: draftSurface === "folder" && draftShare,
    }, draftSurface));
    if (!next) return;
    const key = next.path.replace(/\//g, "\\").toLowerCase();
    const without = bookmarks.filter((row) => row.path.replace(/\//g, "\\").toLowerCase() !== key);
    onChange([...without, next]);
    setDraftPath("");
    setDraftLabel("");
    setDraftSurface("folder");
    setDraftSearchable(true);
    setDraftShare(false);
  }

  function patchRow(index: number, patch: Partial<SettingsBookmark>) {
    const copy = bookmarks.slice();
    const next = normalizeSettingsBookmark({ ...copy[index], ...patch });
    if (!next) return;
    copy[index] = next;
    onChange(copy);
  }

  return (
    <section className="pm-provider-card" style={{ marginTop: 12 }}>
      <h2 className="pm-section-title" style={{ fontSize: 14, margin: "0 0 4px" }}>
        {tr.secBookmarks}
      </h2>
      <p className={sectionHintClassName} style={{ marginBottom: 12 }}>
        {tr.descBookmarks}
      </p>

      {bookmarks.length === 0 ? (
        <p className={sectionHintClassName} style={{ marginBottom: 12 }}>
          {tr.msgBookmarksEmpty}
        </p>
      ) : (
        <ul className="mb-3 grid gap-3">
          {bookmarks.map((row, index) => {
            const surface = bookmarkSurface(row);
            return (
              <li
                key={`${row.path}:${index}`}
                className="rounded-md border border-zinc-200 px-2 py-3 dark:border-zinc-700"
              >
                <div className="flex items-center gap-1.5">
                  <select
                    className={`${fieldClassName} w-28 shrink-0`}
                    value={surface}
                    disabled={busy}
                    aria-label={tr.lblBookmarkKind}
                    onChange={(e) => {
                      const next = applyBookmarkSurface(row, e.currentTarget.value as BookmarkSurface);
                      patchRow(index, next);
                    }}
                  >
                    {BOOKMARK_SURFACES.map((value) => (
                      <option key={value} value={value}>{surfaceLabel(tr, value)}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    className={`${fieldClassName} w-36 shrink-0`}
                    value={row.label}
                    disabled={busy}
                    placeholder={tr.placeholderBookmarkLabel}
                    title={tr.lblBookmarkLabel}
                    onChange={(e) => patchRow(index, { label: e.currentTarget.value })}
                  />
                  <input
                    type="text"
                    className={`${fieldClassName} min-w-0 flex-1`}
                    value={row.path}
                    disabled={busy}
                    placeholder={surface === "url" ? tr.placeholderBookmarkUrl : tr.placeholderBookmarkPath}
                    title={tr.lblBookmarkPath}
                    onChange={(e) => patchRow(index, { path: e.currentTarget.value })}
                  />
                  {onPickPath && surface === "folder" ? (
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
                  {surface === "folder" ? (
                    <SearchableToggle
                      pressed={row.searchable}
                      disabled={busy}
                      onPressedChange={(searchable) => patchRow(index, { searchable })}
                    />
                  ) : null}
                  {surface === "folder" ? (
                    <ShareToggle
                      pressed={row.share}
                      disabled={busy}
                      onPressedChange={(share) => patchRow(index, { share })}
                    />
                  ) : null}
                  <button
                    type="button"
                    className="pm-picker-icon-btn"
                    disabled={busy || index === 0}
                    title={tr.btnAppSearchFolderMoveUp}
                    aria-label={tr.btnAppSearchFolderMoveUp}
                    onClick={() => onChange(moveSettingsBookmark(bookmarks, index, -1))}
                  >
                    <ArrowUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="pm-picker-icon-btn"
                    disabled={busy || index === bookmarks.length - 1}
                    title={tr.btnAppSearchFolderMoveDown}
                    aria-label={tr.btnAppSearchFolderMoveDown}
                    onClick={() => onChange(moveSettingsBookmark(bookmarks, index, 1))}
                  >
                    <ArrowDown size={13} />
                  </button>
                  <button
                    type="button"
                    className="pm-picker-icon-btn"
                    disabled={busy}
                    title={tr.btnAppSearchFolderRemove}
                    aria-label={tr.btnAppSearchFolderRemove}
                    onClick={() => onChange(bookmarks.filter((_, i) => i !== index))}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="grid gap-3 rounded-md border border-dashed border-zinc-300 px-2.5 py-3 dark:border-zinc-700">
        <div className="flex min-w-0 items-center gap-1.5">
          <select
            className={`${fieldClassName} w-28 shrink-0`}
            value={draftSurface}
            disabled={busy}
            aria-label={tr.lblBookmarkKind}
            onChange={(e) => setDraftSurface(e.currentTarget.value as BookmarkSurface)}
          >
            {BOOKMARK_SURFACES.map((value) => (
              <option key={value} value={value}>{surfaceLabel(tr, value)}</option>
            ))}
          </select>
          <input
            type="text"
            className={`${fieldClassName} w-36 shrink-0`}
            value={draftLabel}
            disabled={busy}
            placeholder={tr.placeholderBookmarkLabel}
            onChange={(e) => setDraftLabel(e.currentTarget.value)}
          />
          <input
            type="text"
            className={`${fieldClassName} min-w-0 flex-1`}
            value={draftPath}
            disabled={busy}
            placeholder={draftSurface === "url" ? tr.placeholderBookmarkUrl : tr.placeholderBookmarkPath}
            onChange={(e) => setDraftPath(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addDraft();
              }
            }}
          />
          {onPickPath && draftSurface === "folder" ? (
            <PickerIconBtn
              kind="folder"
              title={tr.dirPermBrowseFolder}
              onClick={() => {
                void onPickPath("folder").then((picked) => {
                  if (picked) setDraftPath(picked);
                });
              }}
            />
          ) : null}
          {draftSurface === "folder" ? (
            <SearchableToggle
              pressed={draftSearchable}
              disabled={busy}
              onPressedChange={setDraftSearchable}
            />
          ) : null}
          {draftSurface === "folder" ? (
            <ShareToggle
              pressed={draftShare}
              disabled={busy}
              onPressedChange={setDraftShare}
            />
          ) : null}
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            className="inline-flex h-8 items-center gap-1 rounded-md border border-zinc-300 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-800 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
            disabled={busy || !draftPath.trim()}
            onClick={addDraft}
          >
            <Plus size={13} />
            {tr.btnBookmarkAdd}
          </button>
        </div>
      </div>
    </section>
  );
}
