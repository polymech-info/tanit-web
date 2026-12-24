/**
 * KeyboardShortcutsPanel — assign app-command shortcuts, search them, and
 * surface collisions with other app commands and custom commands.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Search } from "lucide-react";

import { formatT } from "../i18n/I18nContext";
import { ShortcutChips, ShortcutInput } from "./ShortcutInput";
import {
  normalizeShortcut,
  shortcutOccupantsByCombo,
  type CustomShortcutBinding,
  type ShortcutOccupant,
} from "./shortcutCollisions";

export type KeyboardShortcutCommand = {
  id: string;
  label: string;
  shortcut: string;
  group?: string;
  default_shortcut?: string;
};

export type KeyboardShortcutsPanelLabels = {
  title: string;
  command: string;
  shortcut: string;
  noShortcut: string;
  recording: string;
  resetDefaults: string;
  clearTip: string;
  captureHint: string;
  searchPh: string;
  searchAria: string;
  searchEmpty: string;
  collisionBanner: string;
  collisionWith: string;
  collisionCommand: string;
  showConflicts: string;
  showAll: string;
  customCommandsGroup: string;
  globalHint: string;
  resolveClearThis: string;
  resolveKeepThis: string;
  resolveClearNamed: string;
};

type Props = {
  commands: KeyboardShortcutCommand[];
  commandShortcuts?: CustomShortcutBinding[];
  labels: KeyboardShortcutsPanelLabels;
  onShortcutChange: (commandId: string, shortcut: string) => void;
  onCommandShortcutChange?: (occupantId: string, shortcut: string) => void;
  onResetDefaults: () => void;
  busy?: boolean;
};

type GroupedCommands = { name: string; commands: KeyboardShortcutCommand[] }[];

function groupCommands(commands: KeyboardShortcutCommand[]): GroupedCommands {
  const order: string[] = [];
  const map = new Map<string, KeyboardShortcutCommand[]>();
  for (const cmd of commands) {
    const g = cmd.group || "";
    if (!map.has(g)) {
      map.set(g, []);
      order.push(g);
    }
    map.get(g)!.push(cmd);
  }
  return order.map((name) => ({ name, commands: map.get(name)! }));
}

function haystack(parts: Array<string | undefined>): string {
  return parts.filter(Boolean).join(" ").toLowerCase();
}

function othersFor(
  combo: string,
  selfId: string,
  occupants: Map<string, ShortcutOccupant[]>,
): ShortcutOccupant[] {
  const key = normalizeShortcut(combo);
  if (!key) return [];
  return (occupants.get(key) || []).filter((row) => row.id !== selfId);
}

function occupantLabel(row: ShortcutOccupant, commandTag: string, globalHint: string): string {
  if (row.source === "command")
    return `${row.label}${row.global ? ` · ${globalHint}` : ""} (${commandTag})`;
  return row.label;
}

const panelClassName = "overflow-hidden rounded-[10px] border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900";
const panelHeaderClassName = "flex flex-col gap-3 border-b border-zinc-200 px-4 pb-3 pt-3.5 dark:border-zinc-700";
const titleRowClassName = "flex items-center justify-between gap-3";
const titleClassName = "m-0 text-base font-semibold";
const searchRowClassName = "flex items-center gap-2";
const searchWrapClassName = "relative min-w-0 flex-1";
const searchIconClassName = "pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-zinc-400";
const searchInputClassName = "h-8 w-full rounded-md border border-zinc-300 bg-white py-1 pl-8 pr-2.5 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus-visible:ring-2 focus-visible:ring-zinc-400 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus-visible:ring-zinc-500";
const captureHintClassName = "flex items-center gap-1.5 border-b border-blue-200 bg-blue-50 px-4 py-2 text-[0.8rem] text-blue-700 dark:border-blue-700 dark:bg-blue-950/60 dark:text-blue-300";
const conflictBarClassName = "flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-[0.8rem] text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100";
const groupsClassName = "flex flex-col";
const groupClassName = "border-t border-zinc-200 first:border-t-0 dark:border-zinc-700";
const groupHeaderClassName = "flex items-center gap-2.5 px-4 pb-1.5 pt-2.5";
const groupHeaderTextClassName = "text-[0.7rem] font-bold uppercase tracking-[0.06em] text-zinc-500";
const rowsClassName = "pb-1";
const columnHeadersClassName = "grid grid-cols-2 px-4 py-1 text-[0.73rem] font-semibold uppercase tracking-[0.02em] text-zinc-400";
const rowBaseClassName = "grid grid-cols-2 items-start gap-2 rounded-md px-4 py-1.5 transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800";
const rowActiveClassName = "bg-blue-50 hover:bg-blue-50 dark:bg-blue-950/60 dark:hover:bg-blue-950/60";
const rowConflictClassName = "bg-amber-50/80 hover:bg-amber-50 dark:bg-amber-950/25 dark:hover:bg-amber-950/35";
const labelClassName = "overflow-hidden text-ellipsis whitespace-nowrap pt-1 text-[0.85rem] text-zinc-900 dark:text-zinc-200";
const conflictNoteClassName = "col-span-2 m-0 text-[0.72rem] text-amber-800 dark:text-amber-200";
const resolveRowClassName = "col-span-2 flex flex-wrap items-center gap-x-3 gap-y-1";
const resolveBtnClassName = "cursor-pointer border-0 bg-transparent p-0 text-[0.72rem] font-medium text-amber-900 underline-offset-2 hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-amber-200";
const emptyClassName = "px-4 py-8 text-center text-sm text-zinc-500";

export function KeyboardShortcutsPanel({
  commands,
  commandShortcuts = [],
  labels,
  onShortcutChange,
  onCommandShortcutChange,
  onResetDefaults,
  busy = false,
}: Props) {
  const [recording, setRecording] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [conflictsOnly, setConflictsOnly] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const occupants = useMemo(
    () => shortcutOccupantsByCombo(commands, commandShortcuts),
    [commands, commandShortcuts],
  );

  const conflictComboCount = useMemo(() => {
    let n = 0;
    for (const rows of occupants.values()) {
      if (rows.length > 1) n += 1;
    }
    return n;
  }, [occupants]);

  const hasChanges = commands.some((c) => c.shortcut !== (c.default_shortcut ?? ""));
  const needle = query.trim().toLowerCase();

  const visibleApp = useMemo(() => {
    return commands.filter((cmd) => {
      const others = othersFor(cmd.shortcut, cmd.id, occupants);
      if (conflictsOnly && !others.length) return false;
      if (!needle) return true;
      return haystack([
        cmd.label,
        cmd.id,
        cmd.group,
        cmd.shortcut,
        normalizeShortcut(cmd.shortcut),
        ...others.map((row) => row.label),
      ]).includes(needle);
    });
  }, [commands, conflictsOnly, needle, occupants]);

  const visibleCustom = useMemo(() => {
    return commandShortcuts.filter((cmd) => {
      const others = othersFor(cmd.shortcut, cmd.id, occupants);
      if (conflictsOnly && !others.length) return false;
      if (!needle) return true;
      return haystack([
        cmd.label,
        cmd.id,
        cmd.shortcut,
        normalizeShortcut(cmd.shortcut),
        labels.customCommandsGroup,
        ...others.map((row) => row.label),
      ]).includes(needle);
    });
  }, [commandShortcuts, conflictsOnly, labels.customCommandsGroup, needle, occupants]);

  const groups = useMemo(() => groupCommands(visibleApp), [visibleApp]);
  const empty = !visibleApp.length && !visibleCustom.length;

  function clearOccupant(row: ShortcutOccupant) {
    if (row.source === "app") onShortcutChange(row.id, "");
    else onCommandShortcutChange?.(row.id, "");
  }

  function resolveActions(self: ShortcutOccupant, others: ShortcutOccupant[]) {
    if (!others.length) return null;
    const canClearSelf = self.source === "app" || !!onCommandShortcutChange;
    const canClearOthers = others.every((row) => row.source === "app" || onCommandShortcutChange);
    return (
      <div className={resolveRowClassName}>
        {canClearSelf ? (
          <button type="button" className={resolveBtnClassName} disabled={busy} onClick={() => clearOccupant(self)}>
            {labels.resolveClearThis}
          </button>
        ) : null}
        {canClearOthers && others.length === 1 ? (
          <button
            type="button"
            className={resolveBtnClassName}
            disabled={busy}
            onClick={() => clearOccupant(others[0])}
          >
            {formatT(labels.resolveClearNamed, occupantLabel(others[0], labels.collisionCommand, labels.globalHint))}
          </button>
        ) : canClearOthers ? (
          <button
            type="button"
            className={resolveBtnClassName}
            disabled={busy}
            onClick={() => others.forEach(clearOccupant)}
          >
            {labels.resolveKeepThis}
          </button>
        ) : null}
      </div>
    );
  }

  useEffect(() => {
    const onFind = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        if ((e.target as HTMLElement | null)?.closest("input, textarea")) return;
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onFind);
    return () => window.removeEventListener("keydown", onFind);
  }, []);

  return (
    <div className="pm-settings-wrap">
      <div className={panelClassName}>
        <div className={panelHeaderClassName}>
          <div className={titleRowClassName}>
            <h2 className={titleClassName}>{labels.title}</h2>
            {hasChanges && (
              <button className="pm-btn-secondary" disabled={busy} onClick={onResetDefaults}>
                ↺ {labels.resetDefaults}
              </button>
            )}
          </div>
          <div className={searchRowClassName}>
            <div className={searchWrapClassName}>
              <Search className={searchIconClassName} aria-hidden />
              <input
                ref={searchRef}
                className={searchInputClassName}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.currentTarget.value)}
                placeholder={labels.searchPh}
                aria-label={labels.searchAria}
              />
            </div>
            {conflictComboCount > 0 ? (
              <button
                type="button"
                className={`pm-btn-secondary${conflictsOnly ? " border-amber-400 text-amber-800 dark:border-amber-500 dark:text-amber-200" : ""}`}
                aria-pressed={conflictsOnly}
                onClick={() => setConflictsOnly((v) => !v)}
              >
                {conflictsOnly ? labels.showAll : labels.showConflicts}
              </button>
            ) : null}
          </div>
        </div>

        {recording ? <div className={captureHintClassName}>{labels.captureHint}</div> : null}

        {conflictComboCount > 0 ? (
          <div className={conflictBarClassName}>
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
              {formatT(labels.collisionBanner, conflictComboCount)}
            </span>
          </div>
        ) : null}

        {empty ? (
          <p className={emptyClassName}>{labels.searchEmpty}</p>
        ) : (
          <div className={groupsClassName}>
            {groups.map((g) => (
              <div key={g.name || "app"} className={groupClassName}>
                {g.name ? (
                  <div className={groupHeaderClassName}>
                    <span className={groupHeaderTextClassName}>{g.name}</span>
                  </div>
                ) : null}
                <div className={rowsClassName}>
                  <div className={columnHeadersClassName}>
                    <span>{labels.command}</span>
                    <span>{labels.shortcut}</span>
                  </div>
                  {g.commands.map((cmd) => {
                    const others = othersFor(cmd.shortcut, cmd.id, occupants);
                    const conflict = others.length > 0;
                    return (
                      <div
                        key={cmd.id}
                        className={`${rowBaseClassName}${recording === cmd.id ? ` ${rowActiveClassName}` : ""}${conflict && recording !== cmd.id ? ` ${rowConflictClassName}` : ""}`}
                      >
                        <span className={labelClassName}>{cmd.label}</span>
                        <ShortcutInput
                          value={cmd.shortcut}
                          emptyLabel={labels.noShortcut}
                          recordingLabel={labels.recording}
                          clearTip={labels.clearTip}
                          conflict={conflict}
                          onRecordingChange={(active) => {
                            if (active) setRecording(cmd.id);
                            else setRecording((cur) => (cur === cmd.id ? null : cur));
                          }}
                          onChange={(sc) => {
                            setRecording(null);
                            onShortcutChange(cmd.id, sc);
                          }}
                          disabled={busy}
                        />
                        {conflict ? (
                          <>
                            <p className={conflictNoteClassName}>
                              {formatT(
                                labels.collisionWith,
                                others.map((row) => occupantLabel(row, labels.collisionCommand, labels.globalHint)).join(", "),
                              )}
                            </p>
                            {resolveActions({ id: cmd.id, label: cmd.label, source: "app" }, others)}
                          </>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            {visibleCustom.length ? (
              <div className={groupClassName}>
                <div className={groupHeaderClassName}>
                  <span className={groupHeaderTextClassName}>{labels.customCommandsGroup}</span>
                </div>
                <div className={rowsClassName}>
                  <div className={columnHeadersClassName}>
                    <span>{labels.command}</span>
                    <span>{labels.shortcut}</span>
                  </div>
                  {visibleCustom.map((cmd) => {
                    const others = othersFor(cmd.shortcut, cmd.id, occupants);
                    const conflict = others.length > 0;
                    return (
                      <div
                        key={cmd.id}
                        className={`${rowBaseClassName}${conflict ? ` ${rowConflictClassName}` : ""}`}
                      >
                        <span className={labelClassName}>
                          {cmd.label}
                          {cmd.global ? (
                            <span className="ml-1.5 text-[0.7rem] font-medium uppercase tracking-wide text-zinc-400">
                              {labels.globalHint}
                            </span>
                          ) : null}
                        </span>
                        <div className="flex min-h-7 items-center">
                          <ShortcutChips value={cmd.shortcut} />
                        </div>
                        {conflict ? (
                          <>
                            <p className={conflictNoteClassName}>
                              {formatT(
                                labels.collisionWith,
                                others.map((row) => occupantLabel(row, labels.collisionCommand, labels.globalHint)).join(", "),
                              )}
                            </p>
                            {resolveActions(cmd, others)}
                          </>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
