import { useMemo } from "react";
import { Captions, Loader2, Maximize2, Moon, RotateCcw, Sun, X, ZoomIn, ZoomOut } from "lucide-react";
import { hasWebviewHost, toggleAppFullscreen } from "@/bridge/hostBridge";
import {
  useViewerToolbarActions,
  viewerToolbarIconButtonClass,
} from "@/shell/ViewerToolbarContext";
import { MediaPlaybackToolbarButtons } from "@/viewers/media/MediaPlaybackToolbarButtons";
import type { SidecarTextTrack } from "@/viewers/video/videoSidecarTracks";

type UseVideoViewerToolbarArgs = {
  showAppToolbar: boolean;
  isDarkTheme: boolean;
  onToggleTheme: () => void;
  onBrowseSubtitles: () => void;
  tracksLoading: boolean;
  textTrackCount: number;
  browseErr: string;
  browsedTracks: SidecarTextTrack[];
  onRemoveBrowsedTrack: (id: string) => void;
  zoomPercent: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  autoplay: boolean;
  onToggleAutoplay: () => void;
  autoplayNext: boolean;
  onToggleAutoplayNext: () => void;
  playbackRate: number;
  onCyclePlaybackRate: () => void;
};

export function useVideoViewerToolbar({
  showAppToolbar,
  isDarkTheme,
  onToggleTheme,
  onBrowseSubtitles,
  tracksLoading,
  textTrackCount,
  browseErr,
  browsedTracks,
  onRemoveBrowsedTrack,
  zoomPercent,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  autoplay,
  onToggleAutoplay,
  autoplayNext,
  onToggleAutoplayNext,
  playbackRate,
  onCyclePlaybackRate,
}: UseVideoViewerToolbarArgs) {
  const actions = useMemo(
    () => (
      <>
        <MediaPlaybackToolbarButtons
          autoplay={autoplay}
          onToggleAutoplay={onToggleAutoplay}
          autoplayNext={autoplayNext}
          onToggleAutoplayNext={onToggleAutoplayNext}
          playbackRate={playbackRate}
          onCyclePlaybackRate={onCyclePlaybackRate}
        />
        <button
          type="button"
          title="Zoom out (scroll / pinch)"
          aria-label="Zoom out"
          onClick={onZoomOut}
          className={`${viewerToolbarIconButtonClass()} w-7`}
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Reset zoom"
          aria-label={`Zoom ${zoomPercent}% — click to reset`}
          onClick={onZoomReset}
          className={`${viewerToolbarIconButtonClass()} min-w-[3.25rem] px-1.5 text-xs tabular-nums`}
        >
          {zoomPercent}%
        </button>
        <button
          type="button"
          title="Zoom in (scroll / pinch)"
          aria-label="Zoom in"
          onClick={onZoomIn}
          className={`${viewerToolbarIconButtonClass()} w-7`}
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
        {zoomPercent !== 100 ? (
          <button
            type="button"
            title="Reset zoom and pan"
            aria-label="Reset zoom and pan"
            onClick={onZoomReset}
            className={`${viewerToolbarIconButtonClass()} w-7`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        ) : null}
        <button
          type="button"
          title={
            tracksLoading
              ? "Checking for sidecar subtitles"
              : textTrackCount > 0
                ? `Add subtitles (${textTrackCount} loaded)`
                : "Add subtitles (.vtt / .srt)"
          }
          aria-label="Add subtitles"
          onClick={onBrowseSubtitles}
          className={`${viewerToolbarIconButtonClass()} relative gap-1 px-2 sm:px-2.5`}
        >
          {tracksLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Captions className="h-3.5 w-3.5" />
          )}
          <span className="hidden text-xs sm:inline">Subtitles</span>
          {textTrackCount > 0 ? (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-medium text-white">
              {textTrackCount}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          title={hasWebviewHost() ? "Immersive fullscreen" : "Fullscreen (app only)"}
          aria-label="Immersive fullscreen"
          disabled={!hasWebviewHost()}
          onClick={() => toggleAppFullscreen({ preset: "immersive" })}
          className={`${viewerToolbarIconButtonClass(!hasWebviewHost())} w-7`}
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title={isDarkTheme ? "Switch to light theme" : "Switch to dark theme"}
          aria-label={isDarkTheme ? "Switch to light theme" : "Switch to dark theme"}
          onClick={onToggleTheme}
          className={`${viewerToolbarIconButtonClass()} w-7`}
        >
          {isDarkTheme ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>
      </>
    ),
    [
      autoplay,
      autoplayNext,
      isDarkTheme,
      onBrowseSubtitles,
      onCyclePlaybackRate,
      onToggleAutoplay,
      onToggleAutoplayNext,
      onToggleTheme,
      playbackRate,
      onZoomIn,
      onZoomOut,
      onZoomReset,
      textTrackCount,
      tracksLoading,
      zoomPercent,
    ],
  );

  const secondary = useMemo(() => {
    if (!browseErr && browsedTracks.length === 0) return null;
    return (
      <div className="flex flex-col gap-1 px-3 py-1.5 text-xs">
        {browseErr ? <p className="text-red-500">{browseErr}</p> : null}
        {browsedTracks.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {browsedTracks.map((track) => (
              <span
                key={track.id}
                className="inline-flex max-w-full items-center gap-1 rounded border border-slate-300 px-1.5 py-0.5 text-[11px] text-slate-600 dark:border-surface-mute/50 dark:text-slate-300"
              >
                <span className="truncate">{track.fileName ?? track.label}</span>
                <button
                  type="button"
                  className="shrink-0 rounded p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
                  title="Remove subtitle"
                  aria-label={`Remove ${track.fileName ?? track.label}`}
                  onClick={() => onRemoveBrowsedTrack(track.id)}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        ) : null}
      </div>
    );
  }, [browseErr, browsedTracks, onRemoveBrowsedTrack]);

  useViewerToolbarActions(showAppToolbar ? actions : null, showAppToolbar ? secondary : null);

  return { actions, secondary };
}
