import type { KeyboardEvent, MouseEvent } from "react";

import { t } from "./i18n.js";
import { pathsEqual } from "./pathUtils";

export type ContextPathGallery = "selection" | "transcript";

export type ContextPathActivateEvent = Pick<
  MouseEvent | KeyboardEvent,
  "shiftKey" | "ctrlKey" | "metaKey"
>;

export type ContextPathOpenOptions = {
  /** Path list for ctrl/cmd fullscreen cycling. */
  gallery?: ContextPathGallery | string[];
};

export type ContextPathOpenActions = {
  openPathInternal: (path: string) => void;
  openGeneratedPath: (path: string) => void;
  openPathFullscreen: (path: string, paths: string[], index: number) => void;
};

function pushUnique(out: string[], path: string) {
  const trimmed = path.trim();
  if (!trimmed) return;
  if (out.some((p) => pathsEqual(p, trimmed))) return;
  out.push(trimmed);
}

/** Build ordered gallery for ctrl/cmd fullscreen navigation. */
export function resolveContextPathGallery(
  path: string,
  gallery: ContextPathGallery | string[] | undefined,
  lists: { selection: string[]; transcriptImages: string[] },
): string[] {
  if (Array.isArray(gallery)) {
    const out: string[] = [];
    for (const p of gallery) pushUnique(out, p);
    pushUnique(out, path);
    return out;
  }
  const source = gallery === "transcript" ? lists.transcriptImages : lists.selection;
  const out: string[] = [];
  for (const p of source) pushUnique(out, p);
  pushUnique(out, path);
  return out;
}

const OPEN_REPEAT_MS = 2000;
let lastContextOpen: { path: string; at: number } | null = null;

/** Keep the first click. A double-click's second click must not open again. */
export function acceptContextPathOpen(pathRaw: string, detail?: number): boolean {
  if (detail != null && detail > 1) return false;
  const path = String(pathRaw || "").trim();
  if (!path) return false;
  const now = Date.now();
  const prev = lastContextOpen;
  if (prev && prev.path === path && now - prev.at < OPEN_REPEAT_MS) return false;
  lastContextOpen = { path, at: now };
  return true;
}

export function contextPathOpenTitle(pathRaw?: string): string {
  const base = `${t("openGenImageInternalHint")}\n${t("openGenImageShiftHint")}\n${t("openGenImageFullscreenHint")}`.trim();
  const p = String(pathRaw || "").trim();
  return p ? `${base}\n${p}` : base;
}

/**
 * Shared click delegate for film strip, message bubbles, artifacts, tool-output chips, …
 * Click → centre file viewer · Shift → default app · Ctrl/Cmd → fullscreen gallery.
 */
export function activateContextPath(
  pathRaw: string,
  event: ContextPathActivateEvent,
  options: ContextPathOpenOptions,
  actions: ContextPathOpenActions,
  lists: { selection: string[]; transcriptImages: string[] },
): void {
  const path = String(pathRaw || "").trim();
  if (!path) return;

  if (event.shiftKey) {
    actions.openGeneratedPath(path);
    return;
  }
  if (event.ctrlKey || event.metaKey) {
    const paths = resolveContextPathGallery(path, options.gallery, lists);
    const index = Math.max(
      0,
      paths.findIndex((p) => pathsEqual(p, path)),
    );
    actions.openPathFullscreen(path, paths, index);
    return;
  }
  actions.openPathInternal(path);
}
