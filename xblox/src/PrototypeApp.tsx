import { Suspense, lazy, memo, useCallback, useEffect, useMemo, useRef, useState, type LucideIcon } from "react";
import { ArrowRightLeft, Braces, Cable, ListTree, ScrollText, Workflow, type LucideIcon } from "lucide-react";

import type { BlockNode, BlocksFile, LoopSettings } from "@/schema/blocks-file";
import { normalizeBlocksFile } from "@/schema/normalize-blocks-file";
import {
  createMemoryXbloxRuntime,
  type XbloxRuntimeContext,
  type XbloxRuntimeEvent,
} from "@pm/shared/xblox/runtime";
import type {
  AppCommandOption,
  CliCommandOption,
  CommandVariableOption,
  CustomCommandItem,
} from "@pm/shared/customCommands/types";
import {
  createXbloxGatewayRuntime,
  fetchCommandVariableOptions,
  flattenCommandDocument,
  hasXbloxHost,
  xbloxGateway,
  type XbloxCommandsPayload,
} from "@/xblox/hostBridge";
import { loadCommandPickerCatalog } from "@pm/shared/customCommands/commandCatalog";
import { collectXbloxScopeVariables, mergeVariableOptions } from "@pm/shared/xblox/variableScope";
import type { BlockManifest } from "@pm/shared/xblox/manifest";
import { formatT, getLocaleInfo, getTranslation, SUPPORTED_LOCALES, type Translation } from "@pm/shared/i18n";
import { I18nContext, useT } from "@pm/shared/i18n/I18nContext";
import { isKeyboardTypingContext } from "@pm/shared/keyboard";
import {
  blockRunDelay,
  blockShouldFail,
  buildExecutionPlan,
  type ExecutableBlock,
} from "@/xblox/prototype/execution";
import { RUN_STATE_CLEAR_DELAY_MS, STORAGE_KEY, THEME_STORAGE_KEY } from "@/xblox/prototype/constants";
import { installXbloxMockHostBridge } from "@/xblox/prototype/mockHostBridge";
import { sampleBlocks, sampleCommands } from "@/xblox/prototype/sample-data";
import { nextPrototypeTheme, type PrototypeTheme } from "@/xblox/prototype/theme";
import { XBLOX_BUILD_FEATURES, xbloxFeatures } from "@/xblox/features";
import {
  loadDiagramExportOptions,
  type DiagramExportOptions,
  type DiagramType,
} from "@/xblox/diagram/diagram-export-options";
import { XbloxDiagramSvgPreview } from "@/xblox/react/XbloxDiagramSvgPreview";
import { renderDocumentDiagram } from "@/xblox/diagram/diagram-export";
import {
  XbloxBuilder,
  XbloxDndProvider,
  getBlockAtPath,
  registerNativeBlockMeta,
  type BlockRunState,
  type XbloxFieldOptions,
  type NativePaletteBlock,
} from "@/xblox/react";
import type { CommandPaletteBlock } from "@/xblox/react/xblox-builder";

function readDevUrlParam(...names: string[]): string | null {
  try {
    const searchParams = new URLSearchParams(window.location.search);
    for (const name of names) {
      const value = searchParams.get(name);
      if (value) return value;
    }
    const hashQuery = window.location.hash.split("?")[1];
    if (!hashQuery) return null;
    const hashParams = new URLSearchParams(hashQuery);
    for (const name of names) {
      const value = hashParams.get(name);
      if (value) return value;
    }
  } catch {
    /* ignore */
  }
  return null;
}

function resolveXbloxLocale(): string {
  const override = readDevUrlParam("lang", "language", "locale")?.trim().toLowerCase();
  if (override) {
    const base = override.split(/[-_]/, 1)[0];
    if ((SUPPORTED_LOCALES as ReadonlyArray<string>).includes(base)) return base;
  }
  const fromHost = (window as Window & {
    SYSTEM_CONTEXT?: { language?: { displayLanguage?: string } };
  }).SYSTEM_CONTEXT?.language?.displayLanguage;
  return fromHost || navigator.language || "en";
}

const LazyCommandStrip = XBLOX_BUILD_FEATURES.panels.commandStrip
  ? lazy(() => import("@/xblox/prototype/CommandStrip").then((module) => ({ default: module.CommandStrip })))
  : null;
const LazyDebugPanels = XBLOX_BUILD_FEATURES.panels.debug
  ? lazy(() => import("@/xblox/prototype/DebugPanels").then((module) => ({ default: module.DebugPanels })))
  : null;
const LazyWiringFlowPreview = XBLOX_BUILD_FEATURES.panels.wiring
  ? lazy(() =>
      import(
        /* webpackChunkName: "wiring" */
        "@/xblox/wiring/WiringFlowPreview"
      ).then((module) => ({
        default: module.WiringFlowPreview,
      })),
    )
  : null;
const LazyLogsPage = XBLOX_BUILD_FEATURES.panels.runLog
  ? lazy(() => import(/* webpackChunkName: "logs" */ "@/components/logs/LogsPage"))
  : null;

const XbloxLogTreePreview = memo(function XbloxLogTreePreview({
  title,
  events,
  emptyMessage,
  onClearLog,
}: {
  title: string;
  events: unknown[];
  emptyMessage: string;
  onClearLog?: () => void;
}) {
  const t = useT();
  return (
    <section className="xblox-preview-panel xblox-preview-panel--log" aria-label={title}>
      {LazyLogsPage ? (
        <Suspense fallback={<div className="xblox-preview-empty">{t.xbloxLoadingRunLog}</div>}>
          <LazyLogsPage events={events} title="" emptyMessage={emptyMessage} onClearLog={onClearLog} />
        </Suspense>
      ) : (
        <div className="xblox-preview-empty">{t.xbloxRunLogNotInBuild}</div>
      )}
    </section>
  );
});

const MOCK_HOST_INSTALLED = installXbloxMockHostBridge();
const EMBEDDED_NATIVE_ORIGIN =
  typeof window !== "undefined"
  && (window.location.hostname === "pm-xblox.localhost"
    || window.location.hostname === "pm-xblox.invalid");
const HOSTED_BY_NATIVE = hasXbloxHost() || EMBEDDED_NATIVE_ORIGIN;

if (typeof window !== "undefined") {
  console.info("[xblox-host] bootstrap", {
    origin: window.location.origin,
    embeddedNativeOrigin: EMBEDDED_NATIVE_ORIGIN,
    hasNativeHost: hasXbloxHost(),
    mockHostInstalled: MOCK_HOST_INSTALLED,
  });
}

function safeLocalStorageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalStorageSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* localStorage can be unavailable in some embedded dev contexts. */
  }
}

