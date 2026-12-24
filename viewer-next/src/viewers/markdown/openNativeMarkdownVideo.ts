import { postToHost, startAppFullscreen } from "@/bridge/hostBridge";
import { resolveHostSubs, type MarkdownSubProfile } from "@/viewers/markdown/mediaSubs";

export type MarkdownNativeOpen = "default" | "viewer" | "lightbox" | "browser";
export type MarkdownNativeFullscreen = "none" | "frame" | "immersive" | "full";

export function openNativeMarkdownVideo(opts: {
  source: string;
  open?: MarkdownNativeOpen;
  fullscreen?: MarkdownNativeFullscreen;
  play?: boolean;
  subs?: MarkdownSubProfile;
}): void {
  const { source, open, fullscreen, play = true, subs } = opts;
  const remote = /^https?:\/\//i.test(source);
  const asViewer = open === "viewer" || ((open === "default" || open == null) && !remote);
  const hostSubs = resolveHostSubs(subs);
  if (asViewer) {
    postToHost({ kind: "openPathInternal", path: source, play, ...(hostSubs ? { subs: hostSubs } : {}) });
    if (fullscreen && fullscreen !== "none") {
      startAppFullscreen({ preset: fullscreen === "full" ? "immersive" : fullscreen });
    }
    return;
  }
  postToHost({
    kind: "openPathFullscreen",
    path: source,
    paths: [source],
    index: 0,
    constrainToMainFrame: !fullscreen || fullscreen === "none" || fullscreen === "frame",
    play,
    ...(hostSubs ? { subs: hostSubs } : {}),
  });
  if (fullscreen === "frame") {
    startAppFullscreen({ preset: "frame" });
  }
}
