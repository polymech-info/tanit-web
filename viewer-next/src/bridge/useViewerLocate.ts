import { useEffect, useMemo, useRef } from "react";
import type {
  ViewerLocate,
  ViewerLocateRequest,
  ViewerTextPosition,
  ViewerTextRange,
} from "@pm/shared/viewer/locate";
import type { ViewerWebStatus } from "@/bridge/hostBridge";

const MAX_HIGHLIGHTS = 256;

export type LocateApply = (request: ViewerLocateRequest) => boolean | Promise<boolean>;

export type UseViewerLocateOptions = {
  status: ViewerWebStatus;
  ready: boolean;
  apply: LocateApply;
  /** Bumps when viewer DOM/content becomes ready to retry a previously failed apply. */
  retryKey?: number;
  /** Called once when locate apply succeeds (after `requestId` dedupe). */
  onApplied?: (request: NonNullable<ReturnType<typeof sanitizeViewerLocateRequest>>) => void;
};

function finitePositiveInteger(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const integer = Math.trunc(value);
  return integer >= 1 ? integer : null;
}

function validatePosition(value: unknown): ViewerTextPosition | null {
  if (value == null || typeof value !== "object" || Array.isArray(value)) return null;
  const position = value as Partial<ViewerTextPosition>;
  const line = finitePositiveInteger(position.line);
  const column = finitePositiveInteger(position.column);
  return line !== null && column !== null ? { line, column } : null;
}

function positionPrecedesOrEquals(start: ViewerTextPosition, end: ViewerTextPosition): boolean {
  return start.line < end.line || (start.line === end.line && start.column <= end.column);
}

function validateLocate(value: unknown): ViewerLocate | null {
  if (value == null || typeof value !== "object" || Array.isArray(value)) return null;
  const locate = value as Partial<ViewerLocate>;
  if (locate.kind === "pdf") {
    const page = finitePositiveInteger(locate.page);
    if (page === null) return null;
    return {
      kind: "pdf",
      page,
      ...(typeof locate.search === "string" && locate.search.length > 0 ? { search: locate.search } : {}),
    };
  }
  if (locate.kind === "media") {
    const start = typeof locate.startSeconds === "number" && Number.isFinite(locate.startSeconds)
      ? locate.startSeconds
      : null;
    if (start === null || start < 0) return null;
    const end = locate.endSeconds;
    if (end === undefined) return { kind: "media", startSeconds: start };
    if (typeof end !== "number" || !Number.isFinite(end) || end <= start) return null;
    return { kind: "media", startSeconds: start, endSeconds: end };
  }
  if (locate.kind !== "text" || locate.range == null || typeof locate.range !== "object") return null;
  const start = validatePosition(locate.range.start);
  const end = validatePosition(locate.range.end);
  return start && end && positionPrecedesOrEquals(start, end)
    ? { kind: "text", range: { start, end } }
    : null;
}

/** Browser-safe lexical normalization matching Windows path comparison semantics. */
export function normalizeViewerWindowsPath(value: string | undefined): string {
  let path = (value ?? "").trim().replace(/\//g, "\\");
  if (!path) return "";
  if (/^\\\\\?\\unc\\/i.test(path)) path = `\\\\${path.slice(8)}`;
  else if (/^\\\\\?\\/i.test(path)) path = path.slice(4);

  const unc = path.startsWith("\\\\");
  const prefixMatch = /^[a-zA-Z]:/.exec(path);
  const prefix = prefixMatch?.[0] ?? (unc ? "\\\\" : "");
  const remainder = prefixMatch ? path.slice(prefix.length) : unc ? path.slice(2) : path;
  const parts: string[] = [];
  for (const part of remainder.split(/\\+/)) {
    if (!part || part === ".") continue;
    if (part === ".." && parts.length > 0 && parts[parts.length - 1] !== "..") parts.pop();
    else if (part !== ".." || !prefix) parts.push(part);
  }
  const separator = prefix && parts.length > 0 && prefix !== "\\\\" ? "\\" : "";
  return `${prefix}${separator}${parts.join("\\")}`.replace(/\\+$/, "").toLocaleLowerCase("en-US");
}

function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "undefined";
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`)
    .join(",")}}`;
}

