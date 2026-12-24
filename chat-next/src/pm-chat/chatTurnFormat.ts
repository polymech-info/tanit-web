import type { ChatEntry } from "./pmChatStore";
import { t } from "./i18n.js";
import { llmUsageMarkdownBlock } from "./llmUsageFormat";
import { stripAssistantRunPrefix } from "./markdownSetup";

/** Last path segment (folder name), not the full path. */
export function folderDisplayName(folderPath: string): string {
  const s = String(folderPath || "")
    .trim()
    .replace(/[/\\]+$/gu, "");
  if (!s) return "";
  const i = Math.max(s.lastIndexOf("/"), s.lastIndexOf("\\"));
  const leaf = (i >= 0 ? s.slice(i + 1) : s).trim();
  return leaf || s;
}

/** Normalize slashes for prefix compare (Windows paths). */
function normPath(p: string): string {
  return String(p || "")
    .trim()
    .replace(/\\/gu, "/");
}

type TurnMarkdownOptions = {
  includeUsage?: boolean;
  stripPaths?: boolean;
};

function includeUsage(opts?: TurnMarkdownOptions): boolean {
  return opts?.includeUsage !== false;
}

/** Drive, UNC, file-URL, and common Unix absolute paths become the leaf name. */
export function stripAbsolutePaths(text: string): string {
  const toLeaf = (raw: string) => {
    let s = raw.trim().replace(/^file:\/+/i, "");
    if (/^\/+[A-Za-z]:/.test(s)) s = s.replace(/^\/+/, "");
    try { s = decodeURIComponent(s); } catch { /* keep the raw leaf */ }
    return folderDisplayName(s) || raw;
  };
  return text
    .replace(/`((?:file:\/\/\/?|[A-Za-z]:[\\/]|\\\\)[^`\n]*)`/gi, (_m, path: string) => `\`${toLeaf(path)}\``)
    .replace(/(?:file:\/\/\/?|[A-Za-z]:[\\/]|\\\\)[^\s`"'<>|*?\])},;]+/gi, (path) => toLeaf(path))
    .replace(
      /(^|[\s`(])(\/(?:Users|home|tmp|var|opt|mnt|private)\/[^\s`"'<>|*?\])},;]+)/gm,
      (_m, lead: string, path: string) => `${lead}${toLeaf(path)}`,
    );
}

/** If `abs` is under `folder`, return relative POSIX-ish path; else return original. */
export function pathRelativeToFolder(abs: string, folder: string): string {
  const a = normPath(abs);
  const f0 = normPath(folder).replace(/\/+$/u, "");
  if (!f0 || !a) return abs.trim();
  const prefix = f0.endsWith("/") ? f0 : `${f0}/`;
  if (a.length >= prefix.length && a.slice(0, prefix.length).toLowerCase() === prefix.toLowerCase()) {
    return a.slice(prefix.length) || ".";
  }
  return abs.trim();
}

export function formatChatRelativeTime(ts: number, nowMs: number): string {
  if (!Number.isFinite(ts)) return "";
  const sec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (sec < 45) return t("timeRelativeNow");
  const min = Math.floor(sec / 60);
  if (min < 60) return min === 1 ? t("timeRelativeOneMin") : t("timeRelativeMins", { n: min });
  const hr = Math.floor(min / 60);
  if (hr < 48) return hr === 1 ? t("timeRelativeOneHr") : t("timeRelativeHrs", { n: hr });
  const day = Math.floor(hr / 24);
  return day === 1 ? t("timeRelativeOneDay") : t("timeRelativeDays", { n: day });
}

export function buildUserMarkdown(e: ChatEntry, opts?: TurnMarkdownOptions): string {
  const lines: string[] = [];
  const iso = typeof e.ts === "number" && Number.isFinite(e.ts) ? new Date(e.ts).toISOString() : "";
  const rel = typeof e.ts === "number" && Number.isFinite(e.ts) ? formatChatRelativeTime(e.ts, Date.now()) : "";
  lines.push("# User message");
  if (iso) lines.push(`**When:** ${rel} (${iso})`);
  const folder = (e.folderHint || "").trim();
  if (folder) lines.push(`**Folder:** \`${folder}\``);
  lines.push("");
  lines.push("## Prompt");
  lines.push(e.text || "");
  const ctx = e.contextPaths?.filter((x) => x.trim()) ?? [];
  if (ctx.length) {
    lines.push("");
    lines.push("## Context files");
    for (const p of ctx) lines.push(`- \`${pathRelativeToFolder(p, folder)}\``);
  }
  const out = e.resultPaths?.filter((x) => x.trim()) ?? [];
  if (out.length) {
    lines.push("");
    lines.push("## Generated / result files");
    for (const p of out) lines.push(`- \`${pathRelativeToFolder(p, folder)}\``);
  }
  if (includeUsage(opts) && e.llmUsage) {
    const md = llmUsageMarkdownBlock(e.llmUsage);
    if (md) lines.push(md);
  }
  const markdown = lines.join("\n");
  return opts?.stripPaths ? stripAbsolutePaths(markdown) : markdown;
}

export function findPrecedingUserIndex(entries: ChatEntry[], beforeIndex: number): number {
  for (let k = beforeIndex - 1; k >= 0; k -= 1) {
    if (entries[k].role === "user") return k;
  }
  return -1;
}

export function buildAssistantTurnMarkdown(
  entries: ChatEntry[],
  assistantIndex: number,
  opts?: TurnMarkdownOptions,
): string {
  const e = entries[assistantIndex];
  if (!e || e.role !== "assistant") return e?.text || "";
  const u = findPrecedingUserIndex(entries, assistantIndex);
  const lines: string[] = [];
  lines.push("# Chat turn");
  if (u >= 0) {
    const usr = entries[u];
    const folder = (usr.folderHint || "").trim();
    const isoU = typeof usr.ts === "number" && Number.isFinite(usr.ts) ? new Date(usr.ts).toISOString() : "";
    const relU = typeof usr.ts === "number" && Number.isFinite(usr.ts) ? formatChatRelativeTime(usr.ts, Date.now()) : "";
    if (isoU) lines.push(`**User sent:** ${relU} (${isoU})`);
    if (folder) lines.push(`**Folder:** \`${folder}\``);
    lines.push("");
    lines.push("## Your prompt");
    lines.push(usr.text || "");
    const ctx = usr.contextPaths?.filter((x) => x.trim()) ?? [];
    if (ctx.length) {
      lines.push("");
      lines.push("## Context files");
      for (const p of ctx) lines.push(`- \`${pathRelativeToFolder(p, folder)}\``);
    }
    const rp = usr.resultPaths?.filter((x) => x.trim()) ?? [];
    if (rp.length) {
      lines.push("");
      lines.push("## Generated / result files");
      for (const p of rp) lines.push(`- \`${pathRelativeToFolder(p, folder)}\``);
    }
    const tools: string[] = [];
    const seenTools = new Set<string>();
    for (let k = u + 1; k < assistantIndex; k += 1) {
      const x = entries[k];
      if (x.role !== "tool" && x.role !== "file") continue;
      const text = (x.text || "").trim();
      const key = `${x.role}\0${text}`;
      if (!text || seenTools.has(key)) continue;
      seenTools.add(key);
      tools.push(x.text || "");
    }
    if (tools.length) {
      lines.push("");
      lines.push("## Tool activity");
      for (let ti = 0; ti < tools.length; ti += 1) {
        lines.push("");
        lines.push(`### Tool ${ti + 1}`);
        lines.push("```");
        lines.push(tools[ti]);
        lines.push("```");
      }
    }
  }
  const isoA = typeof e.ts === "number" && Number.isFinite(e.ts) ? new Date(e.ts).toISOString() : "";
  const relA = typeof e.ts === "number" && Number.isFinite(e.ts) ? formatChatRelativeTime(e.ts, Date.now()) : "";
  lines.push("");
  lines.push("## Assistant");
  if (isoA) lines.push(`*${relA} (${isoA})*`);
  lines.push("");
  // Strip host `[run-name] ` prefix so copied fences stay valid markdown.
  lines.push(stripAssistantRunPrefix(e.text || "").body);
  if (includeUsage(opts)) {
    const usageAgg =
      e.llmUsage ?? (u >= 0 && entries[u].llmUsage ? entries[u].llmUsage : undefined);
    if (usageAgg) {
      const md = llmUsageMarkdownBlock(usageAgg);
      if (md) lines.push(md);
    }
  }
  const markdown = lines.join("\n");
  return opts?.stripPaths ? stripAbsolutePaths(markdown) : markdown;
}

function isLocalArtifactPath(raw: string): boolean {
  const s = raw.trim();
  if (!s || /^https?:\/\//i.test(s)) return false;
  if (/^file:/i.test(s)) return true;
  return /^[A-Za-z]:[\\/]/.test(s) || s.startsWith("\\\\") || s.startsWith("/");
}

/** Local generated files for a report: image bubble path and the turn's resultPaths. Context files are left out. */
export function collectReportArtifacts(entries: ChatEntry[], index: number): string[] {
  const e = entries[index];
  if (!e || (e.role !== "assistant" && e.role !== "image")) return [];
  const out: string[] = [];
  const push = (raw: string | undefined) => {
    const s = (raw || "").trim();
    if (!s || !isLocalArtifactPath(s) || out.includes(s)) return;
    out.push(s);
  };
  if (e.role === "image") push(e.text);
  let userAt = -1;
  for (let k = index; k >= 0; k -= 1) {
    if (entries[k].role !== "user") continue;
    userAt = k;
    for (const p of entries[k].resultPaths ?? []) push(p);
    break;
  }
  const from = userAt >= 0 ? userAt + 1 : 0;
  let to = entries.length;
  for (let k = index + 1; k < entries.length; k += 1) {
    if (entries[k].role === "user") {
      to = k;
      break;
    }
  }
  for (let k = from; k < to; k += 1) {
    if (entries[k].role === "image") push(entries[k].text);
  }
  return out;
}

export function reportOutputText(e: ChatEntry): string {
  if (e.role !== "assistant") return "";
  return stripAbsolutePaths(stripAssistantRunPrefix(e.text || "").body.trim());
}

/** Same markdown the bottom toolbar copies to the clipboard. Report passes stripPaths and skips usage. */
export function buildTranscriptMarkdown(entries: ChatEntry[], opts?: TurnMarkdownOptions): string {
  const lines: string[] = [];
  for (let i = 0; i < entries.length; i += 1) {
    const e = entries[i];
    if (e.role === "user") lines.push(buildUserMarkdown(e, opts));
    else if (e.role === "assistant") lines.push(buildAssistantTurnMarkdown(entries, i, opts));
    else if (e.role === "tool" || e.role === "file") lines.push(`**${e.role}**: ${e.text || ""}`);
    else if (e.role === "error") lines.push(`**Error**: ${e.text || ""}`);
    else if (e.role !== "image" && e.text) lines.push(e.text);
    lines.push("");
  }
  const out = lines.join("\n").trim();
  return opts?.stripPaths ? stripAbsolutePaths(out) : out;
}

/** Every generated image and result file in the transcript. Context files are left out. */
export function collectTranscriptReportArtifacts(entries: ChatEntry[]): string[] {
  const out: string[] = [];
  const push = (raw: string | undefined) => {
    const s = (raw || "").trim();
    if (!s || !isLocalArtifactPath(s) || out.includes(s)) return;
    out.push(s);
  };
  for (const e of entries) {
    if (e.role === "image") push(e.text);
    if (e.role === "user") {
      for (const p of e.resultPaths ?? []) push(p);
    }
  }
  return out;
}
