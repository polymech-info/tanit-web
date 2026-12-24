import { normalizeVfsRelativePath } from "./vfsPathUtils";
import { DEFAULT_MODEL_VFS_MOUNT, VFS_MOUNTS } from "./vfsMounts";
import {
  downloadProgressPercent,
  formatVfsBytes,
  mergeRemoteEntries,
  type VfsLocalStatusEntry,
  type VfsLocalStatusReply,
  type VfsRemoteListEntry,
  type VfsRemoteListReply,
} from "./vfsRemoteList";

/** Public VFS mount for shipped model assets. */
export { DEFAULT_MODEL_VFS_MOUNT };

/** Default glob when listing the remote model mount root. */
export const DEFAULT_MODEL_VFS_GLOB = VFS_MOUNTS.models.defaultPattern;

/** Shipped model assets pulled from the public `models` VFS mount. */
export type ModelCatalogEntry = {
  id: string;
  remotePath: string;
  description: string;
  kind: "file" | "directory";
  /** Hugging Face repo used to pull the model card description. */
  hfRepoId?: string;
};

export type ModelLocalStatusEntry = VfsLocalStatusEntry;
export type ModelsLocalStatusReply = VfsLocalStatusReply;
export type ModelRemoteListEntry = VfsRemoteListEntry;
export type ModelsRemoteListReply = VfsRemoteListReply;

export const MODEL_CATALOG: ModelCatalogEntry[] = [
  {
    id: "models-minilm",
    remotePath: "all-MiniLM-L6-v2.Q4_K_M.gguf",
    description: "all-MiniLM-L6-v2 Q4_K_M embedding weights",
    hfRepoId: "sentence-transformers/all-MiniLM-L6-v2",
    kind: "file",
  },
  {
    id: "models-bge",
    remotePath: "bge-small-en-v1.5-q8_0.gguf",
    description: "bge-small-en-v1.5 q8_0 embedding weights",
    hfRepoId: "BAAI/bge-small-en-v1.5",
    kind: "file",
  },
  {
    id: "models-tokenizer",
    remotePath: "tokenizer.gguf",
    description: "VibeVoice tokenizer GGUF",
    kind: "file",
  },
  {
    id: "models-kompress",
    remotePath: "kompress",
    description: "Kompress ONNX scorer bundle",
    kind: "directory",
  },
];

export function catalogEntryForPath(path: string): ModelCatalogEntry | undefined {
  const normalized = normalizeVfsRelativePath(path);
  return MODEL_CATALOG.find((entry) => normalizeVfsRelativePath(entry.remotePath) === normalized);
}

export function mergeCatalogWithRemote(
  catalog: readonly ModelCatalogEntry[],
  remote: readonly ModelRemoteListEntry[],
): ModelCatalogEntry[] {
  return mergeRemoteEntries(catalog, remote, (item) => ({
    id: `remote-${normalizeVfsRelativePath(item.path).replace(/[\\/]/g, "-")}`,
    remotePath: normalizeVfsRelativePath(item.path),
    description: item.name || item.path,
    kind: item.kind === "directory" ? "directory" : "file",
  }));
}

export const formatModelBytes = formatVfsBytes;
export { downloadProgressPercent };
