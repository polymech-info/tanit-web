import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "../../lib/utils";
import { serializeForClipboard } from "./serializeForClipboard";
import "./json-tree-compact.css";

export type CompactJSONTreeHandle = {
  focus: () => void;
  copySelection: () => void;
  getJqPath: () => string;
};

export type CompactJSONTreeProps = {
  data: unknown;
  rootLabel?: string;
  className?: string;
  onExit?: () => void;
  footerMode?: "full" | "path-only";
  hideFooterCopy?: boolean;
  onSelectionChange?: (selection: { jqPath: string; value: unknown; valueText: string }) => void;
};

function compactType(value: unknown) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function compactSummary(value: unknown) {
  if (value === null) return "null";
  if (Array.isArray(value)) return `[${value.length}]`;
  if (typeof value === "object") return `{${Object.keys(value as Record<string, unknown>).length}}`;
  if (typeof value === "string") return value;
  return String(value);
}

type CompactNode = {
  name: string;
  value: unknown;
  depth: number;
  path: string;
  segments: string[];
};

function compactPath(segments: string[]) {
  return segments.length ? `$.${segments.join(".")}` : "$";
}

function flattenCompactNodes(value: unknown, rootLabel: string, expanded: Set<string>) {
  const nodes: CompactNode[] = [];
  const walk = (name: string, nodeValue: unknown, depth: number, segments: string[]) => {
    const path = compactPath(segments);
    nodes.push({ name, value: nodeValue, depth, path, segments });
    if (nodeValue === null || typeof nodeValue !== "object" || !expanded.has(path)) return;
    Object.entries(nodeValue as Record<string, unknown>).forEach(([key, child]) => {
      walk(key, child, depth + 1, [...segments, key]);
    });
  };
  walk(rootLabel, value, 0, []);
  return nodes;
}

function jqSegment(segment: string) {
  if (/^\d+$/.test(segment)) return `[${segment}]`;
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(segment)) return `.${segment}`;
  return `[${JSON.stringify(segment)}]`;
}

function jqPath(segments: string[]) {
  return segments.length ? segments.map(jqSegment).join("") : ".";
}

function writeClipboardText(text: string) {
  navigator.clipboard.writeText(text).catch(() => {
    const el = document.createElement("textarea");
    el.value = text;
    el.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(el);
    el.select();
    document.execCommand("copy");
    document.body.removeChild(el);
  });
}

