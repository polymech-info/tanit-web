import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  MediaPlayer,
  MediaProvider,
  Track,
  type MediaPlayerInstance,
  type VideoMimeType,
} from "@vidstack/react";
import { defaultLayoutIcons, DefaultVideoLayout } from "@vidstack/react/player/layouts/default";
import { Loader2 } from "lucide-react";
import type { ViewerWebStatus } from "@/bridge/hostBridge";
import { useViewSurfacePane } from "@/bridge/viewSurfaceLifecycle";
import type { ViewerLocateRequest } from "@pm/shared/viewer/locate";
// Diag (vhost / folder-switch media hang):
// import { postViewerWebHostLog } from "@/bridge/hostBridge";
import { fetchHostedArrayBuffer } from "@/bridge/hostedFileFetch";
import {
  discoverSidecarTextTracks,
  mergeTextTracks,
  SUBTITLE_FILE_ACCEPT,
  textTrackFromNativePick,
  textTrackFromSubtitleFile,
  type SidecarTextTrack,
} from "@/viewers/video/videoSidecarTracks";
import {
  nativeSubtitlePickAvailable,
  pickSubtitleFilesViaHost,
} from "@/viewers/video/pickSubtitleFiles";
import { getShellLocale } from "@/shell/i18n";
import { useVideoViewerToolbar } from "@/viewers/video/useVideoViewerToolbar";
import {
  nextPlaybackRate,
  openNextFolderMedia,
  readAutoplayNextPreference,
  readAutoplayPreference,
  readPlaybackRatePreference,
  writeAutoplayNextPreference,
  writeAutoplayPreference,
  writePlaybackRatePreference,
} from "@/viewers/media/mediaPlayback";

import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/video.css";

/** Max video size loaded via vw_hosted_read → blob URL (macOS native, no virtual host). */
const VIDEO_BLOB_MAX_BYTES = 100 * 1024 * 1024; // 100 MB
const VIDEO_ZOOM_MIN = 1;
const VIDEO_ZOOM_MAX = 8;

function clampVideoZoom(zoom: number): number {
  return Math.min(VIDEO_ZOOM_MAX, Math.max(VIDEO_ZOOM_MIN, zoom));
}

/** Shrink pan toward center as zoom approaches 1× (keeps framing natural while zooming out). */
function panAfterZoom(
  pan: { x: number; y: number },
  prevZoom: number,
  nextZoom: number,
): { x: number; y: number } {
  if (nextZoom <= VIDEO_ZOOM_MIN) return { x: 0, y: 0 };
  if (nextZoom >= prevZoom || prevZoom <= VIDEO_ZOOM_MIN) return pan;
  const t = (nextZoom - VIDEO_ZOOM_MIN) / (prevZoom - VIDEO_ZOOM_MIN);
  return { x: pan.x * t, y: pan.y * t };
}

function pointerDistance(
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/** Skip pan/pinch when the gesture starts on Vidstack chrome. */
function isVideoChromeTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      [
        ".vds-controls",
        ".vds-controls-group",
        ".vds-menu",
        ".vds-menus",
        ".vds-menu-items",
        ".vds-slider",
        ".vds-button",
        ".vds-time-slider",
        ".vds-volume-slider",
        "[data-media-controls]",
        "button",
        "input",
        "select",
        "textarea",
        "a",
      ].join(", "),
    ),
  );
}

/**
 * On macOS WKWebView the host passes `file://` URLs which the browser cannot load
 * directly (outside allowingReadAccessTo). Detect and use the vw_hosted_read bridge.
 * Win32 passes `https://pm-md-assets/…` which plays natively.
 */
function isNativeFilePath(url: string): boolean {
  return url.startsWith("file://");
}

function playerSource(src: string, url: string): { src: string; type: VideoMimeType } {
  const ext = url.split("?")[0]?.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "webm":
      return { src, type: "video/webm" };
    case "avi":
      return { src, type: "video/avi" };
    case "ogg":
    case "ogv":
      return { src, type: "video/ogg" };
    case "mov":
      return { src, type: "video/quicktime" };
    case "mkv":
      return { src, type: "video/x-matroska" };
    case "wmv":
      return { src, type: "video/x-ms-wmv" };
    case "mpg":
    case "mpeg":
      return { src, type: "video/mpeg" };
    case "ts":
    case "m2ts":
    case "mts":
      return { src, type: "video/mp2t" };
    case "3gp":
    case "3g2":
      return { src, type: "video/3gpp" };
    case "m3u8":
      return { src, type: "application/x-mpegURL" };
    case "mpd":
      return { src, type: "application/dash+xml" };
    case "flv":
      return { src, type: "video/x-flv" };
    default:
      return { src, type: "video/mp4" };
  }
}

