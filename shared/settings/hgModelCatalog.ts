import { downloadProgressPercent } from "./modelCatalog";

export type HgRefKind = "org" | "repo" | "unknown";

const HF_RESERVED_SEGMENTS = new Set([
  "models", "datasets", "spaces", "docs", "enterprise", "pricing",
  "login", "signup", "settings", "api", "resolve", "tree", "blob",
]);

export type ParsedHgRef = {
  kind: HgRefKind;
  raw: string;
  org?: string;
  repoId?: string;
};

function trimAscii(value: string): string {
  return value.trim();
}

function stripSurroundingQuotes(value: string): string {
  return value.replace(/^["'`]+|["'`]+$/g, "");
}

function stripQueryFragment(value: string): string {
  const q = value.indexOf("?");
  const base = q >= 0 ? value.slice(0, q) : value;
  const h = base.indexOf("#");
  return h >= 0 ? base.slice(0, h) : base;
}

function pathSegments(path: string): string[] {
  const work = path.replace(/^\/+|\/+$/g, "");
  if (!work) return [];
  return work.split("/").filter(Boolean);
}

function isReservedHgSegment(segment: string): boolean {
  return HF_RESERVED_SEGMENTS.has(segment.toLowerCase());
}

function isHuggingFaceHost(host: string): boolean {
  const normalized = host.toLowerCase().replace(/^www\./, "");
  return normalized === "huggingface.co" || normalized === "hf.co";
}

/** Normalize pasted discover text before parsing or RPC. */
export function normalizeHgDiscoverInput(input: string): string {
  let work = stripSurroundingQuotes(trimAscii(input));
  if (!work) return "";
  if (work.startsWith("@")) work = trimAscii(work.slice(1));
  work = work.replace(/\\/g, "/");
  work = stripQueryFragment(work);

  const hostPath = work.match(/^(?:https?:\/\/)?(?:www\.)?(?:huggingface\.co|hf\.co)\/(.+)$/i);
  if (hostPath) work = hostPath[1];

  return work.replace(/^\/+|\/+$/g, "");
}

function extractRepoFromHfSegments(segs: string[]): { org?: string; repoId?: string; orgOnly?: string } | null {
  let index = 0;
  while (index < segs.length && isReservedHgSegment(segs[index])) index += 1;
  if (index + 1 < segs.length) {
    const org = segs[index];
    const repo = segs[index + 1];
    if (!isReservedHgSegment(org) && !isReservedHgSegment(repo)) {
      return { org, repoId: `${org}/${repo}` };
    }
  }
  if (index < segs.length && !isReservedHgSegment(segs[index])) {
    return { orgOnly: segs[index] };
  }
  return null;
}

export function looksLikeHgRepoId(value: string): boolean {
  const normalized = normalizeHgDiscoverInput(value);
  const slash = normalized.indexOf("/");
  return slash > 0 && slash + 1 < normalized.length;
}

/** Hub model/org page for a repo id or org slug. */
export function hfModelPageUrl(repoId: string): string {
  const id = normalizeHgDiscoverInput(repoId);
  if (!id) return "";
  return `https://huggingface.co/${id.split("/").filter(Boolean).map(encodeURIComponent).join("/")}`;
}

/** Single-segment Hub author/org slug — not free text and not a catalog alias. */
export function looksLikeHgOrgSlug(value: string): boolean {
  const normalized = normalizeHgDiscoverInput(value);
  if (!normalized || normalized.includes("/") || /\s/.test(normalized)) return false;
  return /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/.test(normalized);
}

export function matchHgCatalogEntry<T extends { alias: string; repoId: string; storeName?: string }>(
  input: string,
  catalog: readonly T[],
): T | undefined {
  const key = normalizeHgDiscoverInput(input).toLowerCase();
  if (!key) return undefined;
  return catalog.find((entry) =>
    entry.alias.toLowerCase() === key
    || entry.repoId.toLowerCase() === key
    || (entry.storeName || "").toLowerCase() === key
  );
}

/** Port of native `parse_hf_ref` rules, with extra tolerance for pasted URLs/paths. */
export function parseHgRef(input: string): ParsedHgRef {
  const raw = trimAscii(input);
  if (!raw) return { kind: "unknown", raw };

  let work = stripSurroundingQuotes(raw).replace(/\\/g, "/");
  if (work.startsWith("@")) work = trimAscii(work.slice(1));
  work = stripQueryFragment(work);

  if (/^huggingface\.co\//i.test(work) || /^www\.huggingface\.co\//i.test(work) || /^hf\.co\//i.test(work)) {
    work = `https://${work}`;
  }

  if (/^https?:\/\//i.test(work)) {
    try {
      const url = new URL(work);
      if (isHuggingFaceHost(url.hostname)) {
        const extracted = extractRepoFromHfSegments(pathSegments(url.pathname));
        if (extracted?.repoId) {
          return { kind: "repo", raw, org: extracted.org, repoId: extracted.repoId };
        }
        if (extracted?.orgOnly) {
          return { kind: "org", raw, org: extracted.orgOnly };
        }
      }
    } catch {
      // Fall through to path-style parsing.
    }
  }

  const normalized = normalizeHgDiscoverInput(raw);
  if (!normalized) return { kind: "unknown", raw };

  const fromSegments = extractRepoFromHfSegments(pathSegments(normalized));
  if (fromSegments?.repoId) {
    return { kind: "repo", raw, org: fromSegments.org, repoId: fromSegments.repoId };
  }
  if (fromSegments?.orgOnly) {
    return { kind: "org", raw, org: fromSegments.orgOnly };
  }

  const slash = normalized.indexOf("/");
  if (slash > 0 && slash + 1 < normalized.length) {
    return { kind: "repo", raw, org: normalized.slice(0, slash), repoId: normalized };
  }

  return { kind: "org", raw, org: normalized };
}

export type HgDiscoverAttempt = {
  kind: "repo" | "org";
  ref: string;
};

/** Ordered probe attempts for flexible pasted refs (repo before org). */
export function hgDiscoverAttempts(input: string): HgDiscoverAttempt[] {
  const parsed = parseHgRef(input);
  const normalized = normalizeHgDiscoverInput(input);
  const attempts: HgDiscoverAttempt[] = [];
  const seen = new Set<string>();

  const push = (kind: "repo" | "org", ref: string) => {
    const trimmed = trimAscii(ref);
    if (!trimmed) return;
    const key = `${kind}:${trimmed.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    attempts.push({ kind, ref: trimmed });
  };

  if (parsed.repoId) push("repo", parsed.repoId);
  if (looksLikeHgRepoId(normalized)) push("repo", normalized);
  if (parsed.org) push("org", parsed.org);
  else if (normalized) push("org", normalized);

  return attempts;
}

export function hgVariantKey(repoId: string, variant: string): string {
  return `${repoId}::${variant}`;
}

export function hgDownloadProgressPercent(bytesDone?: number, bytesTotal?: number): number | null {
  return downloadProgressPercent(bytesDone, bytesTotal);
}

export function formatHgSizeGb(sizeGb?: number): string | null {
  if (typeof sizeGb !== "number" || !Number.isFinite(sizeGb) || sizeGb <= 0) return null;
  return `${sizeGb.toFixed(sizeGb >= 10 ? 1 : 2)} GB`;
}

export function formatHgVramGb(vramGbEst?: number): string | null {
  if (typeof vramGbEst !== "number" || !Number.isFinite(vramGbEst) || vramGbEst <= 0) return null;
  return `~${vramGbEst.toFixed(1)} GB VRAM`;
}

export type VramTier = "low" | "mid" | "high";

export function vramTier(vramGbEst?: number): VramTier | null {
  if (typeof vramGbEst !== "number" || !Number.isFinite(vramGbEst) || vramGbEst <= 0) return null;
  if (vramGbEst < 6) return "low";
  if (vramGbEst <= 12) return "mid";
  return "high";
}

/** Shoehorn `est_overhead` without KV: 512 MiB reserve + 320 MiB compute. */
const SHOEHORN_OVERHEAD_GB = (512 + 320) / 1024;

export type HgAccelCaps = {
  cpuLlama: boolean;
  metal: boolean;
  nvcuda: boolean;
  llamaCuda: boolean;
  llamaVulkan: boolean;
  vulkan: boolean;
  ortCpu: boolean;
  ortCuda: boolean;
};

export type HgMachineCaps = {
  gpuAvailable: boolean;
  gpuName: string;
  gpuTotalGb: number;
  gpuUsedGb: number;
  sysMemTotalGb: number;
  sysMemUsedGb: number;
  acceleration: HgAccelCaps;
};

export type HgFitKind = "excellent" | "good" | "tight" | "over" | "unknown";

export type HgVariantFit = {
  kind: HgFitKind;
  needGb: number | null;
  budgetGb: number;
  headroomGb: number;
  recommended: boolean;
};

function asBool(value: unknown): boolean {
  return value === true;
}

function asFiniteNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function pickBool(obj: Record<string, unknown>, ...keys: string[]): boolean {
  for (const key of keys) {
    if (key in obj) return asBool(obj[key]);
  }
  return false;
}

function pickNumber(obj: Record<string, unknown>, ...keys: string[]): number {
  for (const key of keys) {
    if (key in obj) return asFiniteNumber(obj[key]);
  }
  return 0;
}

function pickString(obj: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "string") return value;
  }
  return "";
}

/** Normalize `settingsMachineCaps` (snake_case from native, camelCase from dev). */
export function parseHgMachineCaps(raw: unknown): HgMachineCaps | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const accelRaw = obj.acceleration && typeof obj.acceleration === "object" && !Array.isArray(obj.acceleration)
    ? obj.acceleration as Record<string, unknown>
    : {};
  return {
    gpuAvailable: pickBool(obj, "gpuAvailable", "gpu_available"),
    gpuName: pickString(obj, "gpuName", "gpu_name"),
    gpuTotalGb: pickNumber(obj, "gpuTotalGb", "gpu_total_gb"),
    gpuUsedGb: pickNumber(obj, "gpuUsedGb", "gpu_used_gb"),
    sysMemTotalGb: pickNumber(obj, "sysMemTotalGb", "sys_mem_total_gb"),
    sysMemUsedGb: pickNumber(obj, "sysMemUsedGb", "sys_mem_used_gb"),
    acceleration: {
      cpuLlama: ("cpuLlama" in accelRaw || "cpu_llama" in accelRaw)
        ? pickBool(accelRaw, "cpuLlama", "cpu_llama")
        : true,
      metal: pickBool(accelRaw, "metal"),
      nvcuda: pickBool(accelRaw, "nvcuda"),
      llamaCuda: pickBool(accelRaw, "llamaCuda", "llama_cuda"),
      llamaVulkan: pickBool(accelRaw, "llamaVulkan", "llama_vulkan"),
      vulkan: pickBool(accelRaw, "vulkan"),
      ortCpu: pickBool(accelRaw, "ortCpu", "ort_cpu"),
      ortCuda: pickBool(accelRaw, "ortCuda", "ort_cuda"),
    },
  };
}

export function hasLlamaGpuRuntime(machine?: HgMachineCaps | null): boolean {
  const accel = machine?.acceleration;
  if (!accel) return false;
  return accel.llamaCuda || accel.llamaVulkan || accel.metal;
}

export function hasGpuWithoutLlamaRuntime(machine?: HgMachineCaps | null): boolean {
  if (!machine) return false;
  return (machine.gpuAvailable || machine.acceleration.nvcuda) && !hasLlamaGpuRuntime(machine);
}

/**
 * Usable weight+KV budget in GB. GPU llama backends use VRAM; otherwise system RAM.
 * Mirrors shoehorn `discover` (VRAM minus reserve/compute; KV is already in variant.vram).
 */
export function usableBudgetGb(machine?: HgMachineCaps | null): number {
  if (!machine) return 0;
  if (hasLlamaGpuRuntime(machine) && machine.gpuTotalGb > 0) {
    return Math.max(0, machine.gpuTotalGb - SHOEHORN_OVERHEAD_GB);
  }
  if (machine.sysMemTotalGb > 0) {
    return Math.max(0, machine.sysMemTotalGb * 0.45 - 1);
  }
  return 0;
}

export function variantNeedGb(vramGbEst?: number): number | null {
  if (typeof vramGbEst !== "number" || !Number.isFinite(vramGbEst) || vramGbEst <= 0) return null;
  return vramGbEst;
}

/** Shoehorn-style quality tiers, applied to an already-quantized GGUF. */
export function quantQualityTier(bits?: number): number {
  if (typeof bits !== "number" || !Number.isFinite(bits) || bits <= 0) return 0;
  if (bits >= 8.5) return 4;
  if (bits >= 6) return 3;
  if (bits >= 4.5) return 2;
  if (bits >= 3) return 1;
  return 0;
}

export function variantFit(needGb: number | null, budgetGb: number): Omit<HgVariantFit, "recommended"> {
  if (needGb == null || budgetGb <= 0) {
    return { kind: "unknown", needGb, budgetGb, headroomGb: 0 };
  }
  const headroomGb = budgetGb - needGb;
  if (headroomGb < 0) return { kind: "over", needGb, budgetGb, headroomGb };
  const ratio = needGb / budgetGb;
  if (ratio <= 0.7) return { kind: "excellent", needGb, budgetGb, headroomGb };
  if (ratio <= 0.9) return { kind: "good", needGb, budgetGb, headroomGb };
  return { kind: "tight", needGb, budgetGb, headroomGb };
}

type RankableVariant = {
  bits?: number;
  sharded?: boolean;
  sizeGb?: number;
  vram?: { totalGbEst?: number };
};

function fitRank(kind: HgFitKind): number {
  if (kind === "excellent") return 4;
  if (kind === "good") return 3;
  if (kind === "tight") return 2;
  if (kind === "unknown") return 1;
  return 0;
}

/**
 * Mark the highest-quality quant that still fits, then sort recommended / fits first.
 * Same idea as shoehorn `discover`: prefer a good-or-better tier, then more bits.
 */
export function rankHgVariants<T extends RankableVariant>(
  variants: T[],
  budgetGb: number,
): Array<T & { fit: HgVariantFit }> {
  const scored = variants.map((variant) => {
    const fit = variantFit(variantNeedGb(variant.vram?.totalGbEst), budgetGb);
    return { variant, fit };
  });

  const comfortable = scored.filter((row) => row.fit.kind === "excellent" || row.fit.kind === "good");
  const tight = scored.filter((row) => row.fit.kind === "tight");
  const pool = comfortable.length ? comfortable : tight;

  let recommendedKey = -1;
  if (pool.length) {
    recommendedKey = pool.reduce((bestIndex, row, index, list) => {
      const best = list[bestIndex];
      const bits = (row.variant.bits ?? 0) - (best.variant.bits ?? 0);
      if (bits !== 0) return bits > 0 ? index : bestIndex;
      const shard = Number(row.variant.sharded) - Number(best.variant.sharded);
      if (shard !== 0) return shard < 0 ? index : bestIndex;
      return (row.variant.sizeGb ?? 0) > (best.variant.sizeGb ?? 0) ? index : bestIndex;
    }, 0);
  }

  const recommendedVariant = recommendedKey >= 0 ? pool[recommendedKey]?.variant : undefined;

  return scored
    .map((row) => ({
      ...row.variant,
      fit: {
        ...row.fit,
        recommended: row.variant === recommendedVariant,
      },
    }))
    .sort((a, b) => {
      if (a.fit.recommended !== b.fit.recommended) return a.fit.recommended ? -1 : 1;
      const fit = fitRank(b.fit.kind) - fitRank(a.fit.kind);
      if (fit !== 0) return fit;
      return (b.bits ?? 0) - (a.bits ?? 0);
    });
}

/** One recommended quant per repo, then only those that fit this machine. */
export function pickHgDiscoverVariants<T extends RankableVariant & { repoId: string }>(
  variants: T[],
  budgetGb: number,
): Array<T & { fit: HgVariantFit }> {
  const byRepo = new Map<string, T[]>();
  for (const variant of variants) {
    const group = byRepo.get(variant.repoId) ?? [];
    group.push(variant);
    byRepo.set(variant.repoId, group);
  }

  const picked: Array<T & { fit: HgVariantFit }> = [];
  for (const group of byRepo.values()) {
    const ranked = rankHgVariants(group, budgetGb);
    const choice = ranked.find((row) => row.fit.recommended)
      ?? ranked.find((row) => row.fit.kind !== "over");
    if (choice && choice.fit.kind !== "over" && choice.fit.kind !== "unknown") {
      picked.push(choice);
    }
  }

  return picked.sort((a, b) => {
    const fit = fitRank(b.fit.kind) - fitRank(a.fit.kind);
    if (fit !== 0) return fit;
    return (b.bits ?? 0) - (a.bits ?? 0);
  });
}

export type HgRepoFileInfo = {
  path?: string;
  name?: string;
  bytes?: number;
  sizeGb?: number;
  lfs?: boolean;
};

export type HgGgufMeta = {
  architecture?: string;
  contextLength?: number;
  hasChatTemplate?: boolean;
  isMmproj?: boolean;
};

export type HgSidecarView = {
  architecture?: string;
  contextLength?: number;
  inferenceTask?: string;
  inferenceBackend?: string;
  vramGbEst?: number;
  vramHeuristic?: boolean;
  bits?: number;
  displayLabel?: string;
  hasVision?: boolean;
  mmprojLocal?: string | null;
  mmprojRecommended?: string | null;
  mmprojMissing?: boolean;
  pipelineTag?: string;
  description?: string;
  repoId?: string;
};

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Normalize HF repo file entries from probe or sidecar vision blocks. */
export function parseHgRepoFile(value: unknown): HgRepoFileInfo | null {
  if (typeof value === "string" && value.trim()) {
    const name = value.trim();
    return { name, path: name };
  }
  const obj = asObject(value);
  const name = asString(obj.name);
  const path = asString(obj.path);
  if (!name && !path) return null;
  return {
    name,
    path,
    bytes: asNumber(obj.bytes),
    sizeGb: asNumber(obj.sizeGb),
    lfs: typeof obj.lfs === "boolean" ? obj.lfs : undefined,
  };
}

export function hgRepoMmprojLabel(repo?: {
  recommendedMmproj?: unknown;
  mmprojFiles?: unknown[];
}): string | null {
  const recommended = parseHgRepoFile(repo?.recommendedMmproj);
  if (recommended?.name) return recommended.name;
  if (recommended?.path) return recommended.path.split("/").pop() || recommended.path;
  const first = repo?.mmprojFiles?.[0];
  const parsed = parseHgRepoFile(first);
  if (parsed?.name) return parsed.name;
  if (parsed?.path) return parsed.path.split("/").pop() || parsed.path;
  return null;
}

/** Read enriched `model.local.json` fields for installed rows. */
export function parseHgSidecarView(sidecar?: Record<string, unknown>): HgSidecarView {
  if (!sidecar) return {};

  const gguf = asObject(sidecar.gguf);
  const vram = asObject(sidecar.vram);
  const inference = asObject(sidecar.inference);
  const quant = asObject(sidecar.quant);
  const files = asObject(sidecar.files);
  const vision = asObject(sidecar.vision);
  const llamaServer = asObject(sidecar.llama_server);
  const hf = asObject(sidecar.hf);

  const mmprojLocal = asString(files.mmproj) ?? null;
  const recommended = parseHgRepoFile(vision.recommendedMmproj)
    ?? parseHgRepoFile(llamaServer.mmprojArg);
  const mmprojRecommended = recommended?.name
    ?? (recommended?.path ? recommended.path.split("/").pop() : undefined)
    ?? null;
  const hasVision = vision.hasVision === true || inference.task === "vision" || llamaServer.needsMmproj === true;

  return {
    architecture: asString(gguf.architecture),
    contextLength: asNumber(gguf.contextLength),
    inferenceTask: asString(inference.task),
    inferenceBackend: asString(inference.backend),
    vramGbEst: asNumber(vram.totalGbEst),
    vramHeuristic: vram.heuristic === true,
    bits: asNumber(quant.bits),
    displayLabel: asString(quant.display_label) ?? asString(quant.displayLabel),
    hasVision,
    mmprojLocal,
    mmprojRecommended,
    mmprojMissing: hasVision && !mmprojLocal,
    pipelineTag: asString(hf.pipeline_tag) ?? asString(hf.pipelineTag),
    description: asString(sidecar.description),
    repoId: asString(sidecar.repo_id) ?? asString(sidecar.repoId) ?? asString(hf.model_id),
  };
}

export function formatHgContextLength(contextLength?: number): string | null {
  if (typeof contextLength !== "number" || !Number.isFinite(contextLength) || contextLength <= 0) return null;
  if (contextLength >= 1_000_000) return `${(contextLength / 1_000_000).toFixed(1)}M ctx`;
  if (contextLength >= 10_000) return `${Math.round(contextLength / 1000)}k ctx`;
  return `${contextLength} ctx`;
}

export function formatHgInstalledMeta(view: HgSidecarView): string {
  const parts: string[] = [];
  if (view.architecture) parts.push(view.architecture);
  const ctx = formatHgContextLength(view.contextLength);
  if (ctx) parts.push(ctx);
  if (view.inferenceTask) parts.push(view.inferenceTask);
  const vram = formatHgVramGb(view.vramGbEst);
  if (vram) parts.push(vram + (view.vramHeuristic ? " est" : ""));
  return parts.join(" · ");
}

export function formatHgMmprojStatus(view: HgSidecarView): string | null {
  if (!view.hasVision && !view.mmprojRecommended && !view.mmprojLocal) return null;
  if (view.mmprojLocal) return view.mmprojLocal;
  if (view.mmprojRecommended) return view.mmprojRecommended;
  return null;
}
