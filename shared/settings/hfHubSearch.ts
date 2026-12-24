import { useState } from "react";

import type { HgMetaGetReply } from "../web/hostBridge";
import { hubMetaFromInfo, type HfHubMeta } from "./hfHubMeta";

/** Same Hub list/info API Unsloth uses (`huggingface.co/api/models`). */
export const HF_API = "https://huggingface.co/api/models";

export type HfModelCard = {
  repoId: string;
  description: string;
  pipelineTag: string;
  downloads: number;
  likes?: number;
  tags?: string[];
  fetchedFull?: boolean;
  meta?: HfHubMeta;
};

export type HfCardFetchHost = {
  hasHostBridge: () => boolean;
  hgModelInfo?: (aliasOrRepo: string) => Promise<HgMetaGetReply>;
  hgMetaGet?: (aliasOrRepo: string) => Promise<HgMetaGetReply>;
};

const cardCache = new Map<string, HfModelCard>();

/** Hub card YAML `description` is Markdown (sometimes with incidental HTML). Keep structure. */
function clipMarkdown(text: string, max = 4000): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max).replace(/\s+\S*$/, "")}\n…`;
}

/** One-line text for tree search / compact rows. */
export function plainHubDescription(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[*_~>#]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function descriptionFromHfJson(json: unknown): string {
  if (!json || typeof json !== "object" || Array.isArray(json)) return "";
  const obj = json as Record<string, unknown>;
  const card = obj.cardData;
  if (card && typeof card === "object" && !Array.isArray(card)) {
    const desc = (card as Record<string, unknown>).description;
    if (typeof desc === "string" && desc.trim()) return clipMarkdown(desc);
  }
  if (typeof obj.description === "string" && obj.description.trim()) {
    return clipMarkdown(obj.description);
  }
  return "";
}

function cardFromListRow(row: Record<string, unknown>, fallbackId: string): HfModelCard {
  const repoId = typeof row.id === "string" && row.id
    ? row.id
    : typeof row.repoId === "string" && row.repoId
      ? row.repoId
      : fallbackId;
  const meta = hubMetaFromInfo(repoId, row);
  return {
    repoId,
    description: descriptionFromHfJson(row),
    pipelineTag: meta.pipelineTag,
    downloads: meta.downloads,
    likes: meta.likes,
    tags: meta.tags,
    meta,
  };
}

function cardFromHostMeta(repoId: string, data: HgMetaGetReply | null | undefined): HfModelCard | null {
  if (!data) return null;
  const info = data.modelInfo;
  const fromReadme = typeof data.readme === "string" && data.readme.trim() ? clipMarkdown(data.readme) : "";
  const fromInfo = descriptionFromHfJson(info);
  const fromEntry = data.entry?.description?.trim() || "";
  const description = fromReadme || fromInfo || (fromEntry ? clipMarkdown(fromEntry) : "");
  const resolved = data.repoId || data.entry?.repoId || repoId;
  const meta = hubMetaFromInfo(resolved, info);
  if (!description && !meta.pipelineTag && !resolved) return null;
  return {
    repoId: resolved,
    description,
    pipelineTag: meta.pipelineTag,
    downloads: meta.downloads,
    likes: meta.likes,
    tags: meta.tags,
    fetchedFull: Boolean(info && Object.keys(info).length),
    meta,
  };
}

export function rememberHfModelCard(card: HfModelCard, alias?: string) {
  cardCache.set(card.repoId.toLowerCase(), card);
  if (alias) cardCache.set(alias.toLowerCase(), card);
}

/** Filename stem for Hub search: drop extension and common GGUF quant suffixes. */
export function hubSearchStemFromPath(path: string): string {
  const base = path.replace(/\\/g, "/").split("/").pop() || path;
  return base
    .replace(/\.(tar\.gz|safetensors|gguf|onnx|bin|zip)$/i, "")
    .replace(/[._-](Q\d+_K_[A-Z]|[Qq]\d+_0|IQ\d+_XS|F16|f16)$/i, "")
    .trim();
}

export function peekHfModelCard(repoId: string): HfModelCard | null {
  const key = repoId.trim();
  if (!key) return null;
  return cardCache.get(key.toLowerCase()) ?? null;
}

async function fetchCardViaHost(repoId: string, host: HfCardFetchHost): Promise<HfModelCard> {
  if (!host.hasHostBridge()) throw new Error("Host bridge unavailable");
  let lastError = "";
  if (host.hgModelInfo) {
    try {
      const card = cardFromHostMeta(repoId, await host.hgModelInfo(repoId));
      if (card) return card;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  if (host.hgMetaGet) {
    const card = cardFromHostMeta(repoId, await host.hgMetaGet(repoId));
    if (card) return card;
  }
  throw new Error(lastError || "No model card on the Hub.");
}

/** Card fetch goes through the host so the WebView never hits huggingface.co unauthenticated. */
export async function fetchHfModelCard(
  repoId: string,
  host?: HfCardFetchHost | null,
): Promise<HfModelCard | null> {
  const key = repoId.trim();
  if (!key) return null;
  const cached = cardCache.get(key.toLowerCase());
  if (cached?.fetchedFull) return cached;
  if (!host) return cached;
  const card = await fetchCardViaHost(key, host);
  rememberHfModelCard(card, key);
  return card;
}

export async function searchHfModels(
  query: string,
  options?: { limit?: number; ggufOnly?: boolean },
): Promise<HfModelCard[]> {
  const q = query.trim();
  if (!q) return [];
  const limit = Math.min(Math.max(options?.limit ?? 16, 1), 50);
  const params = new URLSearchParams({
    search: q,
    limit: String(limit),
    sort: "downloads",
    direction: "-1",
  });
  if (options?.ggufOnly !== false) params.set("filter", "gguf");

  const reply = await fetch(`${HF_API}?${params}`);
  if (!reply.ok) throw new Error("Hugging Face search failed");
  const list = await reply.json() as unknown;
  if (!Array.isArray(list)) return [];

  return list.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const item = row as Record<string, unknown>;
    const id = typeof item.id === "string" ? item.id : "";
    if (!id) return [];
    const card = cardFromListRow(item, id);
    rememberHfModelCard(card);
    return [card];
  });
}

/** Cache-only. Cards are fetched on Details, not on Models open. */
export function useHfModelCards(repoIds: readonly string[]): Record<string, HfModelCard> {
  const [cards] = useState<Record<string, HfModelCard>>(() => {
    const next: Record<string, HfModelCard> = {};
    for (const id of repoIds) {
      const card = peekHfModelCard(id);
      if (card) {
        next[id] = card;
        next[card.repoId] = card;
      }
    }
    return next;
  });
  return cards;
}
