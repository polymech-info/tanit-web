import { normalizeVfsRelativePath } from "./vfsPathUtils";

export type VfsLocalStatusEntry = {
  path: string;
  installed: boolean;
  bytes: number;
  localPath: string;
};

export type VfsLocalStatusReply = {
  /** Present when mount is `models` (legacy field). */
  modelsDir?: string;
  localDir?: string;
  mount?: string;
  serverUrl?: string;
  entries: VfsLocalStatusEntry[];
};

export type VfsRemoteListEntry = {
  path: string;
  name: string;
  kind: "file" | "directory";
  bytes: number;
};

export type VfsRemoteListReply = {
  mount: string;
  path: string;
  pattern: string;
  serverUrl: string;
  entries: VfsRemoteListEntry[];
};

export type VfsReadTextReply = {
  mount: string;
  path: string;
  text: string;
  bytes?: number;
};

/** @deprecated Use VfsLocalStatusEntry */
export type ModelLocalStatusEntry = VfsLocalStatusEntry;

/** @deprecated Use VfsLocalStatusReply */
export type ModelsLocalStatusReply = VfsLocalStatusReply;

/** @deprecated Use VfsRemoteListEntry */
export type ModelRemoteListEntry = VfsRemoteListEntry;

/** @deprecated Use VfsRemoteListReply */
export type ModelsRemoteListReply = VfsRemoteListReply;

export function formatVfsBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"] as const;
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 100 || unit === 0 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[unit]}`;
}

/** @deprecated Use formatVfsBytes */
export const formatModelBytes = formatVfsBytes;

export function downloadProgressPercent(bytesDone?: number, bytesTotal?: number): number | null {
  if (!bytesTotal || bytesTotal <= 0) return null;
  if (!bytesDone || bytesDone < 0) return 0;
  return Math.max(0, Math.min(100, Math.round((bytesDone / bytesTotal) * 100)));
}

export function mergeRemoteEntries<T extends { remotePath: string }>(
  catalog: readonly T[],
  remote: readonly VfsRemoteListEntry[],
  makeEntry: (item: VfsRemoteListEntry) => T,
): T[] {
  const byPath = new Map<string, T>();
  for (const entry of catalog)
    byPath.set(normalizeVfsRelativePath(entry.remotePath), entry);

  const merged: T[] = catalog.map((entry) => ({
    ...entry,
    remotePath: normalizeVfsRelativePath(entry.remotePath),
  }));
  for (const item of remote) {
    const path = normalizeVfsRelativePath(item.path);
    if (!path || byPath.has(path))
      continue;
    merged.push(makeEntry(item));
  }
  return merged;
}
