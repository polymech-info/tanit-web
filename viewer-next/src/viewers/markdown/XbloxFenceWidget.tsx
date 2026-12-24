import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Braces, ListTree, ScrollText } from "lucide-react";
import type { XbloxBlockOptions } from "@/viewers/markdown/MarkdownRenderer_Extensions";
import type { BlockNode, BlocksFile, SwitchItemNode } from "@/schema/blocks-file";
import { registerNativeBlockMeta, XbloxBuilder, XbloxDndProvider, type BlockRunState, type NativePaletteBlock } from "@/xblox/react";
import type { XbloxRunEvent } from "@pm/shared/web/hostBridge";
import { runWebXbloxDocument } from "../../../../xblox/src/xblox/runtime-web";
import "../../../../xblox/src/styles.css";

type XbloxBlockNode = {
  kind?: string;
  id?: string;
  title?: string;
  enabled?: boolean;
  children?: XbloxBlockNode[];
  [key: string]: unknown;
};

type XbloxDocument = {
  version?: number;
  context?: Record<string, unknown>;
  roots?: XbloxBlockNode[];
};

type ParsedFence = {
  document: XbloxDocument;
  options?: XbloxBlockOptions;
  error?: string;
};

type XbloxFenceWidgetProps = XbloxBlockOptions & {
  source: string;
};

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const LazyLogsPage = lazy(() => import("@/components/logs/LogsPage"));

type FenceViewMode = "xblox" | "variables" | "log";

const FENCE_VIEW_MODES = [
  { value: "xblox", label: "XBlox", icon: ListTree },
  { value: "variables", label: "Variables", icon: Braces },
  { value: "log", label: "Run log", icon: ScrollText },
] as const;

const paletteUrl = new URL("../../../../xblox/src/palette.json", import.meta.url).href;
let palettePromise: Promise<NativePaletteBlock[]> | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function firstBoolean(...values: unknown[]): boolean | undefined {
  return values.find((value): value is boolean => typeof value === "boolean");
}

function featureAvailable(hasValues: unknown[], showValues: unknown[], defaultValue: boolean): boolean {
  const explicitHas = firstBoolean(...hasValues);
  if (explicitHas !== undefined) return explicitHas;
  return firstBoolean(...showValues) === true ? true : defaultValue;
}

function initiallyShown(showValues: unknown[], defaultValue: boolean): boolean {
  return firstBoolean(...showValues) ?? defaultValue;
}

function currentAppTheme(): "dark" | "light" {
  if (typeof document === "undefined") return "light";
  if (document.documentElement.classList.contains("dark")) return "dark";
  if (document.body.classList.contains("dark")) return "dark";
  return "light";
}

function parseFence(source: string): ParsedFence {
  try {
    const parsed = JSON.parse(source) as unknown;
    if (Array.isArray(parsed)) {
      console.debug("[xblox markdown] parsed root array fence", { roots: parsed.length });
      return { document: { version: 1, roots: parsed as XbloxBlockNode[] } };
    }
    if (!isRecord(parsed)) {
      console.warn("[xblox markdown] parsed non-object fence", { parsedType: typeof parsed });
      return { document: { version: 1, roots: [] }, error: "XBlox fence must contain a JSON object or array." };
    }

    const maybeOptions = isRecord(parsed.options) ? parsed.options as XbloxBlockOptions : undefined;
    const maybeDocument = isRecord(parsed.document) ? parsed.document as XbloxDocument : parsed as XbloxDocument;
    const result = {
      document: {
        version: typeof maybeDocument.version === "number" ? maybeDocument.version : 1,
        context: isRecord(maybeDocument.context) ? maybeDocument.context : {},
        roots: Array.isArray(maybeDocument.roots) ? maybeDocument.roots as XbloxBlockNode[] : [],
      },
      options: maybeOptions,
    };
    console.debug("[xblox markdown] parsed document fence", {
      hasWrapper: isRecord(parsed.document),
      rootCount: result.document.roots.length,
      contextKeys: Object.keys(result.document.context ?? {}),
      options: result.options,
    });
    return result;
  } catch (error) {
    console.error("[xblox markdown] failed to parse fence JSON", {
      error,
      length: source.length,
      preview: source.slice(0, 240),
    });
    return {
      document: { version: 1, roots: [] },
      error: error instanceof Error ? error.message : "Failed to parse XBlox JSON.",
    };
  }
}

