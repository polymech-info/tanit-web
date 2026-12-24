export const BOOKMARK_SURFACES = ["folder", "vfs", "mtp", "ssh", "ftp", "url"] as const;

export type BookmarkSurface = (typeof BOOKMARK_SURFACES)[number];

export type SettingsBookmark = {
  kind: "node" | "url";
  node_kind: string;
  path: string;
  label: string;
  searchable: boolean;
  /** Local folder served as `vfs://desktop/<name>`. Off unless set. */
  share: boolean;
};

function trimPath(path: string): string {
  return path.trim().replace(/[/\\]+$/, "");
}

export function bookmarkSurface(row: Pick<SettingsBookmark, "kind" | "node_kind">): BookmarkSurface {
  if (row.kind === "url") return "url";
  const kind = row.node_kind;
  if (kind === "vfs" || kind === "mtp" || kind === "ssh" || kind === "ftp") return kind;
  return "folder";
}

export function applyBookmarkSurface(row: SettingsBookmark, surface: BookmarkSurface): SettingsBookmark {
  if (surface === "url") return { ...row, kind: "url", node_kind: "" };
  return { ...row, kind: "node", node_kind: surface };
}

export function normalizeSettingsBookmark(row: unknown): SettingsBookmark | null {
  if (!row || typeof row !== "object") return null;
  const raw = row as Partial<SettingsBookmark> & { nodeKind?: string };
  const kind = raw.kind === "url" ? "url" : "node";
  const node_kind = kind === "url" ? "" : String(raw.node_kind || raw.nodeKind || "folder");
  const path = trimPath(String(raw.path || ""));
  if (!path) return null;
  const label = String(raw.label || "").trim();
  const searchable = typeof raw.searchable === "boolean" ? raw.searchable : true;
  const share = kind === "node" && node_kind === "folder" && raw.share === true;
  return { kind, node_kind: kind === "node" ? node_kind : "", path, label, searchable, share };
}

export function normalizeSettingsBookmarks(rows?: unknown): SettingsBookmark[] {
  if (!Array.isArray(rows)) return [];
  const out: SettingsBookmark[] = [];
  for (const row of rows) {
    const next = normalizeSettingsBookmark(row);
    if (!next) continue;
    const key = next.path.replace(/\//g, "\\").toLowerCase();
    if (out.some((item) => item.path.replace(/\//g, "\\").toLowerCase() === key)) continue;
    out.push(next);
  }
  return out;
}

export function moveSettingsBookmark(
  rows: SettingsBookmark[],
  index: number,
  delta: number,
): SettingsBookmark[] {
  const next = index + delta;
  if (index < 0 || next < 0 || index >= rows.length || next >= rows.length) return rows;
  const copy = rows.slice();
  const [row] = copy.splice(index, 1);
  copy.splice(next, 0, row);
  return copy;
}
