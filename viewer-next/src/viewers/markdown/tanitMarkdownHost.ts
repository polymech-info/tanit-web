import { onHostMessage, openProtocolUri, postToHost, startAppFullscreen, stopAppFullscreen } from "@/bridge/hostBridge";
import type { MarkdownHostApi } from "@/viewers/markdown/MarkdownHost";
import { openNativeMarkdownVideo } from "@/viewers/markdown/openNativeMarkdownVideo";

/** Tanit file-viewer host. Pages / CMS omit this so video stays in HTML. */
export function tanitMarkdownHost(): MarkdownHostApi {
  return {
    openNativeVideo: (req) => openNativeMarkdownVideo(req),
    openPathInternal: (path) => postToHost({ kind: "openPathInternal", path }),
    openProtocolUri,
    startFullscreen: (preset) => startAppFullscreen({ preset }),
    stopFullscreen: () => stopAppFullscreen(),
    onFullscreenChanged: (listener) =>
      onHostMessage((message) => {
        if (message.t !== "vw_fullscreen_changed") return;
        listener(message.active !== false);
      }),
  };
}
