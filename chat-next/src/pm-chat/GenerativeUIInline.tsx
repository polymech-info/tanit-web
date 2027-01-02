import { Component, type ErrorInfo, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { A2uiSurface, type ReactCatalogComponent } from "@a2ui/react";
import { MessageProcessor, RELAXED_VALIDATION, type ProcessableMessage } from "@a2ui/web_core";
import {
  injectBasicCatalogStyles,
  setMarkdownRenderer,
} from "@a2ui/web_core/v0_9/basic_catalog";
import { renderMarkdown } from "@a2ui/markdown-it";

import { tanitCatalogV09, tanitCatalogV1 } from "./a2uiTanitCatalog";
import { usePmChatStore, type GenerativeUI } from "./pmChatStore";
import { hasWebProviderHost } from "./hostBridge";
import { isWebChatHost } from "./chatHost";

let a2uiBootstrapped = false;

function ensureA2uiBootstrapped(): void {
  if (a2uiBootstrapped) return;
  a2uiBootstrapped = true;
  try {
    injectBasicCatalogStyles();
    setMarkdownRenderer(renderMarkdown);
  } catch (err) {
    console.warn("[pm-a2ui] bootstrap warning:", err);
  }
}

/**
 * Parse A2UI messages from a JSON array, single-line JSONL, or concatenated
 * multi-line pretty-printed JSON objects using a balanced-brace scanner.
 */
export function parseA2uiMessages(raw: string): unknown[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // fall through to balanced-object scanner
    }
  }

  const out: unknown[] = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let start = -1;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i]!;
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{") {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        const slice = trimmed.slice(start, i + 1);
        start = -1;
        try {
          const obj = JSON.parse(slice);
          if (obj && typeof obj === "object") {
            if (Array.isArray((obj as { messages?: unknown }).messages)) {
              out.push(...((obj as { messages: unknown[] }).messages));
            } else {
              out.push(obj);
            }
          }
        } catch {
          // ignore malformed chunk
        }
      } else if (depth < 0) {
        depth = 0;
        start = -1;
      }
    }
  }
  return out;
}

function normalizeComponentsList(rawComponents: unknown[]): {
  components: Record<string, unknown>[];
  choicePickerPaths: Set<string>;
} {
  const out: Record<string, unknown>[] = [];
  const synthesized: Record<string, unknown>[] = [];
  const choicePickerPaths = new Set<string>();

  for (const item of rawComponents) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const c: Record<string, unknown> = { ...(item as Record<string, unknown>) };
    const kind = typeof c.component === "string" ? c.component : "";
    const id = typeof c.id === "string" ? c.id : `c_${out.length}`;

    if (kind === "Button") {
      if (typeof c.label === "string") {
        if (!c.child) {
          const labelId = `${id}__label`;
          synthesized.push({ id: labelId, component: "Text", text: c.label });
          c.child = labelId;
        }
        delete c.label;
      }
      if (c.action && typeof c.action === "object" && !Array.isArray(c.action)) {
        const act = c.action as Record<string, unknown>;
        if (!act.event && !act.functionCall) {
          const name = typeof act.name === "string" ? act.name : "action";
          const ctx: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(act)) {
            if (k !== "name") ctx[k] = v;
          }
          c.action = { event: { name, ...(Object.keys(ctx).length ? { context: ctx } : {}) } };
        }
      }
    } else if (kind === "ChoicePicker") {
      if (Array.isArray(c.options)) {
        c.options = c.options.map((opt) =>
          typeof opt === "string" || typeof opt === "number"
            ? { label: String(opt), value: String(opt) }
            : opt,
        );
      }
      if (typeof c.value === "string") {
        c.value = [c.value];
      } else if (c.value && typeof c.value === "object" && !Array.isArray(c.value)) {
        const p = (c.value as { path?: unknown }).path;
        if (typeof p === "string" && p.startsWith("/")) {
          choicePickerPaths.add(p.slice(1));
        }
      }
    } else if (kind === "Card") {
      if (Array.isArray(c.children) && !c.child) {
        const colId = `${id}__col`;
        synthesized.push({ id: colId, component: "Column", children: c.children });
        c.child = colId;
        delete c.children;
      }
    } else if (kind === "TextField") {
      if (!c.label && typeof c.placeholder === "string") c.label = c.placeholder;
      delete c.placeholder;
    } else if (kind === "Slider") {
      if (typeof c.max !== "number") c.max = 100;
      delete c.step;
    }

    out.push(c);
  }

  const all = [...out, ...synthesized];
  const validIds = new Set(
    all.map((c) => (typeof c.id === "string" ? c.id : "")).filter(Boolean),
  );
  for (const c of all) {
    if (Array.isArray(c.children)) {
      c.children = c.children.filter(
        (cid) => typeof cid === "string" && validIds.has(cid),
      );
    }
  }
  return { components: all, choicePickerPaths };
}

