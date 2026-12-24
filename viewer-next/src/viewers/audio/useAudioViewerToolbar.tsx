import { useMemo } from "react";
import { useViewerToolbarActions } from "@/shell/ViewerToolbarContext";
import { MediaPlaybackToolbarButtons } from "@/viewers/media/MediaPlaybackToolbarButtons";

type UseAudioViewerToolbarArgs = {
  showAppToolbar: boolean;
  autoplay: boolean;
  onToggleAutoplay: () => void;
  autoplayNext: boolean;
  onToggleAutoplayNext: () => void;
  onPrevious: () => void;
  onNext: () => void;
  playbackRate: number;
  onCyclePlaybackRate: () => void;
};

export function useAudioViewerToolbar({
  showAppToolbar,
  autoplay,
  onToggleAutoplay,
  autoplayNext,
  onToggleAutoplayNext,
  onPrevious,
  onNext,
  playbackRate,
  onCyclePlaybackRate,
}: UseAudioViewerToolbarArgs) {
  const actions = useMemo(
    () => (
      <MediaPlaybackToolbarButtons
        autoplay={autoplay}
        onToggleAutoplay={onToggleAutoplay}
        autoplayNext={autoplayNext}
        onToggleAutoplayNext={onToggleAutoplayNext}
        onPrevious={onPrevious}
        onNext={onNext}
        playbackRate={playbackRate}
        onCyclePlaybackRate={onCyclePlaybackRate}
      />
    ),
    [
      autoplay,
      autoplayNext,
      onCyclePlaybackRate,
      onNext,
      onPrevious,
      onToggleAutoplay,
      onToggleAutoplayNext,
      playbackRate,
    ],
  );

  useViewerToolbarActions(showAppToolbar ? actions : null);

  return { actions };
}
