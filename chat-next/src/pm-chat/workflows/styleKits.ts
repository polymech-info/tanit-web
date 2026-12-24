import type { VideoStyleKit } from "./types";

const LS_KITS = "pmImageChat.videoStyleKits";
const LS_ACTIVE = "pmImageChat.videoStyleKitId";

function newId(): string {
  return `vk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeStyleKit(raw: unknown): VideoStyleKit | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const name = typeof o.name === "string" ? o.name.trim() : "";
  const id = typeof o.id === "string" && o.id.trim() ? o.id.trim() : newId();
  const guidelines = typeof o.guidelines === "string" ? o.guidelines : "";
  const refs = Array.isArray(o.refs)
    ? o.refs.filter((p): p is string => typeof p === "string" && p.trim().length > 0)
    : [];
  return { id, name: name || "Style kit", guidelines, refs };
}

export function loadVideoStyleKits(): VideoStyleKit[] {
  try {
    const raw = localStorage.getItem(LS_KITS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeStyleKit).filter(Boolean) as VideoStyleKit[];
  } catch {
    return [];
  }
}

export function saveVideoStyleKits(list: VideoStyleKit[]): void {
  try {
    localStorage.setItem(LS_KITS, JSON.stringify(list));
  } catch {
    /* private mode / quota */
  }
}

export function loadActiveVideoStyleKitId(): string {
  try {
    return localStorage.getItem(LS_ACTIVE) || "";
  } catch {
    return "";
  }
}

export function saveActiveVideoStyleKitId(id: string): void {
  try {
    if (id) localStorage.setItem(LS_ACTIVE, id);
    else localStorage.removeItem(LS_ACTIVE);
  } catch {
    /* */
  }
}

export function createEmptyStyleKit(index: number): VideoStyleKit {
  return {
    id: newId(),
    name: `Style kit ${index}`,
    guidelines: "",
    refs: [],
  };
}
