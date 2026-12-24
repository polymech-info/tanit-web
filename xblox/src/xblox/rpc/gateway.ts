import type { BlocksFile } from "@/schema/blocks-file";
import type { CustomCommandItem, CustomCommandsDocument } from "@pm/shared/customCommands/types";
import {
  createMemoryXbloxRuntime,
  type XbloxDocumentRuntime,
  type XbloxRuntimeRunResult,
} from "@pm/shared/xblox/runtime";
import {
  attachXbloxHostBridge,
  createXbloxHostClient,
  hasXbloxHost,
  postToHost,
  type ProviderRpcRequest,
  type ProviderRpcResult,
  type XbloxCommandsPayload as SharedXbloxCommandsPayload,
  type XbloxDocumentPayload as SharedXbloxDocumentPayload,
  type XbloxHostBridgeHandlers,
  type XbloxRunPayload,
} from "@pm/shared/web/hostBridge";
import { runWebXbloxDocument } from "@/xblox/runtime-web";

export type XbloxRuntimeBackend = "native-webview" | "web" | "rest";

export type XbloxCommandsPayload = SharedXbloxCommandsPayload<CustomCommandItem, CustomCommandsDocument>;
export type XbloxDocumentPayload = SharedXbloxDocumentPayload<BlocksFile, CustomCommandItem, CustomCommandsDocument>;

export type XbloxUiOptionsPayload = {
  path?: string;
  options?: Array<Record<string, unknown>>;
};

export type XbloxProviderOptionsSchemaPayload = {
  value_field?: string;
  title?: string;
  schema?: {
    type?: string;
    properties?: Record<string, unknown>;
    required?: string[];
  } | null;
  ui?: Record<string, unknown>;
  [key: string]: unknown;
};

/** Shape returned by the xbloxMcpProbeInline RPC. */
export type XbloxMcpProbeInlineResult = {
  ok: boolean;
  tools?: Array<{ value: string; label: string; description?: string }>;
  slug?: string;
  error?: string;
};

/** Shape returned by the xbloxMcpRefreshCatalog RPC. */
export type XbloxMcpRefreshCatalogResult = {
  ok: boolean;
  serverCount?: number;
  note?: string;
  error?: string;
};

export type XbloxProviderOptionsSchemaRequest = {
  method: string;
  blockKind?: string;
  mode?: string;
  provider?: string;
  model?: string;
  schema_path?: string;
  /** Inline MCP server config — used to resolve __custom__ tool inputSchema from probe cache. */
  serverConfig?: Record<string, unknown>;
};

export type XbloxRuntimeGateway = {
  readonly backend: XbloxRuntimeBackend;
  available(): boolean;
  attach(handlers: XbloxHostBridgeHandlers): () => void;
  call<T = unknown>(request: ProviderRpcRequest): Promise<ProviderRpcResult<T>>;
  getDocument(): Promise<ProviderRpcResult<XbloxDocumentPayload>>;
  saveDocument(path: string, document: BlocksFile): Promise<ProviderRpcResult<{ path?: string }>>;
  renderMarkdown(request: { document?: BlocksFile } & Record<string, unknown>): Promise<ProviderRpcResult<{ markdown?: string }>>;
  renderDiagram(request: {
    document?: BlocksFile;
    options?: Record<string, unknown>;
    includePng?: boolean;
  }): Promise<ProviderRpcResult<{ svg?: string; pngBase64?: string; pngError?: string }>>;
  runDocument(document: BlocksFile): Promise<ProviderRpcResult<XbloxRunPayload>>;
  stopDocument(): Promise<ProviderRpcResult<{ stopped?: boolean }>>;
  runCommand(command: CustomCommandItem, path?: string): Promise<ProviderRpcResult<XbloxRunPayload>>;
  getUiOptions(path: string): Promise<ProviderRpcResult<XbloxUiOptionsPayload>>;
  getProviderOptionsSchema(request: XbloxProviderOptionsSchemaRequest): Promise<ProviderRpcResult<XbloxProviderOptionsSchemaPayload>>;
  pickPath(request: { mode: "file" | "folder" | "save"; title?: string; suggestedPath?: string }): Promise<ProviderRpcResult<{ path?: string }>>;
  saveFileAs(request: {
    suggestedPath?: string;
    title?: string;
    text?: string;
    base64?: string;
  }): Promise<ProviderRpcResult<{ path?: string; cancelled?: boolean }>>;
  editDocument(path: string): void;
  revealInExplorer(path: string): void;
  pickVideoInput(): Promise<ProviderRpcResult<{ input?: string }>>;
  readText(path: string): Promise<ProviderRpcResult<{ text: string; found: boolean; lang?: string }>>;
  readBlockHelp(helpKind: string, lang?: string): Promise<ProviderRpcResult<{ text: string; found: boolean; lang?: string }>>;
  /** Probe a single inline MCP server (custom transport). Only call from an explicit "Load tools" user action. */
  mcpProbeInline(serverConfig: Record<string, unknown>, force?: boolean): Promise<ProviderRpcResult<XbloxMcpProbeInlineResult>>;
  /** Refresh the full profile MCP catalog (allow_probe=true). Only call from an explicit "Refresh catalog" user action. */
  mcpRefreshCatalog(): Promise<ProviderRpcResult<XbloxMcpRefreshCatalogResult>>;
};

