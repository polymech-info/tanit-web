import { useEffect, useState } from "react";
import { ExternalLink, FolderOpen, MessageCirclePlus } from "lucide-react";

import { CATEGORY_STYLE, getExt, getMimeCategory } from "./helpers";
import type { SearchHit, SearchResultPreset } from "./SearchResults";
import {
  collectDisplayRoots,
  minimalDirectoryLabel,
  relativeToBestRoot,
} from "./searchPathDisplay";

type SearchResultItemProps = {
  hit: SearchHit;
  index: number;
  selected: boolean;
  basePath?: string;
  /** cwd + bookmark roots for relative directory labels (longest match wins). */
  pathRoots?: string[];
  preset?: SearchResultPreset;
  onSelect: (index: number) => void;
  onActivate?: (hit: SearchHit, index: number) => void;
  onOpenInExplorer?: (path: string) => void;
  onOpenFolder?: (path: string) => void;
  onReferenceInChat?: (path: string) => void;
  onLoadThumbnail?: (path: string) => Promise<string | null>;
  rowId?: string;
};

const RAW_IMAGE_EXTS = new Set(["arw", "cr2", "cr3", "nef", "raf", "rw2", "dng", "orf", "srw"]);

function fileName(path?: string): string {
  if (!path) return "";
  const normalized = path.replace(/[\\/]+$/, "");
  const parts = normalized.split(/[\\/]+/);
  return parts[parts.length - 1] || path;
}

