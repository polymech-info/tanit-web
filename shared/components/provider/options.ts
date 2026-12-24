// Shared provider / router / model option lists.
// Source-of-truth used by the settings UI and by xblox block property pickers.
// Keep in sync with the values recognised by settings_runtime / AudioTools.

export type ProviderOption = {
  id: string;
  label: string;
  /** From OpenRouter catalog `architecture.output_modalities` when available. */
  outputModalities?: string[];
};

// ── Local VLM (llama.cpp) ─────────────────────────────────────────────────────

/** Provider option for local llama.cpp VLM — injected into image / vision / video / ocr slots. */
export const LOCAL_VLM_PROVIDER_OPTION: ProviderOption = { id: "llama", label: "Llama.cpp VLM (local)" };

/** Built-in well-known VLM model ids. Supplements the dynamic catalog from settingsLocalVlmModelsGet. */
export const LOCAL_VLM_MODEL_OPTIONS: ProviderOption[] = [
  { id: "minicpm-v-4-5",     label: "MiniCPM-V 4.5 (vision · ~5.7 GB)" },
  { id: "minicpm-o-4-5",     label: "MiniCPM-o 4.5 (omni / video · ~5.7 GB)" },
  { id: "paddleocr-vl-1-5",  label: "PaddleOCR-VL 1.5 (OCR specialist · ~1.7 GB)" },
];

/** Provider options for media slots that support local VLM generation / analysis. */
export const MEDIA_PROVIDER_LOCAL_OPTIONS: ProviderOption[] = [
  LOCAL_VLM_PROVIDER_OPTION,
];

// ── Image generation providers + models ───────────────────────────────────────

export const IMAGE_PROVIDER_OPTIONS: ProviderOption[] = [
  { id: "tanit",      label: "Tanit" },
  { id: "google",     label: "Google (Imagen)" },
  { id: "openai",     label: "OpenAI (direct)" },
  { id: "openrouter", label: "OpenRouter" },
  { id: "replicate",  label: "Replicate" },
  { id: "llama",      label: "Llama.cpp VLM (local)" },
];

export const IMAGE_MODEL_OPTIONS: Record<string, ProviderOption[]> = {
  tanit: [
    { id: "image-generation-fast", label: "image-generation-fast" },
    { id: "image-generation-deep", label: "image-generation-deep" },
  ],
  pixlwiz: [
    { id: "image-generation-fast", label: "image-generation-fast" },
    { id: "image-generation-deep", label: "image-generation-deep" },
  ],
  google: [
    { id: "imagen-4.0-generate-preview-06-06", label: "Imagen 4 Preview" },
    { id: "imagen-3.0-generate-002",           label: "Imagen 3" },
    { id: "imagen-3.0-fast-generate-001",      label: "Imagen 3 Fast" },
  ],
  openai: [
    { id: "gpt-image-1", label: "GPT Image 1 (gpt-image-1)" },
    { id: "dall-e-3",    label: "DALL-E 3" },
    { id: "dall-e-2",    label: "DALL-E 2" },
  ],
  openrouter: [
    { id: "google/gemini-2.5-flash-image", label: "Gemini 2.5 Flash Image" },
    { id: "google/gemini-3-pro-image-preview", label: "Gemini 3 Pro Image" },
    { id: "black-forest-labs/flux.2-pro", label: "FLUX.2 Pro" },
    { id: "openai/gpt-5-image-mini", label: "GPT-5 Image Mini" },
    { id: "bytedance/seedream-4.5", label: "Seedream 4.5" },
  ],
  replicate: [],
  llama: LOCAL_VLM_MODEL_OPTIONS,
};

// ── Vision / image-recognition providers + models ─────────────────────────────

export const VISION_PROVIDER_OPTIONS: ProviderOption[] = [
  { id: "tanit",      label: "Tanit" },
  { id: "google",     label: "Google (Gemini)" },
  { id: "openai",     label: "OpenAI (GPT-4o)" },
  { id: "openrouter", label: "OpenRouter" },
  { id: "replicate",  label: "Replicate" },
  { id: "llama",      label: "Llama.cpp VLM (local)" },
];

