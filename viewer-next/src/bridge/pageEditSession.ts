const PAGE_EDIT_PATH_KEY = "pm-page-edit-path";

/** Compare viewer selection paths without treating slash style as a new file. */
export function normalizeViewerPath(path: string): string {
  return path.trim().replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

export function readStoredPageEditPath(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(PAGE_EDIT_PATH_KEY) || "";
  } catch {
    return "";
  }
}

export function storePageEditPath(path: string): void {
  if (typeof window === "undefined") return;
  try {
    const normalized = normalizeViewerPath(path);
    if (normalized) window.sessionStorage.setItem(PAGE_EDIT_PATH_KEY, normalized);
    else window.sessionStorage.removeItem(PAGE_EDIT_PATH_KEY);
  } catch {
    // sessionStorage can throw in locked-down webviews; edit mode still works until reload.
  }
}

/**
 * A blank selection or the same file (including a document remount) is not a navigation.
 * Only a different non-empty path should leave page edit mode.
 */
export function viewerFileChanged(previousPath: string, nextPath: string): boolean {
  if (!previousPath || !nextPath) return false;
  return normalizeViewerPath(previousPath) !== normalizeViewerPath(nextPath);
}

export function storedPageEditMatches(path: string): boolean {
  const stored = readStoredPageEditPath();
  return !!stored && stored === normalizeViewerPath(path);
}
