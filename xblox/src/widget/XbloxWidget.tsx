import { useMemo, useState } from "react";

import type { BlockNode, BlocksFile } from "@/schema/blocks-file";
import { staticNativePalette } from "./staticPalette";

export type XbloxWidgetOptions = {
  showToolbar?: boolean;
  showPalette?: boolean;
  showProperties?: boolean;
  editable?: boolean;
  showContext?: boolean;
  defaultExpandedDepth?: number;
  maxHeight?: number | string;
  theme?: "dark" | "light";
};

export type XbloxWidgetProps = XbloxWidgetOptions & {
  document?: BlocksFile | string;
};

const CHILD_LIST_KEYS = new Set(["children", "then", "else", "body", "items", "steps", "cases", "branches"]);

function parseDocument(document: BlocksFile | string | undefined): BlocksFile {
  if (typeof document === "string") {
    try {
      const parsed = JSON.parse(document) as BlocksFile;
      return normalizeDocument(parsed);
    } catch {
      return { version: 1, roots: [] };
    }
  }
  return normalizeDocument(document);
}

function normalizeDocument(document: BlocksFile | undefined): BlocksFile {
  return {
    version: 1,
    context: document?.context && typeof document.context === "object" ? document.context : {},
    roots: Array.isArray(document?.roots) ? document.roots : [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function childLists(block: BlockNode): Array<[string, BlockNode[]]> {
  return Object.entries(block).flatMap(([key, value]) => {
    if (!CHILD_LIST_KEYS.has(key) || !Array.isArray(value)) return [];
    if (!value.every(isRecord)) return [];
    return [[key, value as BlockNode[]]];
  });
}

function scalarEntries(block: BlockNode): Array<[string, unknown]> {
  return Object.entries(block).filter(([key, value]) => {
    if (key === "kind" || key === "id" || key === "title") return false;
    if (CHILD_LIST_KEYS.has(key) && Array.isArray(value)) return false;
    return value == null || typeof value !== "object";
  });
}

function BlockRow({
  block,
  depth,
  defaultExpandedDepth,
  labelForKind,
}: {
  block: BlockNode;
  depth: number;
  defaultExpandedDepth: number;
  labelForKind: Map<string, string>;
}) {
  const record = block as Record<string, unknown>;
  const kind = typeof record.kind === "string" ? record.kind : "unknown";
  const title = typeof record.title === "string" && record.title ? record.title : labelForKind.get(kind);
  const disabled = block.enabled === false;
  const children = childLists(block);
  const scalars = scalarEntries(block);

  return (
    <details open={depth < defaultExpandedDepth} className="xblox-widget-node">
      <summary>
        <span className="xblox-widget-kind">{kind}</span>
        {title ? <span className="xblox-widget-title">{title}</span> : null}
        {disabled ? <span className="xblox-widget-muted">disabled</span> : null}
      </summary>
      {scalars.length ? (
        <dl className="xblox-widget-params">
          {scalars.map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>{String(value)}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {children.map(([name, blocks]) => (
        <div key={name} className="xblox-widget-child-list">
          <div className="xblox-widget-child-name">{name}</div>
          {blocks.map((child, index) => (
            <BlockRow
              key={typeof (child as Record<string, unknown>).id === "string" ? (child as Record<string, unknown>).id as string : `${name}-${index}`}
              block={child}
              depth={depth + 1}
              defaultExpandedDepth={defaultExpandedDepth}
              labelForKind={labelForKind}
            />
          ))}
        </div>
      ))}
    </details>
  );
}

export function XbloxWidget({
  document,
  showToolbar = true,
  showPalette = true,
  showContext = false,
  defaultExpandedDepth = 2,
  maxHeight,
  theme = "dark",
}: XbloxWidgetProps) {
  const initialDocument = useMemo(() => parseDocument(document), [document]);
  const nativePalette = useMemo(staticNativePalette, []);
  const labelForKind = useMemo(() => new Map(nativePalette.map((item) => [item.kind, item.label])), [nativePalette]);
  const [copied, setCopied] = useState(false);
  const maxHeightStyle = typeof maxHeight === "number" ? `${maxHeight}px` : maxHeight;

  const copyJson = () => {
    const json = typeof document === "string" ? document : JSON.stringify(initialDocument, null, 2);
    void navigator.clipboard?.writeText(json).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 900);
    });
  };

  return (
    <section className={`xblox-app xblox-widget xblox-theme-${theme}`} style={{ maxHeight: maxHeightStyle }}>
      {showToolbar ? (
        <div className="xblox-widget-toolbar">
          <strong>XBlox</strong>
          <span>{initialDocument.roots.length} root block(s)</span>
          {showPalette ? <span>{nativePalette.length} palette block(s)</span> : null}
          <button type="button" onClick={copyJson}>{copied ? "Copied" : "Copy JSON"}</button>
        </div>
      ) : null}
      {showContext && initialDocument.context && Object.keys(initialDocument.context).length ? (
        <pre className="xblox-widget-context">{JSON.stringify(initialDocument.context, null, 2)}</pre>
      ) : null}
      <div className="xblox-widget-tree">
        {initialDocument.roots.map((block, index) => (
          <BlockRow
            key={typeof (block as Record<string, unknown>).id === "string" ? (block as Record<string, unknown>).id as string : index}
            block={block}
            depth={0}
            defaultExpandedDepth={defaultExpandedDepth}
            labelForKind={labelForKind}
          />
        ))}
      </div>
    </section>
  );
}
