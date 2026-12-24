import {
  callHostFolderList,
  postToHost,
  type HostFolderListEntry,
} from "@/bridge/hostBridge";

export const PLAYBACK_RATES = [0.3, 0.5, 1, 1.5, 2, 3] as const;

const AUTOPLAY_KEY = "pm-viewer-media-autoplay";
const AUTOPLAY_NEXT_KEY = "pm-viewer-media-autoplay-next";
const RATE_KEY = "pm-viewer-media-rate";
const LEGACY_VIDEO_AUTOPLAY_KEY = "pm-viewer-video-autoplay";
const LEGACY_AUDIO_AUTOPLAY_KEY = "pm-viewer-audio-autoplay";

const AUDIO_EXTS = new Set([
  "mp3", "wav", "wave", "flac", "m4a", "aac", "ogg", "oga", "opus", "weba",
  "aif", "aiff", "wma", "alac", "mid", "midi",
]);
const VIDEO_EXTS = new Set([
  "mp4", "m4v", "webm", "mkv", "mov", "avi", "ogv", "ogg", "wmv", "mpg", "mpeg",
  "ts", "m2ts", "mts", "3gp", "3g2", "m3u8", "mpd", "flv",
]);

export type MediaKind = "audio" | "video";

export function formatPlaybackRate(rate: number): string {
  const rounded = PLAYBACK_RATES.find((value) => Math.abs(value - rate) < 0.001) ?? rate;
  return `${rounded}×`;
}

export function nextPlaybackRate(rate: number): number {
  const index = PLAYBACK_RATES.findIndex((value) => Math.abs(value - rate) < 0.001);
  if (index < 0) return 1;
  return PLAYBACK_RATES[(index + 1) % PLAYBACK_RATES.length]!;
}

export function readAutoplayPreference(defaultOn = true): boolean {
  if (typeof window === "undefined") return defaultOn;
  const raw = window.localStorage.getItem(AUTOPLAY_KEY);
  if (raw !== null) return raw === "1";
  const video = window.localStorage.getItem(LEGACY_VIDEO_AUTOPLAY_KEY);
  if (video !== null) return video === "1";
  const audio = window.localStorage.getItem(LEGACY_AUDIO_AUTOPLAY_KEY);
  if (audio !== null) return audio === "1";
  return defaultOn;
}

export function writeAutoplayPreference(value: boolean): void {
  window.localStorage.setItem(AUTOPLAY_KEY, value ? "1" : "0");
}

export function readAutoplayNextPreference(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(AUTOPLAY_NEXT_KEY) === "1";
}

export function writeAutoplayNextPreference(value: boolean): void {
  window.localStorage.setItem(AUTOPLAY_NEXT_KEY, value ? "1" : "0");
}

export function readPlaybackRatePreference(): number {
  if (typeof window === "undefined") return 1;
  const raw = Number(window.localStorage.getItem(RATE_KEY));
  return PLAYBACK_RATES.find((value) => Math.abs(value - raw) < 0.001) ?? 1;
}

export function writePlaybackRatePreference(value: number): void {
  window.localStorage.setItem(RATE_KEY, String(value));
}

function extOf(path: string): string {
  const leaf = path.split(/[/\\]/).pop() ?? path;
  const dot = leaf.lastIndexOf(".");
  if (dot <= 0) return "";
  return leaf.slice(dot + 1).toLowerCase();
}

function matchesKind(path: string, kind: MediaKind): boolean {
  const ext = extOf(path);
  if (kind === "audio") return AUDIO_EXTS.has(ext);
  return VIDEO_EXTS.has(ext);
}

function normalizePath(path: string): string {
  return path.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
}

function samePath(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (normalizePath(a) === normalizePath(b)) return true;
  const leafA = (a.split(/[/\\]/).pop() ?? "").toLowerCase();
  const leafB = (b.split(/[/\\]/).pop() ?? "").toLowerCase();
  return Boolean(leafA) && leafA === leafB;
}

function adjacentEntry(
  entries: HostFolderListEntry[],
  currentPath: string,
  kind: MediaKind,
  delta: -1 | 1,
): HostFolderListEntry | null {
  const files = entries.filter((entry) => !entry.isFolder && matchesKind(entry.path || entry.name, kind));
  if (files.length < 2) return null;
  const index = files.findIndex((entry) => samePath(entry.path || entry.name, currentPath));
  if (index < 0) return delta > 0 ? files[0] ?? null : files[files.length - 1] ?? null;
  return files[(index + delta + files.length) % files.length] ?? null;
}

export async function openAdjacentFolderMedia(
  currentPath: string,
  kind: MediaKind,
  delta: -1 | 1,
): Promise<boolean> {
  const trimmed = currentPath.trim();
  if (!trimmed) return false;
  const listing = await callHostFolderList({ path: trimmed, filesOnly: true });
  if (!listing.ok || !listing.data?.entries?.length) return false;
  const next = adjacentEntry(listing.data.entries, trimmed, kind, delta);
  if (!next?.path || samePath(next.path, trimmed)) return false;
  postToHost({ kind: "openPathInternal", path: next.path });
  return true;
}

export async function openNextFolderMedia(currentPath: string, kind: MediaKind): Promise<boolean> {
  return openAdjacentFolderMedia(currentPath, kind, 1);
}
