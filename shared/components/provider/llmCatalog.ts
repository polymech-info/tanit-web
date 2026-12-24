// Shared LLM provider/model/preset catalog.
//
// The settings UI, the chat UI, and the xblox LLM-block property panel all need
// the same three things to populate their provider/model/preset dropdowns:
//   • the chat presets the user saved      (settingsChatPresetsGet)
//   • the live model list for a router     (settingsRouterModelsGet)
//   • the static router list               (ROUTER_OPTIONS, from ./options)
//
// This module is the one home for the RPC method names, payload parsing, and a
// small caching hook. Callers inject an `rpc` adapter (each app wires its own
// host bridge); the helpers stay framework-agnostic and the hook uses
// preact/hooks so it runs in both the preact settings app and the
// react→preact/compat xblox app.

import { useCallback, useEffect, useRef, useState } from "preact/hooks";

/** RPC adapter: resolve to the reply `data` payload, or throw on failure. */
export type LlmRpc = (method: string, payload?: Record<string, unknown>) => Promise<unknown>;

export type LlmModelOption = {
  id: string;
  label?: string;
  description?: string;
  url?: string;
};

export type ChatPreset = {
  id: string;
  name: string;
  isDefault?: boolean;
  router?: string;
  model?: string;
};

const ROUTER_MODELS_METHOD = "settingsRouterModelsGet";
const CHAT_PRESETS_METHOD = "settingsChatPresetsGet";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function toModelOptions(value: unknown): LlmModelOption[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    const rec = asRecord(raw);
    if (!rec) return [];
    const id = typeof rec.id === "string" ? rec.id : "";
    if (!id) return [];
    return [{
      id,
      label: typeof rec.label === "string" ? rec.label : id,
      description: typeof rec.description === "string" ? rec.description : undefined,
      url: typeof rec.url === "string" ? rec.url : undefined,
    }];
  });
}

function toChatPresets(value: unknown): ChatPreset[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((raw) => {
    const rec = asRecord(raw);
    if (!rec) return [];
    const name = typeof rec.name === "string" ? rec.name : "";
    const id = typeof rec.id === "string" ? rec.id : name;

    if (!name && !id) return [];
    // Preset JSON from C++ nests chat fields under a "chat" object:
    //   { id, name, chat: { router, model, ... }, isDefault }
    // Fall back to the nested shape so preset-based router auto-fetch works.
    const chat = asRecord(rec.chat);
    return [{
      id: id || name,
      name: name || id,
      isDefault: rec.isDefault === true,
      router: typeof rec.router === "string" ? rec.router
            : typeof chat?.router === "string" ? chat.router
            : undefined,
      model: typeof rec.model === "string" ? rec.model
           : typeof chat?.model === "string" ? chat.model
           : undefined,
    }];
  });
}

/** Live model list for a router id (e.g. "openrouter", "tanit", "openai"). */
export async function fetchRouterModels(
  rpc: LlmRpc,
  routerId: string,
  force = false,
  baseUrl?: string,
): Promise<LlmModelOption[]> {
  if (!routerId) return [];
  const payload: Record<string, unknown> = { routerId, forceRefresh: force };
  const url = (baseUrl || "").trim();
  if (url) payload.baseUrl = url;
  const data = asRecord(await rpc(ROUTER_MODELS_METHOD, payload));
  return toModelOptions(data?.models);
}

/** The user's saved chat presets. */
export async function fetchChatPresets(rpc: LlmRpc): Promise<ChatPreset[]> {
  const data = asRecord(await rpc(CHAT_PRESETS_METHOD));
  return toChatPresets(data?.presets);
}

export type LlmCatalog = {
  presets: ChatPreset[];
  routerModels: Record<string, LlmModelOption[]>;
  /** Lazily fetch (and cache) the model list for a router. Safe to call often. */
  ensureRouterModels: (routerId: string, baseUrl?: string) => void;
};

/**
 * Caching hook over the catalog. Fetches presets once, and router model lists
 * on demand. `rpc` should be stable (memoize it at the call site).
 */
export function useLlmCatalog(rpc: LlmRpc): LlmCatalog {
  const [presets, setPresets] = useState<ChatPreset[]>([]);
  const [routerModels, setRouterModels] = useState<Record<string, LlmModelOption[]>>({});
  const inflight = useRef<Set<string>>(new Set());
  const rpcRef = useRef(rpc);
  rpcRef.current = rpc;

  useEffect(() => {
    let alive = true;
    fetchChatPresets(rpcRef.current)
      .then((next) => { if (alive) setPresets(next); })
      .catch(() => { /* presets unavailable — picker falls back to free text */ });
    return () => { alive = false; };
  }, []);

  const ensureRouterModels = useCallback((routerId: string, baseUrl?: string) => {
    if (!routerId) return;
    const cacheKey = (routerId === "custom" || routerId === "ollama")
      ? `${routerId}:${(baseUrl || "").trim()}`
      : routerId;
    setRouterModels((current) => {
      if (cacheKey in current || inflight.current.has(cacheKey)) return current;
      inflight.current.add(cacheKey);
      fetchRouterModels(rpcRef.current, routerId, false, baseUrl)
        .then((models) => setRouterModels((prev) => ({ ...prev, [cacheKey]: models, [routerId]: models })))
        .catch(() => { /* leave unset; typeahead still accepts free text */ })
        .finally(() => { inflight.current.delete(cacheKey); });
      return current;
    });
  }, []);

  return { presets, routerModels, ensureRouterModels };
}
