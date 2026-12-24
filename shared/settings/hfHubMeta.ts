/** Hub model_info fields Unsloth's Model Hub reads (`GET /api/models/{id}`). */

export type HfCapabilityKey =
  | "vision"
  | "audio"
  | "tools"
  | "reasoning"
  | "code"
  | "embedding"
  | "diffusion"
  | "multilingual"
  | "conversational";

export type HfCapability = {
  key: HfCapabilityKey;
  label: string;
};

export type HfHubMeta = {
  repoId: string;
  owner: string;
  title: string;
  pipelineTag: string;
  taskLabel: string;
  downloads: number;
  downloadsAllTime?: number;
  likes: number;
  tags: string[];
  author?: string;
  libraryName?: string;
  libraryLabel?: string;
  license: string;
  baseModel?: string;
  createdAt?: string;
  lastModified?: string;
  totalParams?: number;
  paramsLabel: string;
  gated?: boolean | string;
  private?: boolean;
  languages: string[];
  capabilities: HfCapability[];
};

const VISION_TAGS = new Set([
  "vision", "vision-language", "image-text-to-text", "image-to-text",
  "visual-question-answering", "multimodal", "vlm", "llava",
]);
const AUDIO_TAGS = new Set([
  "audio", "audio-text-to-text", "automatic-speech-recognition",
  "text-to-speech", "asr", "tts",
]);
const TOOL_TAGS = new Set(["tool-use", "tools", "tool-calling", "function-calling", "agent"]);
const REASONING_TAGS = new Set(["reasoning", "thinking", "chain-of-thought"]);
const CODE_TAGS = new Set(["code", "code-generation", "code-completion"]);
const CONVERSATIONAL_TAGS = new Set(["conversational", "chat", "chatbot", "text-generation-inference"]);
const EMBEDDING_TAGS = new Set(["sentence-similarity", "feature-extraction", "text-ranking"]);
const DIFFUSION_TAGS = new Set(["text-to-image", "image-to-image", "text-to-video", "diffusers"]);

