/** Shoehorn-style Discover: scan popular HF GGUF repos for this machine's budget. */

import { HF_API } from "./hfHubSearch";

export const HF_DISCOVER_CTX = 8192;
export const HF_DISCOVER_SCAN = 40;
export const HF_DISCOVER_LIMIT = 10;

const GIB = 2 ** 30;

export type HgDiscoverSuggestion = {
  repoId: string;
  paramsB: number;
  bpw: number;
  verdict: string;
  tight: boolean;
  native?: string | null;
};

export type HgDiscoverResult = {
  usableGb: number;
  weightBudgetGb: number;
  contextTokens: number;
  scanned: number;
  suggestions: HgDiscoverSuggestion[];
};

type HfFile = { path?: string; size?: number };

function fileName(path: string): string {
  const slash = path.lastIndexOf("/");
  return (slash >= 0 ? path.slice(slash + 1) : path).toLowerCase();
}

export function shoehornUsableBytes(gpuTotalGb: number, metal = false, sysMemGb = 0): number {
  if (metal && sysMemGb > 0) return sysMemGb * 1e9 * 0.74;
  if (gpuTotalGb > 0) return Math.max(0, gpuTotalGb - 1.5) * GIB;
  if (sysMemGb > 0) return sysMemGb * GIB * 0.45;
  return 0;
}

export function shoehornOverheadBytes(ctx: number): number {
  return 512 * 2 ** 20 + 320 * 2 ** 20 + ctx * 160 * 1024;
}

export function verdictForBpw(bpw: number): { verdict: string; tight: boolean } {
  if (bpw >= 16) return { verdict: "runs at full precision", tight: false };
  if (bpw >= 8.5) return { verdict: "near-lossless (Q8-class)", tight: false };
  if (bpw >= 6) return { verdict: "excellent (Q6-class)", tight: false };
  if (bpw >= 4.5) return { verdict: "good (Q4/Q5-class)", tight: false };
  if (bpw >= 3) return { verdict: "tight - worthwhile for a big model", tight: true };
  return { verdict: "at the floor, heavily degraded", tight: true };
}

function nameParamsHint(repo: string): number | null {
  const matches = [...repo.matchAll(/(?<![A-Za-z])(\d+(?:\.\d+)?)[bB](?![A-Za-z0-9])/g)];
  if (!matches.length) return null;
  return Math.max(...matches.map((m) => Number(m[1])));
}

function selectSource(files: HfFile[]): { bytes: number; perParam: number } | null {
  const usable = files.filter((file) => {
    const path = String(file.path || "");
    return path.toLowerCase().endsWith(".gguf") && !fileName(path).includes("mmproj");
  });
  const isDraft = (file: HfFile) => {
    const name = fileName(String(file.path || ""));
    return name.includes("draft") || name.includes("dspark");
  };
  const pickIn = (pool: HfFile[], tag: string) =>
    pool
      .filter((file) => {
        const lower = String(file.path || "").toLowerCase();
        return lower.includes(tag) && (tag !== "f16" || !lower.includes("bf16"));
      })
      .sort((a, b) => (b.size || 0) - (a.size || 0))[0];
  const tiers = (pool: HfFile[]) => pickIn(pool, "bf16") || pickIn(pool, "f16") || pickIn(pool, "f32");
  const best = tiers(usable.filter((file) => !isDraft(file))) || tiers(usable);
  if (!best?.path || !best.size) return null;
  let total = best.size;
  const of = best.path.indexOf("-of-");
  if (of > 0) {
    const prefix = best.path.slice(0, best.path.lastIndexOf("-", of - 1));
    total = usable
      .filter((file) => String(file.path || "").startsWith(prefix) && String(file.path || "").includes("-of-"))
      .reduce((sum, file) => sum + (file.size || 0), 0);
  }
  const lower = best.path.toLowerCase();
  const isF32 = lower.includes("f32") && !lower.includes("f16");
  return { bytes: total, perParam: isF32 ? 4 : 2 };
}

