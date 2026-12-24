import { xbloxGateway } from "@/xblox/rpc/gateway";

const blockHelpCache = new Map<string, string | null>();
const inflightBlockHelp = new Map<string, Promise<string | null>>();

function cacheKey(blockKind: string, lang: string): string {
  return `${lang}:${blockKind}`;
}

export function getCachedBlockHelp(blockKind: string, lang: string): string | null | undefined {
  const key = cacheKey(blockKind, lang);
  if (blockHelpCache.has(key)) return blockHelpCache.get(key)!;
  return undefined;
}

export function readBlockHelpCached(blockKind: string, lang: string): Promise<string | null> {
  const key = cacheKey(blockKind, lang);
  const cached = blockHelpCache.get(key);
  if (cached !== undefined) return Promise.resolve(cached);

  const inflight = inflightBlockHelp.get(key);
  if (inflight) return inflight;

  const request = xbloxGateway.readBlockHelp(blockKind, lang).then((result) => {
    const text = result.ok && result.data?.found && result.data.text ? result.data.text : null;
    blockHelpCache.set(key, text);
    inflightBlockHelp.delete(key);
    return text;
  }).catch(() => {
    blockHelpCache.set(key, null);
    inflightBlockHelp.delete(key);
    return null;
  });

  inflightBlockHelp.set(key, request);
  return request;
}

/** Warm cache for all block kinds in a document (fire-and-forget). */
export function prefetchBlockHelpKinds(blockKinds: Iterable<string>, lang: string): void {
  for (const kind of blockKinds) {
    if (!kind || getCachedBlockHelp(kind, lang) !== undefined) continue;
    void readBlockHelpCached(kind, lang);
  }
}
