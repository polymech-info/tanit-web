import { useCallback, useEffect, useRef, useState } from "react";
import { Info, Loader2, Music2, Waves } from "lucide-react";
import type { ViewerWebStatus } from "@/bridge/hostBridge";
import { useViewSurfacePane } from "@/bridge/viewSurfaceLifecycle";
import type { ViewerLocateRequest } from "@pm/shared/viewer/locate";
import { fetchHostedArrayBuffer } from "@/bridge/hostedFileFetch";
import { onHostMessage } from "@/bridge/hostBridge";
import { useAudioViewerToolbar } from "@/viewers/audio/useAudioViewerToolbar";
import {
  nextPlaybackRate,
  openAdjacentFolderMedia,
  openNextFolderMedia,
  readAutoplayNextPreference,
  readAutoplayPreference,
  readPlaybackRatePreference,
  writeAutoplayNextPreference,
  writeAutoplayPreference,
  writePlaybackRatePreference,
} from "@/viewers/media/mediaPlayback";



/** WKWebView cannot stream arbitrary file:// paths, so macOS uses a bounded blob fallback. */
const NATIVE_FILE_BLOB_MAX_BYTES = 200 * 1024 * 1024;
/** One arrow press moves this fraction of the file. Repeats are throttled so holding a key does not skip the whole track. */
const SEEK_FRACTION = 0.05;
const SEEK_REPEAT_MS = 160;
/** One mouse-wheel notch. Chromium reports pixels, so a notch is ~100. */
const VOLUME_STEP = 0.05;

function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

function wheelNotches(event: WheelEvent): number {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return event.deltaY;
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return event.deltaY * 16;
  return event.deltaY / 100;
}

function seekAudio(audio: HTMLAudioElement, time: number) {
  const duration = audio.duration;
  if (!Number.isFinite(duration) || duration <= 0) {
    audio.currentTime = Math.max(0, time);
    return;
  }
  const end = Math.max(0, duration - 0.05);
  audio.currentTime = Math.min(Math.max(0, time), end);
}

function isNativeFilePath(url: string): boolean {
  return url.startsWith("file://");
}

function mimeForFile(fileName: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase();
  switch (ext) {
    case "mp3": return "audio/mpeg";
    case "wav":
    case "wave": return "audio/wav";
    case "flac": return "audio/flac";
    case "m4a": return "audio/mp4";
    case "aac": return "audio/aac";
    case "ogg":
    case "oga": return "audio/ogg";
    case "opus": return "audio/ogg; codecs=opus";
    case "weba": return "audio/webm";
    case "aif":
    case "aiff": return "audio/aiff";
    case "wma": return "audio/x-ms-wma";
    case "alac": return "audio/mp4";
    case "mid":
    case "midi": return "audio/midi";
    default: return "application/octet-stream";
  }
}

function mediaErrorMessage(error: MediaError | null): string {
  if (!error) return "Audio playback failed";
  switch (error.code) {
    case MediaError.MEDIA_ERR_ABORTED:
      return "Audio playback was aborted";
    case MediaError.MEDIA_ERR_NETWORK:
      return "The audio file could not be read";
    case MediaError.MEDIA_ERR_DECODE:
      return "The installed WebView2 runtime could not decode this audio";
    case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
      return "This audio codec or container is not supported by WebView2";
    default:
      return error.message || "Audio playback failed";
  }
}

