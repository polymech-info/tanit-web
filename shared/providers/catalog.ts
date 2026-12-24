import type { ImageModelRow, ProviderModelOption, ProviderOption, ProviderRow, ReplicateCollectionRow } from "./types";

export type ChatRouterRow = {
  id: string;
  label: string;
  defaultModel: string;
  models: string[];
};

export const TANIT_TEXT_MODELS = ["text-fast", "text-deep", "text-free", "text-free-deep"];
export const TANIT_IMAGE_MODELS = [
  "image-vision-deep",
  "image-generation-fast",
  "image-generation-deep",
  "image-vision-free",
  "multimodal-free",
];
export const TANIT_IMAGE_RECOG_MODELS = ["image-vision-deep", "image-vision-free", "multimodal-free"];
export const TANIT_VIDEO_MODELS = ["video-fast", "video-deep"];
export const TANIT_STT_MODELS = ["tanit-speech-to-text", "tanit-speech-to-text-hq"];
export const TANIT_TTS_MODELS = ["tanit-speech-v4", "tanit-speech-turbo", "tanit-speech"];
export const TANIT_AUDIO_PROVIDERS = ["tanit", "elevenlabs", "whisper"] as const;

export const TANIT_STT_MODEL_LABELS: Record<string, string> = {
  "tanit-speech-to-text": "tanit-speech-to-text",
  "tanit-speech-to-text-hq": "tanit-speech-to-text-hq",
};
export const TANIT_TTS_MODEL_LABELS: Record<string, string> = {
  "tanit-speech-v4": "tanit-speech-v4",
  "tanit-speech-turbo": "tanit-speech-turbo",
  "tanit-speech": "tanit-speech",
};

export const AUDIO_PROVIDER_LABELS: Record<string, string> = {
  pixlwiz: "tanit",
  elevenlabs: "ElevenLabs",
  whisper: "Whisper (local)",
};

export type AudioModelRow = { id: string; label: string };

export const ELEVENLABS_STT_MODELS: AudioModelRow[] = [
  { id: "scribe_v2_realtime", label: "Scribe v2 (real-time streaming)" },
];

// Local whisper.cpp ggml filenames. Native pickers list only installed files.
export const WHISPER_STT_MODELS: AudioModelRow[] = [
  { id: "ggml-large-v3-turbo.bin", label: "ggml-large-v3-turbo.bin — recommended (~1.6 GB)" },
  { id: "ggml-medium.en.bin", label: "ggml-medium.en.bin (offline, ~1.5 GB)" },
  { id: "ggml-small.en.bin", label: "ggml-small.en.bin (offline, ~466 MB)" },
  { id: "ggml-base.en.bin", label: "ggml-base.en.bin (offline, ~142 MB)" },
  { id: "ggml-tiny.en.bin", label: "ggml-tiny.en.bin (offline, ~75 MB)" },
  { id: "ggml-medium.bin", label: "ggml-medium.bin — multilingual (~1.5 GB)" },
  { id: "ggml-small.bin", label: "ggml-small.bin — multilingual (~466 MB)" },
  { id: "ggml-base.bin", label: "ggml-base.bin — multilingual (~142 MB)" },
  { id: "ggml-tiny.bin", label: "ggml-tiny.bin — multilingual (~75 MB)" },
];

export const ELEVENLABS_TTS_MODELS: AudioModelRow[] = [
  { id: "eleven_v3", label: "ElevenLabs v3" },
  { id: "eleven_multilingual_v2", label: "Multilingual v2" },
  { id: "eleven_turbo_v2_5", label: "Turbo v2.5 (low latency)" },
  { id: "eleven_flash_v2_5", label: "Flash v2.5 (ultra-fast)" },
];

