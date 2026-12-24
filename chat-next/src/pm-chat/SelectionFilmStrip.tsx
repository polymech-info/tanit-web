import { useCallback, useEffect, useMemo, useState } from "react";
import { Lock, LockOpen, Plus } from "lucide-react";

import { acceptContextPathOpen, contextPathOpenTitle } from "./contextPathOpen";
import { useContextFileDropZone } from "./fileDrop";
import { isChromeChatHost, postToChromeHost } from "./chatHost";
import { hasWebProviderHost } from "./hostBridge";
import { t } from "./i18n.js";
import { useMediaSrc } from "./mediaSrc";
import { collectArtifactPaths, countFilmstripContextItems, usePmChatStore } from "./pmChatStore";
import { getLaunchCwd } from "./launchContext";
import { dedupePaths, pathKey, pathsEqual } from "./pathUtils";
import { CATEGORY_STYLE, getPathMimeCategory, pathFileName } from "./selectionPathIcons";
import { VideoSideRail, VideoWellsRow } from "./workflows/VideoFilmstripExtras";
import { getChatWorkflow } from "./workflows/registry";

const FILM_STRIP_THUMB_LS = "pmImageChat.filmStripThumbPx";
/** Matches previous `h-24` / `w-24` (96px) strip. */
const DEFAULT_THUMB_PX = 96;
const MIN_THUMB_PX = 56;
const MAX_THUMB_PX = 200;

function readStoredThumbPx(): number {
  try {
    const raw = localStorage.getItem(FILM_STRIP_THUMB_LS);
    if (raw == null) return DEFAULT_THUMB_PX;
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n)) return DEFAULT_THUMB_PX;
    return Math.min(MAX_THUMB_PX, Math.max(MIN_THUMB_PX, n));
  } catch {
    return DEFAULT_THUMB_PX;
  }
}

function isLikelyImagePath(path: string): boolean {
  return /\.(jpe?g|png|gif|webp|avif|svg|bmp|heic|heif)(\?.*)?$/i.test(pathFileName(path));
}

