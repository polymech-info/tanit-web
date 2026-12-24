/** 1-based UTF-16 position, matching Monaco/LSP coordinates. */
export type ViewerTextPosition = {
  line: number;
  column: number;
};

/** Half-open range: start inclusive, end exclusive. */
export type ViewerTextRange = {
  start: ViewerTextPosition;
  end: ViewerTextPosition;
};

export type ViewerTextLocate = {
  kind: "text";
  range: ViewerTextRange;
};

export type ViewerPdfLocate = {
  kind: "pdf";
  page: number;
  search?: string;
};

export type ViewerMediaLocate = {
  kind: "media";
  startSeconds: number;
  endSeconds?: number;
};

export type ViewerLocate = ViewerTextLocate | ViewerPdfLocate | ViewerMediaLocate;
export type ViewerLocateMode = "selection" | "decorate" | "search-all";
export type ViewerLocateSide = "current" | "original" | "modified";

/** JSON mirror of pm::viewer::ViewerLocateRequest. */
export type ViewerLocateRequest = {
  requestId?: string;
  targetPath?: string;
  primary: ViewerLocate;
  highlights?: ViewerLocate[];
  mode?: ViewerLocateMode;
  anchor?: string;
  side?: ViewerLocateSide;
  revision?: string;
};

export type OpenPathInternalRequest = {
  path: string;
  locate?: ViewerLocateRequest;
};

function parseNptClock(text: string): number | null {
  if (!text || text.length > 64) return null;
  if (text.startsWith("-") || text.startsWith("+") || text.startsWith("%")) return null;
  if (/[%#]/.test(text)) return null;
  const parseNonneg = (part: string, integerOnly: boolean): number | null => {
    if (!part || part.startsWith("-") || part.startsWith("+")) return null;
    if (integerOnly && part.includes(".")) return null;
    if (!/^\d+(?:\.\d+)?$/.test(part)) return null;
    const value = Number(part);
    return Number.isFinite(value) && value >= 0 ? value : null;
  };
  const colons = text.split(":");
  if (colons.length === 1) return parseNonneg(text, false);
  if (colons.length === 2) {
    const minutes = parseNonneg(colons[0] ?? "", true);
    const seconds = parseNonneg(colons[1] ?? "", false);
    if (minutes == null || seconds == null || seconds >= 60) return null;
    return minutes * 60 + seconds;
  }
  if (colons.length === 3) {
    const hours = parseNonneg(colons[0] ?? "", true);
    const minutes = parseNonneg(colons[1] ?? "", true);
    const seconds = parseNonneg(colons[2] ?? "", false);
    if (hours == null || minutes == null || seconds == null || minutes >= 60 || seconds >= 60) return null;
    return hours * 3600 + minutes * 60 + seconds;
  }
  return null;
}

function parseNptRange(text: string): ViewerMediaLocate | null {
  let body = text;
  if (/^npt:/i.test(body)) body = body.slice(4);
  if (!body) return null;
  const comma = body.indexOf(",");
  if (comma >= 0 && body.indexOf(",", comma + 1) >= 0) return null;
  const startText = comma < 0 ? body : body.slice(0, comma);
  const endText = comma < 0 ? "" : body.slice(comma + 1);
  const startSeconds = startText ? parseNptClock(startText) : 0;
  if (startSeconds == null) return null;
  if (!endText) {
    return { kind: "media", startSeconds };
  }
  const endSeconds = parseNptClock(endText);
  if (endSeconds == null || endSeconds <= startSeconds) return null;
  return { kind: "media", startSeconds, endSeconds };
}

export function formatMediaSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0";
  if (Number.isInteger(seconds)) return String(seconds);
  return String(Number(seconds.toFixed(6)));
}

export function serializeMediaFragment(locate: ViewerMediaLocate): string {
  let out = `#t=${formatMediaSeconds(locate.startSeconds)}`;
  if (locate.endSeconds != null) out += `,${formatMediaSeconds(locate.endSeconds)}`;
  return out;
}

/** Parse `#t=` / `t=` W3C NPT. Rejects `%`, chapter, and from-end forms. */
export function parseMediaFragment(fragment: string): ViewerMediaLocate | null {
  const body = fragment.startsWith("#") ? fragment.slice(1) : fragment;
  if (!body.startsWith("t=")) return null;
  let value = body.slice(2);
  try {
    value = decodeURIComponent(value);
  } catch {
    return null;
  }
  return parseNptRange(value);
}

export function splitMediaTemporalPath(path: string): { path: string; media?: ViewerMediaLocate } {
  const hash = path.lastIndexOf("#");
  if (hash <= 0) return { path };
  const media = parseMediaFragment(path.slice(hash));
  if (!media) return { path };
  return { path: path.slice(0, hash), media };
}
