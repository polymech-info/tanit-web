import { lazy } from "react";
import { FileVideo, Music } from "lucide-react";
import { MiniViewerShell, PluginSuspense } from "@/bundles/shared/MiniViewerShell";

const VideoViewerPane = lazy(() =>
  import(/* webpackChunkName: "video" */ "@/viewers/video/VideoViewerPane").then((m) => ({
    default: m.VideoViewerPane,
  })),
);

const AudioViewerPane = lazy(() =>
  import(/* webpackChunkName: "audio" */ "@/viewers/audio/AudioViewerPane").then((m) => ({
    default: m.AudioViewerPane,
  })),
);

export function VideoViewerShell() {
  return (
    <MiniViewerShell
      automationId="viewer-video-app"
      defaultViewerKind="video"
      logTag="viewer-video"
      enableEditor
      acceptedHostKinds={["video"]}
      options={[
        {
          id: "video",
          label: "Video",
          icon: <FileVideo className="h-3.5 w-3.5" />,
          description: "Video player with subtitles",
        },
      ]}
      renderBody={(_kind, status) => (
        <PluginSuspense label="video player">
          <VideoViewerPane status={status} />
        </PluginSuspense>
      )}
    />
  );
}

export function AudioViewerShell() {
  return (
    <MiniViewerShell
      automationId="viewer-audio-app"
      defaultViewerKind="audio"
      logTag="viewer-audio"
      enableEditor
      acceptedHostKinds={["audio"]}
      options={[
        {
          id: "audio",
          label: "Audio",
          icon: <Music className="h-3.5 w-3.5" />,
          description: "Waveform audio player",
        },
      ]}
      renderBody={(_kind, status) => (
        <PluginSuspense label="audio player">
          <AudioViewerPane status={status} />
        </PluginSuspense>
      )}
    />
  );
}
