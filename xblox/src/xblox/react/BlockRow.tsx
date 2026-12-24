import { useCallback, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useDrag, useDrop } from "react-dnd";
import { TriangleAlert, Variable } from "lucide-react";

import { blockDisplayKind, blockLabel, blockStoreVar, getChildren, kindColor, type TreeRow, type XbloxBlock } from "./BlockModel";
import { DND_TYPE, type DragItem, type DropPlacement } from "./BlockUtils";
import { useBlockTreeStore } from "./BlockTreeStore";

type BlockRowProps = {
  row: TreeRow;
};

// UI-automation contract (UIA / win-assistant app_use+app_inspect): the HTML
// `id` surfaces as the UIA AutomationId — the highest-priority stable selector
// in the assistant's element scoring. Rows are `xblox:<path>`, inline param
// editors `xblox:<path>:<field>` (reachable via the UIA Value pattern).
const rowAutomationId = (path: string) => `xblox:${path}`;
const fieldAutomationId = (path: string, field: string) => `xblox:${path}:${field}`;

export function BlockRow({ row }: BlockRowProps) {
  const selected = useBlockTreeStore((state) => state.selectedPaths.has(row.path));
  const expanded = useBlockTreeStore((state) => state.open.has(row.path));
  const runState = useBlockTreeStore((state) => state.runState);
  const selectRow = useBlockTreeStore((state) => state.selectRow);
  const activateRow = useBlockTreeStore((state) => state.activateRow);
  const toggleRow = useBlockTreeStore((state) => state.toggleRow);
  const dropLine = useBlockTreeStore((state) => state.dropLine);
  const canDropOnRow = useBlockTreeStore((state) => state.canDropOnRow);
  const canDropInside = useBlockTreeStore((state) => state.canDropInside);
  const patchRow = useBlockTreeStore((state) => state.patchRow);
  const openRow = useBlockTreeStore((state) => state.openRow);
  const contextMenuRow = useBlockTreeStore((state) => state.contextMenuRow);
  const setHoverChain = useBlockTreeStore((state) => state.setHoverChain);
  const chainHover = useBlockTreeStore((state) => Boolean(row.chain) && state.hoverChain === row.chain?.id);
  const status = runState?.[row.path] ?? ("id" in row.block && typeof row.block.id === "string" ? runState?.[row.block.id] : undefined);
  const enabled = (row.block as XbloxBlock & { enabled?: boolean }).enabled !== false;
  const hasChildren = getChildren(row.block).some((group) => group.blocks.length > 0);
  const storeVar = blockStoreVar(row.block);
  const [dropPlacement, setDropPlacement] = useState<DropPlacement | null>(null);
  const [dropValid, setDropValid] = useState(true);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [, dragRef] = useDrag(
    () => ({
      type: DND_TYPE,
      item: { source: "tree", path: row.path } satisfies DragItem,
    }),
    [row.path],
  );
  const [{ isOver }, dropRef] = useDrop(
    () => ({
      accept: DND_TYPE,
      hover: (item: DragItem, monitor) => {
        const clientOffset = monitor.getClientOffset();
        const node = rowRef.current;
        if (!clientOffset || !node) return;
        const rect = node.getBoundingClientRect();
        const relativeY = (clientOffset.y - rect.top) / Math.max(rect.height, 1);
        const canNest = canDropInside(row.path, item);
        if (canNest && relativeY > 0.28 && relativeY < 0.72) {
          setDropPlacement("inside");
          setDropValid(canDropOnRow(row.path, "inside", item));
          return;
        }
        const nextPlacement = relativeY < 0.5 ? "before" : "after";
        setDropPlacement(nextPlacement);
        setDropValid(canDropOnRow(row.path, nextPlacement, item));
      },
      drop: (item: DragItem) => {
        if (dropValid) dropLine(row.path, dropPlacement ?? "after", item);
        setDropPlacement(null);
        setDropValid(true);
      },
      collect: (monitor) => ({ isOver: monitor.isOver({ shallow: true }) }),
    }),
    [canDropInside, canDropOnRow, dropLine, dropPlacement, dropValid, row.path],
  );
  const ref = useCallback(
    (el: HTMLDivElement | null) => {
      rowRef.current = el;
      dragRef(dropRef(el));
    },
    [dragRef, dropRef],
  );
  const border =
    status?.status === "ok"
      ? "color-mix(in srgb, #22c55e 22%, transparent)"
      : status?.status === "error" || status?.status === "skipped"
        ? "color-mix(in srgb, #ef4444 22%, transparent)"
        : status?.status === "running"
          ? "var(--xblox-running-color, #38bdf8)"
          : selected
            ? "var(--xblox-selected-row-border, transparent)"
            : "transparent";
  const background =
    status?.status === "error" || status?.status === "skipped"
      ? "var(--xblox-error-row-bg, #2f0f16)"
      : isOver
        ? "var(--xblox-drop-row-bg, #082f49)"
        : undefined; // normal + selected background handled by CSS
  // Chain section tint as a background-image: it layers under the CSS
  // background-color states (hover/selected) instead of fighting them.
  const chainColor = row.chain?.orphan ? "var(--xblox-warning, #f59e0b)" : "hsl(240 58% 72%)";
  const chainTint = row.chain
    ? `linear-gradient(90deg, color-mix(in srgb, ${chainColor} ${chainHover ? 13 : row.chain.orphan ? 10 : 7}%, transparent), transparent 85%)`
    : undefined;
  const label = blockLabel(row.block);
  const displayKind = blockDisplayKind(row.block);
  return (
    <div
      ref={ref}
      id={rowAutomationId(row.path)}
      role="treeitem"
      // Roving tabindex: the selected row is the tree's tab stop; every row is
      // programmatically focusable (UIA SetFocus / IsKeyboardFocusable).
      tabIndex={selected ? 0 : -1}
      aria-selected={selected}
      aria-expanded={hasChildren ? expanded : undefined}
      aria-label={label ? `${displayKind}: ${label}` : displayKind}
      aria-level={row.depth + 1}
      aria-posinset={row.index + 1}
      aria-setsize={row.setSize}
      onMouseDown={(event) => {
        const target = event.target as HTMLElement;
        if (!target.closest("input, textarea, select, button, a, [contenteditable='true']")) {
          rowRef.current?.focus({ preventScroll: true });
        }
      }}
      onClick={(event) => selectRow(row.path, event)}
      onContextMenu={(event) => contextMenuRow(row.path, event)}
      onDoubleClick={() => openRow(row.path)}
      onMouseEnter={row.chain ? () => setHoverChain(row.chain?.id ?? null) : undefined}
      onMouseLeave={row.chain ? () => setHoverChain(null) : undefined}
      title={isOver && !dropValid ? "Cannot drop here" : isOver && dropPlacement === "inside" ? "Drop inside this block" : status?.error}
      className="xblox-tree-row"
      data-run-status={status?.status}
      data-enabled={String(enabled)}
      data-kind={row.block.kind}
      data-chain-member={row.chainMember}
      data-drop-placement={isOver ? (dropPlacement ?? "after") : undefined}
      data-drop-valid={isOver ? String(dropValid) : undefined}
      style={{
        paddingLeft: 3 + row.depth * 10,
        "--rkc": kindColor(row.block.kind),
        borderColor: border,
        background,
        backgroundImage: chainTint,
        filter: enabled ? undefined : "grayscale(0.45)",
        opacity: enabled ? undefined : 0.48,
      } as React.CSSProperties}
    >
      {row.chain ? (
        <span
          aria-hidden
          className="xblox-chain-rail"
          data-pos={row.chain.pos}
          data-orphan={row.chain.orphan ? "true" : undefined}
          data-hover={chainHover ? "true" : undefined}
          style={{ left: 1 + row.chain.depth * 10 }}
        />
      ) : null}
      <button
        type="button"
        aria-label={hasChildren ? (expanded ? "Collapse" : "Expand") : undefined}
        aria-hidden={hasChildren ? undefined : true}
        tabIndex={hasChildren ? undefined : -1}
        onClick={(event) => {
          event.stopPropagation();
          toggleRow(row.path);
        }}
      >
        {hasChildren ? (expanded ? "v" : ">") : ""}
      </button>
      <span className="xblox-tree-row-kind" title={row.block.kind}>{displayKind}</span>
      {row.lint ? (
        <span className="xblox-lint-badge" title={row.lint}>
          <TriangleAlert size={12} aria-hidden />
        </span>
      ) : null}
      <InlineBlockEditor
        block={row.block}
        path={row.path}
        onActivate={() => activateRow(row.path)}
        onPatch={(patch) => patchRow(row.path, patch)}
        onEnter={() => openRow(row.path)}
      />
      {storeVar ? (
        <span className="xblox-tree-row-store" title={`stores result → ${storeVar}`}>
          <Variable size={12} aria-hidden />
          <span className="xblox-tree-row-store-name">{storeVar}</span>
        </span>
      ) : null}
      {status?.status && status.status !== "idle" ? (
        <small className={`xblox-status-pill xblox-status-pill--${status.status}`} style={{ marginLeft: "auto" }}>
          {status.status}
        </small>
      ) : null}
    </div>
  );
}