const A2UI_ACTION_KEYS = ["createSurface", "updateComponents", "updateDataModel", "deleteSurface"] as const;

function normalizeMessage(
  msg: unknown,
  choicePickerPaths: Set<string>,
): ProcessableMessage[] {
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) return [];
  const src = msg as Record<string, unknown>;
  const presentKeys = A2UI_ACTION_KEYS.filter((k) => src[k] && typeof src[k] === "object");
  if (presentKeys.length === 0) return [];

  const rawVer = typeof src.version === "string" ? src.version.trim() : "";
  const isV1 = rawVer === "1.0" || rawVer === "v1.0" || rawVer === "1";
  const version = isV1 ? "1.0" : "v0.9";

  // Split combined multi-action objects into individual v0.9/v1.0 messages.
  const out: ProcessableMessage[] = [];
  for (const actionKey of presentKeys) {
    const copy: Record<string, unknown> = { version, [actionKey]: src[actionKey] };

    if (actionKey === "createSurface" && !Array.isArray(copy.createSurface)) {
      const cs = { ...(copy.createSurface as Record<string, unknown>) };
      const cid = typeof cs.catalogId === "string" ? cs.catalogId.trim() : "";
      const validIds = new Set([tanitCatalogV09.id, tanitCatalogV1.id]);
      if (!cid || !validIds.has(cid)) {
        cs.catalogId = isV1 ? tanitCatalogV1.id : tanitCatalogV09.id;
      }
      copy.createSurface = cs;
    }

    if (actionKey === "updateComponents" && !Array.isArray(copy.updateComponents)) {
      const uc = { ...(copy.updateComponents as Record<string, unknown>) };
      if (Array.isArray(uc.components)) {
        const { components, choicePickerPaths: paths } = normalizeComponentsList(uc.components);
        for (const p of paths) choicePickerPaths.add(p);
        uc.components = components;
      }
      copy.updateComponents = uc;
    }

    if (
      actionKey === "updateDataModel" &&
      !Array.isArray(copy.updateDataModel) &&
      choicePickerPaths.size > 0
    ) {
      const udm = { ...(copy.updateDataModel as Record<string, unknown>) };
      if (udm.value && typeof udm.value === "object" && !Array.isArray(udm.value)) {
        const val = { ...(udm.value as Record<string, unknown>) };
        for (const key of choicePickerPaths) {
          if (typeof val[key] === "string") val[key] = [val[key]];
        }
        udm.value = val;
      }
      copy.updateDataModel = udm;
    }

    out.push(copy as unknown as ProcessableMessage);
  }
  return out;
}

