import type { BlockManifestParam, ChildListDef } from "@pm/shared/xblox/manifest";
import type { BlockNode, SwitchItemNode } from "@/schema/blocks-file";

export type XbloxBlock = BlockNode | SwitchItemNode;

// ── Native (manifest-driven) block metadata ────────────────────────────────
// Populated from the host `nativeBlocks` payload. Lets the tree, DnD, and
// colors be driven by the C++ manifest instead of hardcoded per-kind tables.

type NativeBlockMeta = {
  childLists?: ChildListDef[];
  color?: string;
  iterable?: boolean;
  blockLabelParam?: string;
};

const nativeBlockMeta = new Map<string, NativeBlockMeta>();

export function registerNativeBlockMeta(
  items: ReadonlyArray<{ kind: string; childLists?: ChildListDef[]; color?: string; execFlags?: { iterable?: boolean }; params?: BlockManifestParam[] }>,
): void {
  for (const item of items) {
    if (!item.kind) continue;
    const blockLabelParam = item.params?.find((param) => param.ui?.block_label)?.name;
    nativeBlockMeta.set(item.kind, {
      childLists: item.childLists,
      color: item.color,
      iterable: item.execFlags?.iterable,
      blockLabelParam,
    });
  }
}

function nativeChildLists(kind: string): ChildListDef[] {
  const lists = nativeBlockMeta.get(kind)?.childLists;
  return Array.isArray(lists) ? lists : [];
}
export type BlockPaletteKind = XbloxBlock["kind"];

// Rail segment a row draws when it sits inside an if/elseIf/else chain span.
export type ChainPos = "start" | "mid" | "end" | "only";

// Visual chain-section info (docs/xblox/language.md D4): the span covers the
// chain members *and* their visible descendants, so the rail/tint read as one
// section in the flat row list. `orphan` switches to the amber warning style.
export type ChainInfo = {
  id: string;       // path of the chain's first member (stable hover key)
  pos: ChainPos;    // which rail segment this row draws
  depth: number;    // indent depth of the chain members (rail x-position)
  orphan: boolean;
};

export type TreeRow = {
  block: XbloxBlock;
  path: string;
  depth: number;
  listPath: string;
  index: number;
  // Sibling count of the row's list — drives aria-setsize so UIA clients see
  // real tree positions instead of a flat level-1 list.
  setSize: number;
  chain?: ChainInfo;
  // Set on the if/elseIf/else member rows themselves (continuation glyphs).
  chainMember?: "if" | "elseIf" | "else";
  // Static misplacement warning, mirroring the runtime's orphan diagnostics:
  // orphan elseIf/else, case outside a switch, break outside a loop.
  lint?: string;
};

export type FolderFrame = {
  listPath: string;
  entryPath: string;
};

export function createDefaultBlock(kind: BlockPaletteKind): XbloxBlock {
  if (kind === "fetch" || kind === "network" || kind === "httpRequest") {
    return { kind, url: "https://", decode: "raw", timeoutMs: 30000, followRedirects: true, storeAs: "response" };
  }
  if (kind === "Parse" || kind === "parse") return { kind, parser: "jq", filter: ".", storeAs: "parsed" };
  if (kind === "shell" || kind === "Shell") {
    return { kind, mode: "shell", shell: "auto", command: "echo hello", timeoutMs: 30000, log: false, stdout: "info", stderr: "error", storeAs: "stdout" };
  }
  if (kind === "runScript") return { kind, method: "return undefined;" };
  if (kind === "command") {
    return {
      kind,
      commandId: "",
      command: { appCommand: "open", args: [] },
      storeAs: "",
    };
  }
  if (kind === "setVariable") return { kind, name: "value", expression: "1" };
  if (kind === "getVariable") return { kind, name: "value", target: "lastValue" };
  if (kind === "log") return { kind, level: "trace", message: "value" };
  if (kind === "wait") return { kind, ms: 500 };
  if (kind === "if") return { kind, condition: "true", consequent: [] };
  if (kind === "elseIf") return { kind, condition: "true", items: [] };
  if (kind === "else") return { kind, items: [] };
  if (kind === "for") return { kind, initial: "0", final: "3", comparator: "<", modifier: "+1", items: [] };
  if (kind === "while") return { kind, condition: "false", loopLimit: 10, items: [] };
  if (kind === "switch") return { kind, variable: "mode", items: [] };
  if (kind === "case") return { kind, comparator: "===", expression: "\"value\"", consequent: [] };
  if (kind === "switchDefault") return { kind, consequent: [] };
  return { kind: "break" };
}