type GatewayAdapter = Pick<XbloxRuntimeGateway, "backend" | "available" | "attach" | "call">;

const nativeClient = createXbloxHostClient({
  timeoutMs: 10_000,
  onLog: (event, detail) => {
    const log = event === "rpc-timeout" || event === "rpc-post-failed" || event === "rpc-no-host"
      ? console.warn
      : console.info;
    log(`[xblox-rpc] ${event}`, detail ?? "");
  },
});

const nativeAdapter: GatewayAdapter = {
  backend: "native-webview",
  available: () => hasXbloxHost(),
  attach: (handlers) => attachXbloxHostBridge(handlers, nativeClient),
  call: (request) => nativeClient.call(request),
};

function readRuntimeBackend(): XbloxRuntimeBackend {
  const configured =
    (typeof window !== "undefined" ? (window as Window & { XBLOX_RUNTIME?: unknown }).XBLOX_RUNTIME : undefined)
    ?? import.meta.env.VITE_XBLOX_RUNTIME;
  return configured === "web" || configured === "rest" || configured === "native-webview"
    ? configured
    : "native-webview";
}

function readRestBaseUrl(): string {
  const configured =
    (typeof window !== "undefined" ? (window as Window & { XBLOX_REST_BASE_URL?: unknown }).XBLOX_REST_BASE_URL : undefined)
    ?? import.meta.env.VITE_XBLOX_REST_BASE_URL;
  return typeof configured === "string" ? configured.replace(/\/+$/, "") : "";
}

function webAdapter(): GatewayAdapter {
  return {
    backend: "web",
    available: () => false,
    attach: () => () => {},
    async call<T = unknown>(request: ProviderRpcRequest): Promise<ProviderRpcResult<T>> {
      if (request.method === "xbloxDocumentRun") {
        const document = request.document;
        if (!document || typeof document !== "object") {
          return { ok: false, error: "XBlox web runtime requires a document payload." };
        }
        const result = await runWebXbloxDocument(document as BlocksFile);
        return { ok: result.ok !== false, data: result as T };
      }
      if (request.method === "xbloxDocumentStop") {
        return { ok: true, data: { stopped: false } as T };
      }
      return {
        ok: false,
        error: `XBlox web backend does not implement ${String(request.method || "RPC")} yet.`,
      };
    },
  };
}

function restAdapter(): GatewayAdapter {
  const baseUrl = readRestBaseUrl();
  return {
    backend: "rest",
    available: () => Boolean(baseUrl),
    attach: () => () => {},
    async call<T = unknown>(request: ProviderRpcRequest): Promise<ProviderRpcResult<T>> {
      if (!baseUrl) return { ok: false, error: "XBlox REST backend is missing VITE_XBLOX_REST_BASE_URL." };
      try {
        const response = await fetch(`${baseUrl}/xblox/rpc`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(request),
        });
        const result = await response.json() as ProviderRpcResult<T>;
        return result && typeof result === "object"
          ? result
          : { ok: false, error: "XBlox REST backend returned an invalid RPC result." };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "XBlox REST RPC failed." };
      }
    },
  };
}

function resolveAdapter(): GatewayAdapter {
  const backend = readRuntimeBackend();
  if (backend === "rest") return restAdapter();
  // Rspack dev sets VITE_XBLOX_RUNTIME=web for browser-only HMR. Inside WebView2
  // (tanit + PM_XBLOX_DEV_URL) prefer the native C++ RPC bridge for the full UI.
  if (backend === "web" && hasXbloxHost()) return nativeAdapter;
  if (backend === "web") return webAdapter();
  return nativeAdapter;
}