function SelectionThumb({
  path,
  thumbPx,
  variant,
  activateTitle,
  locked,
  onActivate,
  onRemove,
  onToggleLock,
  fileOrigin,
}: {
  path: string;
  thumbPx: number;
  variant: "explorer" | "added" | "artifact";
  activateTitle: string;
  locked: boolean;
  onActivate: (e: React.MouseEvent | React.KeyboardEvent) => void;
  onRemove?: (p: string) => void;
  onToggleLock: (p: string) => void;
  fileOrigin?: string;
}) {
  const [failed, setFailed] = useState(false);
  const name = pathFileName(path);
  const url = useMediaSrc(path, fileOrigin || "");
  const showImg = isLikelyImagePath(path) && !failed && Boolean(url);
  const btn = Math.max(24, Math.min(36, Math.round(thumbPx * 0.3)));
  const icon = Math.max(14, Math.min(18, Math.round(thumbPx * 0.18)));
  const stripCat = getPathMimeCategory(path);
  const { icon: TypeIcon, color: typeColor } = CATEGORY_STYLE[stripCat];
  const typeIconPx = Math.max(22, Math.min(44, Math.round(thumbPx * 0.38)));

  const ring =
    variant === "added"
      ? "ring-2 ring-inset ring-violet-500/40 dark:ring-violet-400/35"
      : variant === "artifact"
        ? "ring-2 ring-inset ring-emerald-500/35 dark:ring-emerald-400/30"
        : "";

  return (
    <div
      className={`group relative flex-shrink-0 overflow-hidden rounded-lg border border-slate-200/90 bg-slate-100 dark:border-slate-600 dark:bg-slate-800 ${ring}`}
      style={{ width: thumbPx, height: thumbPx, minWidth: thumbPx, minHeight: thumbPx }}
      title={
        variant === "added"
          ? `${t("selectionStripAddedTitle")}\n${path}`.trim()
          : variant === "artifact"
            ? `${t("selectionStripArtifactTitle")}\n${path}`.trim()
            : undefined
      }
    >
      <div
        role="button"
        tabIndex={0}
        className="absolute inset-0 flex cursor-pointer flex-col outline-none select-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-violet-400/70"
        title={activateTitle}
        onClick={(e) => {
          e.preventDefault();
          onActivate(e);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onActivate(e);
          }
        }}
      >
        {showImg ? (
          <img
            src={url}
            alt={name}
            className="h-full w-full object-cover"
            draggable={false}
            onError={() => setFailed(true)}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 bg-slate-200/80 px-0.5 pt-0.5 dark:bg-slate-700/80">
            <TypeIcon size={typeIconPx} strokeWidth={1.75} className="shrink-0" style={{ color: typeColor }} aria-hidden />
            <span
              className={`max-w-full truncate px-1 text-center font-medium leading-tight text-slate-600 dark:text-slate-300 ${thumbPx < 72 ? "text-[9px]" : "text-[10px] sm:text-xs"}`}
            >
              {name.length > 18 ? `${name.slice(0, 16)}…` : name}
            </span>
          </div>
        )}
      </div>
      {variant === "explorer" || locked ? (
        <button
          type="button"
          className={`pm-filmstrip-lock${locked ? " is-on" : ""}`}
          style={{ width: btn, height: btn }}
          title={locked ? t("filmstripUnlock") : t("filmstripLock")}
          aria-label={locked ? t("filmstripUnlock") : t("filmstripLock")}
          aria-pressed={locked}
          onClick={(e) => {
            e.stopPropagation();
            onToggleLock(path);
          }}
        >
          {locked ? (
            <Lock className="shrink-0" strokeWidth={2.4} aria-hidden style={{ width: icon, height: icon }} />
          ) : (
            <LockOpen className="shrink-0" strokeWidth={2.4} aria-hidden style={{ width: icon, height: icon }} />
          )}
        </button>
      ) : null}
      {onRemove ? (
        <button
          type="button"
          className="absolute top-1 right-1 z-10 flex items-center justify-center rounded-full bg-black/55 text-white opacity-0 shadow-sm transition-opacity hover:bg-red-600/90 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
          style={{ width: btn, height: btn }}
          title={t("selectionStripRemoveTip")}
          aria-label={t("selectionStripRemoveTip")}
          onClick={(e) => {
            e.stopPropagation();
            onRemove(path);
          }}
        >
          <svg className="shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden style={{ width: icon, height: icon }}>
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}

/** Horizontal thumbnails for current chat context paths (above Quick tools). */
export function SelectionFilmStrip() {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const entries = usePmChatStore((s) => s.entries);
  const explorerSelection = usePmChatStore((s) => s.explorerSelection);
  const contextExtraPaths = usePmChatStore((s) => s.contextExtraPaths);
  const dismissedContextPaths = usePmChatStore((s) => s.dismissedContextPaths);
  const removeSelectionPath = usePmChatStore((s) => s.removeSelectionPath);
  const openContextPath = usePmChatStore((s) => s.openContextPath);
  const openFilmstripAdd = usePmChatStore((s) => s.setFilmstripAddOpen);
  const workflowId = usePmChatStore((s) => s.workflowId);
  const videoWells = usePmChatStore((s) => s.videoWells);
  const lockedFilmstripPaths = usePmChatStore((s) => s.lockedFilmstripPaths);
  const filmstripBagTail = usePmChatStore((s) => s.filmstripBagTail);
  const toggleFilmstripLock = usePmChatStore((s) => s.toggleFilmstripLock);
  const toggleFilmstrip = usePmChatStore((s) => s.toggleFilmstrip);
  const filmstripLayout = getChatWorkflow(workflowId).filmstripLayout();
  const [thumbPx, setThumbPx] = useState(readStoredThumbPx);
  const [fileOrigin, setFileOrigin] = useState("");
  useEffect(() => {
    if (!isChromeChatHost()) return;
    let cancelled = false;
    void postToChromeHost({ kind: "contextImportUrl" }).then((raw) => {
      const url = typeof (raw as { url?: unknown } | null)?.url === "string"
        ? (raw as { url: string }).url
        : "";
      if (cancelled || !url) return;
      try {
        setFileOrigin(new URL(url).origin);
      } catch {
        /* thumb stays on the filename */
      }
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const folder = usePmChatStore((s) => s.folder);
  const pathBases = useMemo(
    () => [folder, getLaunchCwd()].filter((x) => x.length > 0),
    [folder],
  );
  const explorerPaths = useMemo(
    () => dedupePaths(explorerSelection, pathBases),
    [explorerSelection, pathBases],
  );
  const addedPaths = useMemo(
    () =>
      dedupePaths(contextExtraPaths, pathBases).filter(
        (p) => !explorerPaths.some((e) => pathsEqual(e, p, pathBases)),
      ),
    [contextExtraPaths, explorerPaths, pathBases],
  );
  const artifactPaths = useMemo(() => {
    const known = new Set([...explorerPaths, ...addedPaths].map((p) => pathKey(p, pathBases)));
    return collectArtifactPaths(entries, dismissedContextPaths).filter(
      (p) => !known.has(pathKey(p, pathBases)),
    );
  }, [entries, explorerPaths, addedPaths, pathBases, dismissedContextPaths]);
  const { dropZoneRef: scrollRef, dragOver: stripDragOver } = useContextFileDropZone({
    active: true,
    clientRectKind: "filmStripClientRect",
    hostDragOverKind: "hostFilmStripDragOver",
    syncDeps: [thumbPx, explorerPaths.length, addedPaths.length, artifactPaths.length],
  });

  const baseActivateTitle = useMemo(() => contextPathOpenTitle(), [i18nRev]);

  const wellKeys = useMemo(() => {
    if (filmstripLayout !== "wells") return new Set<string>();
    return new Set(
      [videoWells.start_frame, videoWells.last_frame]
        .filter(Boolean)
        .map((p) => pathKey(p, pathBases)),
    );
  }, [filmstripLayout, videoWells, pathBases]);
  const pathIsLocked = useCallback(
    (p: string) => lockedFilmstripPaths.some((x) => pathsEqual(x, p, pathBases)),
    [lockedFilmstripPaths, pathBases],
  );
  const tailKeys = useMemo(
    () => new Set(filmstripBagTail.map((p) => pathKey(p, pathBases)).filter(Boolean)),
    [filmstripBagTail, pathBases],
  );
  const bagExplorer = useMemo(
    () =>
      explorerPaths.filter(
        (p) => !wellKeys.has(pathKey(p, pathBases)) && !tailKeys.has(pathKey(p, pathBases)),
      ),
    [explorerPaths, wellKeys, tailKeys, pathBases],
  );
  const bagAdded = useMemo(() => {
    const core = addedPaths.filter(
      (p) => !wellKeys.has(pathKey(p, pathBases)) && !tailKeys.has(pathKey(p, pathBases)),
    );
    const tail = filmstripBagTail.filter((p) => {
      const key = pathKey(p, pathBases);
      return key && !wellKeys.has(key);
    });
    const seen = new Set(core.map((p) => pathKey(p, pathBases)));
    const extra = tail.filter((p) => {
      const key = pathKey(p, pathBases);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return [...core, ...extra];
  }, [addedPaths, filmstripBagTail, wellKeys, tailKeys, pathBases]);
  const bagArtifacts = useMemo(
    () => artifactPaths.filter((p) => !wellKeys.has(pathKey(p, pathBases))),
    [artifactPaths, wellKeys, pathBases],
  );
  const allStripPaths = useMemo(
    () => [...explorerPaths, ...addedPaths, ...artifactPaths],
    [explorerPaths, addedPaths, artifactPaths],
  );

  const onThumbActivate = useCallback(
    (pathRaw: string, e: React.MouseEvent | React.KeyboardEvent) => {
      e.preventDefault();
      if (!acceptContextPathOpen(pathRaw, e.detail)) return;
      openContextPath(pathRaw, e, { gallery: allStripPaths.length ? allStripPaths : "selection" });
    },
    [openContextPath, allStripPaths],
  );

  const onRemove = useCallback(
    (p: string) => {
      removeSelectionPath(p);
    },
    [removeSelectionPath],
  );

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY === 0) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const onResizePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (e.detail >= 2) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    const startY = e.clientY;
    const startPx = thumbPx;
    let lastPx = startPx;
    const move = (ev: PointerEvent) => {
      /* Splitter above strip: drag up → larger thumbs (natural “pull strip upward”). */
      lastPx = Math.min(MAX_THUMB_PX, Math.max(MIN_THUMB_PX, startPx + (startY - ev.clientY)));
      setThumbPx(lastPx);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      try {
        localStorage.setItem(FILM_STRIP_THUMB_LS, String(lastPx));
      } catch {
        /* private mode / quota */
      }
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    };
    document.body.style.cursor = "ns-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }, [thumbPx]);

  return (
    <div className="flex flex-col">
      {/* Splitter above the strip (between transcript and thumbs): drag up to enlarge. */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-valuemin={MIN_THUMB_PX}
        aria-valuemax={MAX_THUMB_PX}
        aria-valuenow={thumbPx}
        aria-label={t("selectionStripResizeAria")}
        title={t("selectionStripResizeTip")}
        className="group relative mx-1 mt-0.5 mb-1 flex h-2 cursor-ns-resize touch-none items-center justify-center rounded-sm sm:mx-2"
        onPointerDown={onResizePointerDown}
        onDoubleClick={(e) => {
          e.preventDefault();
          toggleFilmstrip();
        }}
      >
        <span className="h-0.5 w-12 rounded-full bg-slate-300/90 transition-[width,background-color] group-hover:w-16 group-hover:bg-violet-400/80 dark:bg-slate-600/90 dark:group-hover:bg-violet-500/70" />
      </div>
      <div className="px-2 pb-2 pt-0.5 sm:px-3 sm:pb-2.5 sm:pt-1">
        <div className="pm-video-strip-row">
        <div
          ref={scrollRef}
          className={`pm-scroll flex max-w-full gap-2 overflow-x-auto px-1 py-1 sm:gap-2.5 ${
            stripDragOver
              ? "rounded-md bg-violet-50/80 ring-1 ring-inset ring-violet-400/45 dark:bg-violet-950/25 dark:ring-violet-500/40"
              : ""
          }`}
          role="list"
          aria-label={t("selectionStripAria")}
        >
          {filmstripLayout === "wells" ? <VideoWellsRow thumbPx={thumbPx} /> : null}
          {bagExplorer.map((p) => (
            <div key={`e:${p}`} className="flex-shrink-0" role="listitem">
              <SelectionThumb
                path={p}
                thumbPx={thumbPx}
                variant="explorer"
                activateTitle={p ? `${baseActivateTitle}\n${p}`.trim() : baseActivateTitle}
                locked={pathIsLocked(p)}
                onActivate={(e) => onThumbActivate(p, e)}
                onRemove={onRemove}
                onToggleLock={toggleFilmstripLock}
                fileOrigin={fileOrigin}
              />
            </div>
          ))}
          {hasWebProviderHost() ? (
            <div
              className="flex-shrink-0"
              role="listitem"
              aria-label={t("filmstripAddTip")}
              style={{ width: thumbPx, height: thumbPx, minWidth: thumbPx, minHeight: thumbPx }}
            >
              <div
                role="button"
                tabIndex={0}
                title={t("filmstripAddTip")}
                className={`box-border flex h-full w-full min-h-0 cursor-pointer items-center justify-center rounded-lg border border-dashed transition-colors ${
                  stripDragOver
                    ? "border-violet-500 bg-violet-100/90 text-violet-800 shadow-[0_1px_3px_rgba(91,33,182,0.12)] dark:border-violet-400 dark:bg-violet-900/50 dark:text-violet-100 dark:shadow-[0_1px_4px_rgba(0,0,0,0.32)]"
                    : "border-slate-300/90 bg-slate-50/80 text-slate-500 shadow-[0_1px_2px_rgba(15,23,42,0.05)] dark:border-slate-600 dark:bg-slate-800/60 dark:text-slate-400 dark:shadow-[0_1px_4px_rgba(0,0,0,0.18)]"
                }`}
                onClick={(e) => {
                  e.preventDefault();
                  openFilmstripAdd(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openFilmstripAdd(true);
                  }
                }}
              >
                <Plus
                  className="shrink-0 opacity-60"
                  strokeWidth={2}
                  aria-hidden
                  size={Math.max(20, Math.min(32, Math.round(thumbPx * 0.3)))}
                />
              </div>
            </div>
          ) : null}
          {bagAdded.map((p) => (
            <div key={`x:${p}`} className="flex-shrink-0" role="listitem">
              <SelectionThumb
                path={p}
                thumbPx={thumbPx}
                variant="added"
                activateTitle={p ? `${baseActivateTitle}\n${p}`.trim() : baseActivateTitle}
                locked={pathIsLocked(p)}
                onActivate={(e) => onThumbActivate(p, e)}
                onRemove={onRemove}
                onToggleLock={toggleFilmstripLock}
                fileOrigin={fileOrigin}
              />
            </div>
          ))}
          {bagArtifacts.map((p) => (
            <div key={`a:${p}`} className="flex-shrink-0" role="listitem">
              <SelectionThumb
                path={p}
                thumbPx={thumbPx}
                variant="artifact"
                activateTitle={p ? `${baseActivateTitle}\n${p}`.trim() : baseActivateTitle}
                locked={pathIsLocked(p)}
                onActivate={(e) => onThumbActivate(p, e)}
                onRemove={onRemove}
                onToggleLock={toggleFilmstripLock}
                fileOrigin={fileOrigin}
              />
            </div>
          ))}
        </div>
        {filmstripLayout === "wells" ? <VideoSideRail thumbPx={thumbPx} /> : null}
        </div>
      </div>
    </div>
  );
}

/** Collapsed filmstrip: resize-grip remnant plus item count. Click the count to show. */
export function FilmstripCollapsedBar() {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const count = usePmChatStore((s) => countFilmstripContextItems(s));
  const show = usePmChatStore((s) => s.toggleFilmstrip);
  const shown = count > 99 ? "99+" : String(count);
  if (count <= 0) return null;

  return (
    <div className="flex items-center justify-center gap-1.5 px-2 pt-1 pb-0.5 sm:px-3">
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={t("filmstripShow")}
        title={t("filmstripShow")}
        className="group relative mx-1 flex h-2 cursor-ns-resize touch-none items-center justify-center rounded-sm"
        onDoubleClick={(e) => {
          e.preventDefault();
          show();
        }}
      >
        <span
          className="h-0.5 w-12 rounded-full bg-slate-300/90 transition-[width,background-color] group-hover:w-16 group-hover:bg-violet-400/80 dark:bg-slate-600/90 dark:group-hover:bg-violet-500/70"
          aria-hidden
        />
      </div>
      <button
        type="button"
        className="pm-filmstrip-count"
        title={t("filmstripShow")}
        aria-label={t("filmstripShow")}
        onClick={() => show()}
      >
        {shown}
      </button>
    </div>
  );
}

/** Composer add control while the filmstrip row is closed. */
export function FilmstripAddButton({ className = "" }: { className?: string }) {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const openFilmstripAdd = usePmChatStore((s) => s.setFilmstripAddOpen);
  if (!hasWebProviderHost()) return null;
  return (
    <button
      type="button"
      id="pm-filmstrip-add"
      className={`pm-icon-btn${className ? ` ${className}` : ""}`}
      title={t("filmstripAddTip")}
      aria-label={t("filmstripAddTip")}
      onClick={() => openFilmstripAdd(true)}
    >
      <Plus className="h-4 w-4" strokeWidth={2} aria-hidden />
    </button>
  );
}
