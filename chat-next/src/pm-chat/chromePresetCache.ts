import type { ChatPresetRow } from "@pm/shared/providers/types";

const LS_CHROME_PRESETS = "pm-chat.chrome.presets";

export type CachedChromePresets = {
  presets: ChatPresetRow[];
  selectedId: string;
};

function presetId(row: ChatPresetRow): string {
  return String(row.id || row.name || "");
}

export function defaultChatPresetId(rows: ChatPresetRow[]): string {
  const preferred = rows.find((row) => (row.isDefault ?? row.is_default) === true)
    ?? rows.find((row) =>
    String(row.name || "").trim().toLowerCase() === "default"
    || String(row.id || "").trim().toLowerCase() === "default",
  );
  return preferred ? presetId(preferred) : "";
}

export function pickChatPresetId(rows: ChatPresetRow[], current: string): string {
  const idOf = presetId;
  if (current && rows.some((row) => idOf(row) === current)) return current;
  const preferred = defaultChatPresetId(rows);
  if (preferred) return preferred;
  return rows.length ? idOf(rows[0]) : "";
}

export function readChromePresetCache(): CachedChromePresets {
  try {
    const raw = localStorage.getItem(LS_CHROME_PRESETS);
    if (!raw) return { presets: [], selectedId: "" };
    const parsed = JSON.parse(raw) as { presets?: unknown; selectedId?: unknown };
    const presets = Array.isArray(parsed.presets)
      ? parsed.presets.filter((row) => row && typeof row === "object") as ChatPresetRow[]
      : [];
    // Cold start follows the marked default. A previous session's selectedId
    // must not put Tanit back after the user set OpenAI as the default.
    const selectedId = pickChatPresetId(presets, "");
    return { presets, selectedId };
  } catch {
    return { presets: [], selectedId: "" };
  }
}

export function writeChromePresetCache(presets: ChatPresetRow[], selectedId: string): void {
  try {
    localStorage.setItem(LS_CHROME_PRESETS, JSON.stringify({ presets, selectedId }));
  } catch {
    /* The panel still works for this session if storage is full. */
  }
}