function createGateway(resolve: () => GatewayAdapter): XbloxRuntimeGateway {
  const adapter = () => resolve();
  return {
    get backend() {
      return adapter().backend;
    },
    available() {
      return adapter().available();
    },
    attach(handlers) {
      return adapter().attach(handlers);
    },
    call(request) {
      return adapter().call(request);
    },
    getDocument: () => adapter().call<XbloxDocumentPayload>({ method: "xbloxDocumentGet" }),
    saveDocument: (path, document) => adapter().call<{ path?: string }>({ method: "xbloxDocumentSave", path, document }),
    renderMarkdown: (request) => adapter().call<{ markdown?: string }>({ ...request, method: "xbloxDocumentMarkdown" }),
    renderDiagram: (request) => adapter().call<{ svg?: string; pngBase64?: string; pngError?: string }>({
      ...request,
      method: "xbloxDocumentDiagram",
    }),
    // Document/command runs are long-lived (videoCapture, loops, …). The host
    // replies only when finished; a short RPC timeout would clear `running` and
    // disable Stop while the native worker is still active. timeoutMs: 0 = wait.
    runDocument: (document) =>
      adapter().call<XbloxRunPayload>({
        method: "xbloxDocumentRun",
        document,
        timeoutMs: 0,
      }),
    stopDocument: () =>
      adapter().call<{ stopped?: boolean }>({
        method: "xbloxDocumentStop",
        timeoutMs: 15_000,
      }),
    runCommand: (command, path) =>
      adapter().call<XbloxRunPayload>({
        method: "xbloxCommandRun",
        command,
        path,
        timeoutMs: 0,
      }),
    getUiOptions: (path) => adapter().call<XbloxUiOptionsPayload>({ method: "xbloxUiOptionsGet", path }),
    getProviderOptionsSchema: (request) => adapter().call<XbloxProviderOptionsSchemaPayload>(request),
    pickPath: (request) => adapter().call<{ path?: string }>({ method: "xbloxPickPath", ...request }),
    saveFileAs: (request) => adapter().call<{ path?: string; cancelled?: boolean }>({
      method: "xbloxSaveFileAs",
      ...request,
    }),
    editDocument: (path) => postToHost({ t: "hostShellEditDocument", path }),
    revealInExplorer: (path) => postToHost({ kind: "revealPathInExplorer", path }),
    pickVideoInput: () => adapter().call<{ input?: string }>({ method: "xbloxPickVideoInput" }),
    readText: (path) => adapter().call<{ text: string; found: boolean; lang?: string }>({ method: "fsReadText", path }),
    readBlockHelp: (helpKind, lang) =>
      adapter().call<{ text: string; found: boolean; lang?: string }>({ method: "fsReadText", helpKind, lang }),
    mcpProbeInline: (serverConfig, force = false) =>
      adapter().call<XbloxMcpProbeInlineResult>({ method: "xbloxMcpProbeInline", serverConfig, force }),
    mcpRefreshCatalog: () =>
      adapter().call<XbloxMcpRefreshCatalogResult>({ method: "xbloxMcpRefreshCatalog" }),
  };
}

export const xbloxGateway = createGateway(resolveAdapter);

export function createXbloxGatewayRuntime(gateway: XbloxRuntimeGateway = xbloxGateway): XbloxDocumentRuntime {
  const runtime = createMemoryXbloxRuntime();
  return {
    ...runtime,
    async runCommand(command, path) {
      const result = await gateway.runCommand(command, path);
      const event = result.ok
        ? { path, kind: "command", status: "ok" as const, data: result.data, message: "Command completed." }
        : { path, kind: "command", status: "error" as const, message: result.error || "Command failed." };
      runtime.emit(event);
      return event;
    },
    async runDocument(document): Promise<XbloxRuntimeRunResult> {
      const result = await gateway.runDocument(document as BlocksFile);
      if (!result.ok) {
        return { ok: false, exitCode: 1, events: [{ status: "error", message: result.error || "Run failed." }] };
      }
      return {
        ok: result.data?.ok !== false,
        exitCode: result.data?.exitCode,
        events: (result.data?.events || []) as XbloxRuntimeRunResult["events"],
      };
    },
  };
}