export const ELEVENLABS_TTS_VOICES: AudioModelRow[] = [
  { id: "tLK6fPv15M0oKv4V3ACR", label: "Sarah — Mature, Reassuring, Confident" },
  { id: "Xb7hH8MSUJpSbSDYk0k2", label: "Alice — Clear, Engaging Educator" },
  { id: "XrExE9yKIg1WjnnlVkGX", label: "Matilda — Knowledgeable, Professional" },
  { id: "onwK4e9ZLuTAKqWW03F9", label: "Daniel — Steady Broadcaster" },
  { id: "nPczCjzI2devNBz1zQrb", label: "Brian — Deep, Resonant and Comforting" },
  { id: "pNInz6obpgDQGcFmaJgB", label: "Adam — Dominant, Firm" },
  { id: "JBFqnCBsd6RMkjVDRZzb", label: "George — Warm, Captivating Storyteller" },
  { id: "cgSgspJ2msm6clMCkdW9", label: "Jessica — Playful, Bright, Warm" },
  { id: "SAz9YHcvj6GT2YYXdXww", label: "River — Relaxed, Neutral, Informative" },
  { id: "TX3LPaxmHKxFdv7VOQHJ", label: "Liam — Energetic, Social Media Creator" },
];

export const CHAT_ROUTERS: ChatRouterRow[] = [
  {
    id: "openrouter",
    label: "OpenRouter (multi-provider)",
    defaultModel: "openai/gpt-4o-mini",
    models: [
      "openai/gpt-4o-mini",
      "openai/gpt-4o",
      "google/gemini-2.0-flash-001",
    ],
  },
  { id: "openai", label: "OpenAI", defaultModel: "gpt-4o-mini", models: ["gpt-4o-mini", "gpt-4o", "o1-mini"] },
  {
    id: "gemini",
    label: "Google Gemini (chat)",
    defaultModel: "gemini-3-pro-image-preview",
    models: ["gemini-3-pro-image-preview", "gemini-2.0-flash", "gemini-1.5-pro"],
  },
  {
    id: "tanit",
    label: "tanit",
    defaultModel: "text-fast",
    models: TANIT_TEXT_MODELS,
  },
];

export function defaultModelForRouterId(routerId: string): string {
  const row = CHAT_ROUTERS.find((r) => r.id === routerId);
  return row ? row.defaultModel : "openai/gpt-4o-mini";
}

export function modelListForRouterId(routerId: string): string[] {
  const row = CHAT_ROUTERS.find((r) => r.id === routerId);
  return row ? row.models : ["openai/gpt-4o-mini"];
}

export function sortAlpha(a: unknown, b: unknown): number {
  return String(a ?? "").localeCompare(String(b ?? ""), undefined, {
    sensitivity: "base",
    numeric: true,
  });
}

export function sortReplicateCollections(cols: ReplicateCollectionRow[]): ReplicateCollectionRow[] {
  if (!Array.isArray(cols) || cols.length === 0) return cols || [];
  return [...cols].sort((x, y) =>
    sortAlpha((x.name || x.slug || "").toString(), (y.name || y.slug || "").toString()),
  );
}

export function sortImageModelRowList(rows: ImageModelRow[]): ImageModelRow[] {
  if (!Array.isArray(rows) || rows.length === 0) return rows || [];
  return [...rows].sort((p, q) => sortAlpha(p.label || p.id, q.label || q.id));
}

export function providerDisplayLabel(row: ProviderRow): string {
  return String(row.label || row.displayName || row.name || row.id || "");
}

export function buildProviderOptions(rows: ProviderRow[]): ProviderOption[] {
  return (rows || [])
    .map((row) => {
      const id = String(row.id || row.name || "").trim();
      return id ? { id, label: providerDisplayLabel(row) || id } : null;
    })
    .filter((row): row is ProviderOption => row != null)
    .sort((a, b) => sortAlpha(a.label || a.id, b.label || b.id));
}

export function buildModelOptionsForProvider(
  providerId: string,
  rows: ProviderRow[],
  runtimeModels: Record<string, ProviderModelOption[]> = {},
): ProviderModelOption[] {
  const dyn = runtimeModels[providerId] || [];
  if (dyn.length) return sortImageModelRowList(dyn);
  const provider = (rows || []).find((row) => String(row.id || row.name || "") === providerId);
  return sortImageModelRowList((provider?.models || []).map((model) => ({ id: model, label: model })));
}

export function buildModelOptionsByProvider(
  rows: ProviderRow[],
  runtimeModels: Record<string, ProviderModelOption[]> = {},
): Record<string, ProviderModelOption[]> {
  const out: Record<string, ProviderModelOption[]> = {};
  for (const row of rows || []) {
    const id = String(row.id || row.name || "").trim();
    if (!id) continue;
    out[id] = buildModelOptionsForProvider(id, rows, runtimeModels);
  }
  return out;
}
