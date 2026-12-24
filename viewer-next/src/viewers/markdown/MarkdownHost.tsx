import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { MarkdownSubProfile } from "@pm/shared/markdown";

export type MarkdownNativeOpen = "default" | "viewer" | "lightbox" | "browser";
export type MarkdownNativeFullscreen = "none" | "frame" | "immersive" | "full";

export type MarkdownNativeVideoRequest = {
  source: string;
  open?: MarkdownNativeOpen;
  fullscreen?: MarkdownNativeFullscreen;
  play?: boolean;
  subs?: MarkdownSubProfile;
};

export type MarkdownHostApi = {
  openNativeVideo?: (req: MarkdownNativeVideoRequest) => void;
  openPathInternal?: (path: string) => void;
  openProtocolUri?: (href: string) => void;
  startFullscreen?: (preset: "frame" | "immersive") => void;
  stopFullscreen?: () => void;
  onFullscreenChanged?: (listener: (active: boolean) => void) => () => void;
};

const MarkdownHostContext = createContext<MarkdownHostApi>({});

export function MarkdownHostProvider({
  host,
  children,
}: {
  host?: MarkdownHostApi;
  children: ReactNode;
}) {
  const value = useMemo(() => host ?? {}, [host]);
  return <MarkdownHostContext.Provider value={value}>{children}</MarkdownHostContext.Provider>;
}

export function useMarkdownHost(): MarkdownHostApi {
  return useContext(MarkdownHostContext);
}