function trackProps(track: SidecarTextTrack) {
  const shared = {
    kind: track.kind,
    label: track.label,
    lang: track.lang,
    type: track.type,
    default: track.default,
  };
  return "content" in track ? { ...shared, content: track.content } : { ...shared, src: track.src };
}

/**
 * Centre preview for hosted MP4/WebM/etc. on the markdown-assets vhost.
 *
 * Uses Vidstack `DefaultVideoLayout` (not the legacy community skin) for reliable
 * WebView2 sizing, captions/subtitles, PiP, fullscreen, and quality controls.
 */
export function VideoViewerPane({ status }: { status: ViewerWebStatus }) {
  const f = status.features ?? {};
  const err = typeof f.hostedFileError === "string" ? f.hostedFileError : "";
  const url = typeof f.hostedFileUrl === "string" ? f.hostedFileUrl : "";
  const fileName = typeof f.hostedFileName === "string" ? f.hostedFileName : "Video";
  const fileSizeBytes = typeof f.hostedFileSizeBytes === "number" ? f.hostedFileSizeBytes : 0;
  const playerRef = useRef<MediaPlayerInstance | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const autoplayRef = useRef(true);

  const hostTheme = f.theme;
  const showAppToolbar = f.showToolbar !== false;
  const [isDarkTheme, setIsDarkTheme] = useState(hostTheme !== "light");

  // Resolved src passed to the player: either the original URL (Win32 vhost / HTTP)
  // or a blob: URL created from vw_hosted_read bytes (macOS file:// path).
  const [resolvedSrc, setResolvedSrc] = useState<string>("");
  const [blobLoading, setBlobLoading] = useState(false);
  const [blobErr, setBlobErr] = useState<string>("");
  const [canPlay, setCanPlay] = useState(false);
  const mediaEndRef = useRef<number | null>(null);
  const [sidecarTracks, setSidecarTracks] = useState<SidecarTextTrack[]>([]);
  const [browsedTracks, setBrowsedTracks] = useState<SidecarTextTrack[]>([]);
  const [tracksLoading, setTracksLoading] = useState(false);
  const [browseErr, setBrowseErr] = useState("");
  const subtitleInputRef = useRef<HTMLInputElement | null>(null);

  const [autoplay, setAutoplay] = useState(() => readAutoplayPreference(true));
  autoplayRef.current = autoplay;
  const [autoplayNext, setAutoplayNext] = useState(readAutoplayNextPreference);
  const autoplayNextRef = useRef(autoplayNext);
  autoplayNextRef.current = autoplayNext;
  const [playbackRate, setPlaybackRate] = useState(readPlaybackRatePreference);
  const playbackRateRef = useRef(playbackRate);
  playbackRateRef.current = playbackRate;
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  zoomRef.current = zoom;
  panRef.current = pan;

  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    x: number;
    y: number;
    panX: number;
    panY: number;
    moved: boolean;
  } | null>(null);

  const [isPanning, setIsPanning] = useState(false);

  const resetView = useCallback(() => {
    setZoom((z) => (z === 1 ? z : 1));
    setPan((p) => (p.x === 0 && p.y === 0 ? p : { x: 0, y: 0 }));
  }, []);

  const zoomBy = useCallback((factor: number) => {
    const prev = zoomRef.current;
    const next = clampVideoZoom(prev * factor);
    if (next === prev) return;
    setZoom(next);
    setPan((p) => {
      const centered = panAfterZoom(p, prev, next);
      return centered.x === p.x && centered.y === p.y ? p : centered;
    });
  }, []);

  const zoomIn = useCallback(() => zoomBy(1.25), [zoomBy]);
  const zoomOut = useCallback(() => zoomBy(1 / 1.25), [zoomBy]);
  const onToggleTheme = useCallback(() => setIsDarkTheme((v) => !v), []);

  const preferredSubLang = getShellLocale();
  const textTracks = useMemo(
    () => mergeTextTracks(sidecarTracks, browsedTracks, preferredSubLang),
    [sidecarTracks, browsedTracks, preferredSubLang],
  );

  // Sync with global app theme changes.
  useEffect(() => {
    if (hostTheme === "dark" || hostTheme === "light") {
      setIsDarkTheme(hostTheme === "dark");
    }
  }, [hostTheme]);

  // Resolve the video source — use vw_hosted_read bridge for macOS file:// URLs.
  // Depend only on url/size: setStatus storms used to re-run this (clear→set),
  // remounting MediaPlayer mid-load so later videos never reached can-play.
  const lastDirectUrlRef = useRef("");
  useEffect(() => {
    setBlobErr("");
    if (!url) {
      lastDirectUrlRef.current = "";
      setResolvedSrc("");
      setBlobLoading(false);
      return;
    }

    if (!isNativeFilePath(url)) {
      if (lastDirectUrlRef.current === url) return;
      lastDirectUrlRef.current = url;
      // Diag (vhost / folder-switch media hang):
      // postViewerWebHostLog(
      //   "warn",
      //   `[video] resolve-src direct url=${url} size=${fileSizeBytes} ` +
      //     `reqEpoch=${status.requestEpoch ?? "(none)"} folder="${status.folder ?? ""}" ` +
      //     `sel0=${status.selection?.[0] ?? "(none)"}`,
      // );
      // Assign directly — do not flash "" (that remounts Vidstack and aborts load).
      setResolvedSrc(url);
      setBlobLoading(false);
      return;
    }

    lastDirectUrlRef.current = "";
    if (fileSizeBytes > VIDEO_BLOB_MAX_BYTES) {
      setResolvedSrc("");
      setBlobErr(
        `Video too large for in-app preview (${(fileSizeBytes / (1024 * 1024)).toFixed(0)} MB — limit ${VIDEO_BLOB_MAX_BYTES / (1024 * 1024)} MB). Open with QuickTime Player.`,
      );
      return;
    }

    const ac = new AbortController();
    setBlobLoading(true);
    setResolvedSrc("");

    fetchHostedArrayBuffer(url, ac.signal)
      .then((buf) => {
        if (ac.signal.aborted) return;
        const ext = url.split(".").pop()?.toLowerCase() ?? "";
        const mime =
          ext === "mp4" || ext === "m4v" ? "video/mp4" :
          ext === "mov" ? "video/quicktime" :
          ext === "webm" ? "video/webm" :
          ext === "mkv" ? "video/x-matroska" :
          ext === "ogg" || ext === "ogv" ? "video/ogg" :
          ext === "avi" ? "video/x-msvideo" :
          ext === "wmv" ? "video/x-ms-wmv" :
          ext === "mpg" || ext === "mpeg" ? "video/mpeg" :
          ext === "ts" || ext === "m2ts" || ext === "mts" ? "video/mp2t" :
          ext === "3gp" || ext === "3g2" ? "video/3gpp" :
          ext === "m3u8" ? "application/x-mpegURL" :
          ext === "mpd" ? "application/dash+xml" :
          ext === "flv" ? "video/x-flv" :
          "video/mp4";
        const blob = new Blob([buf], { type: mime });
        setResolvedSrc(URL.createObjectURL(blob));
        setBlobLoading(false);
      })
      .catch((e) => {
        if (ac.signal.aborted) return;
        setBlobErr(e instanceof Error ? e.message : "Failed to load video");
        setBlobLoading(false);
      });

    return () => ac.abort();
    // status.* only for logging inside; url/size drive the load.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: avoid setStatus thrash
  }, [url, fileSizeBytes]);

  // Discover sibling subtitle/caption files (.vtt / .srt).
  useEffect(() => {
    setSidecarTracks([]);
    setBrowsedTracks([]);
    setBrowseErr("");
    setTracksLoading(false);
    if (!url) return;

    const ac = new AbortController();
    setTracksLoading(true);

    discoverSidecarTextTracks(url, ac.signal, preferredSubLang)
      .then((tracks) => {
        if (ac.signal.aborted) return;
        setSidecarTracks(tracks);
        setTracksLoading(false);
      })
      .catch(() => {
        if (ac.signal.aborted) return;
        setTracksLoading(false);
      });

    return () => ac.abort();
  }, [url, preferredSubLang]);

  const browseSubtitleFiles = useCallback(async () => {
    setBrowseErr("");
    if (nativeSubtitlePickAvailable()) {
      try {
        const picked = await pickSubtitleFilesViaHost();
        if (!picked.length) return;
        const loaded = picked.map(textTrackFromNativePick);
        setBrowsedTracks((prev) => {
          const seen = new Set(prev.map((t) => t.id));
          return [...prev, ...loaded.filter((t) => !seen.has(t.id))];
        });
      } catch (e) {
        setBrowseErr(e instanceof Error ? e.message : "Failed to load subtitle file");
      }
      return;
    }
    subtitleInputRef.current?.click();
  }, []);

  const onBrowseSubtitles = useCallback(() => {
    void browseSubtitleFiles();
  }, [browseSubtitleFiles]);

  const onSubtitleFilesPicked = async (files: FileList | null) => {
    if (!files?.length) return;
    const picked = Array.from(files);
    try {
      const loaded = await Promise.all(picked.map((file) => textTrackFromSubtitleFile(file)));
      setBrowsedTracks((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        return [...prev, ...loaded.filter((t) => !seen.has(t.id))];
      });
    } catch (e) {
      setBrowseErr(e instanceof Error ? e.message : "Failed to load subtitle file");
    } finally {
      if (subtitleInputRef.current) subtitleInputRef.current.value = "";
    }
  };

  const removeBrowsedTrack = useCallback((id: string) => {
    setBrowsedTracks((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const playIfAutoplay = useCallback((player: MediaPlayerInstance | null) => {
    if (!autoplayRef.current || !player || !player.paused) return;
    const pending = player.play();
    if (pending) void pending.catch(() => {});
  }, []);

  const toggleAutoplay = useCallback(() => {
    setAutoplay((value) => {
      const next = !value;
      writeAutoplayPreference(next);
      autoplayRef.current = next;
      if (next) playIfAutoplay(playerRef.current);
      return next;
    });
  }, [playIfAutoplay]);

  const toggleAutoplayNext = useCallback(() => {
    setAutoplayNext((value) => {
      const next = !value;
      writeAutoplayNextPreference(next);
      autoplayNextRef.current = next;
      if (next && !autoplayRef.current) {
        writeAutoplayPreference(true);
        autoplayRef.current = true;
        setAutoplay(true);
        playIfAutoplay(playerRef.current);
      }
      return next;
    });
  }, [playIfAutoplay]);

  const cyclePlaybackRate = useCallback(() => {
    setPlaybackRate((value) => {
      const next = nextPlaybackRate(value);
      writePlaybackRatePreference(next);
      playbackRateRef.current = next;
      const player = playerRef.current;
      if (player) player.playbackRate = next;
      return next;
    });
  }, []);

  const playNextIfEnabled = useCallback(() => {
    if (!autoplayNextRef.current) return;
    const current = status.selection?.[0] ?? "";
    void openNextFolderMedia(current, "video");
  }, [status.selection]);

  useEffect(() => {
    setCanPlay(false);
    mediaEndRef.current = null;
  }, [resolvedSrc]);

  const applyLocate = useCallback((request: ViewerLocateRequest) => {
    if (request.primary.kind !== "media") return false;
    const player = playerRef.current;
    if (!player) return false;
    player.currentTime = request.primary.startSeconds;
    mediaEndRef.current = request.primary.endSeconds ?? null;
    return true;
  }, []);

  useViewSurfacePane({
    status,
    effectiveKind: "video",
    ready: canPlay && Boolean(resolvedSrc),
    apply: applyLocate,
    retryKey: status.requestEpoch ?? 0,
  });

  const { actions: fallbackToolbarActions, secondary: fallbackToolbarSecondary } = useVideoViewerToolbar({
    showAppToolbar,
    isDarkTheme,
    onToggleTheme,
    onBrowseSubtitles,
    tracksLoading,
    textTrackCount: textTracks.length,
    browseErr,
    browsedTracks,
    onRemoveBrowsedTrack: removeBrowsedTrack,
    zoomPercent: Math.round(zoom * 100),
    onZoomIn: zoomIn,
    onZoomOut: zoomOut,
    onZoomReset: resetView,
    autoplay,
    onToggleAutoplay: toggleAutoplay,
    autoplayNext,
    onToggleAutoplayNext: toggleAutoplayNext,
    playbackRate,
    onCyclePlaybackRate: cyclePlaybackRate,
  });

  // Revoke blob: URL when src changes.
  useEffect(() => {
    return () => {
      if (resolvedSrc.startsWith("blob:")) {
        URL.revokeObjectURL(resolvedSrc);
      }
    };
  }, [resolvedSrc]);

  useEffect(() => {
    resetView();
    pointersRef.current.clear();
    pinchRef.current = null;
    dragRef.current = null;
  }, [resolvedSrc, resetView]);

  useEffect(() => {
    return () => {
      playerRef.current?.pause();
    };
  }, []);

  // Wheel / trackpad pinch (ctrl+wheel) — non-passive so we can prevent page zoom.
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el || !resolvedSrc) return;

    const onWheel = (event: WheelEvent) => {
      if (isVideoChromeTarget(event.target)) return;
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomBy(factor);
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [resolvedSrc, zoomBy]);

  // Pinch (2 pointers) + pan-when-zoomed (1 pointer). Leaves Vidstack chrome alone.
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el || !resolvedSrc) return;

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (isVideoChromeTarget(event.target)) return;

      pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (pointersRef.current.size >= 2) {
        dragRef.current = null;
        const pts = [...pointersRef.current.values()];
        pinchRef.current = {
          distance: Math.max(1, pointerDistance(pts[0]!, pts[1]!)),
          zoom: zoomRef.current,
        };
        return;
      }

      if (zoomRef.current > VIDEO_ZOOM_MIN + 0.01) {
        dragRef.current = {
          pointerId: event.pointerId,
          x: event.clientX,
          y: event.clientY,
          panX: panRef.current.x,
          panY: panRef.current.y,
          moved: false,
        };
      }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!pointersRef.current.has(event.pointerId)) return;
      pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

      if (pointersRef.current.size >= 2 && pinchRef.current) {
        event.preventDefault();
        setIsPanning(true); // disable CSS transform easing while pinching
        const pts = [...pointersRef.current.values()];
        const distance = Math.max(1, pointerDistance(pts[0]!, pts[1]!));
        const prev = zoomRef.current;
        const next = clampVideoZoom(pinchRef.current.zoom * (distance / pinchRef.current.distance));
        setZoom(next);
        setPan((p) => panAfterZoom(p, prev, next));
        return;
      }

      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      drag.moved = true;
      setIsPanning(true);
      event.preventDefault();
      setPan({ x: drag.panX + dx, y: drag.panY + dy });
    };

    const endPointer = (event: PointerEvent) => {
      pointersRef.current.delete(event.pointerId);
      if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
      if (pointersRef.current.size < 2) pinchRef.current = null;
      if (pointersRef.current.size === 0) setIsPanning(false);

      // Continue pan with the remaining finger after a pinch ends.
      if (pointersRef.current.size === 1 && zoomRef.current > VIDEO_ZOOM_MIN + 0.01) {
        const [pointerId, pt] = [...pointersRef.current.entries()][0]!;
        dragRef.current = {
          pointerId,
          x: pt.x,
          y: pt.y,
          panX: panRef.current.x,
          panY: panRef.current.y,
          moved: false,
        };
      }
    };

    // Vidstack toggles pause on pointerup — swallow that after a real pan/pinch.
    // Must run in capture and clean up here, since stopImmediatePropagation skips bubble handlers.
    const onPointerUpCapture = (event: PointerEvent) => {
      const drag = dragRef.current;
      const panned = Boolean(drag && drag.pointerId === event.pointerId && drag.moved);
      const pinched = Boolean(pinchRef.current) || pointersRef.current.size > 1;
      if (panned || pinched) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      endPointer(event);
    };

    const onDblClick = (event: MouseEvent) => {
      if (isVideoChromeTarget(event.target)) return;
      if (zoomRef.current > VIDEO_ZOOM_MIN + 0.01) {
        event.preventDefault();
        event.stopPropagation();
        resetView();
      }
    };

    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("pointermove", onPointerMove);
    el.addEventListener("pointerup", onPointerUpCapture, true);
    el.addEventListener("pointercancel", onPointerUpCapture, true);
    el.addEventListener("lostpointercapture", endPointer);
    el.addEventListener("dblclick", onDblClick, true);
    return () => {
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerup", onPointerUpCapture, true);
      el.removeEventListener("pointercancel", onPointerUpCapture, true);
      el.removeEventListener("lostpointercapture", endPointer);
      el.removeEventListener("dblclick", onDblClick, true);
    };
  }, [resolvedSrc, resetView]);

  const displayErr = err || blobErr;
  if (displayErr) {
    const fsz = fileSizeBytes;
    const maxB = typeof f.hostedFileMaxBytes === "number" ? f.hostedFileMaxBytes : 0;
    return (
      <div className={`flex h-full min-h-0 flex-1 flex-col items-center justify-center p-6 text-center ${isDarkTheme ? "text-slate-400" : "text-slate-600"}`}>
        <p className="mb-2 text-sm">{displayErr}</p>
        {fsz > 0 && maxB > 0 ? (
          <p className="text-xs text-slate-500">
            ({(fsz / (1024 * 1024)).toFixed(2)} MB / max {(maxB / (1024 * 1024)).toFixed(0)} MB)
          </p>
        ) : null}
      </div>
    );
  }

  if (!url) {
    return (
      <div className={`flex h-full min-h-0 flex-1 items-center justify-center p-6 text-sm ${isDarkTheme ? "text-slate-400" : "text-slate-500"}`}>
        No video loaded.
      </div>
    );
  }

  if (blobLoading) {
    return (
      <div className={`flex h-full min-h-0 flex-1 flex-col items-center justify-center gap-2 ${isDarkTheme ? "text-slate-400" : "text-slate-500"}`}>
        <Loader2 className="h-5 w-5 animate-spin" />
        <span className="text-sm">Loading video…</span>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-transparent">
      {!showAppToolbar && (fallbackToolbarActions || fallbackToolbarSecondary) ? (
        <div
          className="flex shrink-0 flex-col gap-1 border-b py-1 px-2"
          style={{ borderColor: "var(--border)" }}
        >
          {fallbackToolbarActions ? (
            <div className="flex items-center justify-end gap-1">{fallbackToolbarActions}</div>
          ) : null}
          {fallbackToolbarSecondary}
        </div>
      ) : null}
      <input
        ref={subtitleInputRef}
        type="file"
        accept={SUBTITLE_FILE_ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => void onSubtitleFilesPicked(e.target.files)}
      />
      <div
        ref={surfaceRef}
        className={`pm-video-viewer flex min-h-0 flex-1 flex-col ${isDarkTheme ? "bg-black" : "bg-zinc-200"}`}
        data-pm-video-panning={isPanning ? "" : undefined}
        style={
          {
            "--pm-video-zoom": String(zoom),
            "--pm-video-pan-x": `${pan.x}px`,
            "--pm-video-pan-y": `${pan.y}px`,
            touchAction: "none",
            cursor: zoom > 1 ? "grab" : undefined,
          } as CSSProperties
        }
      >
        {resolvedSrc ? (
          <MediaPlayer
            // Keep one player instance so autoplay survives file switches. Host URL
            // still changes `src`; remounting used to drop the next can-play.
            ref={playerRef}
            className="pm-video-viewer__player min-h-0 w-full flex-1"
            title={fileName}
            src={playerSource(resolvedSrc, url)}
            autoPlay={autoplay}
            playbackRate={playbackRate}
            playsInline
            load="eager"
            onCanPlay={() => {
              const player = playerRef.current;
              if (player) player.playbackRate = playbackRateRef.current;
              setCanPlay(true);
              playIfAutoplay(player);
            }}
            onTimeUpdate={() => {
              const end = mediaEndRef.current;
              const player = playerRef.current;
              if (end == null || !player || player.paused) return;
              if (player.currentTime >= end) {
                mediaEndRef.current = null;
                void player.pause();
              }
            }}
            onEnded={playNextIfEnabled}
            // Diag (vhost / folder-switch media hang):
            // onCanPlay={() => {
            //   postViewerWebHostLog(
            //     "warn",
            //     `[video] media can-play url=${url} resolved=${resolvedSrc.slice(0, 160)} reqEpoch=${status.requestEpoch ?? "(none)"}`,
            //   );
            // }}
            // onError={(detail) => {
            //   const code =
            //     detail && typeof detail === "object" && "code" in detail
            //       ? String((detail as { code?: unknown }).code ?? "")
            //       : "";
            //   const msg =
            //     detail && typeof detail === "object" && "message" in detail
            //       ? String((detail as { message?: unknown }).message ?? "")
            //       : String(detail ?? "unknown");
            //   postViewerWebHostLog(
            //     "error",
            //     `[video] media ERROR url=${url} resolved=${resolvedSrc.slice(0, 160)} ` +
            //       `reqEpoch=${status.requestEpoch ?? "(none)"} code=${code || "?"} msg=${msg.slice(0, 240)}`,
            //   );
            // }}
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            style={{
              "--media-object-fit": "contain",
              "--media-object-position": "center",
            } as any}
          >
            <MediaProvider>
              {textTracks.map((track) => (
                <Track key={track.id} {...trackProps(track)} />
              ))}
            </MediaProvider>
            <DefaultVideoLayout
              icons={defaultLayoutIcons}
              colorScheme={isDarkTheme ? "dark" : "light"}
            />
          </MediaPlayer>
        ) : null}
      </div>
    </div>
  );
}