function formatActionSummary(action: Record<string, unknown>): string {
  const name =
    typeof action.name === "string"
      ? action.name
      : typeof action.actionName === "string"
        ? action.actionName
        : "action";
  const ctx =
    action.context && typeof action.context === "object"
      ? (action.context as Record<string, unknown>)
      : undefined;
  const pairs = ctx
    ? Object.entries(ctx)
        .filter(([, v]) => v !== undefined && v !== null && v !== "")
        .map(([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`)
    : [];
  return pairs.length ? `${name} (${pairs.join(", ")})` : name;
}

class A2uiErrorBoundary extends Component<
  { fallback?: string; children: ReactNode },
  { error: string | null }
> {
  state = { error: null as string | null };

  static getDerivedStateFromError(err: Error) {
    return { error: err?.message || "A2UI render error" };
  }

  componentDidCatch(err: Error, info: ErrorInfo) {
    console.warn("[pm-a2ui] surface render error:", err, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="pm-a2ui-fallback">
          {this.props.fallback || `UI preview unavailable (${this.state.error})`}
        </div>
      );
    }
    return this.props.children;
  }
}

export type GenerativeUIProps = {
  /** Pre-parsed A2UI payload (from `role: "ui"` entries). */
  ui?: GenerativeUI;
  /** Raw JSON / JSONL string (from fenced ```a2ui blocks in assistant markdown). */
  raw?: string;
  /** Plain-text fallback if messages fail to parse or render. */
  fallback?: string;
  /** Entry id when attached to a `role: "ui"` transcript row. */
  entryId?: number;
};

export function GenerativeUIInline({ ui, raw, fallback, entryId }: GenerativeUIProps) {
  ensureA2uiBootstrapped();

  const [lastAction, setLastAction] = useState<string | null>(ui?.answeredSummary ?? null);
  const [parseError, setParseError] = useState<string | null>(null);
  const onActionRef = useRef<(action: unknown) => void>(() => {});

  const resolvedMessages = useMemo(() => {
    const src = ui?.messages?.length ? ui.messages : raw ? parseA2uiMessages(raw) : [];
    const normalized: ProcessableMessage[] = [];
    const choicePickerPaths = new Set<string>();
    for (const m of src) {
      normalized.push(...normalizeMessage(m, choicePickerPaths));
    }
    return normalized;
  }, [ui?.messages, raw]);

  onActionRef.current = (action: unknown) => {
    const obj = (action && typeof action === "object" ? action : {}) as Record<string, unknown>;
    const summary = formatActionSummary(obj);
    setLastAction(summary);

    // Record answered state on `role: "ui"` entries if present.
    if (entryId != null) {
      usePmChatStore.setState((s) => ({
        entries: s.entries.map((row) =>
          row.id === entryId && row.ui
            ? { ...row, ui: { ...row.ui, status: "answered" as const, answeredSummary: summary } }
            : row,
        ),
      }));
    }

    // Forward to the live agent when a host/web transport is connected.
    // In `/chat/demo` (no host), keep the interaction local with the summary chip.
    if (hasWebProviderHost() || isWebChatHost()) {
      const prompt = `[UI action] ${summary}`;
      usePmChatStore.getState().deliverSend(prompt, "");
    }
  };

  const processor = useMemo(
    () =>
      new MessageProcessor<ReactCatalogComponent>(
        [tanitCatalogV09, tanitCatalogV1],
        (action) => onActionRef.current(action),
        { validationConfig: RELAXED_VALIDATION },
      ),
    [],
  );

  const [surfaces, setSurfaces] = useState(() =>
    Array.from(processor.model.surfacesMap.values()),
  );

  useEffect(() => {
    const sync = () => setSurfaces(Array.from(processor.model.surfacesMap.values()));
    const createdSub = processor.onSurfaceCreated(sync);
    const deletedSub = processor.onSurfaceDeleted(sync);
    return () => {
      createdSub.unsubscribe();
      deletedSub.unsubscribe();
    };
  }, [processor]);

  useEffect(() => {
    if (!resolvedMessages.length) {
      setParseError(null);
      return;
    }
    try {
      processor.processMessages(resolvedMessages);
      setSurfaces(Array.from(processor.model.surfacesMap.values()));
      setParseError(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn("[pm-a2ui] processMessages failed:", msg);
      setParseError(msg);
    }
  }, [processor, resolvedMessages]);

  const effectiveFallback = ui?.fallback || fallback;

  if (parseError || surfaces.length === 0) {
    if (effectiveFallback) {
      return <div className="pm-a2ui-fallback">{effectiveFallback}</div>;
    }
    if (parseError) {
      return <div className="pm-a2ui-fallback">A2UI error: {parseError}</div>;
    }
    return null;
  }

  return (
    <A2uiErrorBoundary fallback={effectiveFallback}>
      <div className="pm-a2ui-card" data-a2ui-status={ui?.status ?? (lastAction ? "answered" : "ready")}>
        {surfaces.map((surface) => (
          <A2uiSurface key={surface.id} surface={surface} />
        ))}
        {lastAction ? (
          <div className="pm-a2ui-action-chip">
            <span className="font-medium">Selected:</span> {lastAction}
          </div>
        ) : null}
      </div>
    </A2uiErrorBoundary>
  );
}

export default GenerativeUIInline;