function InlineBlockEditor({
  block,
  path,
  onActivate,
  onPatch,
  onEnter,
}: {
  block: XbloxBlock;
  path: string;
  onActivate: () => void;
  onPatch: (patch: Partial<Record<string, unknown>>) => void;
  onEnter: () => void;
}) {
  const stopTreeMouse = (event: MouseEvent<HTMLInputElement | HTMLSelectElement>) => {
    event.stopPropagation();
  };
  const handleFocus = () => {
    onActivate();
  };
  const stopTreeKeys = (event: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
    event.stopPropagation();
    if (event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.blur();
      onEnter();
    }
  };
  const inputClass = "xblox-inline-input";

  if (block.kind === "if" || block.kind === "while" || block.kind === "elseIf") {
    return (
      <label className="xblox-inline-expr">
        <span>{block.kind === "while" ? "cond" : "condition"}</span>
        <input
          id={fieldAutomationId(path, "condition")}
          aria-label="Condition expression"
          data-xblox-inline-path={path}
          className={inputClass}
          value={block.condition}
          onMouseDown={stopTreeMouse}
          onClick={stopTreeMouse}
          onFocus={handleFocus}
          onKeyDown={stopTreeKeys}
          onChange={(event) => onPatch({ condition: event.target.value })}
        />
      </label>
    );
  }

  if (block.kind === "switch") {
    return (
      <label className="xblox-inline-expr">
        <input
          id={fieldAutomationId(path, "variable")}
          aria-label="Switch variable"
          data-xblox-inline-path={path}
          className={inputClass}
          value={block.variable}
          onMouseDown={stopTreeMouse}
          onClick={stopTreeMouse}
          onFocus={handleFocus}
          onKeyDown={stopTreeKeys}
          onChange={(event) => onPatch({ variable: event.target.value })}
        />
      </label>
    );
  }

  if (block.kind === "setVariable") {
    return (
      <span className="xblox-inline-expr">
        <span>set</span>
        <input
          id={fieldAutomationId(path, "name")}
          aria-label="Variable name"
          data-xblox-inline-path={path}
          className="xblox-inline-input small"
          value={block.name}
          onMouseDown={stopTreeMouse}
          onClick={stopTreeMouse}
          onFocus={handleFocus}
          onKeyDown={stopTreeKeys}
          onChange={(event) => onPatch({ name: event.target.value })}
          title="Variable name"
        />
        <input
          id={fieldAutomationId(path, "expression")}
          aria-label="Expression"
          data-xblox-inline-path={path}
          className={inputClass}
          value={block.expression ?? (typeof block.value === "string" || typeof block.value === "number" || typeof block.value === "boolean" ? String(block.value) : "")}
          onMouseDown={stopTreeMouse}
          onClick={stopTreeMouse}
          onFocus={handleFocus}
          onKeyDown={stopTreeKeys}
          onChange={(event) => onPatch({ expression: event.target.value })}
          title="Expression"
        />
      </span>
    );
  }

  if (block.kind === "getVariable") {
    return (
      <span className="xblox-inline-expr">
        <span>get</span>
        <input
          id={fieldAutomationId(path, "name")}
          aria-label="Variable name"
          data-xblox-inline-path={path}
          className="xblox-inline-input small"
          value={block.name}
          onMouseDown={stopTreeMouse}
          onClick={stopTreeMouse}
          onFocus={handleFocus}
          onKeyDown={stopTreeKeys}
          onChange={(event) => onPatch({ name: event.target.value })}
          title="Variable name"
        />
        <input
          id={fieldAutomationId(path, "target")}
          aria-label="Target variable"
          data-xblox-inline-path={path}
          className={inputClass}
          value={block.target ?? ""}
          onMouseDown={stopTreeMouse}
          onClick={stopTreeMouse}
          onFocus={handleFocus}
          onKeyDown={stopTreeKeys}
          onChange={(event) => onPatch({ target: event.target.value })}
          title="Optional target variable"
        />
      </span>
    );
  }

  if (block.kind === "log") {
    return (
      <span className="xblox-inline-expr">
        <select
          id={fieldAutomationId(path, "level")}
          aria-label="Log level"
          data-xblox-inline-path={path}
          className="xblox-inline-select"
          value={block.level || "trace"}
          onMouseDown={stopTreeMouse}
          onClick={stopTreeMouse}
          onFocus={handleFocus}
          onKeyDown={stopTreeKeys}
          onChange={(event) => onPatch({ level: event.target.value })}
        >
          <option value="trace">trace</option>
          <option value="debug">debug</option>
          <option value="info">info</option>
          <option value="warn">warn</option>
          <option value="error">error</option>
          <option value="critical">critical</option>
        </select>
        <input
          id={fieldAutomationId(path, "message")}
          aria-label="Message"
          data-xblox-inline-path={path}
          className={inputClass}
          value={block.message}
          onMouseDown={stopTreeMouse}
          onClick={stopTreeMouse}
          onFocus={handleFocus}
          onKeyDown={stopTreeKeys}
          onChange={(event) => onPatch({ message: event.target.value })}
          title="Message or expression"
        />
      </span>
    );
  }

  if (block.kind === "case") {
    return (
      <span className="xblox-inline-expr">
        <select
          id={fieldAutomationId(path, "comparator")}
          aria-label="Case comparator"
          data-xblox-inline-path={path}
          className="xblox-inline-select"
          value={block.comparator}
          onMouseDown={stopTreeMouse}
          onClick={stopTreeMouse}
          onFocus={handleFocus}
          onKeyDown={stopTreeKeys}
          onChange={(event) => onPatch({ comparator: event.target.value })}
        >
          <option value="===">===</option>
          <option value="!==">!==</option>
          <option value=">">&gt;</option>
          <option value=">=">&gt;=</option>
          <option value="<">&lt;</option>
          <option value="<=">&lt;=</option>
        </select>
        <input
          id={fieldAutomationId(path, "expression")}
          aria-label="Case expression"
          data-xblox-inline-path={path}
          className={inputClass}
          value={block.expression}
          onMouseDown={stopTreeMouse}
          onClick={stopTreeMouse}
          onFocus={handleFocus}
          onKeyDown={stopTreeKeys}
          onChange={(event) => onPatch({ expression: event.target.value })}
        />
      </span>
    );
  }

  if (block.kind === "for") {
    return (
      <span className="xblox-inline-expr">
        <input
          id={fieldAutomationId(path, "initial")}
          aria-label="Initial value"
          data-xblox-inline-path={path}
          className="xblox-inline-input small"
          value={block.initial}
          onMouseDown={stopTreeMouse}
          onClick={stopTreeMouse}
          onFocus={handleFocus}
          onKeyDown={stopTreeKeys}
          onChange={(event) => onPatch({ initial: event.target.value })}
          title="Initial"
        />
        <input
          id={fieldAutomationId(path, "comparator")}
          aria-label="Comparator"
          data-xblox-inline-path={path}
          className="xblox-inline-input tiny"
          value={block.comparator}
          onMouseDown={stopTreeMouse}
          onClick={stopTreeMouse}
          onFocus={handleFocus}
          onKeyDown={stopTreeKeys}
          onChange={(event) => onPatch({ comparator: event.target.value })}
          title="Comparator"
        />
        <input
          id={fieldAutomationId(path, "final")}
          aria-label="Final value"
          data-xblox-inline-path={path}
          className="xblox-inline-input small"
          value={block.final}
          onMouseDown={stopTreeMouse}
          onClick={stopTreeMouse}
          onFocus={handleFocus}
          onKeyDown={stopTreeKeys}
          onChange={(event) => onPatch({ final: event.target.value })}
          title="Final"
        />
        <input
          id={fieldAutomationId(path, "modifier")}
          aria-label="Step modifier"
          data-xblox-inline-path={path}
          className="xblox-inline-input tiny"
          value={block.modifier}
          onMouseDown={stopTreeMouse}
          onClick={stopTreeMouse}
          onFocus={handleFocus}
          onKeyDown={stopTreeKeys}
          onChange={(event) => onPatch({ modifier: event.target.value })}
          title="Modifier"
        />
      </span>
    );
  }

  // Static text summaries (prompts, paths, commands, messages, …) render as
  // code so the underlying value reads as literal text, not a label.
  return <CodeText className="xblox-tree-row-label xblox-tree-row-code" text={blockLabel(block)} />;
}