export function isSwitchItem(block: XbloxBlock): block is SwitchItemNode {
  return block.kind === "case" || block.kind === "switchDefault";
}

// Explicit output variable name (storeAs / storeVariable / storeResult) the user
// has set on a block. Returns null when the block only flows to PREVIOUS, so the
// UI badge is shown for explicit destinations only — never for the implicit PREV.
export function blockStoreVar(block: XbloxBlock): string | null {
  const rec = block as Record<string, unknown>;
  const pick = (source: Record<string, unknown>, keys: string[]): string | null => {
    for (const key of keys) {
      const value = source[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    return null;
  };
  const direct = pick(rec, ["storeAs", "storeVariable", "storeResult"]);
  if (direct) return direct;
  const runFlags = rec.runFlags;
  if (runFlags && typeof runFlags === "object" && !Array.isArray(runFlags)) {
    return pick(runFlags as Record<string, unknown>, ["storeAs", "storeVariable"]);
  }
  return null;
}

export function blockLabel(block: XbloxBlock): string {
  if (block.kind === "runScript") return block.id || "runScript";
  if (block.kind === "command") return block.command.label || block.command.id || "command";
  if (block.kind === "setVariable") return `${block.name}`;
  if (block.kind === "getVariable") return block.target ? `${block.name} → ${block.target}` : block.name;
  if (block.kind === "log") return `${block.level || "trace"} ${block.message}`;
  if (block.kind === "wait") return `${block.ms}ms`;
  if (block.kind === "fetch" || block.kind === "network" || block.kind === "httpRequest") return block.url || "";
  if (block.kind === "Parse" || block.kind === "parse") return block.filter || block.query || ".";
  if (block.kind === "shell" || block.kind === "Shell") return block.command || block.line || block.exe || "";
  if (block.kind === "if") return block.condition;
  if (block.kind === "elseIf") return block.condition;
  if (block.kind === "else") return "";
  if (block.kind === "for") return `${block.initial}${block.comparator}${block.final}`;
  if (block.kind === "while") return block.condition;
  if (block.kind === "switch") return block.variable;
  if (block.kind === "case") return `${block.comparator} ${block.expression}`;
  // Native C++ blocks — per-kind meaningful summary, then generic field scan
  const rec = block as Record<string, unknown>;
  const str = (k: string) => (typeof rec[k] === "string" ? (rec[k] as string) : "");
  const num = (k: string) => (typeof rec[k] === "number" ? (rec[k] as number) : null);
  // Audio
  if (block.kind === "audioPlay")       return str("path") || "PREV";
  if (block.kind === "audioRecord")     return `${(num("durationMs") ?? 3000) / 1000}s${str("outputPath") ? ` → ${str("outputPath")}` : ""}`;
  if (block.kind === "audioTranscribe") return str("storeAs") || "transcript";
  if (block.kind === "audioSpeak")      return str("text") || "PREV";
  if (block.kind === "audioTtsScripted") return str("input") || str("outputPath") || "PREV";
  // Video
  if (block.kind === "videoCapture" || block.kind === "videoStillCapture")
    return str("outputPath") || str("device") || str("storeAs") || "imagePath";
  if (block.kind === "videoListDevices") return str("storeAs") || "videoDevices";
  if (block.kind === "audioListDevices") return str("storeAs") || "audioDevices";
  // LLM agent: the prompt is the meaningful summary (single-line, truncated).
  // Falls back to storeAs when the prompt is sourced from PREVIOUS (empty here).
  if (block.kind === "llmAgent" || block.kind === "llm" || block.kind === "agent") {
    const prompt = str("prompt").replace(/\s+/g, " ").trim();
    if (prompt) return prompt.length > 60 ? `${prompt.slice(0, 60)}…` : prompt;
    return str("storeAs") || "answer";
  }
  // Generic: try known label-like fields, then storeAs
  for (const key of ["text", "message", "path", "command", "file", "outputPath", "url"]) {
    if (str(key)) return str(key);
  }
  if (str("storeAs")) return str("storeAs");
  return "";
}

export function blockDisplayKind(block: XbloxBlock): string {
  const blockLabelParam = nativeBlockMeta.get(block.kind)?.blockLabelParam;
  if (blockLabelParam) {
    const value = (block as Record<string, unknown>)[blockLabelParam];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return block.kind;
}

// ── Kind colors ───────────────────────────────────────────────────────────────
// Deterministic color for every block kind.
// Known JS-side kinds get hand-picked semantic colors;
// all other (native C++) kinds get a stable hue derived from the kind string.

const KIND_COLORS: Record<string, string> = {
  log:           "hsl(38 90% 58%)",
  shell:         "hsl(258 72% 70%)",
  Shell:         "hsl(258 72% 70%)",
  wait:          "hsl(155 58% 50%)",
  fetch:         "hsl(193 76% 59%)",
  network:       "hsl(193 76% 59%)",
  httpRequest:   "hsl(193 76% 59%)",
  parse:         "hsl(300 52% 64%)",
  Parse:         "hsl(300 52% 64%)",
  setVariable:   "hsl(22 80% 60%)",
  getVariable:   "hsl(350 62% 62%)",
  if:            "hsl(240 58% 72%)",
  elseIf:        "hsl(240 58% 72%)",
  else:          "hsl(240 58% 72%)",
  while:         "hsl(240 58% 72%)",
  for:           "hsl(240 58% 72%)",
  switch:        "hsl(240 58% 72%)",
  case:          "hsl(240 58% 72%)",
  switchDefault: "hsl(240 58% 72%)",
  break:         "hsl(240 58% 72%)",
  command:       "hsl(142 55% 52%)",
  runScript:     "hsl(142 55% 52%)",
};

function kindHue(kind: string): number {
  let h = 5381;
  for (let i = 0; i < kind.length; i++) h = (Math.imul(h, 33) + kind.charCodeAt(i)) | 0;
  return Math.abs(h) % 360;
}

/** Returns a CSS color for the kind indicator. Stable across renders. */
export function kindColor(kind: string): string {
  const nativeColor = nativeBlockMeta.get(kind)?.color;
  if (nativeColor) return nativeColor;
  if (kind in KIND_COLORS) return KIND_COLORS[kind];
  // Derive a visually distinct hue from the kind name; keep sat/lightness
  // consistent so native blocks look similar to the JS-side ones.
  return `hsl(${kindHue(kind)} 62% 62%)`;
}

export function getChildren(block: XbloxBlock): { key: string; blocks: XbloxBlock[] }[] {
  if (block.kind === "if") return [{ key: "consequent", blocks: block.consequent }];
  if (block.kind === "elseIf" || block.kind === "else") return [{ key: "items", blocks: block.items }];
  if (block.kind === "for" || block.kind === "while" || block.kind === "switch") return [{ key: "items", blocks: block.items }];
  if (block.kind === "case" || block.kind === "switchDefault") return [{ key: "consequent", blocks: block.consequent }];
  // Native container blocks: read each declared child-list key off the block.
  const lists = nativeChildLists(block.kind);
  if (lists.length) {
    const rec = block as Record<string, unknown>;
    return lists.map((list) => ({
      key: list.key,
      blocks: Array.isArray(rec[list.key]) ? (rec[list.key] as XbloxBlock[]) : [],
    }));
  }
  return [];
}

export function primaryChildKey(block: XbloxBlock): string | null {
  if (block.kind === "if" || block.kind === "case" || block.kind === "switchDefault") return "consequent";
  if (block.kind === "for" || block.kind === "while" || block.kind === "switch" || block.kind === "elseIf" || block.kind === "else") return "items";
  const lists = nativeChildLists(block.kind);
  if (lists.length) {
    // Prefer the body/consequent role, else the first declared list.
    const body = lists.find((list) => list.role === "body" || list.role === "consequent");
    return (body ?? lists[0]).key;
  }
  return null;
}

// Soft placement model (docs/xblox/language.md D4): any block may live in any
// container — a misplaced case/else is an orphan warning at run time, never a
// blocked drop. Only explicit childLists.accepts constraints are honored.
export function canContain(parent: XbloxBlock, child: XbloxBlock): boolean {
  // Native containers may constrain accepted child kinds via childLists.accepts.
  // "*" is the wildcard (accept any kind) — the C++ default for iterable
  // producers like fsList; without honoring it every drop would be rejected.
  const lists = nativeChildLists(parent.kind);
  if (lists.length) {
    const accepts = lists.flatMap((list) => list.accepts ?? []);
    if (accepts.length && !accepts.includes("*") && !accepts.includes(child.kind)) return false;
    return true;
  }
  return primaryChildKey(parent) !== null;
}

export function itemPath(listPath: string, index: number) {
  return listPath ? `${listPath}/${index}` : String(index);
}

export function parseItemPath(path: string) {
  const parts = path.split("/");
  return {
    index: Number(parts[parts.length - 1]),
    listPath: parts.slice(0, -1).join("/"),
  };
}

export function parentPathForList(listPath: string) {
  if (!listPath) return null;
  const parts = listPath.split("/");
  return parts.slice(0, -1).join("/");
}

export function childKeyForList(listPath: string) {
  if (!listPath) return "";
  const parts = listPath.split("/");
  return parts[parts.length - 1];
}

export function hasSelectedAncestor(path: string, selected: Set<string>) {
  let current = parseItemPath(path).listPath;
  while (current) {
    const parent = parentPathForList(current);
    if (parent && selected.has(parent)) return true;
    current = parent ? parseItemPath(parent).listPath : "";
  }
  return false;
}

// Ancestry facts a list needs for static lints: whether the list is a
// switch's `items` (legal home for case/switchDefault) and whether some
// ancestor is a loop (legal home for break).
export type FlattenCtx = {
  parentKind?: string;
  childKey?: string;
  inLoop: boolean;
};

const ROOT_CTX: FlattenCtx = { inLoop: false };

function blockOpensLoop(kind: string): boolean {
  if (kind === "for" || kind === "while") return true;
  return Boolean(nativeBlockMeta.get(kind)?.iterable);
}

/** Reconstruct a FlattenCtx for an arbitrary list path (used by the folder view). */
export function listContext(blocks: BlockNode[], listPath: string): FlattenCtx {
  const ctx: FlattenCtx = { inLoop: false };
  let current = listPath;
  let nearest = true;
  while (current) {
    const parentPath = parentPathForList(current);
    if (!parentPath) break;
    const block = getBlockAtPath(blocks, parentPath);
    if (!block) break;
    if (nearest) {
      ctx.parentKind = block.kind;
      ctx.childKey = childKeyForList(current);
      nearest = false;
    }
    if (blockOpensLoop(block.kind)) ctx.inLoop = true;
    current = parseItemPath(parentPath).listPath;
  }
  return ctx;
}

function markChainSpan(rows: TreeRow[], first: number, last: number, id: string, depth: number, orphan: boolean) {
  for (let r = first; r <= last; r += 1) {
    const pos: ChainPos = first === last ? "only" : r === first ? "start" : r === last ? "end" : "mid";
    rows[r].chain = { id, pos, depth, orphan };
  }
}

// Flat tree rows with chain-section annotation. Chain detection mirrors the
// C++ list runner exactly: `if` opens a chain, contiguous `elseIf`/`else`
// siblings continue it (an `else` consumes it), anything else terminates it.
// A lone `if` gets no section — the rail/tint only appear once a chain has
// two or more members. Orphan members get a single amber span + lint.
function flattenList(blocks: XbloxBlock[], open: Set<string>, depth: number, listPath: string, ctx: FlattenCtx): TreeRow[] {
  const rows: TreeRow[] = [];
  let chain: { id: string; first: number; last: number; members: number; open: boolean } | null = null;

  const closeChain = () => {
    if (chain && chain.members >= 2) markChainSpan(rows, chain.first, chain.last, chain.id, depth, false);
    chain = null;
  };

  blocks.forEach((block, index) => {
    const path = itemPath(listPath, index);
    const rowIndex = rows.length;
    const row: TreeRow = { block, path, depth, listPath, index, setSize: blocks.length };
    rows.push(row);
    if (open.has(path)) {
      const childCtx: FlattenCtx = { inLoop: ctx.inLoop || blockOpensLoop(block.kind) };
      for (const group of getChildren(block)) {
        rows.push(...flattenList(group.blocks, open, depth + 1, `${path}/${group.key}`, {
          ...childCtx,
          parentKind: block.kind,
          childKey: group.key,
        }));
      }
    }

    const kind = block.kind;
    if (kind === "if") {
      closeChain();
      row.chainMember = "if";
      chain = { id: path, first: rowIndex, last: rows.length - 1, members: 1, open: true };
    } else if (kind === "elseIf" || kind === "else") {
      row.chainMember = kind;
      if (chain?.open) {
        chain.members += 1;
        chain.last = rows.length - 1;
        if (kind === "else") chain.open = false; // chain consumed
      } else {
        row.lint = `orphan ${kind} — no preceding if/elseIf sibling; body is skipped at run time`;
        closeChain();
        markChainSpan(rows, rowIndex, rows.length - 1, path, depth, true);
      }
    } else {
      closeChain();
      if ((kind === "case" || kind === "switchDefault") && !(ctx.parentKind === "switch" && ctx.childKey === "items")) {
        row.lint = `${kind} outside a switch — body is skipped at run time`;
      } else if (kind === "break" && !ctx.inLoop) {
        row.lint = "break outside a loop — ignored at run time";
      }
    }
  });
  closeChain();
  return rows;
}

export function flatten(blocks: BlockNode[], open: Set<string>, depth = 0, listPath = ""): TreeRow[] {
  return flattenList(blocks, open, depth, listPath, ROOT_CTX);
}

export function flattenGroup(blocks: XbloxBlock[], open: Set<string>, depth: number, listPath: string, ctx: FlattenCtx = ROOT_CTX): TreeRow[] {
  return flattenList(blocks, open, depth, listPath, ctx);
}

export function getBlockAtPath(blocks: BlockNode[], path: string): XbloxBlock | null {
  const parts = path.split("/");
  let list: XbloxBlock[] = blocks;
  let block: XbloxBlock | undefined;
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    const index = Number(part);
    if (!Number.isNaN(index)) {
      block = list[index];
      if (!block) return null;
      continue;
    }
    if (!block) return null;
    const group = getChildren(block).find((childGroup) => childGroup.key === part);
    if (!group) return null;
    list = group.blocks;
  }
  return block ?? null;
}

export function updateAtPath(blocks: BlockNode[], path: string, patch: Partial<Record<string, unknown>>): BlockNode[] {
  const parts = path.split("/");
  const updateList = (list: XbloxBlock[], partIndex: number): XbloxBlock[] => {
    const index = Number(parts[partIndex]);
    return list.map((block, currentIndex) => {
      if (currentIndex !== index) return block;
      if (partIndex === parts.length - 1) {
        const next = { ...block, ...patch } as Record<string, unknown>;
        for (const key of Object.keys(patch)) {
          if (patch[key] === undefined) delete next[key];
        }
        return next as XbloxBlock;
      }
      const key = parts[partIndex + 1];
      // Generic recursion into any declared child-list key (JS or native).
      const childList = getChildren(block).find((group) => group.key === key)?.blocks;
      if (childList) {
        return { ...block, [key]: updateList(childList as BlockNode[], partIndex + 2) } as XbloxBlock;
      }
      return block;
    });
  };
  return updateList(blocks, 0) as BlockNode[];
}

export function getListAtPath(blocks: BlockNode[], listPath: string): XbloxBlock[] {
  if (!listPath) return blocks;
  const parentPath = parentPathForList(listPath);
  const key = childKeyForList(listPath);
  const parent = parentPath ? getBlockAtPath(blocks, parentPath) : null;
  return parent ? (getChildren(parent).find((group) => group.key === key)?.blocks ?? []) : [];
}

export function setListAtPath(blocks: BlockNode[], listPath: string, nextList: XbloxBlock[]): BlockNode[] {
  if (!listPath) return nextList as BlockNode[];
  const parentPath = parentPathForList(listPath);
  const key = childKeyForList(listPath);
  if (!parentPath) return blocks;
  return updateAtPath(blocks, parentPath, { [key]: nextList });
}

export function canInsertIntoList(blocks: BlockNode[], listPath: string, block: XbloxBlock) {
  if (!listPath) return true;
  const parentPath = parentPathForList(listPath);
  const key = childKeyForList(listPath);
  const parent = parentPath ? getBlockAtPath(blocks, parentPath) : null;
  if (!parent || !getChildren(parent).some((group) => group.key === key)) return false;
  return canContain(parent, block);
}

export function insertIntoList(blocks: BlockNode[], listPath: string, index: number, block: XbloxBlock): BlockNode[] {
  if (!canInsertIntoList(blocks, listPath, block)) return blocks;
  const list = getListAtPath(blocks, listPath);
  const next = [...list];
  next.splice(Math.max(0, Math.min(index, next.length)), 0, block);
  return setListAtPath(blocks, listPath, next);
}

export function removeAtPath(blocks: BlockNode[], path: string): { nextBlocks: BlockNode[]; removed: XbloxBlock | null; listPath: string; index: number } {
  const { listPath, index } = parseItemPath(path);
  const list = getListAtPath(blocks, listPath);
  const removed = list[index] ?? null;
  if (!removed) return { nextBlocks: blocks, removed: null, listPath, index };
  return {
    nextBlocks: setListAtPath(blocks, listPath, list.filter((_, currentIndex) => currentIndex !== index)),
    removed,
    listPath,
    index,
  };
}

export function deleteSelectedFromList(list: XbloxBlock[], listPath: string, selected: Set<string>): XbloxBlock[] {
  const next: XbloxBlock[] = [];
  list.forEach((block, index) => {
    const path = itemPath(listPath, index);
    if (selected.has(path)) return;
    if (block.kind === "if") {
      next.push({
        ...block,
        consequent: deleteSelectedFromList(block.consequent, `${path}/consequent`, selected) as BlockNode[],
      });
      return;
    }
    if (block.kind === "elseIf" || block.kind === "else") {
      next.push({ ...block, items: deleteSelectedFromList(block.items, `${path}/items`, selected) as BlockNode[] });
      return;
    }
    if (block.kind === "for" || block.kind === "while") {
      next.push({ ...block, items: deleteSelectedFromList(block.items, `${path}/items`, selected) as BlockNode[] });
      return;
    }
    if (block.kind === "switch") {
      next.push({ ...block, items: deleteSelectedFromList(block.items, `${path}/items`, selected) as SwitchItemNode[] });
      return;
    }
    if (block.kind === "case" || block.kind === "switchDefault") {
      next.push({ ...block, consequent: deleteSelectedFromList(block.consequent, `${path}/consequent`, selected) as BlockNode[] });
      return;
    }
    const childGroups = getChildren(block);
    if (childGroups.length) {
      const patched: Record<string, unknown> = { ...block };
      for (const group of childGroups) {
        patched[group.key] = deleteSelectedFromList(group.blocks, `${path}/${group.key}`, selected);
      }
      next.push(patched as XbloxBlock);
      return;
    }
    next.push(block);
  });
  return next;
}

export function moveSelectedWithinList(blocks: BlockNode[], listPath: string, selected: Set<string>, direction: -1 | 1) {
  const list = getListAtPath(blocks, listPath);
  const selectedIndices = new Set<number>();
  list.forEach((_, index) => {
    if (selected.has(itemPath(listPath, index))) selectedIndices.add(index);
  });
  if (!selectedIndices.size) return { nextBlocks: blocks, nextSelected: selected };

  const entries = list.map((block, oldIndex) => ({ block, oldIndex, selected: selectedIndices.has(oldIndex) }));
  if (direction < 0) {
    for (let i = 1; i < entries.length; i += 1) {
      if (entries[i].selected && !entries[i - 1].selected) {
        [entries[i - 1], entries[i]] = [entries[i], entries[i - 1]];
      }
    }
  } else {
    for (let i = entries.length - 2; i >= 0; i -= 1) {
      if (entries[i].selected && !entries[i + 1].selected) {
        [entries[i], entries[i + 1]] = [entries[i + 1], entries[i]];
      }
    }
  }

  const nextSelected = new Set<string>();
  entries.forEach((entry, newIndex) => {
    if (entry.selected) nextSelected.add(itemPath(listPath, newIndex));
  });
  return {
    nextBlocks: setListAtPath(
      blocks,
      listPath,
      entries.map((entry) => entry.block),
    ),
    nextSelected,
  };
}

export function insertManyIntoList(blocks: BlockNode[], listPath: string, index: number, moving: XbloxBlock[]) {
  if (moving.some((block) => !canInsertIntoList(blocks, listPath, block))) return blocks;
  const list = getListAtPath(blocks, listPath);
  const next = [...list];
  next.splice(Math.max(0, Math.min(index, next.length)), 0, ...moving);
  return setListAtPath(blocks, listPath, next);
}

export function moveSelectedAcrossLists(blocks: BlockNode[], activePath: string, selected: Set<string>, direction: -1 | 1) {
  const { listPath } = parseItemPath(activePath);
  const list = getListAtPath(blocks, listPath);
  const selectedIndices = list
    .map((_, index) => index)
    .filter((index) => selected.has(itemPath(listPath, index)));

  if (!selectedIndices.length) return { nextBlocks: blocks, nextSelected: selected };

  const minIndex = Math.min(...selectedIndices);
  const maxIndex = Math.max(...selectedIndices);
  const canMoveWithinList = direction < 0 ? minIndex > 0 : maxIndex < list.length - 1;
  if (canMoveWithinList) return moveSelectedWithinList(blocks, listPath, selected, direction);
  if (!listPath) return { nextBlocks: blocks, nextSelected: selected };

  const parentPath = parentPathForList(listPath);
  if (!parentPath) return { nextBlocks: blocks, nextSelected: selected };

  const parentPosition = parseItemPath(parentPath);
  const moving = selectedIndices.map((index) => list[index]).filter((block): block is XbloxBlock => Boolean(block));
  if (moving.some((block) => !canInsertIntoList(blocks, parentPosition.listPath, block))) {
    return { nextBlocks: blocks, nextSelected: selected };
  }

  const nextChildList = list.filter((_, index) => !selectedIndices.includes(index));
  const withoutMoving = setListAtPath(blocks, listPath, nextChildList);
  const insertIndex = direction < 0 ? parentPosition.index : parentPosition.index + 1;
  if (moving.some((block) => !canInsertIntoList(withoutMoving, parentPosition.listPath, block))) {
    return { nextBlocks: blocks, nextSelected: selected };
  }
  const nextBlocks = insertManyIntoList(withoutMoving, parentPosition.listPath, insertIndex, moving);
  const nextSelected = new Set(moving.map((_, offset) => itemPath(parentPosition.listPath, insertIndex + offset)));

  return { nextBlocks, nextSelected };
}

export function moveSelectedOutOfList(blocks: BlockNode[], activePath: string, selected: Set<string>) {
  const { listPath } = parseItemPath(activePath);
  if (!listPath) return { nextBlocks: blocks, nextSelected: selected };

  const parentPath = parentPathForList(listPath);
  if (!parentPath) return { nextBlocks: blocks, nextSelected: selected };

  const parentPosition = parseItemPath(parentPath);
  const list = getListAtPath(blocks, listPath);
  const selectedIndices = list
    .map((_, index) => index)
    .filter((index) => selected.has(itemPath(listPath, index)));
  if (!selectedIndices.length) return { nextBlocks: blocks, nextSelected: selected };

  const moving = selectedIndices.map((index) => list[index]).filter((block): block is XbloxBlock => Boolean(block));
  if (moving.some((block) => !canInsertIntoList(blocks, parentPosition.listPath, block))) {
    return { nextBlocks: blocks, nextSelected: selected };
  }

  const nextChildList = list.filter((_, index) => !selectedIndices.includes(index));
  const withoutMoving = setListAtPath(blocks, listPath, nextChildList);
  const insertIndex = parentPosition.index + 1;
  if (moving.some((block) => !canInsertIntoList(withoutMoving, parentPosition.listPath, block))) {
    return { nextBlocks: blocks, nextSelected: selected };
  }

  const nextBlocks = insertManyIntoList(withoutMoving, parentPosition.listPath, insertIndex, moving);
  const nextSelected = new Set(moving.map((_, offset) => itemPath(parentPosition.listPath, insertIndex + offset)));
  return { nextBlocks, nextSelected };
}

export function moveSelectedIntoPreviousSibling(blocks: BlockNode[], activePath: string, selected: Set<string>) {
  const { listPath, index: activeIndex } = parseItemPath(activePath);
  const list = getListAtPath(blocks, listPath);
  const selectedIndices = list
    .map((_, index) => index)
    .filter((index) => selected.has(itemPath(listPath, index)));
  if (!selectedIndices.length) return { nextBlocks: blocks, nextSelected: selected, openPath: null as string | null };

  const minIndex = Math.min(...selectedIndices);
  const targetIndex = minIndex - 1;
  if (targetIndex < 0) return { nextBlocks: blocks, nextSelected: selected, openPath: null as string | null };

  const targetBlock = list[targetIndex];
  const childKey = targetBlock ? primaryChildKey(targetBlock) : null;
  if (!targetBlock || !childKey) return { nextBlocks: blocks, nextSelected: selected, openPath: null as string | null };

  const moving = selectedIndices.map((index) => list[index]).filter((block): block is XbloxBlock => Boolean(block));
  const targetPath = itemPath(listPath, targetIndex);
  const childListPath = `${targetPath}/${childKey}`;
  if (moving.some((block) => !canInsertIntoList(blocks, childListPath, block))) {
    return { nextBlocks: blocks, nextSelected: selected, openPath: null as string | null };
  }

  const nextSourceList = list.filter((_, index) => !selectedIndices.includes(index));
  let nextBlocks = setListAtPath(blocks, listPath, nextSourceList);
  const adjustedTargetIndex = selectedIndices.some((index) => index < targetIndex) ? activeIndex - selectedIndices.filter((index) => index < targetIndex).length : targetIndex;
  const openPath = itemPath(listPath, adjustedTargetIndex);
  const adjustedChildListPath = `${openPath}/${childKey}`;
  const insertIndex = getListAtPath(nextBlocks, adjustedChildListPath).length;
  if (moving.some((block) => !canInsertIntoList(nextBlocks, adjustedChildListPath, block))) {
    return { nextBlocks: blocks, nextSelected: selected, openPath: null as string | null };
  }

  nextBlocks = insertManyIntoList(nextBlocks, adjustedChildListPath, insertIndex, moving);
  const nextSelected = new Set(moving.map((_, offset) => itemPath(adjustedChildListPath, insertIndex + offset)));
  return { nextBlocks, nextSelected, openPath };
}
