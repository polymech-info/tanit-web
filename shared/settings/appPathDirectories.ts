export type AppPathDirectory = {
  path: string;
  label?: string;
};

function trimSlashes(path: string): string {
  return path.replace(/[/\\]+$/, "");
}

export function normalizeAppPath(path: string): string {
  return trimSlashes(path.trim());
}

export function sameAppPath(a: string, b: string): boolean {
  const left = normalizeAppPath(a).replace(/\//g, "\\").toLowerCase();
  const right = normalizeAppPath(b).replace(/\//g, "\\").toLowerCase();
  return left.length > 0 && left === right;
}

export function normalizeAppPathDirectory(
  row: Partial<AppPathDirectory> | string | null | undefined,
): AppPathDirectory | null {
  if (typeof row === "string") {
    const path = normalizeAppPath(row);
    return path ? { path } : null;
  }
  if (!row || typeof row !== "object") return null;
  const path = normalizeAppPath(String(row.path || ""));
  if (!path) return null;
  const label = String(row.label || "").trim();
  return label ? { path, label } : { path };
}

export function normalizeAppPathDirectories(rows?: unknown): AppPathDirectory[] {
  if (!Array.isArray(rows)) return [];
  const out: AppPathDirectory[] = [];
  for (const row of rows) {
    const next = normalizeAppPathDirectory(row as Partial<AppPathDirectory> | string);
    if (!next || out.some((item) => sameAppPath(item.path, next.path))) continue;
    out.push(next);
  }
  return out;
}

export function upsertAppPathDirectory(
  rows: AppPathDirectory[],
  next: AppPathDirectory,
): AppPathDirectory[] {
  const incoming = normalizeAppPathDirectory(next);
  if (!incoming) return rows;
  const index = rows.findIndex((item) => sameAppPath(item.path, incoming.path));
  if (index < 0) return [...rows, incoming];
  const copy = rows.slice();
  copy[index] = {
    ...copy[index],
    ...incoming,
    label: incoming.label || copy[index].label,
  };
  return copy;
}

export function moveAppPathDirectory(
  rows: AppPathDirectory[],
  index: number,
  delta: number,
): AppPathDirectory[] {
  const next = index + delta;
  if (index < 0 || next < 0 || index >= rows.length || next >= rows.length) return rows;
  const copy = rows.slice();
  const [row] = copy.splice(index, 1);
  copy.splice(next, 0, row);
  return copy;
}

function isProtectedSearchFolder(path: string): boolean {
  const parts = path
    .replace(/\//g, "\\")
    .toLowerCase()
    .split("\\")
    .filter(Boolean);
  if (parts.includes("windowsapps")) return true;
  const windows = parts.indexOf("windows");
  return windows >= 0 && parts[windows + 1] === "installer";
}

export function appDirectoryFromResolved(app: {
  installRoot?: string;
  applicationDir?: string;
  executable?: string;
  displayName?: string;
  packaged?: boolean;
  appExecutionAlias?: boolean;
}): AppPathDirectory | null {
  const fromRoot = normalizeAppPath(app.installRoot || "");
  const fromDir = normalizeAppPath(app.applicationDir || "");
  const useExeParent = !app.packaged && !app.appExecutionAlias;
  const fromExe = useExeParent
    ? normalizeAppPath((app.executable || "").replace(/[/\\][^/\\]+$/, ""))
    : "";
  const path = fromRoot || fromDir || fromExe;
  if (!path || isProtectedSearchFolder(path)) return null;
  const label = String(app.displayName || "").trim();
  return label ? { path, label } : { path };
}