function decodePalette(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes.subarray(2)).replace(/^\uFEFF/, "");
  }
  return new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
}

function blockRecord(value: unknown): BlockNode | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as BlockNode : null;
}

function mapPalette(json: unknown): NativePaletteBlock[] {
  const blocks = Array.isArray((json as { blocks?: unknown[] })?.blocks)
    ? (json as { blocks: Array<Record<string, unknown>> }).blocks
    : [];

  const nativePalette = blocks.flatMap((item): NativePaletteBlock[] => {
    const block = blockRecord(item.block) ?? blockRecord(item.default_block);
    const kind = typeof item.kind === "string" ? item.kind : typeof block?.kind === "string" ? block.kind : "";
    if (!kind || !block) return [];
    return [{
      kind,
      label: typeof item.label === "string" ? item.label : kind,
      description: typeof item.description === "string" ? item.description : undefined,
      group: typeof item.group === "string" ? item.group : "Blocks",
      color: typeof item.color === "string" ? item.color : undefined,
      icon: typeof item.icon === "string" ? item.icon : undefined,
      helpMd: typeof item.helpMd === "string" ? item.helpMd : undefined,
      params: Array.isArray(item.params) ? item.params as NativePaletteBlock["params"] : undefined,
      childLists: Array.isArray(item.childLists) ? item.childLists as NativePaletteBlock["childLists"] : undefined,
      execFlags: isRecord(item.execFlags) ? item.execFlags as NativePaletteBlock["execFlags"] : undefined,
      paletteVisible: item.paletteVisible !== false,
      block,
    }];
  });

  registerNativeBlockMeta(nativePalette);
  return nativePalette;
}

async function loadNativePalette(): Promise<NativePaletteBlock[]> {
  palettePromise ??= fetch(paletteUrl)
    .then(async (response) => {
      if (!response.ok) throw new Error(`Failed to load XBlox palette: ${response.status} ${response.statusText}`);
      const text = decodePalette(await response.arrayBuffer());
      const palette = mapPalette(JSON.parse(text) as unknown);
      console.debug("[xblox markdown] loaded native palette", { url: paletteUrl, count: palette.length });
      return palette;
    })
    .catch((error) => {
      console.error("[xblox markdown] failed to load native palette", { url: paletteUrl, error });
      throw error;
    });
  return palettePromise;
}

function remapPath(path: string | undefined, listPath: string, startIndex: number): string | undefined {
  if (!path) return path;
  const [head, ...rest] = path.split("/");
  const index = Number(head);
  if (!Number.isFinite(index)) return path;
  const mappedRoot = listPath ? `${listPath}/${startIndex + index}` : String(startIndex + index);
  return rest.length ? `${mappedRoot}/${rest.join("/")}` : mappedRoot;
}

function runStateFromEvents(events: XbloxRunEvent[]): Record<string, BlockRunState> {
  const state: Record<string, BlockRunState> = {};
  events.forEach((event) => {
    if (!event.path) return;
    const status = event.status === "error"
      ? "error"
      : event.status === "skipped" || event.status === "warning"
        ? "skipped"
        : "ok";
    state[event.path] = {
      status,
      error: status === "error" || status === "skipped" ? event.message : undefined,
    };
  });
  return state;
}

