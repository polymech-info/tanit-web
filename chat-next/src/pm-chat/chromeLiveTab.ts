import { isChromeChatHost } from "./chatHost";
import { postHost } from "./hostBridge";

export const CHROME_TAB_SOURCE = "chrome:tab";

type TabShare = {
  stream: MediaStream;
  video: HTMLVideoElement;
  timer: number;
  seq: number;
};

let share: TabShare | null = null;

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

export function stopChromeTabShare(): void {
  if (!share) return;
  window.clearInterval(share.timer);
  stopTracks(share.stream);
  share.video.srcObject = null;
  share = null;
}

function postFrame(video: HTMLVideoElement): void {
  if (!share || video.videoWidth < 2 || video.videoHeight < 2) return;
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1280 / video.videoWidth, 720 / video.videoHeight);
  canvas.width = Math.max(2, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(2, Math.round(video.videoHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  share.seq += 1;
  postHost({ kind: "liveFrame", image: canvas.toDataURL("image/jpeg", 0.7), seq: share.seq });
}

export async function startChromeTabShare(): Promise<boolean> {
  if (!isChromeChatHost()) return false;
  stopChromeTabShare();
  const media = navigator.mediaDevices;
  if (!media?.getDisplayMedia) return false;
  try {
    const stream = await media.getDisplayMedia({
      video: { frameRate: 15, width: 1280, height: 720 },
      audio: false,
      preferCurrentTab: true,
    } as DisplayMediaStreamOptions);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    const timer = window.setInterval(() => postFrame(video), 100);
    share = { stream, video, timer, seq: 0 };
    stream.getVideoTracks()[0]?.addEventListener("ended", () => stopChromeTabShare());
    return true;
  } catch {
    stopChromeTabShare();
    return false;
  }
}