function analyzeRepo(
  repoId: string,
  files: HfFile[],
  weightBudget: number,
): HgDiscoverSuggestion | null {
  const src = selectSource(files);
  if (!src?.bytes) return null;
  const params = src.bytes / src.perParam;
  const hint = nameParamsHint(repoId);
  if (hint != null && params / 1e9 < hint * 0.3) return null;
  const native = files
    .filter((file) => {
      const path = String(file.path || "");
      const name = fileName(path);
      const fileBpw = ((file.size || 0) * 8) / params;
      return path.toLowerCase().endsWith(".gguf")
        && !name.includes("mmproj")
        && !name.includes("draft")
        && !name.includes("dspark")
        && fileBpw >= 0.8
        && fileBpw < 1.5
        && (file.size || 0) <= weightBudget;
    })
    .sort((a, b) => (a.size || 0) - (b.size || 0))[0];
  const bpw = Math.min((weightBudget * 8) / params, 16);
  if (bpw < 2.06) return null;
  const { verdict, tight } = verdictForBpw(bpw);
  return {
    repoId,
    paramsB: params / 1e9,
    bpw,
    verdict,
    tight,
    native: native?.path
      ? `also ships ${String(native.path).split("/").pop()} (${((native.size || 0) / GIB).toFixed(1)} GiB QAT)`
      : null,
  };
}

async function runLanes<T>(jobs: Array<() => Promise<T>>, lanes = 8): Promise<T[]> {
  const out: T[] = [];
  const queue = jobs.slice();
  await Promise.all(Array.from({ length: lanes }, async () => {
    while (queue.length) {
      const job = queue.shift();
      if (!job) return;
      out.push(await job());
    }
  }));
  return out;
}

export async function discoverPopularGguf(options: {
  gpuTotalGb: number;
  metal?: boolean;
  sysMemGb?: number;
  contextTokens?: number;
  scan?: number;
}): Promise<HgDiscoverResult> {
  const contextTokens = options.contextTokens ?? HF_DISCOVER_CTX;
  const scan = options.scan ?? HF_DISCOVER_SCAN;
  const usable = shoehornUsableBytes(options.gpuTotalGb, options.metal === true, options.sysMemGb ?? 0);
  const weightBudget = Math.max(0, usable - shoehornOverheadBytes(contextTokens));
  const empty: HgDiscoverResult = {
    usableGb: usable / GIB,
    weightBudgetGb: weightBudget / GIB,
    contextTokens,
    scanned: 0,
    suggestions: [],
  };
  if (weightBudget <= 0) return empty;

  const listReply = await fetch(
    `${HF_API}?filter=gguf&pipeline_tag=text-generation&sort=downloads&direction=-1&limit=${scan}`,
  );
  if (!listReply.ok) throw new Error("Hugging Face catalog request failed");
  const list = await listReply.json() as Array<{ id?: string }>;
  const ids = list.map((row) => row.id).filter((id): id is string => Boolean(id));

  const analyzed = await runLanes(ids.map((id) => async () => {
    try {
      const treeReply = await fetch(`${HF_API}/${id}/tree/main`);
      if (!treeReply.ok) return null;
      const files = await treeReply.json() as HfFile[];
      return Array.isArray(files) ? analyzeRepo(id, files, weightBudget) : null;
    } catch {
      return null;
    }
  }));

  const suggestions = analyzed
    .filter((row): row is HgDiscoverSuggestion => row != null)
    .sort((a, b) => {
      const tier = (row: HgDiscoverSuggestion) => (row.bpw >= 4.5 ? 2 : row.bpw >= 3 ? 1 : 0);
      return tier(b) - tier(a) || b.paramsB - a.paramsB;
    })
    .slice(0, HF_DISCOVER_LIMIT);

  return {
    ...empty,
    scanned: ids.length,
    suggestions,
  };
}

export function parseHgDiscoverResult(raw: unknown): HgDiscoverResult | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const rows = Array.isArray(obj.suggestions) ? obj.suggestions : [];
  return {
    usableGb: typeof obj.usableGb === "number" ? obj.usableGb : 0,
    weightBudgetGb: typeof obj.weightBudgetGb === "number" ? obj.weightBudgetGb : 0,
    contextTokens: typeof obj.contextTokens === "number" ? obj.contextTokens : HF_DISCOVER_CTX,
    scanned: typeof obj.scanned === "number" ? obj.scanned : rows.length,
    suggestions: rows.flatMap((row) => {
      if (!row || typeof row !== "object") return [];
      const item = row as Record<string, unknown>;
      const repoId = typeof item.repoId === "string" ? item.repoId
        : typeof item.repo_id === "string" ? item.repo_id
        : "";
      if (!repoId) return [];
      const bpw = typeof item.bpw === "number" ? item.bpw : 0;
      const { verdict, tight } = verdictForBpw(bpw);
      return [{
        repoId,
        paramsB: typeof item.paramsB === "number" ? item.paramsB
          : typeof item.params_b === "number" ? item.params_b
          : 0,
        bpw,
        verdict: typeof item.verdict === "string" ? item.verdict : verdict,
        tight: item.tight === true || tight,
        native: typeof item.native === "string" ? item.native : null,
      }];
    }),
  };
}
