/**
 * ShortcutInput — a self-contained key-capture button.
 *
 * Click to start recording; press any key combo to assign; Esc or click
 * outside to cancel.  Shows the current shortcut as <kbd> chips, or a
 * placeholder dash when empty.
 */
import { useCallback, useEffect, useRef, useState } from "react";

const shortcutChipsClassName = "inline-flex flex-nowrap items-center gap-0.5";
const shortcutChipWrapClassName = "inline-flex items-center gap-0.5";
const shortcutKeyClassName = "inline-flex items-center justify-center whitespace-nowrap rounded border border-zinc-300 border-b-zinc-400 bg-zinc-50 px-1.5 py-px font-inherit text-[0.78rem] font-semibold leading-normal text-zinc-800 dark:border-zinc-600 dark:border-b-zinc-500 dark:bg-zinc-800 dark:text-zinc-200";
const shortcutPlusClassName = "mx-px text-[0.7rem] text-zinc-400";
const shortcutCellClassName = "flex min-w-0 items-center gap-1.5";
const shortcutBadgeBaseClassName = "inline-flex min-h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-zinc-300 bg-zinc-50 px-2 py-1 text-[0.82rem] text-zinc-700 transition-colors hover:border-zinc-400 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:border-zinc-500 dark:hover:bg-zinc-700";
const shortcutEmptyBadgeClassName = "border-dashed bg-transparent hover:border-blue-400 hover:text-blue-600 dark:bg-transparent dark:hover:border-blue-500 dark:hover:text-blue-300";
const shortcutRecordingBadgeClassName = "animate-pulse gap-1.5 border-blue-500 bg-blue-50 text-blue-700 outline-none dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-300";
const shortcutConflictBadgeClassName = "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-500 dark:bg-amber-950/50 dark:text-amber-100";
const shortcutRecordingDotClassName = "size-[7px] shrink-0 animate-pulse rounded-full bg-red-500";
const shortcutNoneClassName = "not-italic text-zinc-400";
const shortcutClearClassName = "inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-base leading-none text-zinc-400 transition-colors hover:bg-red-100 hover:text-red-600 dark:hover:bg-red-950 dark:hover:text-red-400";

// ── Shortcut formatting ──────────────────────────────────────────────────────

/** Convert a DOM KeyboardEvent into a displayable shortcut string, e.g. "Ctrl+Alt+P". */
export function eventToShortcut(e: KeyboardEvent): string | null {
  if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return null;
  if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey) return null;

  const parts: string[] = [];
  if (e.ctrlKey)  parts.push("Ctrl");
  if (e.altKey)   parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey)  parts.push("Win");

  let key = e.key;
  if (key === " ")           key = "Space";
  else if (key === "ArrowUp")    key = "Up";
  else if (key === "ArrowDown")  key = "Down";
  else if (key === "ArrowLeft")  key = "Left";
  else if (key === "ArrowRight") key = "Right";
  else if (key.length === 1)     key = key.toUpperCase();

  parts.push(key);
  return parts.join("+");
}

// ── ShortcutChips ────────────────────────────────────────────────────────────

export function ShortcutChips({ value }: { value: string }) {
  const keys = value.split("+");
  return (
    <span className={shortcutChipsClassName}>
      {keys.map((k, i) => (
        <span key={i} className={shortcutChipWrapClassName}>
          <kbd className={shortcutKeyClassName}>{k}</kbd>
          {i < keys.length - 1 && <span className={shortcutPlusClassName}>+</span>}
        </span>
      ))}
    </span>
  );
}

// ── ShortcutInput ────────────────────────────────────────────────────────────

type Props = {
  value: string;
  /** Shown inside the button when no shortcut is set. Defaults to "—". */
  emptyLabel?: string;
  /** Shown on the capture button while recording. Defaults to "Press a key combo…". */
  recordingLabel?: string;
  /** Tooltip on the clear ×  button. Defaults to "Clear shortcut". */
  clearTip?: string;
  onChange: (shortcut: string) => void;
  onRecordingChange?: (recording: boolean) => void;
  conflict?: boolean;
  disabled?: boolean;
};

export function ShortcutInput({
  value,
  emptyLabel = "—",
  recordingLabel = "Press a key combo…",
  clearTip = "Clear shortcut",
  onChange,
  onRecordingChange,
  conflict = false,
  disabled = false,
}: Props) {
  const [recording, setRecording] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (recording) btnRef.current?.focus();
  }, [recording]);

  useEffect(() => {
    onRecordingChange?.(recording);
  }, [recording, onRecordingChange]);

  const handleKey = useCallback(
    (e: KeyboardEvent) => {
      if (!recording) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        setRecording(false);
        return;
      }
      const combo = eventToShortcut(e);
      if (!combo) return;
      onChange(combo);
      setRecording(false);
    },
    [recording, onChange],
  );

  useEffect(() => {
    if (!recording) return;
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [recording, handleKey]);

  // Click outside cancels recording.
  useEffect(() => {
    if (!recording) return;
    const cancel = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest("[data-shortcut-recording]")) setRecording(false);
    };
    window.addEventListener("mousedown", cancel);
    return () => window.removeEventListener("mousedown", cancel);
  }, [recording]);

  if (recording) {
    return (
      <div className={shortcutCellClassName}>
        <button ref={btnRef} className={`${shortcutBadgeBaseClassName} ${shortcutRecordingBadgeClassName}`} tabIndex={0} data-shortcut-recording>
          <span className={shortcutRecordingDotClassName} />
          {recordingLabel}
        </button>
      </div>
    );
  }

  return (
    <div className={shortcutCellClassName}>
      <button
        ref={btnRef}
        className={`${shortcutBadgeBaseClassName}${value ? "" : ` ${shortcutEmptyBadgeClassName}`}${conflict ? ` ${shortcutConflictBadgeClassName}` : ""}`}
        title={value ? `${value} — click to change` : "Click to assign a shortcut"}
        onClick={() => !disabled && setRecording(true)}
        disabled={disabled}
      >
        {value ? <ShortcutChips value={value} /> : <span className={shortcutNoneClassName}>{emptyLabel}</span>}
      </button>
      {value && !disabled && (
        <button
          className={shortcutClearClassName}
          title={clearTip}
          onClick={(e) => { e.stopPropagation(); onChange(""); }}
        >
          ×
        </button>
      )}
    </div>
  );
}