function normalizePath(path: string): string {
  return path.replace(/\//g, "\\").replace(/\\+$/, "");
}

function relativePath(path: string, basePath?: string, pathRoots?: string[]): string {
  const roots = collectDisplayRoots([...(pathRoots ?? []), basePath]);
  if (roots.length) return relativeToBestRoot(path, roots);
  return normalizePath(path);
}

function parentPath(path?: string): string {
  if (!path) return "";
  const normalized = normalizePath(path);
  const idx = normalized.lastIndexOf("\\");
  return idx > 0 ? normalized.slice(0, idx) : "";
}

function cumulativeFolder(path: string, segmentIndex: number): string {
  const normalized = normalizePath(path);
  const parts = normalized.split("\\");
  const end = Math.min(segmentIndex + 1, Math.max(1, parts.length - 1));
  return parts.slice(0, end).join("\\");
}

/** Map a displayed relative segment click back to an absolute folder path. */
function segmentTargetPath(absoluteParent: string, shownPath: string, segmentIndex: number): string {
  const abs = normalizePath(absoluteParent);
  const shown = normalizePath(shownPath);
  if (!abs) return "";
  if (!shown || shown.toLowerCase() === abs.toLowerCase()) {
    return cumulativeFolder(abs, segmentIndex);
  }
  const shownParts = shown.split("\\").filter(Boolean);
  const absParts = abs.split("\\").filter(Boolean);
  if (
    shownParts.length
    && absParts.length >= shownParts.length
    && absParts.slice(-shownParts.length).join("\\").toLowerCase() === shown.toLowerCase()
  ) {
    const rootParts = absParts.slice(0, absParts.length - shownParts.length);
    return [...rootParts, ...shownParts.slice(0, segmentIndex + 1)].join("\\");
  }
  return cumulativeFolder(abs, segmentIndex);
}

function pathSegments(displayPath: string): string[] {
  return displayPath.split(/[\\/]+/).filter(Boolean);
}

function formatMtime(ms: unknown): string | null {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return null;
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function extractContextLines(metadata: Record<string, unknown> | undefined): { before: string[]; after: string[] } {
  const before = Array.isArray(metadata?.context_before)
    ? (metadata.context_before as unknown[]).filter((l): l is string => typeof l === "string").slice(-2)
    : [];
  const after = Array.isArray(metadata?.context_after)
    ? (metadata.context_after as unknown[]).filter((l): l is string => typeof l === "string").slice(0, 2)
    : [];
  return { before, after };
}

function minimalPathLabel(path: string | undefined, basePath?: string, pathRoots?: string[]): string {
  const roots = collectDisplayRoots([...(pathRoots ?? []), basePath]);
  return minimalDirectoryLabel(path, roots);
}

function ResultGlyph({
  hit,
  onLoadThumbnail,
  compact = false,
}: {
  hit: SearchHit;
  onLoadThumbnail?: (path: string) => Promise<string | null>;
  compact?: boolean;
}) {
  const name = fileName(hit.path) || hit.title || "result";
  const ext = getExt(name);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const node = {
    name,
    path: hit.path || name,
    mime: hit.contentType,
    mtime: hit.mtimeMs,
    type: "file",
  };
  const category = getMimeCategory(node as Parameters<typeof getMimeCategory>[0]);
  const style = CATEGORY_STYLE[category];
  const Icon = style.icon;
  const iconSize = compact ? 15 : 22;
  const canThumb = !compact && category === "image" && hit.path && !RAW_IMAGE_EXTS.has(ext) && ext !== "svg" && ext !== "dxf";

  useEffect(() => {
    if (!canThumb || !hit.path || !onLoadThumbnail) return;
    let cancelled = false;
    onLoadThumbnail(hit.path)
      .then((url) => {
        if (!cancelled) setThumbUrl(url);
      })
      .catch(() => {
        if (!cancelled) setThumbUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [canThumb, hit.path, onLoadThumbnail]);

  if (canThumb) {
    return (
      <span className="pm-search-hit-thumb" aria-hidden="true">
        {thumbUrl ? <img src={thumbUrl} alt="" loading="lazy" /> : null}
        <Icon size={22} style={{ color: style.color }} />
      </span>
    );
  }

  return (
    <span className={compact ? "pm-search-hit-icon pm-search-hit-icon--compact" : "pm-search-hit-icon"} aria-hidden="true">
      <Icon size={iconSize} style={{ color: style.color }} />
    </span>
  );
}

export function SearchResultItem(props: SearchResultItemProps) {
  const {
    hit,
    index,
    selected,
    basePath,
    pathRoots,
    preset = "standard",
    onSelect,
    onActivate,
    onOpenInExplorer,
    onOpenFolder,
    onReferenceInChat,
    onLoadThumbnail,
    rowId,
  } = props;
  const mtime = formatMtime(hit.mtimeMs);
  const name = fileName(hit.path) || hit.title || "(untitled)";
  const rawShownPath = hit.path
    ? relativePath(parentPath(hit.path) || hit.path, basePath, pathRoots)
    : "";
  const shownPath = rawShownPath === "." ? "" : rawShownPath;
  const segments = shownPath ? pathSegments(shownPath) : [];

  const ctx = extractContextLines(hit.metadata);
  const hasContext = ctx.before.length > 0 || ctx.after.length > 0;

  // "name" source / score = 1.0 exact match: not useful to display
  const showSource = Boolean(hit.source) && hit.source !== "name" && hit.source !== "adapter-grep";
  const pathLabel = minimalPathLabel(hit.path, basePath, pathRoots);

  if (preset === "minimal") {
    return (
      <li
        id={rowId ?? `search-hit-${index}`}
        role="option"
        aria-selected={selected}
        className={`pm-search-hit pm-search-hit--minimal ${selected ? "pm-search-hit--selected" : ""}`}
        title={hit.path || name}
        onMouseEnter={() => onSelect(index)}
        onClick={() => {
          onSelect(index);
          if (onActivate) onActivate(hit, index);
        }}
      >
        <ResultGlyph hit={hit} compact />
        <div className="pm-search-hit-row">
          <span className="pm-search-hit-title">{name}</span>
          {pathLabel ? (
            <span className="pm-search-hit-path-minimal">{pathLabel}</span>
          ) : null}
        </div>
      </li>
    );
  }

  return (
    <li
      id={rowId ?? `search-hit-${index}`}
      role="option"
      aria-selected={selected}
      className={`pm-search-hit ${selected ? "pm-search-hit--selected" : ""} ${hasContext ? "pm-search-hit--context" : ""}`}
      onMouseEnter={() => onSelect(index)}
      onClick={() => {
        onSelect(index);
        if (onActivate) onActivate(hit, index);
      }}
    >
      <ResultGlyph hit={hit} onLoadThumbnail={onLoadThumbnail} />
      <div className="pm-search-hit-content">
        <div className="pm-search-hit-heading">
          <div className="pm-search-hit-title" title={name}>{name}</div>
          {hit.path && segments.length ? (
            <div className="pm-search-hit-path" aria-label={hit.path}>
              {segments.map((segment, segmentIndex) => {
                const isLast = segmentIndex === segments.length - 1;
                return (
                  <span className="pm-search-hit-path-part" key={`${segment}-${segmentIndex}`}>
                    <button
                      type="button"
                      className={`pm-search-hit-path-segment ${isLast ? "pm-search-hit-path-segment--file" : ""}`}
                      title={segmentTargetPath(parentPath(hit.path) || hit.path, shownPath, segmentIndex)}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (!hit.path) return;
                        onOpenFolder?.(segmentTargetPath(parentPath(hit.path) || hit.path, shownPath, segmentIndex));
                      }}
                    >
                      {segment}
                    </button>
                    {!isLast ? <span className="pm-search-hit-path-sep">/</span> : null}
                  </span>
                );
              })}
            </div>
          ) : null}
        </div>

        {hasContext ? (
          <div className="pm-search-hit-context">
            {ctx.before.map((text, i) => (
              <div key={`b${i}`} className="pm-search-hit-context-line">
                {typeof hit.line === "number" && (
                  <span className="pm-search-hit-context-lnum">{hit.line - (ctx.before.length - i)}</span>
                )}
                <span className="pm-search-hit-context-text">{text}</span>
              </div>
            ))}
            {hit.snippet != null && (
              <div className="pm-search-hit-context-line pm-search-hit-context-line--match">
                {typeof hit.line === "number" && (
                  <span className="pm-search-hit-context-lnum">{hit.line}</span>
                )}
                <span className="pm-search-hit-context-text">{hit.snippet}</span>
              </div>
            )}
            {ctx.after.map((text, i) => (
              <div key={`a${i}`} className="pm-search-hit-context-line">
                {typeof hit.line === "number" && (
                  <span className="pm-search-hit-context-lnum">{hit.line + i + 1}</span>
                )}
                <span className="pm-search-hit-context-text">{text}</span>
              </div>
            ))}
          </div>
        ) : hit.snippet ? (
          <div className="pm-search-hit-snippet">{hit.snippet}</div>
        ) : null}

        <div className="pm-search-hit-meta">
          <span className="pm-search-hit-actions">
            {hit.path && onReferenceInChat ? (
              <button
                type="button"
                className="pm-search-hit-action"
                title="Reference in Chat"
                aria-label="Reference in Chat"
                onClick={(event) => {
                  event.stopPropagation();
                  onReferenceInChat(hit.path || "");
                }}
              >
                <MessageCirclePlus size={15} />
              </button>
            ) : null}
            {hit.path && onOpenInExplorer ? (
              <button
                type="button"
                className="pm-search-hit-action"
                title="Reveal in Explorer"
                aria-label="Reveal in Explorer"
                onClick={(event) => {
                  event.stopPropagation();
                  onOpenInExplorer(hit.path || "");
                }}
              >
                <FolderOpen size={15} />
              </button>
            ) : null}
            {hit.path && onActivate ? (
              <button
                type="button"
                className="pm-search-hit-action"
                title="Open in center view"
                aria-label="Open in center view"
                onClick={(event) => {
                  event.stopPropagation();
                  onActivate(hit, index);
                }}
              >
                <ExternalLink size={15} />
              </button>
            ) : null}
          </span>
          {showSource ? <span>{hit.source}</span> : null}
          {typeof hit.line === "number" ? (
            <span>
              {"line: "}{hit.line}
              {typeof hit.column === "number" ? `  col: ${hit.column}` : ""}
            </span>
          ) : null}
          {mtime ? <span>{mtime}</span> : null}
        </div>
      </div>
    </li>
  );
}