function CompactJSONNode({
  name,
  value,
  depth,
  path,
  segments,
  expanded,
  selectedPath,
  toggle,
  select,
}: {
  name: string;
  value: unknown;
  depth: number;
  path: string;
  segments: string[];
  expanded: Set<string>;
  selectedPath: string;
  toggle: (path: string) => void;
  select: (path: string) => void;
}) {
  const canExpand = value !== null && typeof value === "object";
  const isOpen = expanded.has(path);
  const entries = canExpand ? Object.entries(value as Record<string, unknown>) : [];
  return (
    <div className="json-tree-compact-node">
      <button
        type="button"
        className={cn("json-tree-compact-row", canExpand && "is-expandable", selectedPath === path && "is-selected")}
        style={{ paddingLeft: 4 + depth * 12 }}
        data-compact-json-path={path}
        onClick={() => {
          select(path);
          if (canExpand) toggle(path);
        }}
        title={canExpand ? "Expand/collapse" : undefined}
      >
        <span className="json-tree-compact-caret">{canExpand ? (isOpen ? "v" : ">") : ""}</span>
        <span className="json-tree-compact-key">{name}</span>
        <span className={`json-tree-compact-type is-${compactType(value)}`}>{compactType(value)}</span>
        <span className="json-tree-compact-value">{compactSummary(value)}</span>
      </button>
      {canExpand && isOpen ? (
        <div className="json-tree-compact-children">
          {entries.map(([key, child]) => (
            <CompactJSONNode
              key={`${path}.${key}`}
              name={key}
              value={child}
              depth={depth + 1}
              path={compactPath([...segments, key])}
              segments={[...segments, key]}
              expanded={expanded}
              selectedPath={selectedPath}
              toggle={toggle}
              select={select}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export const CompactJSONTree = forwardRef<CompactJSONTreeHandle, CompactJSONTreeProps>(function CompactJSONTree({
  data,
  rootLabel = "Root",
  className,
  onExit,
  footerMode = "full",
  hideFooterCopy = false,
  onSelectionChange,
}, ref) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(["$"]));
  const [selectedPath, setSelectedPath] = useState("$");
  const [pathCopied, setPathCopied] = useState(false);
  const compactRef = useRef<HTMLDivElement>(null);
  const parsedData = useMemo(() => {
    if (typeof data === "string") {
      try {
        return JSON.parse(data);
      } catch {
        return data;
      }
    }
    return data;
  }, [data]);
  const visibleNodes = useMemo(
    () => flattenCompactNodes(parsedData, rootLabel, expanded),
    [expanded, parsedData, rootLabel],
  );
  const selectedNode = visibleNodes.find((node) => node.path === selectedPath) ?? visibleNodes[0];
  const selectedJqPath = jqPath([rootLabel, ...(selectedNode?.segments ?? [])]);
  const selectedValueText = serializeForClipboard(selectedNode?.value);
  const toggle = useCallback((path: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);
  const select = useCallback((path: string) => {
    setSelectedPath(path);
  }, []);
  const copySelectedPath = useCallback(() => {
    writeClipboardText(selectedJqPath);
    setPathCopied(true);
    window.setTimeout(() => setPathCopied(false), 1200);
  }, [selectedJqPath]);
  const copySelectedValue = useCallback(() => {
    writeClipboardText(selectedValueText);
  }, [selectedValueText]);
  useImperativeHandle(ref, () => ({
    focus: () => compactRef.current?.focus({ preventScroll: true }),
    copySelection: copySelectedValue,
    getJqPath: () => selectedJqPath,
  }), [copySelectedValue, selectedJqPath]);
  useEffect(() => {
    onSelectionChange?.({
      jqPath: selectedJqPath,
      value: selectedNode?.value,
      valueText: selectedValueText,
    });
  }, [onSelectionChange, selectedJqPath, selectedNode?.value, selectedValueText]);
  const selectByIndex = useCallback((index: number) => {
    const node = visibleNodes[Math.max(0, Math.min(index, visibleNodes.length - 1))];
    if (!node) return;
    setSelectedPath(node.path);
    requestAnimationFrame(() => {
      compactRef.current
        ?.querySelector<HTMLElement>(`[data-compact-json-path="${CSS.escape(node.path)}"]`)
        ?.scrollIntoView({ block: "nearest" });
    });
  }, [visibleNodes]);
  const handleKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    if (!visibleNodes.length) return;
    const index = Math.max(0, visibleNodes.findIndex((node) => node.path === selectedPath));
    const current = visibleNodes[index];
    const canExpand = current?.value !== null && typeof current?.value === "object";
    if (event.key === "ArrowDown") {
      event.preventDefault();
      selectByIndex(index + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      selectByIndex(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      selectByIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      selectByIndex(visibleNodes.length - 1);
    } else if (event.key === "Enter" || event.key === "ArrowRight") {
      if (!current || !canExpand) return;
      event.preventDefault();
      if (!expanded.has(current.path)) toggle(current.path);
    } else if (event.key === "ArrowLeft" || event.key === "Backspace") {
      if (!current) return;
      event.preventDefault();
      if (event.key === "ArrowLeft" && canExpand && expanded.has(current.path)) {
        toggle(current.path);
        return;
      }
      if (current.segments.length === 0) {
        onExit?.();
        return;
      }
      const parentSegments = current.segments.slice(0, -1);
      selectByIndex(Math.max(0, visibleNodes.findIndex((node) => node.path === compactPath(parentSegments))));
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c") {
      event.preventDefault();
      copySelectedValue();
    }
  }, [copySelectedValue, expanded, onExit, selectByIndex, selectedPath, toggle, visibleNodes]);

  if (parsedData == null || typeof parsedData !== "object") {
    return (
      <div className={cn("json-tree-compact", className)}>
        <pre className="json-tree-compact-value" style={{ margin: 0, padding: "0.35rem" }}>
          {serializeForClipboard(parsedData)}
        </pre>
      </div>
    );
  }

  return (
    <div className={cn("json-tree-compact", className)}>
      <div ref={compactRef} className="json-tree-compact-scroll" tabIndex={0} onKeyDown={handleKeyDown}>
        <CompactJSONNode
          name={rootLabel}
          value={parsedData}
          depth={0}
          path="$"
          segments={[]}
          expanded={expanded}
          selectedPath={selectedPath}
          toggle={toggle}
          select={select}
        />
      </div>
      <div className={cn("json-tree-compact-jq", footerMode === "path-only" && "json-tree-compact-jq--path-only")}>
        <div className="json-tree-compact-footer-cell">
          <span className="json-tree-compact-footer-label">Path</span>
          <span className="json-tree-compact-footer-text" title={selectedJqPath}>{selectedJqPath}</span>
        </div>
        {footerMode === "full" ? (
          <div className="json-tree-compact-footer-cell json-tree-compact-footer-cell--value">
            <span className="json-tree-compact-footer-label">Value</span>
            <span className="json-tree-compact-footer-text">{selectedValueText}</span>
          </div>
        ) : null}
        {!hideFooterCopy || footerMode === "path-only" ? (
          <button type="button" onClick={copySelectedPath} title="Copy jq path">
            {pathCopied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          </button>
        ) : null}
      </div>
    </div>
  );
});
