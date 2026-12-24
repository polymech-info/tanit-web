/**
 * Win32 WebView2: native subtitle file picker (`vw_pick_subtitle_files`).
 * Opens in the current preview file's folder when the host supports it.
 */

import { hasWebviewHost, onHostMessage, postToHost } from "@/bridge/hostBridge";

export type PickedSubtitleFile = {
  name: string;
  type: "vtt" | "srt";
  content: string;
};

function newRequestId(): string {
  return `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** True when the viewer host can show a native subtitle picker. */
export function nativeSubtitlePickAvailable(): boolean {
  return hasWebviewHost();
}

/**
 * Open the native subtitle picker (Win32). Returns an empty array when cancelled.
 * Rejects on host/read errors.
 */
export function pickSubtitleFilesViaHost(): Promise<PickedSubtitleFile[]> {
  if (!hasWebviewHost()) {
    return Promise.reject(new Error("Native subtitle picker unavailable"));
  }

  const id = newRequestId();

  return new Promise((resolve, reject) => {
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const unsubscribe = onHostMessage((data) => {
      if (data.t !== "vw_pick_subtitle_files_result" || data.id !== id) return;
      if (timeout !== undefined) window.clearTimeout(timeout);
      unsubscribe();

      if (data.cancelled === true) {
        resolve([]);
        return;
      }
      if (data.ok !== true) {
        reject(new Error(typeof data.err === "string" ? data.err : "Subtitle picker failed"));
        return;
      }

      const raw = data.files;
      if (!Array.isArray(raw)) {
        resolve([]);
        return;
      }

      const files: PickedSubtitleFile[] = [];
      for (const item of raw) {
        if (!item || typeof item !== "object") continue;
        const rec = item as Record<string, unknown>;
        const name = typeof rec.name === "string" ? rec.name : "";
        const content = typeof rec.content === "string" ? rec.content : "";
        const type = rec.type === "srt" ? "srt" : rec.type === "vtt" ? "vtt" : null;
        if (!name || !content.trim() || !type) continue;
        files.push({ name, type, content });
      }
      resolve(files);
    });

    timeout = window.setTimeout(() => {
      unsubscribe();
      reject(new Error("Subtitle picker timed out"));
    }, 120_000);

    postToHost({ t: "vw_pick_subtitle_files", id });
  });
}