function readInitialBlocks(): BlockNode[] {
  if (HOSTED_BY_NATIVE) return [];
  const saved = safeLocalStorageGet(STORAGE_KEY);
  if (!saved)
    return normalizeBlocksFile({ version: 1, context: {}, roots: sampleBlocks }).document.roots;
  try {
    const roots = JSON.parse(saved) as BlockNode[];
    return normalizeBlocksFile({ version: 1, context: {}, roots }).document.roots;
  } catch {
    return normalizeBlocksFile({ version: 1, context: {}, roots: sampleBlocks }).document.roots;
  }
}

function stampEvent(event: unknown): unknown {
  if (event && typeof event === "object" && !Array.isArray(event)) {
    const e = event as Record<string, unknown>;
    if (e.time == null && e.timestamp == null && e.ts == null) {
      return { ...e, time: Date.now() };
    }
  }
  return event;
}

function stampEvents(events: unknown[]): unknown[] {
  const now = Date.now();
  return events.map((e) => {
    if (e && typeof e === "object" && !Array.isArray(e)) {
      const ev = e as Record<string, unknown>;
      if (ev.time == null && ev.timestamp == null && ev.ts == null) {
        return { ...ev, time: now };
      }
    }
    return e;
  });
}

function readInitialTheme(): PrototypeTheme {
  return safeLocalStorageGet(THEME_STORAGE_KEY) === "light" ? "light" : "dark";
}

function commandItemsFromPayload(payload?: XbloxCommandsPayload): CustomCommandItem[] {
  const fromDocument = flattenCommandDocument(payload?.document);
  if (fromDocument.length) return fromDocument;
  if (payload?.customCommands?.length) return payload.customCommands;
  return [];
}

function cliCommandsFromPayload(payload?: XbloxCommandsPayload): CliCommandOption[] {
  const raw = payload?.registeredCommands;
  if (!Array.isArray(raw) || !raw.length) return [];
  return raw.map((c) => ({ id: c.id ?? "", label: c.label ?? c.id ?? "", available: c.available })).filter((c) => c.id);
}

function catalogCommandsFromPayload(
  raw: XbloxCommandsPayload["appCommands"],
): AppCommandOption[] {
  if (!Array.isArray(raw) || !raw.length) return [];
  return raw
    .map((c) => ({
      id: c.id ?? "",
      label: c.label ?? c.id ?? "",
      available: c.available,
      group: c.group,
      description: c.description,
      params: c.params,
    }))
    .filter((c) => c.id);
}

function commandVariablesFromPayload(payload?: XbloxCommandsPayload): CommandVariableOption[] {
  return Array.isArray(payload?.variables) ? payload.variables : [];
}

const DEFAULT_LOOP: LoopSettings = { enabled: false, intervalMs: 100, reset: false };
// Max cadence for flushing run-state badges/events to React while looping (~5/s).
const RUN_UI_FLUSH_MS = 200;

type XbloxPreviewMode = "xblox" | "variables" | "diagram-flow" | "diagram-sequence" | "wiring" | "log";

type PreviewOptionDef = {
  value: XbloxPreviewMode;
  labelKey: keyof Translation;
  icon: LucideIcon;
};

const PREVIEW_OPTIONS: PreviewOptionDef[] = [
  { value: "xblox", labelKey: "xbloxViewXblox", icon: ListTree },
  { value: "variables", labelKey: "xbloxPanelTabVariables", icon: Braces },
  { value: "log", labelKey: "xbloxViewRunLog", icon: ScrollText },
  { value: "wiring", labelKey: "xbloxViewWiring", icon: Cable },
  { value: "diagram-flow", labelKey: "xbloxViewMermaidFlow", icon: Workflow },
  { value: "diagram-sequence", labelKey: "xbloxViewMermaidSequence", icon: ArrowRightLeft },
];

function previewOptionLabel(t: Translation, option: PreviewOptionDef): string {
  return String(t[option.labelKey] ?? option.value);
}

function previewModeShortcutIndex(event: KeyboardEvent): number | null {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  let digit: number | null = null;
  if (event.key >= "1" && event.key <= "9") {
    digit = Number.parseInt(event.key, 10);
  } else {
    const match = /^(?:Digit|Numpad)([1-9])$/.exec(event.code);
    if (match) digit = Number.parseInt(match[1], 10);
  }
  return digit ? digit - 1 : null;
}

function blocksPreviewModeShortcut(event: EventTarget | null): boolean {
  const element = event as HTMLElement | null;
  if (!element) return false;
  return Boolean(element.closest(
    ".xblox-props-dialog-backdrop, .xblox-context-menu, .xblox-root-add-menu, .pm-variable-builder-overlay, .xblox-diagram-options-popover",
  ));
}

// Only embed `loop` when it carries meaning, so docs with the default (off) stay
// clean. The native runtime treats a missing/disabled loop as a single pass.
function loopIsMeaningful(loop?: LoopSettings): boolean {
  return !!loop && (loop.enabled || loop.reset || loop.intervalMs !== DEFAULT_LOOP.intervalMs);
}

function makeBlocksFile(
  blocks: BlockNode[],
  context: Record<string, unknown>,
  loop?: LoopSettings,
  description?: string,
): BlocksFile {
  const file: BlocksFile = { version: 2, context, roots: blocks };
  const trimmed = description?.trim();
  if (trimmed) file.description = trimmed;
  if (loopIsMeaningful(loop)) file.loop = loop;
  return file;
}

function normalizeLoop(value: unknown): LoopSettings {
  const rec = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const interval = typeof rec.intervalMs === "number" && Number.isFinite(rec.intervalMs) ? rec.intervalMs : DEFAULT_LOOP.intervalMs;
  return {
    enabled: rec.enabled === true,
    intervalMs: Math.min(86_400_000, Math.max(0, Math.round(interval))),
    reset: rec.reset === true,
  };
}

function objectRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function readBlockStoreName(block: unknown): string {
  const record = objectRecord(block);
  if (!record) return "";
  for (const key of ["storeAs", "storeVariable", "storeResult"]) {
    if (typeof record[key] === "string" && record[key]) return record[key] as string;
  }
  const runFlags = objectRecord(record.runFlags);
  if (runFlags) {
    for (const key of ["storeAs", "storeVariable"]) {
      if (typeof runFlags[key] === "string" && runFlags[key]) return runFlags[key] as string;
    }
  }
  return "";
}

function eventDataRecord(event: XbloxRuntimeEvent): Record<string, unknown> {
  return objectRecord(event.data) ?? {};
}

function setScopeValue(scope: Record<string, unknown>, name: string, value: unknown): Record<string, unknown> {
  const parts = name.split(".").map((part) => part.trim()).filter(Boolean);
  if (!parts.length) return scope;
  const next: Record<string, unknown> = { ...scope };
  let cursor = next;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    const child = objectRecord(cursor[part]);
    const cloned = child ? { ...child } : {};
    cursor[part] = cloned;
    cursor = cloned;
  }
  cursor[parts[parts.length - 1]] = value;
  return next;
}

