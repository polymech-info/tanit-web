import { pathFileName } from "../selectionPathIcons";
import type { FilmstripAddTarget, VideoWellLocks, VideoWells } from "./types";

export function isStillPath(path: string): boolean {
  return /\.(jpe?g|png|gif|webp|avif|bmp|heic|heif)(\?.*)?$/i.test(pathFileName(path));
}

function samePath(a: string, b: string): boolean {
  return a.replace(/\\/g, "/").toLowerCase() === b.replace(/\\/g, "/").toLowerCase();
}

export function hitVideoWellAt(clientX: number, clientY: number): FilmstripAddTarget | null {
  const nodes = document.querySelectorAll<HTMLElement>("[data-video-well]");
  for (const el of nodes) {
    const r = el.getBoundingClientRect();
    if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
      const t = el.dataset.videoWell;
      if (t === "start" || t === "end") return t;
    }
  }
  return null;
}

/** Fill empty start/end from stills. Leftovers stay in the bag as references. */
export function autofillEmptyWells(
  wells: VideoWells,
  incoming: string[],
  skip: readonly string[] = [],
): VideoWells {
  const stills = incoming
    .map((p) => p.trim())
    .filter((p) => p && isStillPath(p) && !skip.some((s) => samePath(s, p)));
  if (!stills.length) return wells;

  let start = wells.start_frame.trim();
  let end = wells.last_frame.trim();

  const take = (path: string) => {
    if (!path) return false;
    if (skip.some((s) => samePath(s, path))) return true;
    if (samePath(start, path) || samePath(end, path)) return true;
    if (!start) {
      start = path;
      return true;
    }
    if (!end) {
      end = path;
      return true;
    }
    return false;
  };

  for (const p of stills) take(p);
  return { start_frame: start, last_frame: end, references: wells.references };
}

/** Unlocked start/end follow the file-panel stills. Locked slots keep their file. */
export function syncWellsFromSelection(
  wells: VideoWells,
  locks: VideoWellLocks,
  incoming: string[],
  skip: readonly string[] = [],
): VideoWells {
  return autofillEmptyWells(
    {
      start_frame: locks.start ? wells.start_frame : "",
      last_frame: locks.end ? wells.last_frame : "",
      references: wells.references,
    },
    incoming,
    skip,
  );
}

/** Explicit drop on a well: first still goes to that well; the rest follow autofill. */
export function assignDropToWell(
  wells: VideoWells,
  target: FilmstripAddTarget,
  incoming: string[],
): VideoWells {
  const stills = incoming.map((p) => p.trim()).filter((p) => p && isStillPath(p));
  if (!stills.length) return wells;

  let next = { ...wells };
  const first = stills[0]!;
  if (target === "start") next = { ...next, start_frame: first };
  else if (target === "end") next = { ...next, last_frame: first };

  const rest = stills.slice(target === "bag" ? 0 : 1);
  return autofillEmptyWells(next, rest);
}