function formatDuration(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "Unknown";
  const seconds = Math.floor(value);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`
    : `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "Unknown";
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${(bytes / 1024).toFixed(1)} KB`;
}

/**
 * Fast audio preview.
 *
 * Win32 and ordinary HTTP sources go directly to the native media element. This
 * streams the file and avoids WaveSurfer's full-file fetch + AudioBuffer decode,
 * which can multiply memory use for long WAV/FLAC files.
 */
export function AudioViewerPane({ status }: { status: ViewerWebStatus }) {
  const features = status.features ?? {};
  const url = typeof features.hostedFileUrl === "string" ? features.hostedFileUrl : "";
  const fileName = typeof features.hostedFileName === "string" ? features.hostedFileName : "Audio";
  const fileSizeBytes = typeof features.hostedFileSizeBytes === "number" ? features.hostedFileSizeBytes : 0;
  const hostError = typeof features.hostedFileError === "string" ? features.hostedFileError : "";
  const colorScheme = features.theme === "light"
    ? "light"
    : features.theme === "dark" || document.documentElement.classList.contains("dark")
      ? "dark"
      : "light";

  const showAppToolbar = features.showToolbar !== false;
  const currentPath = Array.isArray(status.selection) && status.selection.length > 0
    ? status.selection[0] ?? ""
    : "";
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const volumeRef = useRef(1);
  const volumeAppliedRef = useRef(false);
  const lastSeekAtRef = useRef(0);
  const lastTransportAtRef = useRef({ key: "", at: 0 });
  const [resolvedSrc, setResolvedSrc] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showWaveform, setShowWaveform] = useState(false);
  const [waveformLoading, setWaveformLoading] = useState(false);
  const [waveformError, setWaveformError] = useState("");
  const [showDetails, setShowDetails] = useState(false);
  const [duration, setDuration] = useState(0);
  const [canPlay, setCanPlay] = useState(false);
  const mediaEndRef = useRef<number | null>(null);
  const [autoplay, setAutoplay] = useState(() => readAutoplayPreference(true));
  const autoplayRef = useRef(autoplay);
  autoplayRef.current = autoplay;
  const [autoplayNext, setAutoplayNext] = useState(readAutoplayNextPreference);
  const autoplayNextRef = useRef(autoplayNext);
  autoplayNextRef.current = autoplayNext;
  const [playbackRate, setPlaybackRate] = useState(readPlaybackRatePreference);

  useEffect(() => {
    setResolvedSrc("");
    setError("");
    setLoading(false);
    setDuration(0);
    setCanPlay(false);
    mediaEndRef.current = null;
    volumeAppliedRef.current = false;
    if (!url || hostError) return;

    if (!isNativeFilePath(url)) {
      // WebView2 virtual host and normal HTTP URLs stream through the media
      // element, including byte-range seeking. No full-file allocation.
      setResolvedSrc(url);
      return;
    }

    if (fileSizeBytes > NATIVE_FILE_BLOB_MAX_BYTES) {
      setError(
        `Audio is too large for the macOS file bridge (${(fileSizeBytes / (1024 * 1024)).toFixed(0)} MB; limit 200 MB).`,
      );
      return;
    }

    const abort = new AbortController();
    let blobUrl = "";
    setLoading(true);
    fetchHostedArrayBuffer(url, abort.signal)
      .then((buffer) => {
        if (abort.signal.aborted) return;
        blobUrl = URL.createObjectURL(new Blob([buffer], { type: mimeForFile(fileName) }));
        setResolvedSrc(blobUrl);
        setLoading(false);
      })
      .catch((reason) => {
        if (abort.signal.aborted) return;
        setLoading(false);
        setError(reason instanceof Error ? reason.message : "Could not read the audio file");
      });

    return () => {
      abort.abort();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [fileName, fileSizeBytes, hostError, url]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (!audio) return;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    };
  }, [resolvedSrc]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!autoplay || !resolvedSrc || !audio) return;
    const pending = audio.play();
    if (pending) pending.catch(() => {});
  }, [autoplay, resolvedSrc]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackRate;
  }, [playbackRate, resolvedSrc]);

  useEffect(() => {
    if (!resolvedSrc) return;

    const applyTransportKey = (key: string, repeat: boolean) => {
      const audio = audioRef.current;
      if (!audio) return;
      const now = performance.now();
      // Host accelerator and DOM keydown can both report one press.
      if (lastTransportAtRef.current.key === key && now - lastTransportAtRef.current.at < 20) return;
      lastTransportAtRef.current = { key, at: now };

      if (key === "ArrowLeft" || key === "ArrowRight") {
        if (repeat && now - lastSeekAtRef.current < SEEK_REPEAT_MS) return;
        lastSeekAtRef.current = now;
        const duration = audio.duration;
        if (!Number.isFinite(duration) || duration <= 0) return;
        const direction = key === "ArrowRight" ? 1 : -1;
        mediaEndRef.current = null;
        seekAudio(audio, audio.currentTime + duration * SEEK_FRACTION * direction);
        return;
      }

      if (key === "Home" || key === "End") {
        if (repeat) return;
        mediaEndRef.current = null;
        if (key === "Home") {
          audio.currentTime = 0;
          return;
        }
        const duration = audio.duration;
        if (!Number.isFinite(duration) || duration <= 0) return;
        audio.pause();
        seekAudio(audio, duration);
        return;
      }

      if (key === " ") {
        if (repeat) return;
        if (audio.paused) {
          const pending = audio.play();
          if (pending) pending.catch(() => {});
        } else {
          audio.pause();
        }
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTextEntryTarget(event.target)) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight" && event.key !== "Home" && event.key !== "End" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      applyTransportKey(event.key, event.repeat);
    };

    const unsubscribeHost = onHostMessage((data) => {
      if (data.t !== "vw_audio_key") return;
      if (isTextEntryTarget(document.activeElement)) return;
      const key = data.key;
      if (key !== "ArrowLeft" && key !== "ArrowRight" && key !== "Home" && key !== "End" && key !== " ") return;
      applyTransportKey(key, data.repeat === true);
    });

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      unsubscribeHost();
    };
  }, [resolvedSrc]);

  useEffect(() => {
    if (!resolvedSrc) return;

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      if (isTextEntryTarget(event.target)) return;
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const audio = audioRef.current;
      if (!audio) return;
      event.preventDefault();
      const next = Math.min(1, Math.max(0, audio.volume - wheelNotches(event) * VOLUME_STEP));
      audio.muted = false;
      audio.volume = next;
      volumeRef.current = next;
    };

    window.addEventListener("wheel", onWheel, { capture: true, passive: false });
    return () => window.removeEventListener("wheel", onWheel, true);
  }, [resolvedSrc]);

  useEffect(() => {
    const audio = audioRef.current;
    const container = waveformRef.current;
    if (!showWaveform || !resolvedSrc || !audio || !container) return;

    let disposed = false;
    let instance: { destroy: () => void } | null = null;
    setWaveformLoading(true);
    setWaveformError("");

    import("wavesurfer.js")
      .then(({ default: WaveSurfer }) => {
        if (disposed) return;
        const isDark = document.documentElement.classList.contains("dark");
        const wavesurfer = WaveSurfer.create({
          container,
          media: audio,
          url: resolvedSrc,
          height: 96,
          waveColor: isDark ? "#64748b" : "#94a3b8",
          progressColor: isDark ? "#38bdf8" : "#0284c7",
          cursorColor: isDark ? "#e0f2fe" : "#0c4a6e",
          cursorWidth: 2,
          barWidth: 2,
          barGap: 1,
          barRadius: 1,
          interact: true,
          dragToSeek: true,
          hideScrollbar: true,
          sampleRate: 8000,
        });
        instance = wavesurfer;
        wavesurfer.on("ready", () => setWaveformLoading(false));
        wavesurfer.on("error", (reason) => {
          setWaveformLoading(false);
          setWaveformError(
            reason instanceof Error ? reason.message : "Could not decode the waveform",
          );
        });
      })
      .catch((reason) => {
        if (disposed) return;
        setWaveformLoading(false);
        setWaveformError(reason instanceof Error ? reason.message : "Could not load WaveSurfer");
      });

    return () => {
      disposed = true;
      instance?.destroy();
    };
  }, [resolvedSrc, showWaveform]);

  const displayError = hostError || error;
  const extension = fileName.includes(".") ? fileName.split(".").pop()?.toUpperCase() || "Audio" : "Audio";
  const averageBitrateKbps = duration > 0 && fileSizeBytes > 0
    ? Math.round((fileSizeBytes * 8) / duration / 1000)
    : 0;
  const toggleAutoplay = useCallback(() => {
    setAutoplay((value) => {
      const next = !value;
      writeAutoplayPreference(next);
      autoplayRef.current = next;
      return next;
    });
  }, []);

  const toggleAutoplayNext = useCallback(() => {
    setAutoplayNext((value) => {
      const next = !value;
      writeAutoplayNextPreference(next);
      autoplayNextRef.current = next;
      if (next && !autoplayRef.current) {
        writeAutoplayPreference(true);
        autoplayRef.current = true;
        setAutoplay(true);
      }
      return next;
    });
  }, []);

  const cyclePlaybackRate = useCallback(() => {
    setPlaybackRate((value) => {
      const next = nextPlaybackRate(value);
      writePlaybackRatePreference(next);
      const audio = audioRef.current;
      if (audio) audio.playbackRate = next;
      return next;
    });
  }, []);

  const playNextIfEnabled = useCallback(() => {
    if (!autoplayNextRef.current) return;
    void openNextFolderMedia(currentPath, "audio");
  }, [currentPath]);

  const openPrevious = useCallback(() => {
    void openAdjacentFolderMedia(currentPath, "audio", -1);
  }, [currentPath]);

  const openNext = useCallback(() => {
    void openAdjacentFolderMedia(currentPath, "audio", 1);
  }, [currentPath]);

  const { actions: fallbackToolbarActions } = useAudioViewerToolbar({
    showAppToolbar,
    autoplay,
    onToggleAutoplay: toggleAutoplay,
    autoplayNext,
    onToggleAutoplayNext: toggleAutoplayNext,
    onPrevious: openPrevious,
    onNext: openNext,
    playbackRate,
    onCyclePlaybackRate: cyclePlaybackRate,
  });

  const applyLocate = useCallback((request: ViewerLocateRequest) => {
    if (request.primary.kind !== "media") return false;
    const audio = audioRef.current;
    if (!audio) return false;
    audio.currentTime = request.primary.startSeconds;
    mediaEndRef.current = request.primary.endSeconds ?? null;
    return true;
  }, []);

  useViewSurfacePane({
    status,
    effectiveKind: "audio",
    ready: canPlay && Boolean(resolvedSrc),
    apply: applyLocate,
    retryKey: status.requestEpoch ?? 0,
  });

  return (
    <div className="relative flex h-full min-h-0 w-full flex-1 items-center justify-center overflow-auto bg-slate-50 p-2.5 dark:bg-[#111111] sm:p-5">
      {!showAppToolbar && fallbackToolbarActions ? (
        <div className="absolute right-3 top-3 z-10 flex items-center gap-1">{fallbackToolbarActions}</div>
      ) : null}
      <section className="w-full max-w-3xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#191919] sm:rounded-2xl">
        <header className="flex min-w-0 flex-col gap-3 border-b border-slate-200 px-3 py-3 dark:border-white/10 sm:flex-row sm:items-center sm:px-5 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700 dark:bg-sky-400/10 dark:text-sky-300">
              <Music2 className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">{fileName}</h1>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {fileSizeBytes > 0 ? `${(fileSizeBytes / (1024 * 1024)).toFixed(1)} MB · ` : ""}
                Streaming audio
              </p>
            </div>
          </div>
          <div className="flex w-full shrink-0 items-center gap-2 sm:ml-auto sm:w-auto">
            <button
              type="button"
              aria-pressed={showDetails}
              disabled={!resolvedSrc || Boolean(displayError)}
              onClick={() => setShowDetails(value => !value)}
              title="Show audio metadata"
              className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs transition disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none sm:px-2.5 ${
                showDetails
                  ? "border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-400/10 dark:text-sky-300"
                  : "border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:text-slate-300 dark:hover:bg-white/8"
              }`}
            >
              <Info className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Details</span>
            </button>
            <button
              type="button"
              aria-pressed={showWaveform}
              disabled={!resolvedSrc || Boolean(displayError)}
              onClick={() => setShowWaveform(value => !value)}
              title="Waveforms decode the complete file and may use substantial memory"
              className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs transition disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none sm:px-2.5 ${
                showWaveform
                  ? "border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-400/10 dark:text-sky-300"
                  : "border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-white/15 dark:text-slate-300 dark:hover:bg-white/8"
              }`}
            >
              <Waves className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{showWaveform ? "Hide waveform" : "Show waveform"}</span>
            </button>
          </div>
        </header>

        <div className="flex min-h-28 flex-col items-center justify-center gap-4 px-3 py-5 sm:min-h-32 sm:gap-5 sm:px-5 sm:py-8">
          {displayError ? (
            <div className="text-center">
              <p className="text-sm font-medium text-rose-700 dark:text-rose-300">{displayError}</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                MP3, WAV, FLAC, AAC/M4A, and Ogg/Opus depend on the installed WebView2 codecs.
              </p>
            </div>
          ) : loading || !resolvedSrc ? (
            <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Preparing audio…
            </div>
          ) : (
            <>
              {showWaveform ? (
                <div className="relative min-h-24 w-full">
                  <div ref={waveformRef} className={waveformError ? "invisible" : "w-full"} />
                  {waveformLoading ? (
                    <div className="absolute inset-0 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Decoding waveform…
                    </div>
                  ) : null}
                  {waveformError ? (
                    <div className="absolute inset-0 flex items-center justify-center text-center text-xs text-amber-700 dark:text-amber-300">
                      Waveform unavailable: {waveformError}. Playback remains available.
                    </div>
                  ) : null}
                </div>
              ) : null}
              <audio
                ref={audioRef}
                key={resolvedSrc}
                className="block w-full max-w-full"
                src={resolvedSrc}
                style={{ colorScheme }}
                controls
                autoPlay={autoplay}
                playsInline
                preload="metadata"
                onLoadedMetadata={(event) => {
                  const audio = event.currentTarget;
                  audio.playbackRate = playbackRate;
                  audio.volume = volumeRef.current;
                  volumeAppliedRef.current = true;
                  setDuration(audio.duration);
                  setCanPlay(true);
                }}
                onVolumeChange={(event) => {
                  if (!volumeAppliedRef.current) return;
                  volumeRef.current = event.currentTarget.volume;
                }}
                onTimeUpdate={(event) => {
                  const end = mediaEndRef.current;
                  if (end == null || event.currentTarget.paused) return;
                  if (event.currentTarget.currentTime >= end) {
                    mediaEndRef.current = null;
                    event.currentTarget.pause();
                  }
                }}
                onEnded={playNextIfEnabled}
                onError={(event) => setError(mediaErrorMessage(event.currentTarget.error))}
              />
            </>
          )}
        </div>
        {showDetails && !displayError ? (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-slate-200 bg-slate-50/70 px-3 py-4 text-xs dark:border-white/10 dark:bg-white/[0.025] sm:grid-cols-4 sm:gap-x-6 sm:px-5">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Duration</dt>
              <dd className="mt-0.5 font-medium text-slate-800 dark:text-zinc-200">{formatDuration(duration)}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">File size</dt>
              <dd className="mt-0.5 font-medium text-slate-800 dark:text-zinc-200">{formatFileSize(fileSizeBytes)}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Container</dt>
              <dd className="mt-0.5 font-medium text-slate-800 dark:text-zinc-200">{extension}</dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Average bitrate</dt>
              <dd className="mt-0.5 font-medium text-slate-800 dark:text-zinc-200">
                {averageBitrateKbps > 0 ? `≈ ${averageBitrateKbps} kbps` : "Unknown"}
              </dd>
            </div>
          </dl>
        ) : null}
      </section>
    </div>
  );
}