function mapRuntimePath(path: string | undefined, pathMap: Record<string, string>): string | undefined {
  if (!path) return path;
  if (pathMap[path]) return pathMap[path];
  const key = Object.keys(pathMap)
    .filter((candidate) => path.startsWith(`${candidate}/`))
    .sort((a, b) => b.length - a.length)[0];
  return key ? `${pathMap[key]}${path.slice(key.length)}` : path;
}

function defaultRuntimeContext(context: Record<string, unknown>): XbloxRuntimeContext {
  if (Object.keys(context).length) return context;
  return {
    source: "xblox-demo",
    selection: { files: ["demo/input.png"] },
    selectionCount: 1,
    mode: "capture",
    hasQueuedWork: true,
  };
}

function commandActionLabel(command: CustomCommandItem) {
  if (command.cliCommand) return `cli:${command.cliCommand}`;
  if (command.appCommand) return `app:${command.appCommand}`;
  if (command.ribbonCommand) return `ribbon:${command.ribbonCommand}`;
  if (command.externalCommand) return "external";
  if (command.url) return "url";
  if (command.path) return "path";
  return "metadata";
}

function commandToRunScriptBlock(command: CustomCommandItem): BlockNode {
  return {
    kind: "command",
    command,
  };
}

function blockContinuesOnError(block: unknown): boolean {
  const record = objectRecord(block);
  const kind = typeof record?.kind === "string" ? record.kind : "";
  const runFlags = objectRecord(record?.runFlags);
  const value = runFlags?.continueOnError ?? record?.continueOnError;
  if (typeof value === "boolean") return value;
  return kind === "command" || kind === "shell" || kind === "Shell";
}

function blocksContainBackground(blocks: readonly unknown[]): boolean {
  for (const block of blocks) {
    const record = objectRecord(block);
    if (!record) continue;
    const runFlags = objectRecord(record.runFlags);
    if (record.background === true || runFlags?.background === true) return true;
    for (const key of ["items", "consequent", "children"]) {
      const childBlocks = record[key];
      if (Array.isArray(childBlocks) && blocksContainBackground(childBlocks)) return true;
    }
  }
  return false;
}

function nativeBlocksFromPayload(payload?: XbloxCommandsPayload): NativePaletteBlock[] {
  const raw = payload?.nativeBlocks;
  if (!Array.isArray(raw)) return [];
  const blocks = raw.flatMap((item): NativePaletteBlock[] => {
    const record = objectRecord(item);
    const block = objectRecord(record?.block);
    const kind = typeof record?.kind === "string" ? record.kind : typeof block?.kind === "string" ? block.kind : "";
    if (!kind || !block) return [];
    const manifest = record as BlockManifest & { helpMd?: string };
    return [{
      ...manifest,
      kind,
      label: typeof record?.label === "string" ? record.label : kind,
      group: typeof record?.group === "string" ? record.group : "Native",
      helpMd: typeof manifest.helpMd === "string" ? manifest.helpMd : undefined,
      block: block as BlockNode,
    }];
  });
  // Feed container/color/default metadata to the model layer so the tree,
  // DnD, and kind colors are driven by the manifest rather than hardcoded.
  registerNativeBlockMeta(blocks);
  return blocks;
}

function useHostPreferredTheme(enabled: boolean, setTheme: (theme: PrototypeTheme) => void) {
  useEffect(() => {
    if (!enabled || typeof window === "undefined" || !window.matchMedia) return;
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => setTheme(query.matches ? "dark" : "light");
    apply();
    query.addEventListener?.("change", apply);
    return () => query.removeEventListener?.("change", apply);
  }, [enabled, setTheme]);
}

function applyHostFontMetrics(fontSizePx?: number, fontExtraPt?: number) {
  const resolvedPx = Number.isFinite(fontSizePx)
    ? fontSizePx
    : Number.isFinite(fontExtraPt)
      ? ((9 + (fontExtraPt ?? 0)) * 96) / 72
      : undefined;
  if (!resolvedPx) return;
  //document.documentElement.style.setProperty("--pm-cweb-font-size", `${resolvedPx}px`);
  //document.documentElement.style.setProperty("--pm-cweb-font-family", `"Segoe UI", system-ui, sans-serif`);
}

export function PrototypeApp() {
  const localeInfo = useMemo(() => getLocaleInfo(resolveXbloxLocale()), []);
  const tr = useMemo(() => getTranslation(localeInfo.locale), [localeInfo.locale]);
  useEffect(() => {
    document.documentElement.lang = localeInfo.locale;
    document.documentElement.dir = localeInfo.dir;
  }, [localeInfo]);

  return (
    <I18nContext.Provider value={tr}>
      <PrototypeAppBody />
    </I18nContext.Provider>
  );
}

