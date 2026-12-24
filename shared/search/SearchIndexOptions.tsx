import type { FormEvent, KeyboardEvent } from "react";

import { Checkbox } from "../components/ui/checkbox";
import type { SearchConfigDomains } from "./searchOptionsModel";

export type SearchIndexOptionsValue = {
  inputsText: string;
  content: string;
  backend: string;
  indexPolicy: "same-dir" | "specific-dir" | "disabled";
  indexDirText: string;
  adapter: string;
  fingerprint: string;
  model: string;
  threads: number;
  gpuLayers: number;
  metaPrompt: string;
  reindex: boolean;
};

type SearchIndexOptionsProps = {
  value: SearchIndexOptionsValue;
  domains: SearchConfigDomains;
  adapters: string[];
  currentFolder?: string;
  currentFile?: string;
  foundStores?: string[];
  running?: boolean;
  disabled?: boolean;
  onChange: (next: SearchIndexOptionsValue) => void;
  onSubmit: () => void;
  onCancel?: () => void;
};

const DEFAULT_IMAGE_META_PROMPT = "Describe this image for search indexing in one short paragraph.";
const CONTENT_OPTIONS = ["any", "document", "image", "code", "text", "office"] as const;
const CONTENT_LABELS: Record<string, string> = {
  any: "all",
  document: "documents",
  image: "images",
  code: "code",
  text: "text",
  office: "office",
};

function compactPath(path: string): string {
  return path.split(/[\\/]+/).filter(Boolean).slice(-3).join("/") || path;
}