export const VISION_MODEL_OPTIONS: Record<string, ProviderOption[]> = {
  tanit: [
    { id: "image-vision-fast", label: "image-vision-fast" },
    { id: "image-vision-deep", label: "image-vision-deep" },
    { id: "image-vision-free", label: "image-vision-free" },
    { id: "multimodal-free",   label: "multimodal-free" },
  ],
  pixlwiz: [
    { id: "image-vision-fast", label: "image-vision-fast" },
    { id: "image-vision-deep", label: "image-vision-deep" },
    { id: "image-vision-free", label: "image-vision-free" },
    { id: "multimodal-free",   label: "multimodal-free" },
  ],
  google: [
    { id: "gemini-2.5-pro",   label: "Gemini 2.5 Pro" },
    { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
    { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash" },
  ],
  openai: [
    { id: "gpt-4.1",       label: "GPT-4.1" },
    { id: "gpt-4o",        label: "GPT-4o" },
    { id: "gpt-4o-mini",   label: "GPT-4o mini" },
  ],
  openrouter: [
    { id: "openai/gpt-4o", label: "GPT-4o" },
    { id: "google/gemini-2.5-flash", label: "Gemini 2.5 Flash" },
    { id: "anthropic/claude-sonnet-4", label: "Claude Sonnet 4" },
  ],
  replicate: [],
  llama: LOCAL_VLM_MODEL_OPTIONS,
};

/** Model options for a given image-generation provider id. */
export function imageModelOptions(provider: string): ProviderOption[] {
  return IMAGE_MODEL_OPTIONS[provider] ?? IMAGE_MODEL_OPTIONS.tanit;
}

/** Model options for a given vision/recognition provider id. */
export function visionModelOptions(provider: string): ProviderOption[] {
  return VISION_MODEL_OPTIONS[provider] ?? VISION_MODEL_OPTIONS.tanit;
}

// ── Video generation providers + models ───────────────────────────────────────

export const VIDEO_PROVIDER_OPTIONS: ProviderOption[] = [
  { id: "tanit",      label: "Tanit" },
  { id: "google",     label: "Google (Veo)" },
  { id: "openrouter", label: "OpenRouter" },
  { id: "replicate",  label: "Replicate" },
  { id: "llama",      label: "Llama.cpp VLM (local)" },
];

export const VIDEO_MODEL_OPTIONS: Record<string, ProviderOption[]> = {
  pixlwiz: [
    { id: "video-fast", label: "video-fast" },
    { id: "video-deep", label: "video-deep" },
  ],
  tanit: [
    { id: "video-fast", label: "video-fast" },
    { id: "video-deep", label: "video-deep" },
  ],
  google: [
    { id: "veo-2", label: "Veo 2" },
  ],
  openrouter: [
    { id: "google/veo-3.1-fast-generate-preview", label: "Veo 3.1 Fast" },
    { id: "google/veo-3.1-generate-preview", label: "Veo 3.1" },
    { id: "google/veo-3-fast-generate-preview", label: "Veo 3 Fast" },
    { id: "google/veo-3-generate-preview", label: "Veo 3" },
    { id: "google/veo-2", label: "Veo 2" },
  ],
  replicate: [],
  llama: LOCAL_VLM_MODEL_OPTIONS.filter((m) => /omni|video/i.test(m.label)),
};

/** Model options for a given video-generation provider id. */
export function videoModelOptions(provider: string): ProviderOption[] {
  return VIDEO_MODEL_OPTIONS[provider] ?? VIDEO_MODEL_OPTIONS.tanit;
}

/** Cloud provider ids allowed per media slot (credential rows are filtered to these). */
export const MEDIA_CLOUD_PROVIDER_IDS: Record<"image" | "vision" | "video" | "ocr", readonly string[]> = {
  image: ["tanit", "google", "openai", "openrouter", "replicate"],
  vision: ["tanit", "google", "openai", "openrouter", "replicate"],
  video: ["tanit", "google", "openrouter", "replicate"],
  ocr: ["tanit", "google", "openai", "openrouter", "replicate"],
};

export type MediaCloudProviderSlot = keyof typeof MEDIA_CLOUD_PROVIDER_IDS;

export function mediaCloudProviderIds(slot: MediaCloudProviderSlot): readonly string[] {
  return MEDIA_CLOUD_PROVIDER_IDS[slot];
}

const OPENROUTER_IMAGE_RE = /image|imagen|flux|dall-?e|sdxl|stable-diffusion|ideogram|recraft|seedream|hidream|nano-banana|gpt-image|midjourney|playground|photon|kolors|qwen-image|hunyuan-image|riverflow|sourceful|black-forest|bfl[/.]|bytedance\/seed/i;
const OPENROUTER_VIDEO_RE = /video|veo|kling|runway|luma|sora|wan[-/]|minimax-video|pika|seedance/i;
const OPENROUTER_VISION_RE = /vision|gpt-4o|gpt-5|gemini|claude|llava|qwen-vl|pixtral|llama-4|scout|flash/i;

function catalogHaystack(option: ProviderOption): string {
  return `${option.id} ${option.label ?? ""}`;
}

function hasOutputModality(option: ProviderOption, modality: string): boolean {
  const want = modality.trim().toLowerCase();
  if (!want) return false;
  return (option.outputModalities || []).some((m) => m.trim().toLowerCase() === want);
}

function openRouterModelMatchesSlot(option: ProviderOption, slot: string): boolean {
  if (slot === "image")
    return hasOutputModality(option, "image") || OPENROUTER_IMAGE_RE.test(catalogHaystack(option));
  if (slot === "video")
    return hasOutputModality(option, "video") || OPENROUTER_VIDEO_RE.test(catalogHaystack(option));
  if (slot === "vision")
    return hasOutputModality(option, "image") || hasOutputModality(option, "text")
      || OPENROUTER_VISION_RE.test(catalogHaystack(option));
  return true;
}

/**
 * Narrow a live OpenRouter catalog to the media slot being edited.
 * If nothing matches, return the full list so the typeahead is never empty.
 */
const OPENAI_IMAGE_RE = /dall-?e|gpt-image|chatgpt-image/i;

export function filterMediaCatalogModels(
  models: ProviderOption[],
  provider: string,
  slot: string,
): ProviderOption[] {
  if (models.length === 0) return models;
  if (provider === "openai" && slot === "image") {
    const hit = models.filter((model) => OPENAI_IMAGE_RE.test(catalogHaystack(model)));
    return hit.length ? hit : models;
  }
  if (provider !== "openrouter") return models;
  const hit = models.filter((model) => openRouterModelMatchesSlot(model, slot));
  return hit.length ? hit : models;
}

/** Provider options for the OCR slot (local + future ONNX pipeline). */
export const OCR_PROVIDER_OPTIONS: ProviderOption[] = [
  { id: "",       label: "(inherit from Recognition)" },
  LOCAL_VLM_PROVIDER_OPTION,
  { id: "onnx",   label: "ONNX PaddleOCR (local pipeline)" },
];

/** `pdf md --provider` values. llama and vlm are the same engine; paddle and onnx are the ONNX pipeline. */
export const PDF_OCR_PROVIDER_OPTIONS: ProviderOption[] = [
  { id: "llama",  label: "Llama.cpp VLM (llama)" },
  { id: "vlm",    label: "Llama.cpp VLM (vlm)" },
  { id: "paddle", label: "PaddleOCR (paddle)" },
  { id: "onnx",   label: "PaddleOCR (onnx)" },
];

// ── LLM routers ───────────────────────────────────────────────────────────────

export const ROUTER_OPTIONS: ProviderOption[] = [
  { id: "tanit",     label: "tanit" },
  { id: "openrouter",  label: "OpenRouter" },
  { id: "openai",      label: "OpenAI" },
  { id: "gemini",      label: "Google Gemini" },
  { id: "llama",       label: "Llama.cpp (local)" },
  { id: "custom",      label: "Custom (OpenAI-compatible)" },
];

/** OpenAI-compatible hosts the Custom router can point at (base URL presets). */
export type CustomEndpointPreset = {
  id: string;
  label: string;
  baseUrl: string;
  group: "local" | "cloud";
};

export const CUSTOM_ENDPOINT_PRESETS: CustomEndpointPreset[] = [
  { id: "ollama",   label: "Ollama",           baseUrl: "http://localhost:11434/v1",              group: "local" },
  { id: "unsloth",  label: "Unsloth Studio",   baseUrl: "http://localhost:8888/v1",               group: "local" },
  { id: "llamacpp", label: "llama.cpp server", baseUrl: "http://127.0.0.1:8080/v1",               group: "local" },
  { id: "lmstudio", label: "LM Studio",        baseUrl: "http://127.0.0.1:1234/v1",               group: "local" },
  { id: "vllm",     label: "vLLM",             baseUrl: "http://localhost:8000/v1",               group: "local" },
  { id: "groq",     label: "Groq",             baseUrl: "https://api.groq.com/openai/v1",         group: "cloud" },
  { id: "fireworks",label: "Fireworks",        baseUrl: "https://api.fireworks.ai/inference/v1",  group: "cloud" },
  { id: "together", label: "Together",         baseUrl: "https://api.together.xyz/v1",            group: "cloud" },
  { id: "deepseek", label: "DeepSeek",         baseUrl: "https://api.deepseek.com/v1",            group: "cloud" },
  { id: "xai",      label: "xAI",              baseUrl: "https://api.x.ai/v1",                    group: "cloud" },
  { id: "mistral",  label: "Mistral",          baseUrl: "https://api.mistral.ai/v1",              group: "cloud" },
  { id: "cerebras", label: "Cerebras",         baseUrl: "https://api.cerebras.ai/v1",             group: "cloud" },
];

function normalizeCustomEndpointUrl(url: string): string {
  return url.trim().replace(/\/+$/, "").toLowerCase();
}

/** Empty string means the current URL is not a known preset. */
export function matchCustomEndpointPreset(baseUrl: string): string {
  const n = normalizeCustomEndpointUrl(baseUrl);
  if (!n) return "";
  return CUSTOM_ENDPOINT_PRESETS.find((p) => normalizeCustomEndpointUrl(p.baseUrl) === n)?.id ?? "";
}

// ── Realtime routers + models ─────────────────────────────────────────────────

// Providers that expose a /realtime WebSocket endpoint:
// openai -> wss://api.openai.com/v1/realtime
// pixlwiz -> wss://<proxy>/realtime
// custom -> user-supplied base URL stripped of /v1 and appended with /realtime
export const REALTIME_ROUTER_OPTIONS: ProviderOption[] = [
  { id: "openai",  label: "OpenAI (direct)" },
  { id: "tanit", label: "Tanit (proxy)" },
  { id: "custom",  label: "Custom endpoint" },
];

export const REALTIME_MODEL_OPTIONS: Record<string, ProviderOption[]> = {
  openai: [
    { id: "gpt-realtime",                 label: "gpt-realtime (GA)" },
    { id: "gpt-realtime-mini",            label: "gpt-realtime-mini (GA)" },
    { id: "gpt-4o-realtime-preview",      label: "gpt-4o-realtime-preview (legacy)" },
    { id: "gpt-4o-mini-realtime-preview", label: "gpt-4o-mini-realtime-preview (legacy)" },
  ],
  pixlwiz: [
    { id: "tanit-realtime", label: "Tanit Realtime" },
  ],
  custom: [],
};

// GPT-Live routers share the Realtime credential rows. The model ids differ:
// OpenAI takes gpt-live-1.2; the Tanit proxy takes the tanit-live alias.
export const LIVE_ROUTER_OPTIONS: ProviderOption[] = REALTIME_ROUTER_OPTIONS;

export const LIVE_MODEL_OPTIONS: Record<string, ProviderOption[]> = {
  openai: [
    { id: "gpt-live-1.2", label: "gpt-live-1.2" },
  ],
  tanit: [
    { id: "tanit-live", label: "Tanit Live" },
  ],
  pixlwiz: [
    { id: "tanit-live", label: "Tanit Live" },
  ],
  custom: [],
};

export const LIVE_DELEGATION_OPTIONS: ProviderOption[] = [
  { id: "client", label: "Client (this app)" },
  { id: "responses", label: "Responses (OpenAI backend)" },
];

export const LIVE_EAGERNESS_OPTIONS: ProviderOption[] = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
];

// Built-in OpenAI Realtime voices. marin/cedar are the highest quality.
export const REALTIME_VOICE_OPTIONS: ProviderOption[] = [
  { id: "marin",   label: "marin (recommended)" },
  { id: "cedar",   label: "cedar (recommended)" },
  { id: "alloy",   label: "alloy" },
  { id: "ash",     label: "ash" },
  { id: "ballad",  label: "ballad" },
  { id: "coral",   label: "coral" },
  { id: "echo",    label: "echo" },
  { id: "sage",    label: "sage" },
  { id: "shimmer", label: "shimmer" },
  { id: "verse",   label: "verse" },
];

// ── STT providers + models ────────────────────────────────────────────────────

export const OPENAI_TTS_VOICE_OPTIONS: ProviderOption[] = [
  { id: "coral",   label: "coral" },
  { id: "alloy",   label: "alloy" },
  { id: "ash",     label: "ash" },
  { id: "ballad",  label: "ballad" },
  { id: "echo",    label: "echo" },
  { id: "fable",   label: "fable" },
  { id: "onyx",    label: "onyx" },
  { id: "nova",    label: "nova" },
  { id: "sage",    label: "sage" },
  { id: "shimmer", label: "shimmer" },
  { id: "verse",   label: "verse" },
  { id: "marin",   label: "marin" },
  { id: "cedar",   label: "cedar" },
];

export const STT_PROVIDER_OPTIONS: ProviderOption[] = [
  { id: "tanit",    label: "Tanit" },
  { id: "openai",   label: "OpenAI (direct)" },
  { id: "openrouter", label: "OpenRouter" },
  { id: "elevenlabs", label: "ElevenLabs (direct)" },
  { id: "whisper",    label: "Whisper (local, offline)" },
  { id: "windows",    label: "Windows Speech" },
];

export const STT_MODEL_OPTIONS: Record<string, ProviderOption[]> = {
  tanit: [
    { id: "tanit-speech-to-text", label: "tanit-speech-to-text" },
    { id: "tanit-speech-to-text-hq", label: "tanit-speech-to-text-hq" },
  ],
  openai: [
    { id: "gpt-4o-mini-transcribe", label: "GPT-4o Mini Transcribe" },
    { id: "gpt-4o-transcribe", label: "GPT-4o Transcribe" },
    { id: "whisper-1", label: "Whisper" },
  ],
  pixlwiz: [
    { id: "tanit-speech-to-text", label: "tanit-speech-to-text" },
    { id: "tanit-speech-to-text-hq", label: "tanit-speech-to-text-hq" },
  ],
  openrouter: [
    { id: "openai/whisper-large-v3-turbo", label: "Whisper Large V3 Turbo" },
    { id: "openai/whisper-large-v3", label: "Whisper Large V3" },
    { id: "openai/gpt-4o-mini-transcribe", label: "GPT-4o Mini Transcribe" },
    { id: "deepgram/nova-3", label: "Deepgram Nova-3" },
    { id: "google/chirp-3", label: "Google Chirp 3" },
  ],
  elevenlabs: [{ id: "scribe_v2_realtime",      label: "Scribe v2 (real-time streaming)" }],
  // Local whisper.cpp ggml filenames. Native xblox/settings pickers list only
  // files that exist under ${MODELS_DIR}; this is the offline fallback.
  whisper: [
    { id: "ggml-large-v3-turbo.bin", label: "ggml-large-v3-turbo.bin — recommended (~1.6 GB)" },
    { id: "ggml-medium.en.bin",      label: "ggml-medium.en.bin (offline, ~1.5 GB)" },
    { id: "ggml-medium.bin",         label: "ggml-medium.bin — multilingual (~1.5 GB)" },
    { id: "ggml-small.en.bin",       label: "ggml-small.en.bin (offline, ~466 MB)" },
    { id: "ggml-small.bin",          label: "ggml-small.bin — multilingual (~466 MB)" },
    { id: "ggml-base.en.bin",        label: "ggml-base.en.bin (offline, ~142 MB)" },
    { id: "ggml-base.bin",           label: "ggml-base.bin — multilingual (~142 MB)" },
    { id: "ggml-tiny.en.bin",        label: "ggml-tiny.en.bin (offline, ~75 MB)" },
    { id: "ggml-tiny.bin",           label: "ggml-tiny.bin — multilingual (~75 MB)" },
  ],
};

// ── TTS providers + models ────────────────────────────────────────────────────

export const TTS_PROVIDER_OPTIONS: ProviderOption[] = [
  { id: "tanit",      label: "Tanit" },
  { id: "openai",     label: "OpenAI (direct)" },
  { id: "openrouter", label: "OpenRouter" },
  { id: "elevenlabs", label: "ElevenLabs (direct)" },
  { id: "vibevoice",  label: "VibeVoice (local, offline)" },
  { id: "moss",       label: "MOSS-TTS-Nano (local, offline)" },
  { id: "windows",    label: "Windows Voice" },
];

export const TTS_MODEL_OPTIONS: Record<string, ProviderOption[]> = {
  // Fallback when tanit-models-cache.json has not loaded. Order matches `tanit-cli llm` / audio tts help.
  tanit: [
    { id: "tanit-speech-v4",    label: "tanit-speech-v4" },
    { id: "tanit-speech-turbo", label: "tanit-speech-turbo" },
    { id: "tanit-speech",       label: "tanit-speech" },
  ],
  pixlwiz: [
    { id: "tanit-speech-v4",    label: "tanit-speech-v4" },
    { id: "tanit-speech-turbo", label: "tanit-speech-turbo" },
    { id: "tanit-speech",       label: "tanit-speech" },
  ],
  openai: [
    { id: "gpt-4o-mini-tts", label: "GPT-4o Mini TTS" },
    { id: "tts-1", label: "TTS-1" },
    { id: "tts-1-hd", label: "TTS-1 HD" },
  ],
  openrouter: [
    { id: "x-ai/grok-voice-tts-1.0", label: "Grok Voice TTS 1.0" },
    { id: "mistralai/voxtral-mini-tts-2603", label: "Voxtral Mini TTS" },
    { id: "hexgrad/kokoro-82m", label: "Kokoro 82M" },
    { id: "deepgram/flux-tts:free", label: "Deepgram Flux TTS (free)" },
    { id: "google/gemini-3.1-flash-tts-preview", label: "Gemini 3.1 Flash TTS" },
  ],
  elevenlabs: [
    { id: "eleven_v3",                label: "ElevenLabs v3" },
    { id: "eleven_multilingual_v2",   label: "Multilingual v2" },
    { id: "eleven_turbo_v2_5",        label: "Turbo v2.5 (low latency)" },
    { id: "eleven_flash_v2_5",        label: "Flash v2.5 (ultra-fast)" },
  ],
  // VibeVoice uses GGUF model paths, not model IDs.
  // The model path is configured separately in vibevoice_model.
  vibevoice: [
    { id: "vibevoice-realtime-0.5B-q8_0", label: "VibeVoice Realtime 0.5B (q8, ~600 MB)" },
    { id: "vibevoice-1.5B-q8_0",          label: "VibeVoice 1.5B voice-clone (q8, ~1.8 GB)" },
  ],
  moss: [
    { id: "moss-tts-nano", label: "MOSS-TTS-Nano 100M (local GGUF bundle)" },
  ],
};

// ── VibeVoice voices (realtime-0.5B built-in voices) ─────────────────────────
// These are the .gguf voice files that ship with the realtime-0.5B download.

export const VIBEVOICE_VOICE_OPTIONS: ProviderOption[] = [
  { id: "voice-en-Carter_man",   label: "Carter (en, male)" },
  { id: "voice-en-Scarlett_woman", label: "Scarlett (en, female)" },
  { id: "voice-en-David_man",    label: "David (en, male)" },
  { id: "voice-en-Emily_woman",  label: "Emily (en, female)" },
  { id: "voice-zh-Xiaoming_man",  label: "Xiaoming (zh, male)" },
  { id: "voice-zh-Xiaoyan_woman", label: "Xiaoyan (zh, female)" },
];

// ── TTS voices (ElevenLabs) ───────────────────────────────────────────────────

export const ELEVENLABS_VOICE_OPTIONS: ProviderOption[] = [
  { id: "tLK6fPv15M0oKv4V3ACR", label: "Sarah" },
  { id: "Xb7hH8MSUJpSbSDYk0k2", label: "Alice" },
  { id: "XrExE9yKIg1WjnnlVkGX", label: "Matilda" },
  { id: "onwK4e9ZLuTAKqWW03F9", label: "Daniel" },
  { id: "nPczCjzI2devNBz1zQrb", label: "Brian" },
  { id: "pNInz6obpgDQGcFmaJgB", label: "Adam" },
  { id: "JBFqnCBsd6RMkjVDRZzb", label: "George" },
  { id: "cgSgspJ2msm6clMCkdW9", label: "Jessica" },
  { id: "SAz9YHcvj6GT2YYXdXww", label: "River" },
  { id: "TX3LPaxmHKxFdv7VOQHJ", label: "Liam" },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Model options for a given STT provider id (falls back to Tanit list). */
export function sttModelOptions(provider: string): ProviderOption[] {
  return STT_MODEL_OPTIONS[provider] ?? STT_MODEL_OPTIONS.tanit;
}

/** Model options for a given TTS provider id (falls back to Tanit list). */
export function ttsModelOptions(provider: string): ProviderOption[] {
  return TTS_MODEL_OPTIONS[provider] ?? TTS_MODEL_OPTIONS.tanit;
}

const OPENROUTER_TTS_VOICES: Record<string, ProviderOption[]> = {
  "x-ai/grok-voice-tts-1.0": [
    { id: "eve", label: "Eve" },
    { id: "ara", label: "Ara" },
    { id: "rex", label: "Rex" },
    { id: "sal", label: "Sal" },
    { id: "leo", label: "Leo" },
  ],
  "mistralai/voxtral-mini-tts-2603": [
    { id: "en_paul_neutral", label: "Paul (neutral)" },
    { id: "en_paul_cheerful", label: "Paul (cheerful)" },
  ],
  "hexgrad/kokoro-82m": [
    { id: "af_heart", label: "Heart" },
    { id: "af_bella", label: "Bella" },
    { id: "am_adam", label: "Adam" },
  ],
  "deepgram/flux-tts:free": [
    { id: "flux-alexis-en", label: "Alexis" },
    { id: "flux-bruce-en", label: "Bruce" },
  ],
  "google/gemini-3.1-flash-tts-preview": [
    { id: "Kore", label: "Kore" },
    { id: "Puck", label: "Puck" },
    { id: "Charon", label: "Charon" },
  ],
};

/** Voices for the active TTS provider. OpenRouter voices depend on the model slug. */
export function ttsVoiceOptions(provider: string, model = ""): ProviderOption[] {
  if (provider === "openai") return OPENAI_TTS_VOICE_OPTIONS;
  if (provider === "openrouter")
    return OPENROUTER_TTS_VOICES[model] ?? OPENROUTER_TTS_VOICES["x-ai/grok-voice-tts-1.0"];
  if (provider === "tanit") {
    if (!model || model === "tanit-speech")
      return OPENROUTER_TTS_VOICES["x-ai/grok-voice-tts-1.0"];
    return ELEVENLABS_VOICE_OPTIONS;
  }
  if (provider === "elevenlabs")
    return ELEVENLABS_VOICE_OPTIONS;
  return [];
}

/** Strip path / `ggml-` / `.bin` so `base.en` and `ggml-base.en.bin` compare equal. */
export function whisperModelKey(idOrFile: string): string {
  let name = idOrFile.trim().toLowerCase();
  const slash = Math.max(name.lastIndexOf("/"), name.lastIndexOf("\\"));
  if (slash >= 0) name = name.slice(slash + 1);
  if (name.endsWith(".bin")) name = name.slice(0, -4);
  if (name.startsWith("ggml-")) name = name.slice(5);
  while (name.startsWith("-")) name = name.slice(1);
  return name;
}

export function whisperModelIdsEqual(a: string, b: string): boolean {
  const ka = whisperModelKey(a);
  const kb = whisperModelKey(b);
  return !!ka && ka === kb;
}

/** Prefer an installed/fallback filename when `idOrFile` is a short whisper id. */
export function resolveWhisperModelId(idOrFile: string, options: ProviderOption[]): string {
  const want = idOrFile.trim();
  if (!want) return want;
  const match = options.find((option) => whisperModelIdsEqual(option.id, want));
  return match?.id || want;
}

/** Agent backend options stored on chat presets (`runner` field). */
export const AGENT_RUNNER_OPTIONS: ProviderOption[] = [
  { id: "native", label: "Native (in-app agent)" },
  { id: "claude-code", label: "Claude Code" },
  { id: "codex", label: "Codex" },
  // { id: "cursor", label: "Cursor Agent" }, // incomplete; keep for later
];