function PrototypeAppBody() {
  const t = useT();
  const [hostedByNative, setHostedByNative] = useState(HOSTED_BY_NATIVE);
  const [blocks, setBlocks] = useState<BlockNode[]>(readInitialBlocks);
  const [context, setContext] = useState<Record<string, unknown>>({});
  const [filePath, setFilePath] = useState("");
  const [commands, setCommands] = useState<CustomCommandItem[]>(HOSTED_BY_NATIVE ? [] : sampleCommands);
  const [cliCommands, setCliCommands] = useState<CliCommandOption[]>([]);
  const [appCommands, setAppCommands] = useState<AppCommandOption[]>([]);
  const [commandVariableOptions, setCommandVariableOptions] = useState<CommandVariableOption[]>([]);
  const [nativePalette, setNativePalette] = useState<NativePaletteBlock[]>([]);
  const [fieldOptions, setFieldOptions] = useState<XbloxFieldOptions>({});
  const [theme, setTheme] = useState<PrototypeTheme>(readInitialTheme);
  const [runState, setRunState] = useState<Record<string, BlockRunState>>({});
  const [selectedPath, setSelectedPath] = useState<string | null>(blocks.length ? "0" : null);
  const [eventLog, setEventLog] = useState(() => (
    HOSTED_BY_NATIVE
      ? MOCK_HOST_INSTALLED
        ? t.xbloxHostMockReady
        : t.xbloxHostWaiting
      : t.xbloxStandaloneReady
  ));
  const [runLogEvents, setRunLogEvents] = useState<unknown[]>([]);
  const [hostStatus, setHostStatus] = useState(() => (HOSTED_BY_NATIVE ? t.xbloxLoadingFile : ""));
  const [hostDocumentLoaded, setHostDocumentLoaded] = useState(!HOSTED_BY_NATIVE);
  const [hostPaletteSettled, setHostPaletteSettled] = useState(!HOSTED_BY_NATIVE);
  const [dirty, setDirty] = useState(false);
  const [running, setRunning] = useState(false);
  const [loop, setLoopState] = useState<LoopSettings>(DEFAULT_LOOP);
  const [description, setDescription] = useState("");
  const [previewMode, setPreviewMode] = useState<XbloxPreviewMode>("xblox");
  const [previewSvg, setPreviewSvg] = useState("");
  const [previewStatus, setPreviewStatus] = useState("");
  const [diagramOptions, setDiagramOptions] = useState<DiagramExportOptions>(() => loadDiagramExportOptions(theme));
  const clearRunStateTimer = useRef<number | null>(null);
  const activeRunPathMap = useRef<Record<string, string>>({});
  const blocksRef = useRef<BlockNode[]>(blocks);
  const stopRequestedRef = useRef(false);
  const loopRef = useRef<LoopSettings>(loop);
  const runningRef = useRef(false);
  // Throttle run-state/event UI flushes while looping: at fast intervals the host
  // streams events every pass, and writing React state per event tanks FPS. We
  // coalesce into a single flush at most every RUN_UI_FLUSH_MS.
  const pendingRunStateRef = useRef<Record<string, BlockRunState>>({});
  const pendingEventRef = useRef<XbloxRuntimeEvent | null>(null);
  const runUiFlushTimer = useRef<number | null>(null);

  useEffect(() => { loopRef.current = loop; }, [loop]);
  useEffect(() => { runningRef.current = running; }, [running]);
  useHostPreferredTheme(hostedByNative, setTheme);

  // Mirror theme class to <html> so Radix portals (rendered at body level) inherit CSS vars
  useEffect(() => {
    const cls = `xblox-theme-${theme}` as const;
    document.documentElement.classList.add(cls);
    document.documentElement.classList.toggle("dark", theme === "dark");
    return () => {
      document.documentElement.classList.remove(cls);
      document.documentElement.classList.toggle("dark", false);
    };
  }, [theme]);

  useEffect(() => {
    setDiagramOptions((current) => ({ ...current, theme }));
  }, [theme]);

  useEffect(() => {
    blocksRef.current = blocks;
  }, [blocks]);

  useEffect(() => {
    if (!hostedByNative) safeLocalStorageSet(STORAGE_KEY, JSON.stringify(blocks));
  }, [blocks, hostedByNative]);

  useEffect(() => {
    safeLocalStorageSet(THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(
    () => () => {
      if (clearRunStateTimer.current != null) window.clearTimeout(clearRunStateTimer.current);
      if (runUiFlushTimer.current != null) window.clearTimeout(runUiFlushTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (hostedByNative) return;
    const deadline = Date.now() + 2_000;
    const timer = window.setInterval(() => {
      if (xbloxGateway.available()) {
        setHostedByNative(true);
        setCommands([]);
        setNativePalette([]);
        setCommandVariableOptions([]);
        setEventLog(t.xbloxHostDetected);
        setHostStatus(t.xbloxLoadingFile);
        window.clearInterval(timer);
      } else if (Date.now() > deadline) {
        window.clearInterval(timer);
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [hostedByNative, t.xbloxHostDetected, t.xbloxLoadingFile]);

  const blocksFile = useMemo(
    () => makeBlocksFile(blocks, context, loop, description),
    [blocks, context, loop, description],
  );
  const blocksJson = useMemo(() => JSON.stringify(blocksFile, null, 2), [blocksFile]);
  const hostRuntime = useMemo(() => createXbloxGatewayRuntime(xbloxGateway), []);
  const previewOptions = useMemo(
    () => PREVIEW_OPTIONS.filter((option) => {
      if (option.value === "xblox") return true;
      if (option.value === "variables") return true;
      if (option.value === "log") return xbloxFeatures.panels.runLog;
      if (option.value === "wiring") return xbloxFeatures.panels.wiring;
      return xbloxFeatures.panels.mermaid;
    }).map((option) => ({
      ...option,
      label: previewOptionLabel(t, option),
    })),
    [t],
  );
  const previewTitle = previewMode === "diagram-sequence" ? t.xbloxMermaidSequencePreview : t.xbloxMermaidFlowPreview;
  const diagramPreviewType = useMemo((): DiagramType => (
    previewMode === "diagram-sequence" ? "sequence" : "flow"
  ), [previewMode]);
  const diagramPreviewOptions = useMemo((): DiagramExportOptions => ({
    ...diagramOptions,
    diagramType: diagramPreviewType,
    theme,
  }), [diagramOptions, diagramPreviewType, theme]);

  const handleDiagramOptionsChange = useCallback((next: DiagramExportOptions) => {
    setDiagramOptions(next);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isKeyboardTypingContext(event.target) || blocksPreviewModeShortcut(event.target)) return;
      const index = previewModeShortcutIndex(event);
      if (index != null) {
        const option = previewOptions[index];
        if (!option) return;
        event.preventDefault();
        event.stopPropagation();
        setPreviewMode(option.value);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [previewOptions]);

  const commandPalette = useMemo<CommandPaletteBlock[]>(
    () =>
      commands
        .filter((command) => command.type !== "separator" && command.visible !== false && command.enabled !== false)
        .map((command) => ({
          id: command.id ?? command.label ?? "custom-command",
          label: command.label ?? command.id ?? t.xbloxCustomCommandFallback,
          description: commandActionLabel(command),
          block: commandToRunScriptBlock(command),
        })),
    [commands, t.xbloxCustomCommandFallback],
  );

  const variableOptions = useMemo(
    () => mergeVariableOptions(
      collectXbloxScopeVariables(blocks, context),
      commandVariableOptions,
    ),
    [commandVariableOptions, blocks, context],
  );

  useEffect(() => {
    if (hostedByNative) return;
    let cancelled = false;
    void loadCommandPickerCatalog().then((catalog) => {
      if (cancelled) return;
      if (catalog.variableOptions.length) setCommandVariableOptions(catalog.variableOptions);
      if (catalog.cliCommands.length) setCliCommands(catalog.cliCommands);
      if (catalog.appCommands.length) setAppCommands(catalog.appCommands);
    });
    return () => {
      cancelled = true;
    };
  }, [hostedByNative]);

  const applyHostCommandVariables = useCallback((payload?: XbloxCommandsPayload) => {
    const fromPayload = commandVariablesFromPayload(payload);
    if (fromPayload.length) {
      setCommandVariableOptions(fromPayload);
      return;
    }
    void fetchCommandVariableOptions((request) => xbloxGateway.call(request)).then((variables) => {
      if (variables.length) setCommandVariableOptions(variables);
    });
  }, []);

  const applyHostCommands = useCallback((payload?: XbloxCommandsPayload) => {
    const hostNativePalette = nativeBlocksFromPayload(payload);
    const customCommands = commandItemsFromPayload(payload);
    const cli = cliCommandsFromPayload(payload);
    const app = catalogCommandsFromPayload(payload?.appCommands);
    console.info("[xblox-palette] apply", {
      nativeBlocks: hostNativePalette.length,
      customCommands: customCommands.length,
      cliCommands: cli.length,
      appCommands: app.length,
    });
    setCommands(customCommands);
    setNativePalette(hostNativePalette);
    setCliCommands(cli);
    setAppCommands(app);
    applyHostCommandVariables(payload);
    if (!hostNativePalette.length) {
      console.warn("[xblox-palette] native palette response contained no usable blocks");
    }
  }, [applyHostCommandVariables]);

  useEffect(() => {
    if (previewMode === "wiring" && !xbloxFeatures.panels.wiring) {
      setPreviewMode("xblox");
      return;
    }
    if (previewMode === "log" && !xbloxFeatures.panels.runLog) {
      setPreviewMode("xblox");
      return;
    }
    if (!xbloxFeatures.panels.mermaid && (previewMode === "diagram-flow" || previewMode === "diagram-sequence")) {
      setPreviewMode("xblox");
      return;
    }
    if (previewMode === "xblox" || previewMode === "variables" || previewMode === "wiring" || previewMode === "log") return;
    if (!xbloxFeatures.panels.mermaid) return;
    let cancelled = false;
    setPreviewStatus(t.xbloxGeneratingPreview);
    const timer = window.setTimeout(() => {
      void renderDocumentDiagram(blocksFile, diagramPreviewOptions, false)
        .then((result) => {
          if (cancelled) return;
          setPreviewSvg(result.svg);
          setPreviewStatus(`${previewTitle}${dirty ? t.xbloxUnsavedEditsSuffix : ""}`);
        })
        .catch((error) => {
          if (cancelled) return;
          setPreviewSvg("");
          setPreviewStatus(error instanceof Error ? error.message : t.xbloxPreviewFailed);
        });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [blocksFile, diagramPreviewOptions, dirty, previewMode, previewTitle, t.xbloxGeneratingPreview, t.xbloxPreviewFailed, t.xbloxUnsavedEditsSuffix]);

  const loadFromHost = useCallback(async (pathHint?: string) => {
    if (!hostedByNative) return;
    setHostDocumentLoaded(false);
    setHostPaletteSettled(false);
    setHostStatus(pathHint ? formatT(t.xbloxLoadingPath, pathHint) : t.xbloxLoadingFile);
    // Post the small document request first. Native provider RPC dispatch is
    // serialized, so this keeps palette construction from blocking the source.
    const documentRequest = xbloxGateway.getDocument();
    console.info("[xblox-palette] request", { method: "xbloxCommandsGet", parallel: true });
    const paletteRequest = xbloxGateway.call<XbloxCommandsPayload>({ method: "xbloxCommandsGet" });
    const result = await documentRequest;
    if (!result.ok) {
      setHostStatus(result.error ?? t.xbloxLoadFailed);
      setEventLog(result.error ?? t.xbloxLoadFailed);
      return;
    }

    const payload = result.data;
    const bootstrapErrors = Array.isArray(payload?.bootstrapErrors)
      ? payload.bootstrapErrors.filter((item): item is string => typeof item === "string")
      : [];
    if (bootstrapErrors.length) {
      console.warn("[xblox-host] optional bootstrap failed", bootstrapErrors);
    }
    const migration = normalizeBlocksFile(
      payload?.document ?? { version: 2, context: {}, roots: [] },
    );
    const document = migration.document;
    const nextBlocks = document.roots;
    // File/scene change while a run is active: request cooperative cancel, then
    // load the new document immediately. The worker owns its own document
    // snapshot (and optional On End); a faulty On End must not block the UI.
    if (runningRef.current) {
      stopRequestedRef.current = true;
      void xbloxGateway.stopDocument();
      setRunning(false);
    }
    setBlocks(nextBlocks);
    setContext(document?.context && typeof document.context === "object" ? document.context : {});
    setLoopState(normalizeLoop((document as { loop?: unknown } | undefined)?.loop));
    setDescription(typeof document?.description === "string" ? document.description : "");
    setFilePath(payload?.path ?? pathHint ?? "");
    if (payload?.commands) {
      // Backward compatibility with hosts that still bundle palette data into
      // xbloxDocumentGet.
      applyHostCommands(payload.commands);
      setHostPaletteSettled(true);
    } else {
      void paletteRequest.then((paletteResult) => {
        if (!paletteResult.ok) {
          console.warn("[xblox-palette] request failed", { error: paletteResult.error });
          setHostPaletteSettled(true);
          return;
        }
        applyHostCommands(paletteResult.data);
        setHostPaletteSettled(true);
      });
    }
    setFieldOptions((payload?.options && typeof payload.options === "object" ? payload.options : {}) as XbloxFieldOptions);
    setSelectedPath(nextBlocks.length ? "0" : null);
    setRunState({});
    setDirty(migration.changed);
    setHostStatus(migration.changed
      ? t.xbloxLoadedMigratedIds
      : bootstrapErrors.length
        ? formatT(t.xbloxLoadedPaletteFailed, bootstrapErrors.join("; "))
        : payload?.path ? t.xbloxLoadedFromHost : t.xbloxNewUnsaved);
    setEventLog(
      formatT(t.xbloxLoadedRootsFromHost, nextBlocks.length)
      + (bootstrapErrors.length ? ` ${bootstrapErrors.join("; ")}` : ""),
    );
    setHostDocumentLoaded(true);
  }, [hostedByNative, applyHostCommands, t]);

  const applyScopeEvent = useCallback((event: XbloxRuntimeEvent) => {
    if (event.status !== "ok") return;
    const data = eventDataRecord(event);
    setContext((current) => {
      let next = current;
      if (event.kind === "setVariable" && typeof data.name === "string") {
        next = setScopeValue(next, data.name, data.value);
      }
      if (event.kind === "getVariable" && typeof data.target === "string" && data.target) {
        next = setScopeValue(next, data.target, data.value);
      }
      // Typed, named outputs emitted by native blocks (PREVIOUS / storeAs /
      // extra kind-tagged outputs). Each lands in the Variables scope by name.
      if (Array.isArray(data.outputs)) {
        for (const out of data.outputs as Array<Record<string, unknown>>) {
          const outName = typeof out?.name === "string" ? out.name : "";
          if (outName && outName !== "PREVIOUS") next = setScopeValue(next, outName, out.value);
        }
      }
      const block = event.path ? objectRecord(getBlockAtPath(blocksRef.current, event.path)) : null;
      const storeName = readBlockStoreName(block);
      if (storeName) {
        const value = "result" in data ? data.result : data;
        next = setScopeValue(next, storeName, value);
      }
      return next;
    });
  }, []);

  // Push coalesced run-state + the latest event into React. Called on a ≤200ms
  // cadence while looping, or immediately for single runs.
  const flushRunUi = useCallback(() => {
    if (runUiFlushTimer.current != null) {
      window.clearTimeout(runUiFlushTimer.current);
      runUiFlushTimer.current = null;
    }
    const pending = pendingRunStateRef.current;
    if (Object.keys(pending).length) {
      pendingRunStateRef.current = {};
      // Note: do NOT drive `running` from individual block events — the gap between
      // one block finishing and the next starting would briefly set running=false,
      // graying out the Stop button mid-run. running is controlled exclusively by
      // the run functions (runHostDocument / runCurrentChain / runBlockSequence).
      setRunState((current) => ({ ...current, ...pending }));
    }
    const ev = pendingEventRef.current;
    if (ev) {
      pendingEventRef.current = null;
      applyScopeEvent(ev);
      setRunLogEvents((current) => [...current, stampEvent(ev)].slice(-2000));
      setEventLog(JSON.stringify(ev, null, 2));
    }
  }, [applyScopeEvent]);

  const applyHostRunEvent = useCallback((event: unknown) => {
    const rawEvent = event as XbloxRuntimeEvent | undefined;
    const xbloxEvent = rawEvent ? { ...rawEvent, path: mapRuntimePath(rawEvent.path, activeRunPathMap.current) } : undefined;
    if (!xbloxEvent?.path) return;
    const status = xbloxEvent.status === "ok"
      ? "ok"
      : xbloxEvent.status === "skipped"
        ? "skipped"
        : xbloxEvent.status === "running"
          ? "running"
          : "error";
    const nextState: BlockRunState = status === "ok" || status === "running"
      ? { status }
      : { status, error: xbloxEvent.message || xbloxEvent.kind || t.xbloxHostEvent };
    pendingRunStateRef.current[xbloxEvent.path as string] = nextState;
    pendingEventRef.current = xbloxEvent;

    // While looping we coalesce: schedule a single trailing flush so a tight loop
    // updates the UI at most ~5x/s instead of per event. Single runs flush now,
    // keeping the live per-block "running" animation responsive.
    if (loopRef.current.enabled) {
      if (runUiFlushTimer.current == null)
        runUiFlushTimer.current = window.setTimeout(flushRunUi, RUN_UI_FLUSH_MS);
    } else {
      flushRunUi();
    }
  }, [flushRunUi, t.xbloxHostEvent]);

  useEffect(() => {
    if (!hostedByNative) return;
    const detach = xbloxGateway.attach({
      onHostXblox: ({ path, fontExtraPt, fontSizePx }) => {
        console.info("[xblox-host] init", { path, fontExtraPt, fontSizePx });
        applyHostFontMetrics(fontSizePx, fontExtraPt);
        void loadFromHost(path);
      },
      onHostXbloxRunEvent: ({ event }) => applyHostRunEvent(event),
    });
    return detach;
  }, [applyHostRunEvent, hostedByNative, loadFromHost]);

  const clearRunStateSoon = useCallback(() => {
    if (clearRunStateTimer.current != null) window.clearTimeout(clearRunStateTimer.current);
    clearRunStateTimer.current = window.setTimeout(() => {
      setRunState({});
      clearRunStateTimer.current = null;
    }, RUN_STATE_CLEAR_DELAY_MS);
  }, []);

  const stopRun = useCallback(() => {
    stopRequestedRef.current = true;
    if (hostedByNative) void xbloxGateway.stopDocument();
    flushRunUi(); // surface the final coalesced state immediately
    setRunning(false);
    setHostStatus(t.xbloxRunStopRequested);
    setEventLog(t.xbloxRunStopRequested);
  }, [hostedByNative, flushRunUi, t.xbloxRunStopRequested]);

  const updateBlocks = useCallback((next: BlockNode[] | ((current: BlockNode[]) => BlockNode[])) => {
    setBlocks((current) => {
      const resolved = typeof next === "function" ? next(current) : next;
      return normalizeBlocksFile({ version: 2, context: {}, roots: resolved }).document.roots;
    });
    setDirty(hostedByNative);
  }, [hostedByNative]);

  const updateRootScope = useCallback((next: Record<string, unknown>) => {
    setContext(next);
    setDirty(hostedByNative);
  }, [hostedByNative]);

  const updateDescription = useCallback((next: string) => {
    setDescription(next);
    setDirty(hostedByNative);
  }, [hostedByNative]);

  const setLoop = useCallback((next: Partial<LoopSettings>) => {
    setLoopState((current) => ({ ...current, ...next }));
    setDirty(hostedByNative);
  }, [hostedByNative]);

  const saveDocument = useCallback(async () => {
    if (!hostedByNative) {
      safeLocalStorageSet(STORAGE_KEY, JSON.stringify(blocks));
      setEventLog(t.xbloxStandaloneSaved);
      return;
    }
    const result = await xbloxGateway.saveDocument(filePath, blocksFile);
    if (!result.ok) {
      setHostStatus(result.error ?? t.xbloxSaveFailed);
      setEventLog(result.error ?? t.xbloxSaveFailed);
      return;
    }
    setFilePath(result.data?.path ?? filePath);
    setDirty(false);
    setHostStatus(t.xbloxSaved);
    setEventLog(formatT(t.xbloxSavedRoots, blocks.length));
  }, [blocks, blocksFile, filePath, hostedByNative, t]);

  const runHostDocument = useCallback(async () => {
    activeRunPathMap.current = {};
    stopRequestedRef.current = false;
    const hasBackground = blocksContainBackground(blocks);
    let keepRunning = false;
    setRunning(true);
    try {
      const result = await hostRuntime.runDocument(blocksFile);
      // If the user already hit Stop, don't re-enable keepRunning from a late reply.
      if (stopRequestedRef.current) {
        setHostStatus(t.xbloxRunStopRequested);
        return;
      }
      keepRunning = result.ok !== false && (hasBackground || loopRef.current.enabled);
      const events = result.events ?? [];
      setRunLogEvents((prev) => [...prev, ...stampEvents(events)].slice(-2000));
      if (events.length > 0) {
        const nextRunState: Record<string, BlockRunState> = {};
        for (const event of events) {
          if (!event.path) continue;
          const status = event.status === "ok" ? "ok" : event.status === "skipped" ? "skipped" : "error";
          nextRunState[event.path] = status === "ok" ? { status } : { status, error: event.message || event.kind || t.xbloxHostEvent };
        }
        setRunState(nextRunState);
      }
      setHostStatus(result.ok === false ? formatT(t.xbloxRunFailed, result.exitCode ?? 1) : keepRunning ? t.xbloxRunStillActive : t.xbloxRunCompleted);
      setEventLog(JSON.stringify(result, null, 2));
      if (!keepRunning) clearRunStateSoon();
    } finally {
      if (!keepRunning) setRunning(false);
    }
  }, [blocks, blocksFile, clearRunStateSoon, hostRuntime, t]);

  const runCurrentChain = useCallback(async (chainBlocks: BlockNode[], listPath: string, startIndex = 0) => {
    const pathMap: Record<string, string> = {};
    chainBlocks.forEach((_, i) => {
      const blockIndex = startIndex + i;
      pathMap[String(i)] = listPath ? `${listPath}/${blockIndex}` : String(blockIndex);
    });
    activeRunPathMap.current = pathMap;
    stopRequestedRef.current = false;
    const hasBackground = blocksContainBackground(chainBlocks);
    setRunning(true);
    if (!hostedByNative) {
      try {
        setRunState((current) => {
          const next = { ...current };
          for (const path of Object.values(pathMap)) next[path] = { status: stopRequestedRef.current ? "skipped" : "ok" };
          return next;
        });
        setEventLog(stopRequestedRef.current ? t.xbloxRunStopped : formatT(t.xbloxChainCompleted, chainBlocks.length));
        clearRunStateSoon();
      } finally {
        setRunning(false);
      }
      return;
    }
    let keepRunning = false;
    try {
      const chainDocument = makeBlocksFile(chainBlocks, defaultRuntimeContext(context), loop, description);
      const result = await hostRuntime.runDocument(chainDocument);
      if (stopRequestedRef.current) {
        setHostStatus(t.xbloxRunStopRequested);
        return;
      }
      keepRunning = result.ok !== false && (hasBackground || loop.enabled);
      setRunLogEvents((prev) => [...prev, ...stampEvents(result.events ?? [])].slice(-2000));
      setHostStatus(result.ok === false ? formatT(t.xbloxChainFailed, result.exitCode ?? 1) : keepRunning ? t.xbloxChainStillActive : t.xbloxChainRunCompleted);
      setEventLog(JSON.stringify(result, null, 2));
      if (!keepRunning) clearRunStateSoon();
    } finally {
      if (!keepRunning) setRunning(false);
    }
  }, [clearRunStateSoon, context, description, hostRuntime, hostedByNative, loop, t]);

  const runBlockSequence = useCallback(
    async (_block: ExecutableBlock, path: string) => {
      if (hostedByNative) {
        const selectedDocument = makeBlocksFile([_block as BlockNode], defaultRuntimeContext(context), undefined, description);
        const hasBackground = blocksContainBackground([_block]);
        activeRunPathMap.current = { "0": path };
        stopRequestedRef.current = false;
        setRunning(true);
        setSelectedPath(path);
        setRunState((current) => ({ ...current, [path]: { status: "running" } }));
        try {
          const result = await hostRuntime.runDocument(selectedDocument);
          if (stopRequestedRef.current) {
            setHostStatus(t.xbloxRunStopRequested);
            return;
          }
          setRunLogEvents((prev) => [...prev, ...stampEvents(result.events ?? [])].slice(-2000));
          if (!hasBackground || result.ok === false) {
            setRunState((current) => ({ ...current, [path]: { status: result.ok === false ? "error" : "ok", error: result.ok === false ? t.xbloxSelectedRunFailed : undefined } }));
          }
          setHostStatus(result.ok === false ? formatT(t.xbloxRunFailed, result.exitCode ?? 1) : hasBackground ? t.xbloxBackgroundStarted : t.xbloxSelectedRunCompleted);
          setEventLog(JSON.stringify(result, null, 2));
          if (!hasBackground) clearRunStateSoon();
        } finally {
          if (!hasBackground) setRunning(false);
        }
        return;
      }
      stopRequestedRef.current = false;
      setRunning(true);
      if (clearRunStateTimer.current != null) window.clearTimeout(clearRunStateTimer.current);
      clearRunStateTimer.current = null;

      const runtimeContext = defaultRuntimeContext(context);
      const plan = buildExecutionPlan(blocks, runtimeContext);
      const runnable = plan.filter((step) => step.path === path || step.path.startsWith(`${path}/`));
      if (!runnable.length) runnable.push({ path, block: _block });
      const runPaths = new Set(runnable.map((step) => step.path));
      const runtime = createMemoryXbloxRuntime({
        context: runtimeContext,
        onEvent: (event) => setRunLogEvents((current) => [...current, stampEvent(event)].slice(-2000)),
      });

      setRunState((current) => {
        const next = { ...current };
        for (const step of runnable) delete next[step.path];
        return next;
      });

      try {
      for (let index = 0; index < runnable.length; index += 1) {
        if (stopRequestedRef.current) {
          setEventLog(t.xbloxRunStopped);
          clearRunStateSoon();
          return;
        }
        const step = runnable[index];
        setSelectedPath(step.path);
        setRunState((current) => ({ ...current, [step.path]: { status: "running" } }));
        setEventLog(formatT(t.xbloxRunningBlockAt, step.block.kind, step.path, index + 1, runnable.length));
        await runtime.wait(blockRunDelay(step.block));

        if (blockShouldFail(step.block)) {
          if (blockContinuesOnError(step.block)) {
            setRunState((current) => ({
              ...current,
              [step.path]: { status: "error", error: t.xbloxDemoBlockFailedContinue },
            }));
            setEventLog(formatT(t.xbloxErrorAtContinuing, step.path));
            continue;
          }
          const skipped = runnable.slice(index + 1);
          setRunState((current) => {
            const next: Record<string, BlockRunState> = {
              ...current,
              [step.path]: { status: "error", error: t.xbloxDemoBlockFailedStop },
            };
            for (const skippedStep of skipped) {
              if (!runPaths.has(skippedStep.path)) continue;
              next[skippedStep.path] = {
                status: "skipped",
                error: formatT(t.xbloxSkippedBecauseFailed, step.path),
              };
            }
            return next;
          });
          setEventLog(formatT(t.xbloxErrorAtSkipped, step.path, skipped.length));
          clearRunStateSoon();
          return;
        }

        if (step.block.kind === "command") {
          const command = objectRecord(step.block)?.command as CustomCommandItem | undefined;
          if (!command) continue;
          const event = await runtime.runCommand(command, step.path);
          if (event.status === "error") {
            setRunState((current) => ({ ...current, [step.path]: { status: "error", error: event.message || t.xbloxCommandFailed } }));
            setEventLog(event.message || t.xbloxCommandFailed);
            if (!blockContinuesOnError(step.block)) {
              clearRunStateSoon();
              return;
            }
            continue;
          }
        }

        if (step.block.kind === "log") {
          const record = objectRecord(step.block) ?? {};
          const rawMessage = typeof record.message === "string" ? record.message : "";
          const rawLevel = typeof record.level === "string" ? record.level : undefined;
          const evaluated = runtime.evalExpression(rawMessage);
          const message = evaluated == null ? rawMessage : String(evaluated);
          runtime.log(rawLevel, message, step.path);
        }

        setRunState((current) => ({ ...current, [step.path]: { status: "ok" } }));
      }

      setEventLog(formatT(t.xbloxCompletedFromPath, runnable.length, path));
      clearRunStateSoon();
      } finally {
        setRunning(false);
      }
    },
    [blocks, clearRunStateSoon, context, description, hostRuntime, hostedByNative, t],
  );

  const selectWiringPath = useCallback((path: string | null) => {
    setSelectedPath(path);
  }, []);

  const diagramTreePreview = useMemo(() => {
    if (!xbloxFeatures.panels.mermaid) return undefined;
    if (previewMode !== "diagram-flow" && previewMode !== "diagram-sequence") return undefined;
    return (
      <XbloxDiagramSvgPreview
        title={previewTitle}
        svg={previewSvg}
        status={previewStatus}
        options={diagramPreviewOptions}
        onOptionsChange={handleDiagramOptionsChange}
        lockDiagramType
      />
    );
  }, [
    previewMode,
    previewStatus,
    previewSvg,
    previewTitle,
    diagramPreviewOptions,
    handleDiagramOptionsChange,
  ]);

  const wiringTreePreview = useMemo(() => {
    if (previewMode !== "wiring" || !xbloxFeatures.panels.wiring) return undefined;
    if (!LazyWiringFlowPreview) {
      return <div className="xblox-preview-empty">{t.xbloxWiringNotInBuild}</div>;
    }
    return (
      <LazyWiringFlowPreview
        blocks={blocks}
        context={context}
        nativePalette={nativePalette}
        runState={runState}
        selectedPath={selectedPath}
        onSelectPath={selectWiringPath}
        onBlocksChange={updateBlocks}
        variableOptions={variableOptions}
        onContextChange={updateRootScope}
      />
    );
  }, [
    previewMode,
    blocks,
    context,
    nativePalette,
    runState,
    selectedPath,
    selectWiringPath,
    updateBlocks,
    variableOptions,
    updateRootScope,
    t.xbloxWiringNotInBuild,
  ]);

  const clearRunLog = useCallback(() => {
    setRunLogEvents([]);
  }, []);

  const logTreePreview = useMemo(() => {
    if (previewMode !== "log" || !xbloxFeatures.panels.runLog) return undefined;
    return (
      <XbloxLogTreePreview
        title={t.xbloxViewRunLog}
        events={runLogEvents}
        emptyMessage={t.xbloxRunLogEmpty}
        onClearLog={clearRunLog}
      />
    );
  }, [previewMode, runLogEvents, clearRunLog, t.xbloxRunLogEmpty, t.xbloxViewRunLog]);

  const treePreview = wiringTreePreview ?? diagramTreePreview ?? logTreePreview;
  const treePreviewBridge = previewMode === "wiring" && Boolean(wiringTreePreview);
  const hostBootstrapReady = !hostedByNative || (hostDocumentLoaded && hostPaletteSettled);

  const viewControl = (
    <>
      <div
        className="xblox-toolbar-group xblox-toolbar-group--view"
        role="group"
        aria-label={`${t.xbloxViewModeAria} (Alt+1…)`}
        title="Alt+1… jump to view mode"
      >
        {previewOptions.map((option, index) => {
          const Icon = option.icon;
          const shortcut = `Alt+${index + 1}`;
          return (
            <button
              key={option.value}
              type="button"
              className={[
                "xblox-view-toggle-btn",
                previewMode === option.value ? "xblox-view-toggle-btn--active" : "",
              ].filter(Boolean).join(" ")}
              aria-pressed={previewMode === option.value}
              aria-label={`${option.label} (${shortcut})`}
              title={`${option.label} (${shortcut})`}
              onClick={() => setPreviewMode(option.value)}
            >
              <Icon aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </>
  );

  return (
    <XbloxDndProvider>
      <main className={`xblox-app xblox-theme-${theme} ${hostedByNative ? "xblox-app--host" : "xblox-app--standalone"}`}>
        {LazyCommandStrip && xbloxFeatures.panels.commandStrip && !hostedByNative ? (
          <Suspense fallback={null}>
            <LazyCommandStrip commands={commands} />
          </Suspense>
        ) : null}

        {hostBootstrapReady ? (
          <XbloxBuilder
          value={blocks}
          onChange={updateBlocks}
          rootScope={context}
          onRootScopeChange={updateRootScope}
          palette={hostedByNative ? [] : undefined}
          nativePalette={nativePalette}
          cliCommands={cliCommands}
          appCommands={appCommands}
          variableOptions={variableOptions}
          options={fieldOptions}
          selectedPath={selectedPath}
          onSelectionChange={(path) => setSelectedPath(path)}
          runState={runState}
          onRunBlock={runBlockSequence}
          onRunChain={runCurrentChain}
          onRunAll={runHostDocument}
          loop={loop}
          onLoopChange={setLoop}
          documentDescription={description}
          onDocumentDescriptionChange={updateDescription}
          onStopRun={stopRun}
          onClearRunState={() => {
            if (clearRunStateTimer.current != null) {
              window.clearTimeout(clearRunStateTimer.current);
              clearRunStateTimer.current = null;
            }
            setRunState({});
          }}
          running={running}
          onSave={saveDocument}
          saveDisabled={hostedByNative && !dirty}
          theme={theme}
          onToggleTheme={() => setTheme((current) => nextPrototypeTheme(current))}
          commandPalette={commandPalette}
          logEvents={runLogEvents}
          onClearLog={clearRunLog}
          documentPath={filePath || undefined}
          documentDirty={dirty}
          exportDocument={blocksFile}
          diagramOptions={diagramOptions}
          onDiagramOptionsChange={setDiagramOptions}
          toolbarViewControl={viewControl}
          toolbarViewLabel={previewOptions.find((option) => option.value === previewMode)?.label ?? t.xbloxViewXblox}
          treePreview={previewMode === "variables" ? undefined : treePreview}
          treePreviewBridge={treePreviewBridge}
          variablesPane={previewMode === "variables"}
          features={xbloxFeatures}
          />
        ) : (
          <div
            className="xblox-preview-empty xblox-host-loading"
            data-automation-id="xblox-host-loading"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              role="status"
              aria-label={hostDocumentLoaded ? t.xbloxLoadingNativePalette : hostStatus || t.xbloxLoadingDocument}
            >
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.5" opacity="0.22" />
              <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <animateTransform
                  attributeName="transform"
                  type="rotate"
                  from="0 12 12"
                  to="360 12 12"
                  dur="0.8s"
                  repeatCount="indefinite"
                />
              </path>
            </svg>
          </div>
        )}

        {LazyDebugPanels && xbloxFeatures.panels.debug && !hostedByNative ? (
          <Suspense fallback={null}>
            <LazyDebugPanels eventLog={eventLog} blocksJson={blocksJson} events={runLogEvents} />
          </Suspense>
        ) : null}
      </main>
    </XbloxDndProvider>
  );
}