export function viewerLocateRequestKey(path: string, request: ViewerLocateRequest): string {
  const requestKey = request.requestId?.trim() || stableSerialize(request);
  return `${normalizeViewerWindowsPath(path)}\n${requestKey}`;
}

export function sanitizeViewerLocateRequest(value: ViewerLocateRequest | undefined): ViewerLocateRequest | null {
  if (value == null || typeof value !== "object" || Array.isArray(value)) return null;
  if (value.side !== undefined && value.side !== "current") return null;
  const primary = validateLocate(value.primary);
  if (!primary) return null;
  const highlights = (Array.isArray(value.highlights) ? value.highlights : [])
    .slice(0, MAX_HIGHLIGHTS)
    .map(validateLocate)
    .filter((item): item is ViewerLocate => item !== null);
  return {
    primary,
    ...(highlights.length > 0 ? { highlights } : {}),
    ...(typeof value.requestId === "string" ? { requestId: value.requestId } : {}),
    ...(typeof value.targetPath === "string" ? { targetPath: value.targetPath } : {}),
    ...(value.mode === "selection" || value.mode === "decorate" || value.mode === "search-all"
      ? { mode: value.mode }
      : {}),
    ...(typeof value.anchor === "string" ? { anchor: value.anchor } : {}),
    ...(value.side === "current" ? { side: value.side } : {}),
    ...(typeof value.revision === "string" ? { revision: value.revision } : {}),
  };
}

/**
 * Applies a locate exactly once per selected path/request identity. Failed applies
 * stay pending and retry when `ready` or `retryKey` changes (e.g. Prism/Monaco/PDF render).
 */
export function useViewerLocate({
  status,
  ready,
  apply,
  retryKey = 0,
  onApplied,
}: UseViewerLocateOptions): void {
  const selectionPath = status.selection?.[0] ?? "";
  const rawRequest = status.features?.locate;
  const request = useMemo(() => sanitizeViewerLocateRequest(rawRequest), [rawRequest]);
  const consumedRef = useRef(new Set<string>());

  useEffect(() => {
    if (!ready || !selectionPath || !request) return;
    const normalizedSelection = normalizeViewerWindowsPath(selectionPath);
    const normalizedTarget = normalizeViewerWindowsPath(request.targetPath);
    if (normalizedTarget && normalizedTarget !== normalizedSelection) return;
    const key = viewerLocateRequestKey(selectionPath, request);
    if (consumedRef.current.has(key)) return;

    let cancelled = false;
    Promise.resolve()
      .then(() => apply(request))
      .then((applied) => {
        if (cancelled || applied !== true) return;
        consumedRef.current.add(key);
        onApplied?.(request);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [apply, onApplied, ready, request, retryKey, selectionPath]);
}

function lineBounds(content: string): Array<{ start: number; end: number }> {
  const lines: Array<{ start: number; end: number }> = [];
  let start = 0;
  for (let i = 0; i < content.length; i += 1) {
    if (content.charCodeAt(i) !== 10) continue;
    const end = i > start && content.charCodeAt(i - 1) === 13 ? i - 1 : i;
    lines.push({ start, end });
    start = i + 1;
  }
  lines.push({ start, end: content.length });
  return lines;
}

export function viewerTextPositionToOffset(content: string, position: ViewerTextPosition): number {
  const lines = lineBounds(content);
  const line = Math.min(lines.length, Math.max(1, Math.trunc(position.line)));
  const bounds = lines[line - 1];
  const column = Math.min(bounds.end - bounds.start + 1, Math.max(1, Math.trunc(position.column)));
  return bounds.start + column - 1;
}

export function clampViewerTextRangeToContent(content: string, range: ViewerTextRange): ViewerTextRange {
  const lines = lineBounds(content);
  const clamp = (position: ViewerTextPosition): ViewerTextPosition => {
    const line = Math.min(lines.length, Math.max(1, Math.trunc(position.line)));
    const bounds = lines[line - 1];
    return {
      line,
      column: Math.min(bounds.end - bounds.start + 1, Math.max(1, Math.trunc(position.column))),
    };
  };
  const start = clamp(range.start);
  const end = clamp(range.end);
  const startOffset = viewerTextPositionToOffset(content, start);
  const endOffset = viewerTextPositionToOffset(content, end);
  return endOffset >= startOffset ? { start, end } : { start, end: start };
}
