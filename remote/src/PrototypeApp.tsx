import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, WheelEvent } from "react";
import { encodeWavBlob } from "./remoteAudio";

type StreamStatus = {
  ok?: boolean;
  url?: string;
  input?: string;
  token?: string;
  fps?: number;
  mjpegQuality?: number;
  media?: {
    ok?: boolean;
    frames?: number;
    width?: number;
    height?: number;
    endpoint?: string;
    source?: string;
  };
  target?: {
    ok?: boolean;
    x?: number;
    y?: number;
    w?: number;
    h?: number;
    hwnd?: number;
  };
  control?: {
    count?: number;
    last?: unknown;
  };
  webrtc?: {
    compiled?: boolean;
    nativePeer?: boolean;
    dataChannel?: boolean;
    mediaTracks?: boolean;
    implementation?: string;
    note?: string;
    signalEndpoint?: string;
  };
};

type SourceOption = {
  kind: "camera" | "monitor" | "window";
  label: string;
  spec: string;
};

type SourcesResponse = {
  ok?: boolean;
  current?: string;
  cameras?: Array<{ name?: string; id?: string; spec?: string; isDefault?: boolean }>;
  monitors?: Array<{ index?: number; name?: string; w?: number; h?: number; x?: number; y?: number; primary?: boolean; spec?: string }>;
  windows?: Array<{ title?: string; pid?: number; hwnd?: number; w?: number; h?: number; x?: number; y?: number; spec?: string }>;
};

type PointerPoint = {
  pointerId: number;
  clientX: number;
  clientY: number;
  nx: number;
  ny: number;
  ts: number;
};

type ControlPayload = Record<string, unknown>;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

function readQuery() {
  const params = new URLSearchParams(window.location.search);
  return {
    server: params.get("server")?.replace(/\/+$/, "") || "",
    token: params.get("token") || "",
  };
}

function formatTarget(status: StreamStatus | null) {
  const target = status?.target;
  if (!target?.ok) return "target pending";
  return `${target.w ?? 0}x${target.h ?? 0} @ ${target.x ?? 0},${target.y ?? 0}`;
}