// Built-in app placeholders (resolved by command_variables). Colored distinctly
// from user/scope variables so they stand out in args.
const BUILTIN_VARS = new Set([
  "CURRENT_FILE",
  "CURRENT_FILE_NAME",
  "CURRENT_PATH",
  "CURRENT_DIR",
  "CURRENT_DIRECTORY",
  "CURRENT_SELECTION",
  "CURRENT_HWND",
  "CURRENT_PID",
  "CURRENT_WINTITLE",
  "CURRENT_PROCESS",
  "CURRENT_SCREEN_SPEC",
  "VOICE_WAKE",
  "VOICE_COMMAND",
  "VOICE_FULL",
  "SELECTION",
  "CLIPBOARD",
  "WORKSPACE",
]);

// Matches ${...} interpolations and the bare PREVIOUS/PREV context value.
const VAR_TOKEN_RE = /\$\{[^}]*\}|\bPREVIOUS\b|\bPREV\b/g;

function varKindClass(inner: string): string {
  const name = inner.trim();
  if (name.startsWith("ENV:")) return "xblox-var--env";
  if (BUILTIN_VARS.has(name)) return "xblox-var--builtin";
  return "xblox-var--user";
}

// Renders a string as code, highlighting variable references. Pure display —
// editable inline inputs stay plain (a text <input> can't style substrings).
function CodeText({ text, className }: { text: string; className?: string }) {
  if (!text) return <code className={className} />;
  const nodes: React.ReactNode[] = [];
  let last = 0;
  let key = 0;
  VAR_TOKEN_RE.lastIndex = 0;
  for (let m = VAR_TOKEN_RE.exec(text); m; m = VAR_TOKEN_RE.exec(text)) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    const token = m[0];
    if (token.startsWith("${")) {
      const inner = token.slice(2, -1);
      nodes.push(
        <span key={key++} className={`xblox-var ${varKindClass(inner)}`}>
          <span className="xblox-var-brace">{"${"}</span>
          <span className="xblox-var-name">{inner}</span>
          <span className="xblox-var-brace">{"}"}</span>
        </span>,
      );
    } else {
      nodes.push(
        <span key={key++} className="xblox-var xblox-var--prev">
          {token}
        </span>,
      );
    }
    last = m.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return <code className={className}>{nodes}</code>;
}