export function SearchIndexOptions(props: SearchIndexOptionsProps) {
  const {
    value,
    domains,
    adapters,
    currentFolder = "",
    currentFile = "",
    foundStores = [],
    running = false,
    disabled = false,
    onChange,
    onSubmit,
    onCancel,
  } = props;

  const patch = (partial: Partial<SearchIndexOptionsValue>) => onChange({ ...value, ...partial });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      if (!running && !disabled) onSubmit();
    }
  };
  const domainContentOptions = domains.contents.filter((content) => CONTENT_OPTIONS.includes(content as typeof CONTENT_OPTIONS[number]));
  const contentOptions = CONTENT_OPTIONS.filter((content) => content === "any" || domainContentOptions.includes(content));
  const adapterOptions = ["auto", ...adapters.filter((adapter) => adapter && adapter !== "auto")];
  const applyContentPreset = (content: string) => {
    const next: Partial<SearchIndexOptionsValue> = {
      content,
      backend: "vector",
      fingerprint: value.fingerprint || "cheap",
    };
    if (content === "any") {
      next.adapter = "";
      next.model = value.model;
    } else if (content === "image") {
      next.adapter = value.adapter && ["ocr-local", "llm-meta"].includes(value.adapter) ? value.adapter : "ocr-local";
      next.metaPrompt = value.adapter === "llm-meta" && !value.metaPrompt ? DEFAULT_IMAGE_META_PROMPT : value.metaPrompt;
    } else if (content === "code") {
      next.adapter = "code-heuristic";
    } else if (content === "text" || content === "document") {
      next.adapter = "";
    } else if (content === "office") {
      next.adapter = "office-officecli";
    }
    patch(next);
  };

  return (
    <form id="search-index-options-form" className="pm-search-index-options" onSubmit={submit} onKeyDown={onKeyDown}>
      <div className="pm-search-index-head">
        <div>
          <div className="pm-search-card-title">Index This Folder</div>
          <div className="pm-search-muted">Convenience index builder for the current Search context.</div>
        </div>
        <div className="pm-search-index-actions">
          <button
            id="search-index-start-btn"
            type="submit"
            className="pm-search-btn pm-search-btn--primary"
            disabled={running || disabled}
          >
            {running ? "Indexing..." : "Index"}
          </button>
          <button
            id="search-index-cancel-btn"
            type="button"
            className="pm-search-btn pm-search-btn--ghost"
            disabled={!running || !onCancel}
            onClick={onCancel}
          >
            Cancel
          </button>
        </div>
      </div>

      <label className="pm-search-field">
        <span className="pm-search-field-label">Input Paths</span>
        <textarea
          id="search-index-inputs-textarea"
          className="pm-search-field-textarea"
          placeholder={currentFolder || "One path or glob per line"}
          value={value.inputsText}
          onChange={(event) => patch({ inputsText: event.target.value })}
        />
      </label>

      <div className="pm-search-index-quick-actions">
        <button
          id="search-index-use-current-folder"
          type="button"
          className="pm-search-found-store"
          disabled={!currentFolder}
          title={currentFolder}
          onClick={() => patch({ inputsText: currentFolder })}
        >
          Folder: {currentFolder ? compactPath(currentFolder) : "n/a"}
        </button>
        <button
          id="search-index-use-current-file"
          type="button"
          className="pm-search-found-store"
          disabled={!currentFile}
          title={currentFile}
          onClick={() => patch({ inputsText: currentFile })}
        >
          File: {currentFile ? compactPath(currentFile) : "n/a"}
        </button>
        {foundStores.map((store) => (
          <button
            key={store}
            type="button"
            className="pm-search-found-store"
            title={store}
            onClick={() => patch({ indexPolicy: "specific-dir", indexDirText: store })}
          >
            Store: {compactPath(store)}
          </button>
        ))}
      </div>

      <div className="pm-search-advanced-grid">
        <label className="pm-search-field">
          <span className="pm-search-field-label">Content</span>
          <select
            id="search-index-content-select"
            className="pm-search-field-input"
            value={value.content}
            onChange={(event) => applyContentPreset(event.target.value)}
          >
            {(contentOptions.length ? contentOptions : CONTENT_OPTIONS).map((content) => (
              <option key={content} value={content}>{CONTENT_LABELS[content] || content}</option>
            ))}
          </select>
        </label>
        <label className="pm-search-field">
          <span className="pm-search-field-label">Backend</span>
          <select
            id="search-index-backend-select"
            className="pm-search-field-input"
            value={value.backend}
            onChange={(event) => patch({ backend: event.target.value })}
          >
            {["vector"].map((backend) => (
              <option key={backend} value={backend}>{backend}</option>
            ))}
          </select>
        </label>
        <label className="pm-search-field">
          <span className="pm-search-field-label">Index Policy</span>
          <select
            id="search-index-policy-select"
            className="pm-search-field-input"
            value={value.indexPolicy}
            onChange={(event) => patch({ indexPolicy: event.target.value as SearchIndexOptionsValue["indexPolicy"] })}
          >
            <option value="same-dir">same-dir</option>
            <option value="specific-dir">specific-dir</option>
            <option value="disabled">disabled</option>
          </select>
        </label>
        <label className="pm-search-field">
          <span className="pm-search-field-label">Adapter</span>
          <select
            id="search-index-adapter-select"
            className="pm-search-field-input"
            value={value.adapter || "auto"}
            onChange={(event) => {
              const adapter = event.target.value === "auto" ? "" : event.target.value;
              patch({
                adapter,
                metaPrompt: adapter === "llm-meta" && !value.metaPrompt ? DEFAULT_IMAGE_META_PROMPT : value.metaPrompt,
              });
            }}
          >
            {adapterOptions.map((adapter) => (
              <option key={adapter} value={adapter}>{adapter}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="pm-search-advanced-grid pm-search-advanced-grid--wide">
        <label className="pm-search-field">
          <span className="pm-search-field-label">Index Dir</span>
          <textarea
            id="search-index-dir-textarea"
            className="pm-search-field-textarea pm-search-field-textarea--compact"
            placeholder="Only required for specific-dir"
            value={value.indexDirText}
            onChange={(event) => patch({ indexDirText: event.target.value })}
          />
        </label>
        <label className="pm-search-field">
          <span className="pm-search-field-label">Model</span>
          <input
            id="search-index-model-input"
            className="pm-search-field-input"
            value={value.model}
            onChange={(event) => patch({ model: event.target.value })}
            placeholder="Auto model (e.g. bge-small-en-v1.5-q8_0.gguf)"
          />
        </label>
      </div>

      <div className="pm-search-advanced-grid">
        <label className="pm-search-field">
          <span className="pm-search-field-label">Fingerprint</span>
          <select
            id="search-index-fingerprint-select"
            className="pm-search-field-input"
            value={value.fingerprint}
            onChange={(event) => patch({ fingerprint: event.target.value })}
          >
            <option value="cheap">cheap</option>
            <option value="off">off</option>
          </select>
        </label>
        <label className="pm-search-field">
          <span className="pm-search-field-label">Threads</span>
          <input
            id="search-index-threads-input"
            className="pm-search-field-input"
            type="number"
            min={1}
            value={value.threads}
            onChange={(event) => patch({ threads: Math.max(1, Number(event.target.value || 4)) })}
          />
        </label>
        <label className="pm-search-field">
          <span className="pm-search-field-label">GPU Layers</span>
          <input
            id="search-index-gpu-layers-input"
            className="pm-search-field-input"
            type="number"
            value={value.gpuLayers}
            onChange={(event) => patch({ gpuLayers: Number(event.target.value || 0) })}
          />
        </label>
        <label className="pm-search-inline-check pm-search-index-reindex">
          <Checkbox
            id="search-index-reindex-toggle"
            checked={value.reindex}
            onCheckedChange={(checked) => patch({ reindex: checked === true })}
          />
          Reindex changed cache entries
        </label>
      </div>

      <label className="pm-search-field">
        <span className="pm-search-field-label">Meta Prompt</span>
        <textarea
          id="search-index-meta-prompt-textarea"
          className="pm-search-field-textarea pm-search-field-textarea--compact"
          placeholder="Optional, used by llm-meta image indexing"
          value={value.metaPrompt}
          onChange={(event) => patch({ metaPrompt: event.target.value })}
        />
      </label>

    </form>
  );
}