export function XbloxFenceWidget({
  source,
  showToolbar = true,
  hasToolbar,
  showContext = false,
  showPalette = true,
  hasPalette,
  showLog,
  showRunLog,
  hasLog,
  hasRunLog,
  showHelp,
  hasHelp,
  showProps,
  hasProps,
  showProperties,
  hasProperties,
  editable = true,
  theme,
  autoHeight,
  hasAutoHeight,
  maxHeight,
}: XbloxFenceWidgetProps) {
  const parsed = useMemo(() => parseFence(source), [source]);
  const options = {
    showToolbar,
    hasToolbar,
    showContext,
    showPalette,
    hasPalette,
    showLog,
    showRunLog,
    hasLog,
    hasRunLog,
    showHelp,
    hasHelp,
    showProps,
    hasProps,
    showProperties,
    hasProperties,
    editable,
    theme,
    autoHeight,
    hasAutoHeight,
    maxHeight,
    ...parsed.options,
  };
  const [blocks, setBlocks] = useState<BlockNode[]>(() => (parsed.document.roots ?? []) as BlockNode[]);
  const [context, setContext] = useState<Record<string, unknown>>(() => parsed.document.context ?? {});
  const [nativePalette, setNativePalette] = useState<NativePaletteBlock[]>([]);
  const [paletteError, setPaletteError] = useState<string | null>(null);
  const [appTheme, setAppTheme] = useState<"dark" | "light">(() => currentAppTheme());
  const [viewMode, setViewMode] = useState<FenceViewMode>("xblox");
  const [running, setRunning] = useState(false);
  const [runState, setRunState] = useState<Record<string, BlockRunState>>({});
  const [logEvents, setLogEvents] = useState<XbloxRunEvent[]>([]);
  const resolvedTheme = options.theme ?? appTheme;
  const hasToolbarPanel = featureAvailable([options.hasToolbar], [options.showToolbar], true);
  const showToolbarPanel = initiallyShown([options.showToolbar], true);
  const hasPalettePanel = featureAvailable([options.hasPalette], [options.showPalette], true);
  const showPalettePanel = initiallyShown([options.showPalette], true);
  const hasPropertiesPanel = featureAvailable([options.hasProps, options.hasProperties], [options.showProps, options.showProperties], true);
  const showPropertiesPanel = initiallyShown([options.showProps, options.showProperties], true);
  const hasRunLogPanel = featureAvailable([options.hasRunLog, options.hasLog], [options.showRunLog, options.showLog], false);
  const showRunLogPanel = initiallyShown([options.showRunLog, options.showLog], false);
  const hasHelpPanel = featureAvailable([options.hasHelp], [options.showHelp], false);
  const useAutoHeight = firstBoolean(options.autoHeight, options.hasAutoHeight) ?? false;
  const maxHeightStyle = typeof options.maxHeight === "number" ? `${options.maxHeight}px` : options.maxHeight;
  const sectionStyle = {
    maxHeight: maxHeightStyle,
    overflowY: useAutoHeight && maxHeightStyle ? "auto" : undefined,
  } as const;

  console.debug("[xblox markdown] XbloxFenceWidget render", {
    rootCount: parsed.document.roots?.length ?? 0,
    hasError: !!parsed.error,
    paletteCount: nativePalette.length,
    resolvedTheme,
    panels: {
      toolbar: hasToolbarPanel,
      palette: hasPalettePanel,
      props: hasPropertiesPanel,
      log: hasRunLogPanel,
      help: hasHelpPanel,
      autoHeight: useAutoHeight,
      initialVisibility: {
        toolbar: showToolbarPanel,
        palette: showPalettePanel,
        props: showPropertiesPanel,
        log: showRunLogPanel,
      },
    },
    options,
  });

  useEffect(() => {
    setBlocks((parsed.document.roots ?? []) as BlockNode[]);
    setContext(parsed.document.context ?? {});
  }, [parsed.document.context, parsed.document.roots]);

  const runBlocks = useCallback(async (roots: BlockNode[], listPath = "", startIndex = 0) => {
    const document: BlocksFile = { version: 1, context, roots };
    setRunning(true);
    try {
      const result = await runWebXbloxDocument(document);
      const events = (result.events ?? []).map((event) => ({
        ...event,
        path: remapPath(event.path, listPath, startIndex),
      }));
      setRunState(runStateFromEvents(events));
      setLogEvents((current) => [...current, ...events].slice(-500));
      console.debug("[xblox markdown] web runtime run complete", {
        ok: result.ok,
        exitCode: result.exitCode,
        eventCount: events.length,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "XBlox web runtime failed.";
      const event = { status: "error", message, kind: "runtime" } satisfies XbloxRunEvent;
      setLogEvents((current) => [...current, event].slice(-500));
      console.error("[xblox markdown] web runtime run failed", { error });
    } finally {
      setRunning(false);
    }
  }, [context]);

  const runBlock = useCallback(async (block: BlockNode | SwitchItemNode, path: string) => {
    if (block.kind === "case" || block.kind === "switchDefault") {
      const event = { path, kind: block.kind, status: "skipped", message: `${block.kind} can only run inside a switch.` } satisfies XbloxRunEvent;
      setRunState(runStateFromEvents([event]));
      setLogEvents((current) => [...current, event].slice(-500));
      return;
    }
    await runBlocks([block as BlockNode], path, 0);
  }, [runBlocks]);

  useEffect(() => {
    let cancelled = false;
    void loadNativePalette()
      .then((palette) => {
        if (!cancelled) setNativePalette(palette);
      })
      .catch((error) => {
        if (!cancelled) setPaletteError(error instanceof Error ? error.message : "Failed to load XBlox palette");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (typeof MutationObserver === "undefined") return undefined;
    const syncTheme = () => setAppTheme(currentAppTheme());
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    observer.observe(document.body, { attributes: true, attributeFilter: ["class"], subtree: true });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const className = `xblox-theme-${resolvedTheme}`;
    const otherClassName = resolvedTheme === "dark" ? "xblox-theme-light" : "xblox-theme-dark";
    const hadClass = root.classList.contains(className);
    const hadOtherClass = root.classList.contains(otherClassName);

    root.classList.remove(otherClassName);
    root.classList.add(className);
    return () => {
      if (!hadClass) root.classList.remove(className);
      root.classList.toggle(otherClassName, hadOtherClass);
    };
  }, [resolvedTheme]);

  const viewControl = (
    <div className="xblox-toolbar-group xblox-toolbar-group--view" role="group" aria-label="XBlox view mode">
      {FENCE_VIEW_MODES.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.value}
            type="button"
            className={`xblox-view-toggle-btn${viewMode === item.value ? " xblox-view-toggle-btn--active" : ""}`}
            aria-label={item.label}
            title={item.label}
            aria-pressed={viewMode === item.value}
            onClick={() => setViewMode(item.value)}
          >
            <Icon aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
  const logPreview = viewMode === "log" ? (
    <section className="xblox-preview-panel xblox-preview-panel--log" aria-label="Run log">
      <Suspense fallback={<div className="xblox-preview-empty">Loading run log...</div>}>
        <LazyLogsPage
          events={logEvents}
          title=""
          emptyMessage="Run the document to see events."
          onClearLog={() => setLogEvents([])}
        />
      </Suspense>
    </section>
  ) : undefined;

  return (
    <section
      className={`xblox-app xblox-app--standalone xblox-widget xblox-theme-${resolvedTheme} pm-xblox-fence pm-xblox-fence--builder${useAutoHeight ? " pm-xblox-fence--auto-height" : ""}`}
      style={sectionStyle}
    >
      {parsed.error ? <pre className="pm-xblox-error">{parsed.error}</pre> : null}
      {paletteError ? <pre className="pm-xblox-error">{paletteError}</pre> : null}
      <QueryClientProvider client={queryClient}>
        <XbloxDndProvider>
          <XbloxBuilder
            value={blocks}
            onChange={options.editable ? setBlocks : () => {}}
            rootScope={context}
            onRootScopeChange={options.editable ? setContext : undefined}
            runState={runState}
            onRunBlock={runBlock}
            onRunChain={runBlocks}
            onRunAll={() => runBlocks(blocks)}
            running={running}
            nativePalette={nativePalette}
            palette={[]}
            theme={resolvedTheme}
            logEvents={logEvents}
            onClearLog={() => setLogEvents([])}
            onClearRunState={() => setRunState({})}
            toolbarViewControl={viewControl}
            toolbarViewLabel={FENCE_VIEW_MODES.find((item) => item.value === viewMode)?.label}
            treePreview={logPreview}
            variablesPane={viewMode === "variables"}
            initialCollapsedPanels={{
              palette: !showPalettePanel,
              properties: !showPropertiesPanel,
              runLog: !showRunLogPanel,
            }}
            features={{
              panels: {
                commandStrip: false,
                debug: false,
                palette: hasPalettePanel,
                properties: hasPropertiesPanel,
                runLog: hasRunLogPanel,
                help: hasHelpPanel,
                mermaid: false,
                wiring: false,
              },
              actions: {
                save: false,
                run: hasToolbarPanel,
                runChain: hasToolbarPanel,
                stop: false,
                clearRunState: true,
                loop: false,
                undoRedo: false,
                clipboard: hasToolbarPanel,
                delete: hasToolbarPanel,
                move: hasToolbarPanel,
                navigate: hasToolbarPanel,
                search: hasToolbarPanel,
                theme: false,
                mermaidFullscreen: false,
                propertiesDialog: hasPropertiesPanel,
              },
            }}
            className={`xblox-builder pm-xblox-builder${showToolbarPanel && hasToolbarPanel ? "" : " xblox-widget--hide-toolbar"}${useAutoHeight ? " pm-xblox-builder--auto-height" : ""}`}
          />
        </XbloxDndProvider>
      </QueryClientProvider>
    </section>
  );
}
