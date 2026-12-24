import { hasWebProviderHost, postHost } from "./hostBridge";
import { usePmChatStore } from "./pmChatStore";

export function composerTakeSnapshot(): void {
  const store = usePmChatStore.getState();
  if (!hasWebProviderHost() || store.videoSnapBusy) return;
  store.setVideoSnapBusy(true);
  postHost({ kind: "videoSnapshot" });
}

export function composerSpeakStop(): void {
  usePmChatStore.getState().endSpeak();
  if (!hasWebProviderHost()) return;
  postHost({ kind: "speakStop" });
}

export function composerSpeakPause(): void {
  if (!hasWebProviderHost()) return;
  postHost({ kind: "speakPause" });
}

export function composerSpeakResume(): void {
  if (!hasWebProviderHost()) return;
  postHost({ kind: "speakResume" });
}

export function composerToggleStt(): void {
  if (!hasWebProviderHost()) return;
  const store = usePmChatStore.getState();
  const realtimeActive = store.realtimeStatus === "live" || store.realtimeStatus === "connecting";
  if (realtimeActive) {
    const nextLatched = !store.realtimePttLatched;
    store.setRealtimePushToTalkHeld(nextLatched, nextLatched);
    postHost({ kind: "realtimePushToTalk", held: nextLatched, latched: nextLatched, finishInputTurn: false });
    return;
  }
  if (store.sttRecording) {
    store.setSttRecording(false);
    store.setSttPartial("");
    postHost({ kind: "sttStop" });
    return;
  }
  store.setSttRecording(true);
  postHost({ kind: "sttStart" });
}

export function composerToggleRealtime(): void {
  if (!hasWebProviderHost()) return;
  usePmChatStore.getState().toggleRealtime();
}

export function composerToggleLive(): void {
  if (!hasWebProviderHost()) return;
  const store = usePmChatStore.getState();
  if (store.liveStatus === "live" || store.liveStatus === "connecting") {
    store.stopLive();
    return;
  }
  store.openLivePicker();
}