export function PrototypeApp() {
  const query = useMemo(readQuery, []);
  const apiBase = query.server;
  const [status, setStatus] = useState<StreamStatus | null>(null);
  const [token, setToken] = useState(query.token);
  const [error, setError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<string>("idle");
  const [zoom, setZoom] = useState(1);
  const [oneToOne, setOneToOne] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [text, setText] = useState("");
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [sources, setSources] = useState<SourceOption[]>([]);
  const [selectedSource, setSelectedSource] = useState("");
  const [streamNonce, setStreamNonce] = useState(0);
  const [toolbarHidden, setToolbarHidden] = useState(false);
  const [browserFullscreen, setBrowserFullscreen] = useState(false);
  const [webrtcState, setWebrtcState] = useState("fallback");
  const appRef = useRef<HTMLElement | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const activePointers = useRef(new Map<number, PointerPoint>());
  const dragStart = useRef<PointerPoint | null>(null);
  const lastMoveSentAt = useRef(0);
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const voiceRecorder = useRef<MediaRecorder | null>(null);
  const voiceStream = useRef<MediaStream | null>(null);
  const voiceChunks = useRef<Blob[]>([]);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const dataChannelRef = useRef<RTCDataChannel | null>(null);
  const signalSinceRef = useRef(0);
  const webrtcStartedRef = useRef(false);

  const endpoint = useCallback((path: string) => `${apiBase}${path}`, [apiBase]);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch(endpoint("/status"), { cache: "no-store" });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const next = (await res.json()) as StreamStatus;
      setStatus(next);
      if (!token && next.token) setToken(next.token);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [endpoint, token]);

  useEffect(() => {
    void refreshStatus();
    const id = window.setInterval(() => void refreshStatus(), 1200);
    return () => window.clearInterval(id);
  }, [refreshStatus]);

  const refreshSources = useCallback(async () => {
    const activeToken = token || status?.token;
    if (!activeToken) return;
    try {
      const res = await fetch(endpoint(`/sources?token=${encodeURIComponent(activeToken)}`), { cache: "no-store" });
      if (!res.ok) throw new Error(`sources ${res.status}`);
      const data = (await res.json()) as SourcesResponse;
      const next: SourceOption[] = [
        ...(data.cameras ?? [])
          .filter((c) => !!c.spec)
          .map((c) => ({
            kind: "camera" as const,
            spec: String(c.spec),
            label: `${c.name || "Camera"}${c.isDefault ? " default" : ""}`,
          })),
        ...(data.monitors ?? [])
          .filter((m) => !!m.spec)
          .map((m) => ({
            kind: "monitor" as const,
            spec: String(m.spec),
            label: `Display ${m.index ?? "?"}: ${m.w ?? 0}x${m.h ?? 0}${m.primary ? " primary" : ""}`,
          })),
        ...(data.windows ?? [])
          .filter((w) => !!w.spec && !!w.title)
          .map((w) => ({
            kind: "window" as const,
            spec: String(w.spec),
            label: `${w.title} (${w.w ?? 0}x${w.h ?? 0})`,
          })),
      ];
      setSources(next);
      setSelectedSource(data.current || status?.input || "");
    } catch (err) {
      setLastResult(err instanceof Error ? err.message : String(err));
    }
  }, [endpoint, status?.input, status?.token, token]);

  useEffect(() => {
    void refreshSources();
  }, [refreshSources]);

  useEffect(() => {
    if (keyboardOpen) setToolbarHidden(false);
  }, [keyboardOpen]);

  useEffect(() => {
    const update = () => {
      const doc = document as FullscreenDocument;
      setBrowserFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener("fullscreenchange", update);
    document.addEventListener("webkitfullscreenchange", update);
    update();
    return () => {
      document.removeEventListener("fullscreenchange", update);
      document.removeEventListener("webkitfullscreenchange", update);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (voiceRecorder.current && voiceRecorder.current.state !== "inactive")
        voiceRecorder.current.stop();
      voiceStream.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const postSignal = useCallback(
    async (payload: Record<string, unknown>) => {
      const activeToken = token || status?.token;
      if (!activeToken) return;
      await fetch(endpoint("/signal"), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-PM-Token": activeToken },
        body: JSON.stringify({ ...payload, token: activeToken }),
      });
    },
    [endpoint, status?.token, token],
  );

  const pollSignal = useCallback(async () => {
    const activeToken = token || status?.token;
    const pc = peerRef.current;
    if (!activeToken || !pc) return;
    const res = await fetch(
      endpoint(`/signal?token=${encodeURIComponent(activeToken)}&since=${signalSinceRef.current}&waitMs=1000`),
      { cache: "no-store" },
    );
    if (!res.ok) throw new Error(`signal ${res.status}`);
    const data = await res.json();
    signalSinceRef.current = Number(data.latest ?? signalSinceRef.current);
    const messages = Array.isArray(data.messages) ? data.messages : [];
    for (const message of messages) {
      if (message?.from === "client") continue;
      if (message?.type === "answer" && typeof message.sdp === "string") {
        await pc.setRemoteDescription({ type: "answer", sdp: message.sdp });
        setWebrtcState("answer received");
      } else if (message?.type === "candidate" && typeof message.candidate === "string") {
        await pc.addIceCandidate({
          candidate: message.candidate,
          sdpMid: typeof message.sdpMid === "string" ? message.sdpMid : undefined,
          sdpMLineIndex: typeof message.sdpMLineIndex === "number" ? message.sdpMLineIndex : undefined,
        });
      } else if (message?.type === "agentEvent") {
        setLastResult(`agent: ${JSON.stringify(message.payload ?? message)}`);
      }
    }
  }, [endpoint, status?.token, token]);

  const startWebRtc = useCallback(async () => {
    if (webrtcStartedRef.current || !status?.webrtc?.compiled) return;
    webrtcStartedRef.current = true;
    try {
      const pc = new RTCPeerConnection({ iceServers: [] });
      peerRef.current = pc;
      pc.onconnectionstatechange = () => setWebrtcState(pc.connectionState);
      pc.oniceconnectionstatechange = () => setWebrtcState(`ice:${pc.iceConnectionState}`);
      pc.onicecandidate = (ev) => {
        if (!ev.candidate) return;
        void postSignal({
          type: "candidate",
          from: "client",
          candidate: ev.candidate.candidate,
          sdpMid: ev.candidate.sdpMid,
          sdpMLineIndex: ev.candidate.sdpMLineIndex,
        });
      };
      pc.ontrack = () => {
        setWebrtcState("media track received");
      };

      const dc = pc.createDataChannel("pm-control", { ordered: true });
      dataChannelRef.current = dc;
      dc.onopen = () => setWebrtcState("data channel open");
      dc.onclose = () => setWebrtcState("data channel closed");
      dc.onerror = () => setWebrtcState("data channel error");
      dc.onmessage = (ev) => setLastResult(`dc: ${String(ev.data).slice(0, 180)}`);

      const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
      await pc.setLocalDescription(offer);
      await postSignal({ type: "offer", from: "client", sdp: offer.sdp });
      setWebrtcState(status.webrtc.nativePeer ? "offer sent" : "scaffold only");
    } catch (err) {
      setWebrtcState("fallback");
      setLastResult(err instanceof Error ? err.message : String(err));
    }
  }, [postSignal, status?.webrtc?.compiled, status?.webrtc?.nativePeer]);

  useEffect(() => {
    void startWebRtc();
  }, [startWebRtc]);

  useEffect(() => {
    const id = window.setInterval(() => {
      void pollSignal().catch((err) => setLastResult(err instanceof Error ? err.message : String(err)));
    }, 1200);
    return () => window.clearInterval(id);
  }, [pollSignal]);

  useEffect(() => {
    return () => {
      dataChannelRef.current?.close();
      peerRef.current?.close();
    };
  }, []);

  const sendControl = useCallback(
    async (payload: ControlPayload) => {
      const activeToken = token || status?.token;
      if (!activeToken) {
        setLastResult("missing token");
        return;
      }
      const dc = dataChannelRef.current;
      if (dc?.readyState === "open") {
        dc.send(JSON.stringify({ kind: "control", payload }));
        setLastResult(`${payload.action ?? payload.kind}: dc`);
        return;
      }
      try {
        const res = await fetch(endpoint("/control"), {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-PM-Token": activeToken },
          body: JSON.stringify({ ...payload, token: activeToken }),
        });
        const json = await res.json();
        setLastResult(json?.result?.ok ? `${payload.action ?? payload.kind}: ok` : JSON.stringify(json?.result ?? json));
        setStatus(json as StreamStatus);
      } catch (err) {
        setLastResult(err instanceof Error ? err.message : String(err));
      }
    },
    [endpoint, status?.token, token],
  );

  const exitFullscreenModes = useCallback(async () => {
    setFullscreen(false);
    setToolbarHidden(false);
    const doc = document as FullscreenDocument;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (doc.webkitFullscreenElement) await doc.webkitExitFullscreen?.();
    } catch (err) {
      setLastResult(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const toggleBrowserFullscreen = useCallback(async () => {
    const doc = document as FullscreenDocument;
    try {
      if (document.fullscreenElement || doc.webkitFullscreenElement) {
        await exitFullscreenModes();
        return;
      }
      const el = (appRef.current ?? document.documentElement) as FullscreenElement;
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
      else await el.webkitRequestFullscreen?.();
      setOneToOne(false);
      setZoom(1);
      setToolbarHidden(true);
    } catch (err) {
      setLastResult(err instanceof Error ? err.message : String(err));
    }
  }, [exitFullscreenModes]);

  const switchSource = useCallback(
    async (input: string) => {
      const activeToken = token || status?.token;
      if (!activeToken || !input) return;
      setSelectedSource(input);
      try {
        const res = await fetch(endpoint("/source"), {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-PM-Token": activeToken },
          body: JSON.stringify({ token: activeToken, input }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || `source ${res.status}`);
        setStatus(json as StreamStatus);
        setStreamNonce((n) => n + 1);
        setLastResult(`source: ${input}`);
      } catch (err) {
        setLastResult(err instanceof Error ? err.message : String(err));
      }
    },
    [endpoint, status?.token, token],
  );

  const transcribeVoiceBlob = useCallback(
    async (blob: Blob) => {
      const activeToken = token || status?.token;
      if (!activeToken) throw new Error("missing token");
      setVoiceBusy(true);
      try {
        const wav = await encodeWavBlob(blob);
        const res = await fetch(endpoint(`/transcribe?token=${encodeURIComponent(activeToken)}`), {
          method: "POST",
          headers: { "Content-Type": "audio/wav", "X-PM-Token": activeToken },
          body: wav,
        });
        const json = await res.json();
        if (!res.ok || !json?.ok) throw new Error(json?.error || `transcribe ${res.status}`);
        const transcript = String(json.transcript || "").trim();
        if (transcript) {
          setText((current) => (current.trim() ? `${current.trimEnd()} ${transcript}` : transcript));
          setLastResult(`voice: ${transcript}`);
        } else {
          setLastResult("voice: empty transcript");
        }
      } finally {
        setVoiceBusy(false);
      }
    },
    [endpoint, status?.token, token],
  );

  const speakRemoteText = useCallback(async () => {
    const activeToken = token || status?.token;
    const phrase = text.trim();
    if (!activeToken) {
      setLastResult("speak: missing token");
      return;
    }
    if (!phrase) {
      setLastResult("speak: text is empty");
      return;
    }
    try {
      setLastResult("speak: synthesizing");
      const res = await fetch(endpoint("/speak"), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-PM-Token": activeToken },
        body: JSON.stringify({ token: activeToken, text: phrase, format: "mp3" }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        throw new Error(json?.error || `speak ${res.status}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
      setLastResult("speak: playing");
    } catch (err) {
      setLastResult(err instanceof Error ? err.message : String(err));
    }
  }, [endpoint, status?.token, text, token]);

  const startVoiceRecording = useCallback(async () => {
    setLastResult("voice: requesting microphone");
    if (!window.isSecureContext) {
      setLastResult("voice: microphone requires HTTPS or localhost");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setLastResult("voice: microphone API unavailable");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      setLastResult("voice: recorder API unavailable");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      voiceStream.current = stream;
      voiceRecorder.current = recorder;
      voiceChunks.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) voiceChunks.current.push(ev.data);
      };
      recorder.onerror = () => {
        setLastResult("voice: recorder error");
      };
      recorder.onstop = () => {
        const chunks = voiceChunks.current;
        voiceChunks.current = [];
        voiceRecorder.current = null;
        voiceStream.current?.getTracks().forEach((track) => track.stop());
        voiceStream.current = null;
        setVoiceRecording(false);
        if (!chunks.length) {
          setLastResult("voice: no audio captured");
          return;
        }
        const recorded = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        void transcribeVoiceBlob(recorded).catch((err) => {
          setLastResult(err instanceof Error ? err.message : String(err));
        });
      };
      recorder.start();
      setVoiceRecording(true);
      setLastResult("voice: recording");
    } catch (err) {
      voiceStream.current?.getTracks().forEach((track) => track.stop());
      voiceStream.current = null;
      setVoiceRecording(false);
      setLastResult(err instanceof Error ? err.message : String(err));
    }
  }, [transcribeVoiceBlob]);

  const toggleVoiceRecording = useCallback(() => {
    if (voiceRecording) {
      if (voiceRecorder.current && voiceRecorder.current.state !== "inactive")
        voiceRecorder.current.stop();
      return;
    }
    void startVoiceRecording();
  }, [startVoiceRecording, voiceRecording]);

  const pointFromEvent = useCallback((ev: PointerEvent<HTMLElement>): PointerPoint | null => {
    const img = imageRef.current;
    if (!img) return null;
    const rect = img.getBoundingClientRect();
    if (
      ev.clientX < rect.left ||
      ev.clientX > rect.right ||
      ev.clientY < rect.top ||
      ev.clientY > rect.bottom
    ) {
      return null;
    }
    const nx = (ev.clientX - rect.left) / Math.max(1, rect.width);
    const ny = (ev.clientY - rect.top) / Math.max(1, rect.height);
    return {
      pointerId: ev.pointerId,
      clientX: ev.clientX,
      clientY: ev.clientY,
      nx: clamp(nx, 0, 1),
      ny: clamp(ny, 0, 1),
      ts: performance.now(),
    };
  }, []);

  const updatePinch = useCallback(() => {
    const points = Array.from(activePointers.current.values());
    if (points.length < 2) {
      pinch.current = null;
      return false;
    }
    const [a, b] = points;
    const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (!pinch.current) {
      pinch.current = { distance: Math.max(1, distance), zoom };
      return true;
    }
    const next = clamp(pinch.current.zoom * (distance / Math.max(1, pinch.current.distance)), 0.5, 6);
    setZoom(next);
    return true;
  }, [zoom]);

  const onPointerDown = useCallback(
    (ev: PointerEvent<HTMLDivElement>) => {
      const point = pointFromEvent(ev);
      if (!point) return;
      ev.currentTarget.setPointerCapture(ev.pointerId);
      activePointers.current.set(ev.pointerId, point);
      if (activePointers.current.size >= 2) {
        updatePinch();
        return;
      }
      dragStart.current = point;
      void sendControl({ kind: "videoPointerDown", action: "move", nx: point.nx, ny: point.ny, pointerType: ev.pointerType });
    },
    [pointFromEvent, sendControl, updatePinch],
  );

  const onPointerMove = useCallback(
    (ev: PointerEvent<HTMLDivElement>) => {
      const point = pointFromEvent(ev);
      if (!point) return;
      activePointers.current.set(ev.pointerId, point);
      if (activePointers.current.size >= 2) {
        updatePinch();
        return;
      }
      if (!dragStart.current || ev.buttons === 0) return;
      const now = performance.now();
      if (now - lastMoveSentAt.current < 70) return;
      lastMoveSentAt.current = now;
      void sendControl({ kind: "videoPointerMove", action: "move", nx: point.nx, ny: point.ny, pointerType: ev.pointerType });
    },
    [pointFromEvent, sendControl, updatePinch],
  );

  const onPointerUp = useCallback(
    (ev: PointerEvent<HTMLDivElement>) => {
      const point = pointFromEvent(ev);
      activePointers.current.delete(ev.pointerId);
      pinch.current = null;
      if (!point) {
        dragStart.current = null;
        return;
      }
      const start = dragStart.current;
      dragStart.current = null;
      if (!start || activePointers.current.size > 0) return;
      const dist = Math.hypot(point.clientX - start.clientX, point.clientY - start.clientY);
      if (dist < 10) {
        void sendControl({ kind: "videoTap", action: "click", nx: point.nx, ny: point.ny, pointerType: ev.pointerType });
      } else {
        void sendControl({
          kind: "videoDrag",
          action: "drag",
          nx1: start.nx,
          ny1: start.ny,
          nx2: point.nx,
          ny2: point.ny,
          durationMs: Math.round(clamp(point.ts - start.ts, 80, 1200)),
          pointerType: ev.pointerType,
        });
      }
    },
    [pointFromEvent, sendControl],
  );

  const onWheel = useCallback(
    (ev: WheelEvent<HTMLDivElement>) => {
      if (ev.ctrlKey || ev.metaKey) {
        ev.preventDefault();
        setZoom((current) => clamp(current * (ev.deltaY > 0 ? 0.9 : 1.1), 0.5, 6));
        return;
      }
      const img = imageRef.current;
      if (!img) return;
      const rect = img.getBoundingClientRect();
      if (
        ev.clientX < rect.left ||
        ev.clientX > rect.right ||
        ev.clientY < rect.top ||
        ev.clientY > rect.bottom
      ) {
        return;
      }
      const nx = clamp((ev.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      const ny = clamp((ev.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
      void sendControl({ kind: "videoWheel", action: "scroll", nx, ny, clicks: ev.deltaY > 0 ? -2 : 2 });
    },
    [sendControl],
  );

  const onKeyDown = useCallback(
    (ev: KeyboardEvent<HTMLDivElement>) => {
      const target = ev.target as HTMLElement | null;
      if (target?.tagName === "INPUT" || target?.tagName === "TEXTAREA") return;
      if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        void sendControl({ kind: "videoKeyText", action: "type", text: ev.key });
        return;
      }
      const modifiers = [
        ev.ctrlKey ? "ctrl" : "",
        ev.altKey ? "alt" : "",
        ev.shiftKey ? "shift" : "",
        ev.metaKey ? "win" : "",
      ].filter(Boolean);
      void sendControl({ kind: "videoKey", action: "key", key: ev.key, modifiers });
    },
    [sendControl],
  );

  const streamSrc = useMemo(
    () => `${endpoint("/mjpeg")}?t=${encodeURIComponent(token || status?.token || "")}&n=${streamNonce}`,
    [endpoint, status?.token, streamNonce, token],
  );
  const mediaLabel = status?.media?.ok
    ? `${status.media.width ?? 0}x${status.media.height ?? 0} @ ${status.fps ?? "?"}fps`
    : "waiting for media";
  const mediaWidth = Math.max(1, status?.media?.width ?? imageRef.current?.naturalWidth ?? 0);
  const mediaHeight = Math.max(1, status?.media?.height ?? imageRef.current?.naturalHeight ?? 0);
  const isImmersive = fullscreen || browserFullscreen;

  return (
    <main
      ref={appRef}
      className={`remote-app ${fullscreen ? "remote-app--fullscreen" : ""} ${toolbarHidden ? "remote-app--toolbar-hidden" : ""} ${isImmersive ? "remote-app--immersive" : ""} ${oneToOne ? "remote-app--one-to-one" : ""}`}
      onKeyDown={onKeyDown}
    >
      <button
        type="button"
        className="remote-toolbar-handle"
        aria-label={toolbarHidden ? "Show toolbar" : "Hide toolbar"}
        onClick={() => setToolbarHidden((v) => !v)}
      >
        {toolbarHidden ? "Controls" : "Hide"}
      </button>
      {isImmersive ? (
        <button
          type="button"
          className="remote-fs-exit"
          onClick={() => void exitFullscreenModes()}
        >
          Exit fullscreen
        </button>
      ) : null}
      <section className="remote-toolbar">
        <div>
          <p className="remote-kicker">pm-image remote</p>
          <h1>Live Control</h1>
        </div>
        <div className="remote-status">
          <span className={status?.media?.ok ? "is-ok" : "is-waiting"}>{mediaLabel}</span>
          <span>{formatTarget(status)}</span>
          <span>webrtc: {webrtcState}</span>
        </div>
        <div className="remote-actions">
          <select
            className="remote-source-select"
            value={selectedSource || status?.input || ""}
            onChange={(ev) => void switchSource(ev.currentTarget.value)}
            onFocus={() => void refreshSources()}
            title="Switch live capture source"
          >
            <option value="" disabled>Sources...</option>
            {sources.map((source) => (
              <option key={`${source.kind}:${source.spec}`} value={source.spec}>
                {source.kind === "monitor" ? "Screen" : source.kind === "camera" ? "Camera" : "App"} · {source.label}
              </option>
            ))}
          </select>
          <button type="button" onClick={() => setZoom((v) => clamp(v / 1.2, 0.5, 6))}>-</button>
          <button type="button" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
          <button type="button" onClick={() => setZoom((v) => clamp(v * 1.2, 0.5, 6))}>+</button>
          <button type="button" onClick={() => { setOneToOne((v) => !v); setZoom(1); }}>{oneToOne ? "Fit" : "1:1"}</button>
          <button type="button" onClick={() => setKeyboardOpen((v) => !v)}>Keys</button>
          <button type="button" onClick={() => setFullscreen((v) => !v)}>{fullscreen ? "Exit" : "Fill"}</button>
          <button type="button" onClick={() => void toggleBrowserFullscreen()}>{browserFullscreen ? "Exit FS" : "Browser FS"}</button>
          <button type="button" className="remote-hide-btn" onClick={() => setToolbarHidden(true)}>Hide</button>
        </div>
      </section>

      <section
        ref={surfaceRef}
        className="remote-surface"
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={(ev) => {
          activePointers.current.delete(ev.pointerId);
          pinch.current = null;
          dragStart.current = null;
        }}
        onWheel={onWheel}
      >
        <div
          className={`remote-stage ${oneToOne ? "remote-stage--one-to-one" : ""}`}
          style={{
            transform: `scale(${zoom})`,
            width: oneToOne ? `${mediaWidth}px` : undefined,
            height: oneToOne ? `${mediaHeight}px` : undefined,
          }}
        >
          <img ref={imageRef} src={streamSrc} className="remote-video" alt="Remote video stream" draggable={false} />
        </div>
        <div className="remote-reticle" aria-hidden="true" />
      </section>

      {keyboardOpen ? (
        <section className="remote-keyboard">
          <input
            value={text}
            onChange={(ev) => setText(ev.currentTarget.value)}
            placeholder="Text to type into the remote target"
          />
          <button type="button" onClick={toggleVoiceRecording} disabled={voiceBusy}>
            {voiceRecording ? "Stop Mic" : voiceBusy ? "Transcribing..." : "Mic"}
          </button>
          <button type="button" onClick={() => void sendControl({ kind: "videoType", action: "type", text })}>Send Text</button>
          <button type="button" onClick={() => void speakRemoteText()}>Speak</button>
          <button type="button" onClick={() => void sendControl({ kind: "videoHotkey", action: "hotkey", keys: ["ctrl", "l"] })}>Ctrl+L</button>
          <button type="button" onClick={() => void sendControl({ kind: "videoHotkey", action: "hotkey", keys: ["ctrl", "s"] })}>Ctrl+S</button>
          <button type="button" onClick={() => void sendControl({ kind: "videoKey", action: "key", key: "Escape" })}>Esc</button>
          <span className="remote-keyboard-status">{lastResult}</span>
        </section>
      ) : null}

      {error ? <div className="remote-error">Server: {error}</div> : null}
    </main>
  );
}
