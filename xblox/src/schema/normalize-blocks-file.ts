import type { BlockNode, BlocksFile } from "./blocks-file";

type JsonRecord = Record<string, unknown>;

export type BlockIdMigrationDiagnostic = {
  code: "duplicate_block_id" | "rewritten_path_binding";
  path: string;
  message: string;
};

export type NormalizeBlocksFileResult = {
  document: BlocksFile;
  changed: boolean;
  diagnostics: BlockIdMigrationDiagnostic[];
};

function objectRecord(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

function blockKind(value: JsonRecord): string {
  return typeof value.kind === "string" && value.kind.trim()
    ? value.kind.trim()
    : "block";
}

function randomSuffix(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.getRandomValues) {
    const values = new Uint32Array(2);
    cryptoApi.getRandomValues(values);
    return `${values[0].toString(36)}${values[1].toString(36)}`
      .padStart(12, "0")
      .slice(0, 6);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
    .slice(-6)
    .padStart(6, "0");
}

export function createStableBlockId(kind: string, used: ReadonlySet<string> = new Set()): string {
  const prefix = (kind.trim() || "block").replace(/[^A-Za-z0-9_-]+/g, "-");
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const candidate = `${prefix}-${randomSuffix()}`;
    if (!used.has(candidate)) return candidate;
  }
  throw new Error(`Unable to allocate a unique blockId for ${prefix}`);
}

export function collectStableBlockIds(blocks: readonly BlockNode[]): Set<string> {
  const ids = new Set<string>();
  const visit = (items: readonly BlockNode[]) => {
    for (const item of items) {
      const block = objectRecord(item);
      if (!block) continue;
      if (typeof block.blockId === "string" && block.blockId.trim())
        ids.add(block.blockId);
      for (const key of ["items", "consequent"] as const) {
        if (Array.isArray(block[key])) visit(block[key] as BlockNode[]);
      }
    }
  };
  visit(blocks);
  return ids;
}

export function regenerateBlockIds(
  blocks: readonly BlockNode[],
  reservedIds: ReadonlySet<string> = new Set(),
): BlockNode[] {
  const usedIds = new Set(reservedIds);
  const remap = new Map<string, string>();
  const cloned: JsonRecord[] = [];

  const cloneList = (items: readonly BlockNode[]): BlockNode[] => (
    items.flatMap((item): BlockNode[] => {
      const source = objectRecord(item);
      if (!source || typeof source.kind !== "string") return [];
      const next: JsonRecord = { ...source };
      const nextId = createStableBlockId(blockKind(source), usedIds);
      usedIds.add(nextId);
      if (typeof source.blockId === "string" && source.blockId)
        remap.set(source.blockId, nextId);
      next.blockId = nextId;
      for (const key of ["items", "consequent"] as const) {
        if (Array.isArray(source[key]))
          next[key] = cloneList(source[key] as BlockNode[]);
      }
      cloned.push(next);
      return [next as BlockNode];
    })
  );

  const roots = cloneList(blocks);
  for (const block of cloned) {
    const bindings = objectRecord(block.bindings);
    if (!bindings) continue;
    let nextBindings: JsonRecord | null = null;
    for (const [param, rawBinding] of Object.entries(bindings)) {
      const binding = objectRecord(rawBinding);
      if (!binding || binding.kind !== "blockOutput" ||
          typeof binding.blockId !== "string") continue;
      const nextSourceId = remap.get(binding.blockId);
      if (!nextSourceId) continue;
      nextBindings ??= { ...bindings };
      nextBindings[param] = { ...binding, blockId: nextSourceId };
    }
    if (nextBindings) block.bindings = nextBindings;
  }
  return roots;
}

export function normalizeBlocksFile(input: unknown): NormalizeBlocksFileResult {
  const source = objectRecord(input) ?? {};
  const sourceRoots = Array.isArray(source.roots) ? source.roots : [];
  const usedIds = new Set<string>();
  const pathToBlockId = new Map<string, string>();
  const migratedBlocks: Array<{ path: string; block: JsonRecord }> = [];
  const diagnostics: BlockIdMigrationDiagnostic[] = [];
  let changed = source.version !== 2;

  const migrateList = (list: unknown[], listPath: string): BlockNode[] => (
    list.flatMap((value, index): BlockNode[] => {
      const sourceBlock = objectRecord(value);
      if (!sourceBlock || typeof sourceBlock.kind !== "string") return [];

      const path = listPath ? `${listPath}/${index}` : String(index);
      const next: JsonRecord = { ...sourceBlock };
      const existing = typeof sourceBlock.blockId === "string"
        ? sourceBlock.blockId.trim()
        : "";
      let blockId = existing;
      if (!blockId || usedIds.has(blockId)) {
        if (blockId) {
          diagnostics.push({
            code: "duplicate_block_id",
            path,
            message: `Duplicate blockId ${blockId}; generated a replacement for ${path}`,
          });
        }
        blockId = createStableBlockId(blockKind(sourceBlock), usedIds);
        changed = true;
      }
      usedIds.add(blockId);
      pathToBlockId.set(path, blockId);
      next.blockId = blockId;

      for (const key of ["items", "consequent"] as const) {
        const children = sourceBlock[key];
        if (Array.isArray(children))
          next[key] = migrateList(children, `${path}/${key}`);
      }

      migratedBlocks.push({ path, block: next });
      return [next as BlockNode];
    })
  );

  const roots = migrateList(sourceRoots, "");

  // Legacy editable-wiring builds persisted producer paths ("0/items/2") in
  // binding.blockId. Rewrite those paths after every block has its stable ID.
  for (const { path, block } of migratedBlocks) {
    const rawBindings = objectRecord(block.bindings);
    if (!rawBindings) continue;
    let nextBindings: JsonRecord | null = null;
    for (const [param, rawBinding] of Object.entries(rawBindings)) {
      const binding = objectRecord(rawBinding);
      if (!binding || binding.kind !== "blockOutput" ||
          typeof binding.blockId !== "string") continue;
      const legacyRef = binding.blockId;
      if (usedIds.has(legacyRef)) continue;
      const stableRef = pathToBlockId.get(legacyRef);
      if (!stableRef) continue;
      nextBindings ??= { ...rawBindings };
      nextBindings[param] = { ...binding, blockId: stableRef };
      diagnostics.push({
        code: "rewritten_path_binding",
        path,
        message: `Rewrote ${param} producer path ${legacyRef} to ${stableRef}`,
      });
      changed = true;
    }
    if (nextBindings) block.bindings = nextBindings;
  }

  const document: BlocksFile = {
    ...source,
    version: 2,
    context: objectRecord(source.context) ?? {},
    roots,
  } as BlocksFile;

  return { document, changed, diagnostics };
}