function asString(value: unknown): string {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function asTags(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((tag): tag is string => typeof tag === "string" && Boolean(tag.trim()))
    : [];
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function lowerSet(values: string[]): Set<string> {
  return new Set(values.map((value) => value.toLowerCase()));
}

function hasAny(tagSet: Set<string>, pipeline: string, needles: ReadonlySet<string>): boolean {
  for (const needle of needles) {
    if (tagSet.has(needle)) return true;
  }
  return Boolean(pipeline && needles.has(pipeline));
}

export function detectCapabilities(tags: string[], pipelineTag: string, modelId: string): HfCapability[] {
  const tagSet = lowerSet(tags);
  const pipeline = pipelineTag.toLowerCase();
  const id = modelId.toLowerCase();
  const out: HfCapability[] = [];
  if (hasAny(tagSet, pipeline, VISION_TAGS) || /vision|multimodal|vlm|llava|qwen2[-_]?vl/.test(id)) {
    out.push({ key: "vision", label: "Vision" });
  }
  if (hasAny(tagSet, pipeline, AUDIO_TAGS) || /whisper|speech|tts|asr/.test(id)) {
    out.push({ key: "audio", label: "Audio" });
  }
  if (hasAny(tagSet, pipeline, TOOL_TAGS) || /tool[-_]use|function[-_]call/.test(id)) {
    out.push({ key: "tools", label: "Tool use" });
  }
  if (hasAny(tagSet, pipeline, REASONING_TAGS) || /think|reason|qwq|deepseek[-_]?r/.test(id)) {
    out.push({ key: "reasoning", label: "Reasoning" });
  }
  if (hasAny(tagSet, pipeline, CODE_TAGS) || /(?:^|[-_/])coder(?:[-_/]|$)|starcoder|codellama/.test(id)) {
    out.push({ key: "code", label: "Code" });
  }
  if (hasAny(tagSet, pipeline, CONVERSATIONAL_TAGS) || /(?:^|[-_/])conversational(?:[-_/]|$)/.test(id)) {
    out.push({ key: "conversational", label: "Conversational" });
  }
  if (hasAny(tagSet, pipeline, EMBEDDING_TAGS) || /embed|bge[-_]|e5[-_]|gte[-_]/.test(id)) {
    out.push({ key: "embedding", label: "Embeddings" });
  }
  if (hasAny(tagSet, pipeline, DIFFUSION_TAGS) || /stable[-_]?diffusion|\bflux\b/.test(id)) {
    out.push({ key: "diffusion", label: "Image generation" });
  }
  const langs = parseLanguageTags(tags);
  if (tagSet.has("multilingual") || langs.length >= 3) {
    out.push({ key: "multilingual", label: "Multilingual" });
  }
  return out;
}

export function detectLicense(tags: string[], cardData?: Record<string, unknown>): string {
  const tagged = tags.find((tag) => tag.startsWith("license:"));
  if (tagged) return tagged.slice("license:".length);
  return asString(cardData?.license) || "N/A";
}

export function detectBaseModel(tags: string[], cardData?: Record<string, unknown>): string {
  let quantized = "";
  for (const tag of tags) {
    if (!tag.startsWith("base_model:")) continue;
    const value = tag.slice("base_model:".length).trim();
    if (!value) continue;
    if (value.startsWith("quantized:")) {
      quantized ||= value.slice("quantized:".length).trim();
      continue;
    }
    return value;
  }
  const fromCard = cardData?.base_model;
  if (typeof fromCard === "string" && fromCard.trim()) return fromCard.trim();
  if (Array.isArray(fromCard)) {
    const first = fromCard.find((item) => typeof item === "string" && item.trim());
    if (typeof first === "string") return first.trim();
  }
  return quantized;
}

export function parseLanguageTags(tags: string[]): string[] {
  const langs: string[] = [];
  for (const tag of tags) {
    if (!tag.startsWith("language:")) continue;
    const code = tag.slice("language:".length).trim();
    if (code && !langs.includes(code)) langs.push(code);
  }
  return langs;
}

export function formatPipelineTag(tag: string): string {
  if (!tag) return "General";
  return tag
    .split(/[-_]/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function formatLibrary(name: string): string {
  if (!name) return "N/A";
  if (name === "transformers") return "Transformers";
  if (name === "gguf") return "GGUF";
  return name;
}

export function formatCompact(value: number | undefined): string {
  if (value == null || !Number.isFinite(value)) return "N/A";
  if (value < 1000) return String(Math.round(value));
  if (value < 1_000_000) return `${(value / 1000).toFixed(value < 10_000 ? 1 : 0)}K`;
  if (value < 1_000_000_000) return `${(value / 1_000_000).toFixed(value < 10_000_000 ? 1 : 0)}M`;
  return `${(value / 1_000_000_000).toFixed(value < 10_000_000_000 ? 1 : 0)}B`;
}

export function formatParamCount(total: number | undefined, repoId = ""): string {
  if (total && total > 0) {
    const billions = total / 1_000_000_000;
    if (billions >= 1) {
      return `${billions >= 100 ? Math.round(billions) : Number(billions.toFixed(billions >= 10 ? 0 : 1))}B`;
    }
    return `${Math.round(total / 1_000_000)}M`;
  }
  const match = repoId.match(/(\d+(?:\.\d+)?)\s*[bB](?=$|[^a-z0-9])/);
  return match ? `${match[1]}B` : "N/A";
}

export function formatRelativeShort(iso: string | undefined): string {
  if (!iso) return "N/A";
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "N/A";
  const delta = Date.now() - then;
  if (delta < 0) return "N/A";
  const minutes = Math.floor(delta / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `${days}d ago`;
  return formatShortDate(iso);
}

export function formatShortDate(iso: string | undefined): string {
  if (!iso) return "N/A";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "N/A";
  return date.toLocaleString("en", { month: "short", year: "numeric" });
}

function totalParamsFromInfo(info: Record<string, unknown>): number | undefined {
  const safetensors = asObject(info.safetensors);
  const fromSt = asNumber(safetensors.total);
  if (fromSt && fromSt > 0) return fromSt;
  const gguf = asObject(info.gguf);
  const fromGguf = asNumber(gguf.total);
  if (fromGguf && fromGguf > 0) return fromGguf;
  return undefined;
}

function isoFrom(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  return undefined;
}

export function hubMetaFromInfo(repoId: string, info?: Record<string, unknown> | null): HfHubMeta {
  const row = info || {};
  const cardData = asObject(row.cardData);
  const tags = asTags(row.tags);
  const resolved = asString(row.id) || asString(row.modelId) || repoId;
  const [owner, ...rest] = resolved.split("/");
  const title = rest.join("/") || resolved;
  const pipelineTag = asString(row.pipeline_tag) || asString(row.pipelineTag);
  const downloads = asNumber(row.downloads) ?? 0;
  const likes = asNumber(row.likes) ?? 0;
  const totalParams = totalParamsFromInfo(row);
  const languages = parseLanguageTags(tags);
  return {
    repoId: resolved,
    owner: asString(row.author) || owner || resolved,
    title,
    pipelineTag,
    taskLabel: formatPipelineTag(pipelineTag),
    downloads,
    downloadsAllTime: asNumber(row.downloadsAllTime),
    likes,
    tags,
    author: asString(row.author) || undefined,
    libraryName: asString(row.library_name) || asString(row.libraryName) || undefined,
    libraryLabel: formatLibrary(asString(row.library_name) || asString(row.libraryName)),
    license: detectLicense(tags, cardData),
    baseModel: detectBaseModel(tags, cardData) || undefined,
    createdAt: isoFrom(row.createdAt),
    lastModified: isoFrom(row.lastModified) || isoFrom(row.updatedAt),
    totalParams,
    paramsLabel: formatParamCount(totalParams, resolved),
    gated: row.gated === true || row.gated === "auto" || row.gated === "manual" ? row.gated : undefined,
    private: row.private === true,
    languages,
    capabilities: detectCapabilities(tags, pipelineTag, resolved),
  };
}
