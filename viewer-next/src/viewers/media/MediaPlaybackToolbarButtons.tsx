import { Play, Repeat2, SkipBack, SkipForward } from "lucide-react";
import {
  viewerToolbarIconButtonClass,
  viewerToolbarToggleButtonClass,
} from "@/shell/ViewerToolbarContext";
import { formatPlaybackRate } from "@/viewers/media/mediaPlayback";

export function MediaPlaybackToolbarButtons({
  autoplay,
  onToggleAutoplay,
  autoplayNext,
  onToggleAutoplayNext,
  onPrevious,
  onNext,
  playbackRate,
  onCyclePlaybackRate,
}: {
  autoplay: boolean;
  onToggleAutoplay: () => void;
  autoplayNext: boolean;
  onToggleAutoplayNext: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  playbackRate: number;
  onCyclePlaybackRate: () => void;
}) {
  const customSpeed = Math.abs(playbackRate - 1) > 0.001;
  return (
    <>
      <button
        type="button"
        title={
          autoplay
            ? "Autoplay on — click to play manually"
            : "Automatically play when opened"
        }
        aria-label={autoplay ? "Disable autoplay" : "Enable autoplay"}
        aria-pressed={autoplay}
        onClick={onToggleAutoplay}
        className={`${viewerToolbarToggleButtonClass(autoplay)} gap-1 px-2 sm:px-2.5`}
      >
        <Play className="h-3.5 w-3.5" fill={autoplay ? "currentColor" : "none"} />
        <span className="hidden sm:inline">{autoplay ? "Auto on" : "Auto"}</span>
      </button>
      {onPrevious ? (
        <button
          type="button"
          title="Open previous media file in this folder"
          aria-label="Previous media file"
          onClick={onPrevious}
          className={`${viewerToolbarIconButtonClass()} w-7`}
        >
          <SkipBack className="h-3.5 w-3.5" />
        </button>
      ) : null}
      {onNext ? (
        <button
          type="button"
          title="Open next media file in this folder"
          aria-label="Next media file"
          onClick={onNext}
          className={`${viewerToolbarIconButtonClass()} w-7`}
        >
          <SkipForward className="h-3.5 w-3.5" />
        </button>
      ) : null}
      <button
        type="button"
        title={
          autoplayNext
            ? "Play next on — opens the next file in this folder when playback ends"
            : "Play next file in the current folder when this one ends"
        }
        aria-label={autoplayNext ? "Disable play next" : "Enable play next"}
        aria-pressed={autoplayNext}
        onClick={onToggleAutoplayNext}
        className={`${viewerToolbarToggleButtonClass(autoplayNext)} gap-1 px-2 sm:px-2.5`}
      >
        <Repeat2 className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{autoplayNext ? "Next on" : "Next"}</span>
      </button>
      <button
        type="button"
        title={`Playback speed ${formatPlaybackRate(playbackRate)} — click to cycle (1× is normal)`}
        aria-label={`Playback speed ${formatPlaybackRate(playbackRate)}`}
        aria-pressed={customSpeed}
        onClick={onCyclePlaybackRate}
        className={`${viewerToolbarToggleButtonClass(customSpeed)} min-w-[2.75rem] px-1.5 tabular-nums`}
      >
        {formatPlaybackRate(playbackRate)}
      </button>
    </>
  );
}
