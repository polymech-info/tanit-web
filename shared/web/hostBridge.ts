import type { BlockManifestParam, ChildListDef, ExecFlags } from "../xblox/manifest";
import type { AppCommandOption, CommandVariableOption } from "../customCommands/types";
import type { OpenPathInternalRequest, ViewerLocateRequest } from "../viewer/locate";

export type { OpenPathInternalRequest, ViewerLocateRequest } from "../viewer/locate";

export type ProviderRpcResult<T = unknown> = {
  ok: boolean;
  data?: T;
  error?: string;
};

export type PathToolCatalogTool = {
  name?: string;
  description?: string;
  input_schema?: unknown;
};

export type PathToolCatalogReply = {
  tools?: PathToolCatalogTool[];
  disabled?: boolean;
  note?: string;
};

export type PixlwizSessionState = "active" | "refreshing" | "offline" | "reauth_required" | "signed_out";

export type PixlwizAuthPayload = {
  read_ok?: boolean;
  read_error?: string;
  logged_in?: boolean;
  session_state?: PixlwizSessionState;
  refresh_at_unix?: number;
  expires_at_unix?: number;
  oauth_file_present?: boolean;
  has_refresh_token?: boolean;
  app_user_id?: string;
  zitadel_sub?: string;
  access_token_expired_est?: boolean;
};

export type PixlwizCreditPayload = {
  ok?: boolean;
  spend?: number;
  /** Lifetime spend synced on CMS (prepaid balance math). */
  synced_spend?: number;
  max_budget?: number | null;
  /** Prepaid headroom (purchased − synced spend) or budget-window headroom. */
  remaining?: number | null;
  purchased_credits?: number;
  remaining_source?: "prepaid" | "budget_window" | string;
  budget_duration?: string;
  budget_reset_at?: string;
  error?: string;
};

/** GET /api/ai-gateway/balance/me */
export type AiGatewayBalancePayload = {
  gateway?: string;
  gatewayUserId?: string;
  appUserId?: string | null;
  currency?: string;
  purchasedCredits?: number;
  totalSpend?: number;
  remaining?: number;
  transactionCount?: number;
  spendLastSyncedAt?: string | null;
  items?: Array<{
    transactionId?: string;
    pageId?: string;
    title?: string | null;
    pageSlug?: string | null;
    amount?: number;
    currency?: string;
    createdAt?: string;
  }>;
};

/** GET /api/ai-gateway/spend/me */
export type AiGatewaySpendPayload = {
  gateway?: string;
  userId?: string;
  userEmail?: string | null;
  spend?: number;
  currency?: string;
  maxBudget?: number | null;
  budgetDuration?: string | null;
  budgetResetAt?: string | null;
  budgetRemaining?: number | null;
  source?: "user_spend" | string;
  models?: string[];
};

export type AiGatewaySpendLogEntry = {
  requestId?: string;
  startTime?: string;
  model?: string;
  spend?: number;
  totalTokens?: number;
  promptTokens?: number;
  completionTokens?: number;
  user?: string | null;
  endUser?: string | null;
};

/** GET /api/ai-gateway/spend/me/logs */
export type AiGatewaySpendLogsPayload = {
  entries?: AiGatewaySpendLogEntry[];
  total?: number;
  page?: number;
  pageSize?: number;
  totalPages?: number;
  source?: "logs" | "activity";
  activity?: {
    startDate?: string;
    endDate?: string;
    totalSpend?: number;
    apiRequests?: number;
    totalTokens?: number;
    byModel?: Array<{
      model?: string;
      spend?: number;
      totalTokens?: number;
      apiRequests?: number;
    }>;
  };
};

/** GET /api/ai-gateway/spend/me/rollup */
export type AiGatewaySpendRollupPayload = {
  source?: "activity" | "logs" | "report";
  startDate?: string;
  endDate?: string;
  rangeSpend?: number;
  totalTokens?: number;
  apiRequests?: number;
  keys?: number;
  byModel?: Array<{
    model?: string;
    spend?: number;
    totalTokens?: number;
    apiRequests?: number;
  }>;
  window?: AiGatewaySpendPayload;
};

/** Resolved service bases from `SYSTEM_CONTEXT.services` (see `tanit-cli service info`). */
export type ServiceUrls = {
  cmsServerBase: string;
  llmRouterBase: string;
  licenseServerBase: string;
  zitadelAuthority: string;
  zitadelClientId: string;
};

export { getBrandInfo, applyBrandPlaceholders, type BrandInfo } from "../brand";

export type ProviderRpcRequest = {
  method: string;
  [key: string]: unknown;
};

export type CommandRunPhase = "started" | "exited" | "failed";

export type CommandRunEvent = {
  phase?: CommandRunPhase;
  runId?: number | string;
  cmdId?: number;
  commandId?: string;
  pid?: number;
  exitCode?: number;
  error?: string;
  running?: boolean;
};

export type HostCommandRunEventMessage = {
  kind: "hostCommandRunEvent";
  event?: CommandRunEvent;
};

export type CommandOutputEvent = {
  runId?: number | string;
  commandId?: string;
  stream?: "stdout" | "stderr";
  chunk?: string;
};


export type HostCommandOutputMessage = {
  kind: "hostCommandOutput";
  event?: CommandOutputEvent;
};

export type HostSearchEvent = {
  event?: string;
  taskId?: string;
  taskKind?: "search" | "index" | string;
  runName?: string;
  user?: Record<string, unknown>;
  hit?: Record<string, unknown>;
  index?: number;
  stats?: Record<string, unknown>;
  ok?: boolean;
  error?: string;
  cancelled?: boolean;
  [key: string]: unknown;
};

export type HostSearchEventMessage = {
  kind: "hostSearchEvent";
  event?: HostSearchEvent;
  [key: string]: unknown;
};

export type CommandRunPayload = {
  method?: "commandRun";
  id?: string;
  commandId?: string;
  appCommand?: string;
  ribbonCommand?: string;
  cliCommand?: string;
  args?: string[];
  cwd?: string;
  logLevel?: string;
  runOptions?: Record<string, unknown>;
  externalCommand?: unknown;
  /** Opt into scoped stdout/stderr capture (inline cli/external commands only). */
  capture?: boolean;
  [key: string]: unknown;
};

export type CommandRunReply = {
  kind?: string;
  status?: string;
  runId?: number | string;
  commandId?: string;
  id?: string;
  command?: string;
  captured?: boolean;
};

export type IpcLoadedModel = {
  key?: string;
  kind?: string;
  name?: string;
  path?: string;
  status?: string;
  provider?: string;
  mmprojPath?: string;
  stopSupported?: boolean;
  durationMs?: number;
  promptEvalMs?: number;
  generationMs?: number;
  promptTokens?: number;
  completionTokens?: number;
  tokensPerSecond?: number;
  totalTokensPerSecond?: number;
  [key: string]: unknown;
};

export type IpcTreeRow = {
  id?: string;
  kind?: string;
  pid?: number;
  orphaned?: boolean;
  orphanReason?: string;
  cwd?: string;
  /** Process image path. */
  exe?: string;
  /** Install or dist folder that owns `exe`. */
  installRoot?: string;
  transport?: string;
  endpoint?: string;
  startedUnixMs?: number;
  label?: string;
  /** Human description of the work this instance is doing (e.g. CLI subcommand). */
  commandLabel?: string;
  /** Full launch command line (exe + args) for CLI hosts. */
  cmdline?: string;
  details?: string[];
  agents?: unknown[];
  xbloxSessions?: unknown[];
  runIds?: unknown[];
  runIdsError?: string;
  loadedModels?: IpcLoadedModel[];
  loadedModelsError?: string;
  services?: IpcLoadedModel[];
  self?: boolean;
};

export type IpcTreePayload = {
  rows?: IpcTreeRow[];
  generatedUnixMs?: number;
};

export type IpcTreeAction = "stopInstance" | "cancelRun" | "stopModel" | "prune";

export type IpcTreeActionRequest = {
  action: IpcTreeAction;
  target?: string;
  runId?: number | string;
  modelKey?: string;
};

export type IpcTreeActionPayload = {
  action?: IpcTreeAction;
  target?: string;
  runId?: number | string;
  modelKey?: string;
  reply?: unknown;
  row?: IpcTreeRow;
  scanned?: number;
  removed?: number;
  errors?: string[];
};

export type ProviderRpcCaller = <T = unknown>(request: ProviderRpcRequest) => Promise<ProviderRpcResult<T>>;

export type BrowserProfileInfo = {
  id: string;
  name: string;
  path: string;
  accountHint?: string;
  isDefault: boolean;
  isLastUsed: boolean;
  recommended: boolean;
};

export type BrowserInfo = {
  kind: "edge" | "chrome" | "brave" | "firefox" | string;
  id: string;
  name: string;
  executable: string;
  userDataPath: string;
  isSystemDefault: boolean;
  recommended: boolean;
  profiles: BrowserProfileInfo[];
};

export type BrowserProfilesReply = {
  browsers: BrowserInfo[];
};

export type HostFolderListEntry = {
  name: string;
  path: string;
  isFolder: boolean;
  size?: number;
  ext?: string;
};

export type HostFolderListReply = {
  folder: string;
  source?: "panel" | "fs" | string;
  sort?: string;
  sortDescending?: boolean;
  truncated?: boolean;
  entries: HostFolderListEntry[];
};

export type HostFolderContextReply = {
  folder: string;
  sourceFile?: string;
  selectionPaths?: string[];
};

export type HostFolderListRequest = {
  /** Folder or file path. Empty uses Explorer cwd (or the current file's parent). */
  path?: string;
  filesOnly?: boolean;
};

export type HostProviderRpcMessage = {
  kind: "hostProviderRpc";
  id: string;
  ok?: boolean;
  data?: unknown;
  error?: string;
};

export type HostThemeMessage = {
  t: "cweb_theme";
  theme?: unknown;
};

export type HostBusMessage = {
  t: "cweb_bus";
  [key: string]: unknown;
};

export type HostEventMessage<TPayload = unknown> = {
  t: "pm_host_event";
  version?: number;
  type?: string;
  payload?: TPayload;
  [key: string]: unknown;
};

export type HostMessage = Record<string, unknown>;

export type PmBusPayload = Record<string, unknown>;

export type PmBusMessage = {
  from?: string;
  to?: string;
  payload: unknown;
  raw: HostBusMessage;
};

export type PmHostContext = {
  selection: string[];
  explorerSelection: string[];
  contextExtra: string[];
  folder: string;
  selectionBytes: number;
  workspace: string;
};

export type PmHostLogLevel = "log" | "info" | "warn" | "error" | "debug";

export type XbloxCommandsPayload<TCommand = unknown, TDocument = unknown> = {
  commandsPath?: string;
  document?: TDocument;
  variables?: CommandVariableOption[];
  registeredCommands?: Array<{ id?: string; label?: string; available?: boolean }>;
  /** Live app command catalog (same source as settings Custom Commands). */
  appCommands?: AppCommandOption[];
  customCommands?: TCommand[];
  nativeBlocks?: Array<{
    kind: string;
    label?: string;
    description?: string;
    group?: string;
    color?: string;
    icon?: string;
    block?: unknown;
    params?: BlockManifestParam[];
    childLists?: ChildListDef[];
    execFlags?: ExecFlags;
    /** Legacy field — superseded by execFlags; kept for back-compat reads. */
    flags?: unknown;
    platformMask?: number;
    paletteVisible?: boolean;
  }>;
};

export type XbloxDocumentPayload<TBlocksFile = unknown, TCommand = unknown, TDocument = unknown> = {
  path?: string;
  document?: TBlocksFile | null;
  commands?: XbloxCommandsPayload<TCommand, TDocument>;
  options?: unknown;
  bootstrapErrors?: string[];
};

export type XbloxRunOutput = {
  name: string;
  kind?: string;
  value?: unknown;
};

export type XbloxRunEvent = {
  path?: string;
  blockId?: string;
  kind?: string;
  type?: string;
  status?: string;
  message?: string;
  exitCode?: number;
  errorCode?: number;
  stdout?: string[];
  stderr?: string[];
  /** Typed, named, kind-tagged outputs (PREVIOUS / storeAs / extra outputs). */
  outputs?: XbloxRunOutput[];
  data?: unknown;
};

export type XbloxRunPayload = {
  ok?: boolean;
  exitCode?: number;
  events?: XbloxRunEvent[];
};

export type PmParsedArgs = {
  raw: string[];
  argv: string[];
  executable: string;
  cwd: string;
  args: string[];
  options: Record<string, unknown>;
};

export type OpenPathInternal = {
  (path: string, locate?: ViewerLocateRequest): void;
  (request: OpenPathInternalRequest): void;
};

export type PmHostApi = {
  readonly host: {
    readonly available: boolean;
    post: (message: Record<string, unknown>) => void;
    send: (kind: string, payload?: Record<string, unknown>) => void;
    rpc: <T = unknown>(request: ProviderRpcRequest) => Promise<ProviderRpcResult<T>>;
    onMessage: (listener: (message: HostMessage) => void) => () => void;
    onCommandRunEvent: (listener: (event: CommandRunEvent, message: HostCommandRunEventMessage) => void) => () => void;
    onCommandOutputEvent: (listener: (event: CommandOutputEvent, message: HostCommandOutputMessage) => void) => () => void;
    onSearchEvent: (listener: (event: HostSearchEvent, message: HostSearchEventMessage) => void) => () => void;
  };
  readonly bus: {
    send: (to: string | undefined, payload: PmBusPayload) => void;
    broadcast: (payload: PmBusPayload) => void;
    onMessage: (listener: (message: PmBusMessage) => void) => () => void;
  };
  readonly browserProfiles: {
    list: () => Promise<ProviderRpcResult<BrowserProfilesReply>>;
  };
  readonly features: Record<string, unknown>;
  readonly systemContext: Record<string, unknown>;
  context: PmHostContext;
  args: (argv?: string[]) => PmParsedArgs;
  log: (level: PmHostLogLevel, ...args: unknown[]) => void;
  setStatus: (status: HostMessage) => void;
  onContextChange: (listener: (context: PmHostContext, status: HostMessage) => void) => () => void;
  addContextPaths: (paths: string[]) => void;
  removeContextPaths: (paths: string[]) => void;
  pickContextPaths: (mode?: "files" | "folder") => void;
  openPathDefault: (path: string) => void;
  openUrlDefault: (url: string) => void;
  openProtocolUri: (uri: string) => void;
  openPathInternal: OpenPathInternal;
  openFolderInExplorer: (path: string) => void;
  selectPathInExplorer: (path: string) => void;
  revealPathInExplorer: (path: string) => void;
  /** Toggle app-wide fullscreen (Win32 frame covers monitor; not browser Fullscreen API). */
  toggleAppFullscreen: (options?: FullscreenChromeOptions) => void;
  /** Enter app-wide fullscreen without toggling it off when already active. */
  startAppFullscreen: (options?: FullscreenChromeOptions) => void;
  /** Leave app-wide fullscreen; no-op when already windowed. */
  stopAppFullscreen: () => void;
  chat?: Record<string, unknown>;
  [key: string]: unknown;
};

/** Chrome options for `vw_toggle_fullscreen` / app command `togglefullscreen|<json>`. */
export type FullscreenChromeOptions = {
  /** `frame` = today's F11 (default). `immersive` also hides docks + viewer chrome. */
  preset?: "frame" | "immersive";
  /** Force-show chrome ids after the preset (docks, statusbar, ribbon, breadcrumb, toolbar, filmstrip, pill). */
  show?: string[];
  /** Force-hide chrome ids after the preset. */
  hide?: string[];
};

declare global {
  interface Window {
    APP_FEATURES?: Record<string, boolean>;
    SYSTEM_CONTEXT?: Record<string, unknown>;
    pm?: PmHostApi;
  }
}

type WebviewWindow = Window & {
  chrome?: {
    webview?: {
      postMessage?: (message: string) => void;
      addEventListener?: typeof window.addEventListener;
      removeEventListener?: typeof window.removeEventListener;
    };
  };
  cwWebOnHostMessage?: (message: unknown) => void;
};

const emptyContext = (): PmHostContext => ({
  selection: [],
  explorerSelection: [],
  contextExtra: [],
  folder: "",
  selectionBytes: 0,
  workspace: "",
});

let installedPmApi: PmHostApi | null = null;

type PendingRpc = {
  method: string;
  resolve: (value: ProviderRpcResult) => void;
  timer?: ReturnType<typeof setTimeout>;
};

export function hasWebviewHost(): boolean {
  return typeof window !== "undefined" && typeof (window as WebviewWindow).chrome?.webview?.postMessage === "function";
}

export function postToHost(message: Record<string, unknown>): void {
  const webview = typeof window !== "undefined" ? (window as WebviewWindow).chrome?.webview : undefined;
  if (webview?.postMessage) {
    webview.postMessage(JSON.stringify(message));
  }
}

/** Toggle native app fullscreen (F11-style). No-op outside WebView2 host. */
export function toggleAppFullscreen(options?: FullscreenChromeOptions): void {
  if (options && (options.preset || options.show?.length || options.hide?.length)) {
    postToHost({ t: "vw_toggle_fullscreen", options });
  } else {
    postToHost({ t: "vw_toggle_fullscreen" });
  }
}

/** Enter native app fullscreen idempotently. */
export function startAppFullscreen(options?: FullscreenChromeOptions): void {
  if (options && (options.preset || options.show?.length || options.hide?.length)) {
    postToHost({ t: "vw_start_fullscreen", options });
  } else {
    postToHost({ t: "vw_start_fullscreen" });
  }
}

/** Leave native app fullscreen idempotently. */
export function stopAppFullscreen(): void {
  postToHost({ t: "vw_stop_fullscreen" });
}

/** Activate a user-clicked Tanit protocol URI through the registered OS handler. */
export function openProtocolUri(uri: string): void {
  const trimmed = uri.trim();
  if (!trimmed.startsWith("tanit://") || trimmed.length > 4096 || trimmed.includes("\0")) return;
  if (hasWebviewHost()) {
    postToHost({ kind: "openProtocolUri", url: trimmed });
    return;
  }
  if (typeof window !== "undefined") window.location.assign(trimmed);
}

function readWindowRecord(name: "APP_FEATURES" | "SYSTEM_CONTEXT"): Record<string, unknown> {
  if (typeof window === "undefined") return {};
  const raw = window[name];
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
}

function readServiceString(services: Record<string, unknown>, key: string): string {
  const value = services[key];
  return typeof value === "string" ? value.trim().replace(/\/+$/, "") : "";
}

/** Service URL bases injected via `SYSTEM_CONTEXT.services` in the native webview bootstrap. */
export function getServiceUrls(): ServiceUrls {
  const services = readWindowRecord("SYSTEM_CONTEXT").services;
  const record =
    services && typeof services === "object" && !Array.isArray(services)
      ? (services as Record<string, unknown>)
      : {};
  return {
    cmsServerBase: readServiceString(record, "cms_server_base"),
    llmRouterBase: readServiceString(record, "llm_router_base"),
    licenseServerBase: readServiceString(record, "license_server_base"),
    zitadelAuthority: readServiceString(record, "zitadel_authority"),
    zitadelClientId: readServiceString(record, "zitadel_client_id"),
  };
}

export function joinServiceUrl(base: string, path: string): string {
  const trimmed = base.trim().replace(/\/+$/, "");
  if (!trimmed) return path;
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${trimmed}${suffix}`;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function cloneContext(context: PmHostContext): PmHostContext {
  return {
    selection: [...context.selection],
    explorerSelection: [...context.explorerSelection],
    contextExtra: [...context.contextExtra],
    folder: context.folder,
    selectionBytes: context.selectionBytes,
    workspace: context.workspace,
  };
}

function applyStatusToContext(context: PmHostContext, status: HostMessage): PmHostContext {
  const next = cloneContext(context);
  if ("selection" in status) next.selection = stringArray(status.selection);
  if ("explorer_selection" in status) next.explorerSelection = stringArray(status.explorer_selection);
  if ("context_extra" in status) next.contextExtra = stringArray(status.context_extra);
  if (typeof status.folder === "string") next.folder = status.folder;
  const selectionBytes = status.selection_bytes ?? status.selectionBytes;
  if (typeof selectionBytes === "number" && Number.isFinite(selectionBytes)) next.selectionBytes = selectionBytes;
  if (typeof status.workspace === "string") next.workspace = status.workspace;
  return next;
}

function readSystemLaunch(systemContext: Record<string, unknown>): { raw: string[]; argv: string[]; executable: string; cwd: string } {
  const launch = systemContext.launch;
  const launchRecord = launch && typeof launch === "object" && !Array.isArray(launch) ? launch as Record<string, unknown> : {};
  const raw = stringArray(launchRecord.arguments);
  const argv = stringArray(launchRecord.argv);
  return {
    raw,
    argv,
    executable: typeof launchRecord.executable === "string" ? launchRecord.executable : "",
    cwd: typeof launchRecord.cwd === "string" ? launchRecord.cwd : "",
  };
}

function setParsedOption(options: Record<string, unknown>, key: string, value: unknown): void {
  const old = options[key];
  if (old === undefined) {
    options[key] = value;
  } else if (Array.isArray(old)) {
    old.push(value);
  } else {
    options[key] = [old, value];
  }
}

function optionValue(raw: string): string | number {
  const n = Number(raw);
  return raw.trim() !== "" && Number.isFinite(n) ? n : raw;
}

function parsePmCliArgs(raw: string[]): { args: string[]; options: Record<string, unknown> } {
  const args: string[] = [];
  const options: Record<string, unknown> = { "--": [] };

  for (let i = 0; i < raw.length; ++i) {
    const arg = raw[i] ?? "";
    if (arg === "--") {
      options["--"] = raw.slice(i + 1);
      break;
    }
    if (!arg.startsWith("-") || arg === "-") {
      args.push(arg);
      continue;
    }
    if (arg.startsWith("--no-") && arg.length > 5) {
      setParsedOption(options, arg.slice(5), false);
      continue;
    }
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=", 2);
      const key = eq >= 0 ? arg.slice(2, eq) : arg.slice(2);
      if (!key) continue;
      if (eq >= 0) {
        setParsedOption(options, key, optionValue(arg.slice(eq + 1)));
        continue;
      }
      const next = raw[i + 1];
      if (next != null && !String(next).startsWith("-")) {
        i += 1;
        setParsedOption(options, key, optionValue(String(next)));
      } else {
        setParsedOption(options, key, true);
      }
      continue;
    }

    const short = arg.slice(1);
    const eq = short.indexOf("=");
    if (eq >= 0) {
      const key = short.slice(0, eq);
      if (key) setParsedOption(options, key, optionValue(short.slice(eq + 1)));
      continue;
    }
    if (short.length > 1) {
      for (const key of short) setParsedOption(options, key, true);
      continue;
    }
    const next = raw[i + 1];
    if (next != null && !String(next).startsWith("-")) {
      i += 1;
      setParsedOption(options, short, optionValue(String(next)));
    } else {
      setParsedOption(options, short, true);
    }
  }

  return { args, options };
}

function parsePmArgs(systemContext: Record<string, unknown>, overrideArgv?: string[]): PmParsedArgs {
  const launch = readSystemLaunch(systemContext);
  const raw = overrideArgv ? [...overrideArgv] : launch.raw;
  const parsed = parsePmCliArgs(raw);
  return {
    raw,
    argv: overrideArgv ? [launch.executable || "pm-image", ...raw] : launch.argv,
    executable: launch.executable,
    cwd: launch.cwd,
    args: parsed.args,
    options: parsed.options,
  };
}

export function installPolyMechHostApi(): PmHostApi {
  if (typeof window === "undefined") {
    if (installedPmApi) return installedPmApi;
    const api = {
      host: {
        available: false,
        post: () => {},
        send: () => {},
        rpc: async () => ({ ok: false, error: "no window" }),
        onMessage: () => () => {},
        onCommandRunEvent: () => () => {},
        onCommandOutputEvent: () => () => {},
        onSearchEvent: () => () => {},
      },
      bus: {
        send: () => {},
        broadcast: () => {},
        onMessage: () => () => {},
      },
      browserProfiles: {
        list: async () => ({ ok: false, error: "no WebView host" }),
      },
      features: {},
      systemContext: {},
      context: emptyContext(),
      args: () => parsePmArgs({}),
      log: () => {},
      setStatus: () => {},
      onContextChange: () => () => {},
      addContextPaths: () => {},
      removeContextPaths: () => {},
      pickContextPaths: () => {},
      openPathDefault: () => {},
      openUrlDefault: () => {},
      openProtocolUri: () => {},
      openPathInternal: () => {},
      openFolderInExplorer: () => {},
      selectPathInExplorer: () => {},
      revealPathInExplorer: () => {},
      toggleAppFullscreen: () => {},
      startAppFullscreen: () => {},
      stopAppFullscreen: () => {},
    } satisfies PmHostApi;
    installedPmApi = api;
    return api;
  }

  if (installedPmApi) return installedPmApi;
  if (window.pm) {
    installedPmApi = window.pm;
    return installedPmApi;
  }

  let context = emptyContext();
  const messageListeners = new Set<(message: HostMessage) => void>();
  const busListeners = new Set<(message: PmBusMessage) => void>();
  const contextListeners = new Set<(context: PmHostContext, status: HostMessage) => void>();
  // Host may flush queued posts (theme/context) before React subscribes onMessage.
  // Keep a short replay buffer so the first subscriber still sees them.
  const earlyHostMessages: HostMessage[] = [];
  const systemContext = readWindowRecord("SYSTEM_CONTEXT");
  let parsedLaunchArgs: PmParsedArgs | null = null;
  let api!: PmHostApi;
  const rpcClient = createProviderRpcClient({
    idPrefix: "pm",
    onLog: (event, detail) => {
      api.log("debug", `[pm.host] ${event}`, detail);
    },
  });

  const notifyContext = (status: HostMessage) => {
    const snapshot = cloneContext(context);
    contextListeners.forEach((listener) => listener(snapshot, status));
  };

  const postKind = (kind: string, payload: Record<string, unknown> = {}) => postToHost({ ...payload, kind });
  const postBus = (to: string | undefined, payload: PmBusPayload) => {
    const target = typeof to === "string" && to.trim() ? to.trim() : "*";
    postToHost({ ...payload, t: "cweb_bus", to: target });
  };

  let commandEventsSubscribed = false;
  const ensureCommandEventsSubscribed = () => {
    if (commandEventsSubscribed) return;
    commandEventsSubscribed = true;
    void api.host.rpc({ method: "commandEventsSubscribe" });
  };

  api = {
    host: {
      get available() {
        return hasWebviewHost();
      },
      post: postToHost,
      send: postKind,
      rpc: (request) => rpcClient.call(request),
      onMessage: (listener) => {
        messageListeners.add(listener);
        if (earlyHostMessages.length) {
          const replay = earlyHostMessages.splice(0, earlyHostMessages.length);
          for (const message of replay) {
            try { listener(message); } catch { /* listener errors must not break replay */ }
          }
        }
        return () => messageListeners.delete(listener);
      },
      onCommandRunEvent: (listener) => {
        const detach = api.host.onMessage((message) => {
          if (message.kind !== "hostCommandRunEvent") return;
          const event = (message as HostCommandRunEventMessage).event || {};
          listener(event, message as HostCommandRunEventMessage);
        });
        void ensureCommandEventsSubscribed();
        return detach;
      },
      onCommandOutputEvent: (listener) => {
        const detach = api.host.onMessage((message) => {
          if (message.kind !== "hostCommandOutput") return;
          const event = (message as HostCommandOutputMessage).event || {};
          listener(event, message as HostCommandOutputMessage);
        });
        void ensureCommandEventsSubscribed();
        return detach;
      },
      onSearchEvent: (listener) => {
        return api.host.onMessage((message) => {
          if (message.kind !== "hostSearchEvent") return;
          const nested = (message as HostSearchEventMessage).event;
          const event: HostSearchEvent =
            nested && typeof nested === "object" && !Array.isArray(nested)
              ? nested
              : (message as unknown as HostSearchEvent);
          listener(event, message as HostSearchEventMessage);
        });
      },
    },
    bus: {
      send: postBus,
      broadcast: (payload) => postBus("*", payload),
      onMessage: (listener) => {
        busListeners.add(listener);
        return () => busListeners.delete(listener);
      },
    },
    browserProfiles: {
      list: () => rpcClient.call<BrowserProfilesReply>({ method: "browserProfilesGet" }),
    },
    features: readWindowRecord("APP_FEATURES"),
    systemContext,
    context,
    args: (argv) => {
      if (argv) return parsePmArgs(systemContext, argv);
      parsedLaunchArgs ??= parsePmArgs(systemContext);
      return parsedLaunchArgs;
    },
    log: (level, ...args) => {
      const consoleMethod =
        level === "debug" ? "log" : level;
      const consoleLike = typeof console !== "undefined" ? console : undefined;
      const fn = consoleLike?.[consoleMethod as "log" | "info" | "warn" | "error"];
      // CWebView's injected console bridge forwards this to the native log.
      if (typeof fn === "function") fn.call(consoleLike, "[pm]", ...args);
    },
    setStatus: (status) => {
      context = applyStatusToContext(context, status);
      api.context = context;
      notifyContext(status);
    },
    onContextChange: (listener) => {
      contextListeners.add(listener);
      return () => contextListeners.delete(listener);
    },
    addContextPaths: (paths) => postKind("addContextPaths", { paths }),
    removeContextPaths: (paths) => postKind("removeContextPaths", { paths }),
    pickContextPaths: (mode = "files") => postKind("pickContextPaths", { mode }),
    openPathDefault: (path) => postKind("openPathDefault", { path }),
    openUrlDefault: (url) => postKind("openUrlDefault", { url }),
    openProtocolUri: (uri) => openProtocolUri(uri),
    openPathInternal: (pathOrRequest: string | OpenPathInternalRequest, locate?: ViewerLocateRequest) => {
      const request =
        typeof pathOrRequest === "string"
          ? { path: pathOrRequest, ...(locate ? { locate } : {}) }
          : pathOrRequest;
      postKind("openPathInternal", request);
    },
    openFolderInExplorer: (path) => postKind("openFolderInExplorer", { path }),
    selectPathInExplorer: (path) => postKind("selectPathInExplorer", { path }),
    revealPathInExplorer: (path) => postKind("revealPathInExplorer", { path }),
    toggleAppFullscreen: (options) => toggleAppFullscreen(options),
    startAppFullscreen: (options) => startAppFullscreen(options),
    stopAppFullscreen: () => stopAppFullscreen(),
  };

  attachHostMessageListener({
    onMessage: (message) => {
      if (messageListeners.size === 0) {
        earlyHostMessages.push(message);
        if (earlyHostMessages.length > 32) earlyHostMessages.shift();
        return;
      }
      messageListeners.forEach((listener) => listener(message));
    },
    onProviderRpcReply: (message) => {
      if (String(message.id ?? "").startsWith("pm")) rpcClient.handleHostProviderRpc(message);
    },
    onBus: (message) => {
      const busMessage: PmBusMessage = {
        from: typeof message.from === "string" ? message.from : undefined,
        to: typeof message.to === "string" ? message.to : undefined,
        payload: "payload" in message ? message.payload : message,
        raw: message,
      };
      busListeners.forEach((listener) => listener(busMessage));
    },
  });

  const deliverHost = (message: HostMessage) => {
    if (messageListeners.size === 0) {
      earlyHostMessages.push(message);
      if (earlyHostMessages.length > 32) earlyHostMessages.shift();
      return;
    }
    messageListeners.forEach((listener) => listener(message));
  };
  (api as PmHostApi & { deliverHostMessage?: (message: HostMessage) => void }).deliverHostMessage = deliverHost;

  window.pm = api;
  installedPmApi = api;
  return api;
}

export function deliverHostMessage(message: HostMessage): void {
  const pm = typeof window === "undefined" ? undefined : window.pm as (PmHostApi & {
    deliverHostMessage?: (message: HostMessage) => void;
  }) | undefined;
  pm?.deliverHostMessage?.(message);
}

export function parseHostMessage(raw: unknown): HostMessage | null {
  if (raw == null) return null;
  if (typeof raw === "object" && !Array.isArray(raw)) return raw as HostMessage;
  if (typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as HostMessage) : null;
  } catch {
    return null;
  }
}

export type ProviderRpcClientOptions = {
  idPrefix?: string;
  timeoutMs?: number;
  mock?: (request: ProviderRpcRequest) => Promise<ProviderRpcResult>;
  post?: (message: Record<string, unknown>) => void;
  hasHost?: () => boolean;
  onLog?: (event: string, detail?: unknown) => void;
};

export type ProviderRpcClient = {
  call: <T = unknown>(request: ProviderRpcRequest) => Promise<ProviderRpcResult<T>>;
  handleHostProviderRpc: (message: HostMessage) => boolean;
};

export function createRunIpcTreeDevResult(): ProviderRpcResult<IpcTreePayload> {
  return {
    ok: true,
    data: {
      generatedUnixMs: Date.now(),
      rows: [
        {
          id: "pid:4242",
          kind: "ui",
          pid: 4242,
          orphaned: false,
          transport: "tcp",
          endpoint: "54000",
          cwd: "C:\\Users\\demo\\pixlwiz",
          exe: "C:\\Users\\demo\\Tanit\\win-x64\\tanit.exe",
          installRoot: "C:\\Users\\demo\\Tanit",
          label: "pid:4242 [ui] pid=4242 agents=1 xblox=0 runs=2",
          details: [
            "id:       pid:4242",
            "kind:     ui",
            "pid:      4242",
            "orphaned: no",
            "endpoint: tcp:54000",
            "started:  09:00:00",
            "cwd:      C:\\Users\\demo\\pixlwiz",
            "exe:      C:\\Users\\demo\\Tanit\\win-x64\\tanit.exe",
            "install:  C:\\Users\\demo\\Tanit",
            "",
            "agents:   1",
            "  - agent:4242:0 regular",
            "xblox:    0",
            "runs:     2",
            "  - 101",
            "  - 102",
          ],
          agents: [{ id: "agent:4242:0", kind: "regular", pid: 4242 }],
          xbloxSessions: [],
          runIds: [101, 102],
          loadedModels: [
            {
              key: "llama:text",
              kind: "llama-text",
              name: "qwen2.5-coder-7b",
              path: "C:\\Users\\demo\\models\\qwen2.5-coder-7b.gguf",
              status: "loaded",
              completionTokens: 256,
              tokensPerSecond: 42.5,
              totalTokensPerSecond: 18.2,
              generationMs: 6024,
              stopSupported: true,
            },
          ],
          services: [
            {
              key: "mcp:embed",
              kind: "mcp",
              name: "Tanit MCP",
              path: "http://127.0.0.1:4444/mcp",
              status: "listening",
              stopSupported: true,
            },
          ],
          self: true,
        },
        {
          id: "pid:5310",
          kind: "cli",
          pid: 5310,
          orphaned: false,
          transport: "tcp",
          endpoint: "54021",
          cwd: "C:\\Users\\demo\\pixlwiz\\shots",
          exe: "C:\\Users\\demo\\Tanit\\win-x64\\tanit-cli.exe",
          installRoot: "C:\\Users\\demo\\Tanit",
          label: "pid:5310 [cli] pid=5310 resize agents=0 xblox=0 runs=0",
          commandLabel: "resize",
          cmdline: "tanit-cli.exe resize --width 800 --src product.png --dst product@2x.png",
          startedUnixMs: Date.now() - 4000,
          agents: [],
          xbloxSessions: [],
          runIds: [],
          loadedModels: [
            {
              key: "onnx:demo",
              kind: "onnx",
              name: "yolo11n.onnx",
              path: "C:\\Users\\demo\\models\\yolo11n.onnx",
              status: "busy",
              provider: "cuda",
              stopSupported: true,
            },
          ],
          self: false,
        },
      ],
    },
  };
}

export function createRunIpcActionDevResult(request: IpcTreeActionRequest): ProviderRpcResult<IpcTreeActionPayload> {
  if (request.action === "prune") {
    return {
      ok: true,
      data: { action: "prune", scanned: 3, removed: 2, errors: [] },
    };
  }
  return {
    ok: true,
    data: {
      action: request.action,
      target: request.target,
      runId: request.runId,
      modelKey: request.modelKey,
      reply: {
        type: request.action === "stopInstance"
          ? "stop_ack"
          : request.action === "stopModel"
            ? "stop_model_ack"
          : "cancel_ack",
      },
    },
  };
}

export function callRunIpcTree(rpc: ProviderRpcCaller): Promise<ProviderRpcResult<IpcTreePayload>> {
  return rpc<IpcTreePayload>({ method: "runIpcTree" });
}

export function callRunIpcAction(
  rpc: ProviderRpcCaller,
  request: IpcTreeActionRequest,
): Promise<ProviderRpcResult<IpcTreeActionPayload>> {
  return rpc<IpcTreeActionPayload>({ method: "runIpcAction", ...request });
}

export function callCommandRun(
  rpc: ProviderRpcCaller,
  request: CommandRunPayload,
): Promise<ProviderRpcResult<CommandRunReply>> {
  return rpc<CommandRunReply>({ ...request, method: "commandRun" });
}

export function callCommandRunCancel(
  rpc: ProviderRpcCaller,
  request: { runId?: number | string; commandId?: string },
): Promise<ProviderRpcResult<Record<string, unknown>>> {
  return rpc<Record<string, unknown>>({ ...request, method: "commandRunCancel" });
}

export type CommandStateEntry = {
  commandId: string;
  running?: boolean;
};

export type CommandStatesReply = {
  states?: CommandStateEntry[];
};

/** Snapshot the live run-state of the given command ids (toggle/running restore). */
export function callCommandStatesGet(
  rpc: ProviderRpcCaller,
  ids: string[],
): Promise<ProviderRpcResult<CommandStatesReply>> {
  return rpc<CommandStatesReply>({ method: "commandStatesGet", ids });
}

export type CommandVariablesGetReply = {
  variables?: CommandVariableOption[];
};

/** Built-in + settings user + environment variables from the native host. */
export async function fetchCommandVariableOptions(
  rpc: ProviderRpcCaller,
): Promise<CommandVariableOption[]> {
  try {
    const result = await rpc<CommandVariablesGetReply>({ method: "settingsCommandVariablesGet" });
    if (result.ok !== false && Array.isArray(result.data?.variables) && result.data.variables.length) {
      return result.data.variables;
    }
  } catch {
    // Host unavailable — caller may fall back to dev defaults.
  }
  return [];
}

export type SearchStartPayload = {
  method?: "searchStart";
  query?: string;
  runName?: string;
  user?: Record<string, unknown>;
  [key: string]: unknown;
};

export type IndexStartPayload = {
  method?: "indexStart";
  runName?: string;
  user?: Record<string, unknown>;
  [key: string]: unknown;
};

export type SearchTaskReply = {
  taskId?: string;
  accepted?: boolean;
  queued?: boolean;
  kind?: string;
  runName?: string;
  error?: string;
};

export type SearchTasksReply = {
  tasks?: Array<Record<string, unknown>>;
};

export type SearchStoresReply = {
  stores?: Array<Record<string, unknown>>;
};

export type SearchAdaptersReply = {
  adapters?: Array<Record<string, unknown>>;
};

export type SearchConfigReply = {
  domains?: Record<string, unknown>;
  defaults?: Record<string, unknown>;
};

export type SearchThumbnailReply = {
  path?: string;
  mime?: string;
  dataUrl?: string;
};

export function callSearchStart(
  rpc: ProviderRpcCaller,
  request: SearchStartPayload,
): Promise<ProviderRpcResult<SearchTaskReply>> {
  return rpc<SearchTaskReply>({ ...request, method: "searchStart" });
}

export function callIndexStart(
  rpc: ProviderRpcCaller,
  request: IndexStartPayload,
): Promise<ProviderRpcResult<SearchTaskReply>> {
  return rpc<SearchTaskReply>({ ...request, method: "indexStart" });
}

export function callSearchCancel(
  rpc: ProviderRpcCaller,
  request: { taskId: string },
): Promise<ProviderRpcResult<Record<string, unknown>>> {
  return rpc<Record<string, unknown>>({ ...request, method: "searchCancel" });
}

export function callIndexCancel(
  rpc: ProviderRpcCaller,
  request: { taskId: string },
): Promise<ProviderRpcResult<Record<string, unknown>>> {
  return rpc<Record<string, unknown>>({ ...request, method: "indexCancel" });
}

export function callSearchCancelAll(
  rpc: ProviderRpcCaller,
  request: { kind?: string } = {},
): Promise<ProviderRpcResult<Record<string, unknown>>> {
  return rpc<Record<string, unknown>>({ ...request, method: "searchCancelAll" });
}

export function callSearchTasksGet(
  rpc: ProviderRpcCaller,
): Promise<ProviderRpcResult<SearchTasksReply>> {
  return rpc<SearchTasksReply>({ method: "searchTasksGet" });
}

export function callSearchStoresGet(
  rpc: ProviderRpcCaller,
  request: { roots?: string[]; indexDirs?: string[] } = {},
): Promise<ProviderRpcResult<SearchStoresReply>> {
  return rpc<SearchStoresReply>({ ...request, method: "searchStoresGet" });
}

export function callSearchAdaptersGet(
  rpc: ProviderRpcCaller,
): Promise<ProviderRpcResult<SearchAdaptersReply>> {
  return rpc<SearchAdaptersReply>({ method: "searchAdaptersGet" });
}

export function callSearchConfigGet(
  rpc: ProviderRpcCaller,
): Promise<ProviderRpcResult<SearchConfigReply>> {
  return rpc<SearchConfigReply>({ method: "searchConfigGet" });
}

export function callSearchThumbnailGet(
  rpc: ProviderRpcCaller,
  request: { path: string; size?: number },
): Promise<ProviderRpcResult<SearchThumbnailReply>> {
  return rpc<SearchThumbnailReply>({ ...request, method: "searchThumbnailGet" });
}

export type SearchPageReply = {
  taskId: string;
  offset: number;
  returned: number;
  total: number;
  hits: unknown[];
};

export function callSearchPage(
  rpc: ProviderRpcCaller,
  request: { taskId: string; offset: number; limit?: number },
): Promise<ProviderRpcResult<SearchPageReply>> {
  return rpc<SearchPageReply>({ ...request, method: "searchPage" });
}

export function createProviderRpcClient(options: ProviderRpcClientOptions = {}): ProviderRpcClient {
  let seq = 0;
  const pending = new Map<string, PendingRpc>();
  const idPrefix = options.idPrefix ?? "r";
  const post = options.post ?? postToHost;
  const hasHost = options.hasHost ?? hasWebviewHost;
  const timeoutMs = options.timeoutMs ?? 15_000;

  function handleHostProviderRpc(message: HostMessage): boolean {
    if (message.kind !== "hostProviderRpc" || message.id == null) return false;
    const id = String(message.id);
    const req = pending.get(id);
    if (!req) {
      options.onLog?.("rpc-orphan-reply", { id, ok: message.ok === true });
      return true;
    }
    pending.delete(id);
    if (req.timer !== undefined) clearTimeout(req.timer);
    const result: ProviderRpcResult = {
      ok: message.ok === true,
      data: message.data,
      error: typeof message.error === "string" ? message.error : undefined,
    };
    options.onLog?.("rpc-reply", {
      id,
      method: req.method,
      ok: result.ok,
      error: result.error,
    });
    req.resolve(result);
    return true;
  }

  async function call<T = unknown>(request: ProviderRpcRequest): Promise<ProviderRpcResult<T>> {
    const method = String(request.method || "");
    // Per-call override (e.g. xbloxDocumentRun must not use the short default —
    // long videoCapture runs would otherwise "timeout" and disable Stop in the UI).
    // timeoutMs: 0 disables the timer. Strip before posting so hosts ignore it.
    const requestTimeout = request.timeoutMs;
    const { timeoutMs: _ignoredTimeout, ...rpcBody } = request;
    const effectiveTimeout =
      typeof requestTimeout === "number" ? requestTimeout : timeoutMs;
    if (!hasHost()) {
      options.onLog?.("rpc-no-host", { method });
      if (options.mock) return (await options.mock(request)) as ProviderRpcResult<T>;
      return { ok: false, error: "no WebView host" };
    }
    const rpcId = `${idPrefix}${++seq}`;
    return new Promise((resolve) => {
      const pendingRpc: PendingRpc = {
        method,
        resolve: resolve as (value: ProviderRpcResult) => void,
      };
      if (effectiveTimeout > 0) {
        pendingRpc.timer = setTimeout(() => {
          if (!pending.delete(rpcId)) return;
          options.onLog?.("rpc-timeout", {
            id: rpcId,
            method,
            timeoutMs: effectiveTimeout,
          });
          resolve({
            ok: false,
            error: `Host RPC timed out after ${effectiveTimeout} ms (${method || "unknown"})`,
          } as ProviderRpcResult<T>);
        }, effectiveTimeout);
      }
      pending.set(rpcId, pendingRpc);
      options.onLog?.("rpc-request", { id: rpcId, method });
      try {
        post({ kind: "providerRpc", rpcId, ...rpcBody });
      } catch (error) {
        pending.delete(rpcId);
        if (pendingRpc.timer !== undefined) clearTimeout(pendingRpc.timer);
        const message = error instanceof Error ? error.message : String(error);
        options.onLog?.("rpc-post-failed", { id: rpcId, method, error: message });
        resolve({ ok: false, error: message } as ProviderRpcResult<T>);
      }
    });
  }

  return { call, handleHostProviderRpc };
}

export type XbloxHostBridgeHandlers = {
  onHostXblox?: (payload: { path?: string; fontExtraPt?: number; fontSizePx?: number }) => void;
  onHostXbloxRunEvent?: (payload: { event?: unknown }) => void;
};

export function hasXbloxHost(): boolean {
  return hasWebviewHost();
}

export function createXbloxHostClient(options: Omit<ProviderRpcClientOptions, "idPrefix"> = {}): ProviderRpcClient {
  return createProviderRpcClient({ idPrefix: "xblox-", ...options });
}

export function callXbloxHost<T = unknown>(request: ProviderRpcRequest): Promise<ProviderRpcResult<T>> {
  const client = createXbloxHostClient();
  const detach = attachHostMessageListener({
    onProviderRpcReply: (message) => {
      if (String(message.id ?? "").startsWith("xblox-")) client.handleHostProviderRpc(message);
    },
  });
  return client.call<T>(request).finally(detach);
}

export function attachXbloxHostBridge(
  handlers: XbloxHostBridgeHandlers,
  client?: ProviderRpcClient,
): () => void {
  return attachHostMessageListener({
    onProviderRpcReply: (message) => {
      if (String(message.id ?? "").startsWith("xblox-")) client?.handleHostProviderRpc(message);
    },
    onMessage: (message) => {
      if (message.kind === "hostXblox") {
        handlers.onHostXblox?.({
          path: typeof message.path === "string" ? message.path : undefined,
          fontExtraPt: typeof message.fontExtraPt === "number" ? message.fontExtraPt : undefined,
          fontSizePx: typeof message.fontSizePx === "number" ? message.fontSizePx : undefined,
        });
      }
      if (message.kind === "hostXbloxRunEvent") {
        handlers.onHostXbloxRunEvent?.({ event: message.event });
      }
    },
  });
}

export type HostMessageHandlers = {
  onMessage?: (message: HostMessage) => void;
  onProviderRpcReply?: (message: HostProviderRpcMessage) => void;
  onTheme?: (theme: unknown, message: HostThemeMessage) => void;
  onBus?: (message: HostBusMessage) => void;
  onHostEvent?: (type: string, payload: unknown, message: HostEventMessage) => void;
};

/** Last host theme payload — survives listeners that attach after the first flush. */
let lastHostTheme: unknown = undefined;
let lastHostThemeMessage: HostThemeMessage | null = null;

export function peekLastHostTheme(): { theme: unknown; message: HostThemeMessage } | null {
  if (lastHostThemeMessage == null && lastHostTheme === undefined) return null;
  return {
    theme: lastHostTheme,
    message: lastHostThemeMessage ?? ({ t: "cweb_theme", theme: lastHostTheme } as HostThemeMessage),
  };
}

export function attachHostMessageListener(handlers: HostMessageHandlers): () => void {
  if (typeof window === "undefined") return () => {};
  const w = window as WebviewWindow;
  const webview = w.chrome?.webview;
  let lastSerialized = "";
  let lastAt = 0;

  const handle = (raw: unknown) => {
    const message = parseHostMessage(raw);
    if (!message) return;
    const serialized = JSON.stringify(message);
    const now = Date.now();
    if (serialized === lastSerialized && now - lastAt < 50) return;
    lastSerialized = serialized;
    lastAt = now;

    handlers.onMessage?.(message);
    if (message.kind === "hostProviderRpc" && message.id != null) {
      handlers.onProviderRpcReply?.(message as HostProviderRpcMessage);
      return;
    }
    if (message.t === "cweb_theme") {
      const themeMessage = message as HostThemeMessage;
      lastHostTheme = themeMessage.theme;
      lastHostThemeMessage = themeMessage;
      handlers.onTheme?.(themeMessage.theme, themeMessage);
      return;
    }
    if (message.t === "cweb_bus") {
      handlers.onBus?.(message as HostBusMessage);
      return;
    }
    if (message.t === "pm_host_event") {
      const event = message as HostEventMessage;
      if (typeof event.type === "string" && event.version === 1) {
        if (event.type.startsWith("security.consent")) {
          console.log("[consent-bridge] host ← pm_host_event", event.type, {
            version: event.version,
            reqId: (event.payload as { reqId?: unknown } | undefined)?.reqId,
            hasPayload: event.payload != null,
            via: webview?.addEventListener ? "webview.message" : "cwWebOnHostMessage",
          });
        }
        handlers.onHostEvent?.(event.type, event.payload, event);
      } else if (typeof event.type === "string" && event.type.startsWith("security.consent")) {
        console.warn("[consent-bridge] host ← pm_host_event DROPPED (bad envelope)", {
          type: event.type,
          version: event.version,
        });
      }
    }
  };

  const listener = (event: MessageEvent) => handle(event?.data);
  const hasWebviewListener = Boolean(webview?.addEventListener);
  if (!hasWebviewListener) {
    console.warn("[consent-bridge] attachHostMessageListener: chrome.webview.addEventListener unavailable");
  }
  webview?.addEventListener?.("message", listener as EventListener);

  const previous = w.cwWebOnHostMessage;
  w.cwWebOnHostMessage = (message: unknown) => {
    previous?.(message);
    handle(message);
  };

  // Replay the latest theme so late subscribers (React effects) still sync after
  // the document-created flush that may have run during installPolyMechHostApi.
  if (handlers.onTheme && lastHostTheme !== undefined) {
    try {
      handlers.onTheme(
        lastHostTheme,
        lastHostThemeMessage ?? ({ t: "cweb_theme", theme: lastHostTheme } as HostThemeMessage),
      );
    } catch {
      /* ignore */
    }
  }

  return () => {
    webview?.removeEventListener?.("message", listener as EventListener);
    if (w.cwWebOnHostMessage) {
      w.cwWebOnHostMessage = previous;
    }
  };
}

export async function fetchHostPathToolIds(
  rpc: (method: string, payload?: Record<string, unknown>) => Promise<unknown>,
  fallback: readonly string[] = [],
): Promise<string[]> {
  try {
    const data = (await rpc("hostPathToolsCatalogGet")) as PathToolCatalogReply | undefined;
    const names = Array.isArray(data?.tools)
      ? data.tools
          .map((tool) => tool?.name)
          .filter((name): name is string => typeof name === "string" && name.trim().length > 0)
      : [];
    if (names.length) return names;
  } catch {
    // Fall through to caller-supplied dev/static fallback when the host is unavailable.
  }
  return [...fallback];
}

function unixSeconds(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

/** Legacy hosts may report token presence even when the token has expired. */
export function pixlwizSessionState(auth?: PixlwizAuthPayload | null, now = Date.now()): PixlwizSessionState {
  if (!auth || auth.read_ok === false) return "signed_out";
  if (auth.session_state && auth.session_state !== "active") return auth.session_state;
  if (auth.access_token_expired_est || (auth.expires_at_unix && auth.expires_at_unix * 1000 <= now))
    return "reauth_required";
  return auth.logged_in ? "active" : "signed_out";
}

/** A missed renewal must not create a tight retry loop. Expiry is also a UI boundary. */
export function nextPixlwizDeadline(auth: PixlwizAuthPayload, now = Date.now()): number | undefined {
  if (!auth.read_ok || auth.session_state === "signed_out" || auth.session_state === "reauth_required")
    return undefined;
  const renewal = (auth.refresh_at_unix ?? 0) * 1000;
  const expiry = (auth.expires_at_unix ?? 0) * 1000;
  if (renewal > now && (expiry <= now || renewal < expiry)) return renewal;
  return expiry > now ? expiry : undefined;
}

export function normalizePixlwizAuthPayload(value: Record<string, unknown>): PixlwizAuthPayload {
  const state = value.session_state;
  const payload: PixlwizAuthPayload = {
    read_ok: value.read_ok === true,
    read_error: typeof value.read_error === "string" ? value.read_error : undefined,
    logged_in: value.logged_in === true,
    session_state: state === "active" || state === "refreshing" || state === "offline"
      || state === "reauth_required" || state === "signed_out" ? state : undefined,
    refresh_at_unix: unixSeconds(value.refresh_at_unix),
    expires_at_unix: unixSeconds(value.expires_at_unix),
    oauth_file_present: value.oauth_file_present === true,
    has_refresh_token: value.has_refresh_token === true,
    app_user_id: typeof value.app_user_id === "string" ? value.app_user_id : undefined,
    zitadel_sub: typeof value.zitadel_sub === "string" ? value.zitadel_sub : undefined,
    access_token_expired_est: value.access_token_expired_est === true,
  };
  if (!payload.read_ok || state === "signed_out" || state === "reauth_required"
      || payload.access_token_expired_est || (payload.expires_at_unix && payload.expires_at_unix * 1000 <= Date.now()))
    payload.logged_in = false;
  return payload;
}

export function normalizePixlwizCreditPayload(
  value: Record<string, unknown> | null | undefined,
): PixlwizCreditPayload {
  if (value == null || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "empty credit payload" };
  }
  return {
    ok: value.ok === true,
    spend: typeof value.spend === "number" ? value.spend : undefined,
    synced_spend: typeof value.synced_spend === "number" ? value.synced_spend : undefined,
    max_budget: value.max_budget === null || value.max_budget === undefined
      ? null
      : typeof value.max_budget === "number" ? value.max_budget : null,
    remaining: value.remaining === null || value.remaining === undefined
      ? null
      : typeof value.remaining === "number" ? value.remaining : null,
    purchased_credits: typeof value.purchased_credits === "number" ? value.purchased_credits : undefined,
    remaining_source: typeof value.remaining_source === "string" ? value.remaining_source : undefined,
    budget_duration: typeof value.budget_duration === "string" ? value.budget_duration : undefined,
    budget_reset_at: typeof value.budget_reset_at === "string" ? value.budget_reset_at : undefined,
    error: typeof value.error === "string" ? value.error : undefined,
  };
}

/**
 * Subscribe to Pixlwiz auth state changes pushed by the Win32 host.
 * Handles both `{ kind: "hostPixlwizAuth" }` direct messages and the
 * `pm_host_event` envelope (`type: "pixlwizAuthChanged"`).
 * Returns a cleanup function — call it in useEffect cleanup or component unmount.
 */
export function onPixlwizAuthChange(
  listener: (auth: PixlwizAuthPayload) => void,
): () => void {
  return attachHostMessageListener({
    onMessage: (msg) => {
      if (msg.kind === "hostPixlwizAuth")
        listener(normalizePixlwizAuthPayload(msg as Record<string, unknown>));
    },
    onHostEvent: (type, payload) => {
      if (type === "pixlwizAuthChanged" && payload != null && typeof payload === "object" && !Array.isArray(payload))
        listener(normalizePixlwizAuthPayload(payload as Record<string, unknown>));
    },
  });
}

let sharedHostRpcClient: ProviderRpcClient | null = null;

function sharedHostRpc(): ProviderRpcCaller {
  if (!sharedHostRpcClient) {
    sharedHostRpcClient = createProviderRpcClient({ idPrefix: "pm-shared-" });
    attachHostMessageListener({
      onProviderRpcReply: (message) => {
        if (String(message.id ?? "").startsWith("pm-shared-")) {
          sharedHostRpcClient?.handleHostProviderRpc(message);
        }
      },
    });
  }
  return (request) => sharedHostRpcClient!.call(request);
}

/** Installed browsers and non-sensitive local profile identity hints. */
export function callBrowserProfilesGet(
  rpc: ProviderRpcCaller = sharedHostRpc(),
): Promise<ProviderRpcResult<BrowserProfilesReply>> {
  return rpc<BrowserProfilesReply>({ method: "browserProfilesGet" });
}

/** Live Explorer cwd / current file / selection (same context as `${CWD}`). */
export function callHostFolderContextGet(
  rpc: ProviderRpcCaller = sharedHostRpc(),
): Promise<ProviderRpcResult<HostFolderContextReply>> {
  return rpc<HostFolderContextReply>({ method: "hostFolderContextGet" });
}

/**
 * List a folder (`ls`). Omit `path` to use the current Explorer folder.
 * When that folder is the live file panel, rows follow the panel sort;
 * otherwise names are sorted logically (Windows Explorer style).
 */
export function callHostFolderList(
  request: HostFolderListRequest = {},
  rpc: ProviderRpcCaller = sharedHostRpc(),
): Promise<ProviderRpcResult<HostFolderListReply>> {
  return rpc<HostFolderListReply>({ method: "hostFolderList", ...request });
}

/**
 * Fetch the Pixlwiz auth summary (no raw tokens) on demand via RPC.
 * Prefer `onPixlwizAuthChange` for reactive auth state; use this for
 * one-shot reads (e.g. on mount before the first push arrives).
 */
export function callPixlwizAuthGet(
  rpc: ProviderRpcCaller,
): Promise<ProviderRpcResult<PixlwizAuthPayload>> {
  return rpc<PixlwizAuthPayload>({ method: "pixlwizAuthGet" });
}

export function callPixlwizCreditGet(
  rpc: ProviderRpcCaller,
): Promise<ProviderRpcResult<PixlwizCreditPayload>> {
  return rpc<Record<string, unknown>>({ method: "pixlwizCreditGet" }).then((r) => ({
    ok: r.ok,
    error: r.error,
    data: normalizePixlwizCreditPayload(r.data),
  }));
}

export function callAiGatewaySpendGet(
  rpc: ProviderRpcCaller,
): Promise<ProviderRpcResult<AiGatewaySpendPayload>> {
  return rpc<AiGatewaySpendPayload>({ method: "aiGatewaySpendGet" });
}

export function callAiGatewayBalanceGet(
  rpc: ProviderRpcCaller,
): Promise<ProviderRpcResult<AiGatewayBalancePayload>> {
  return rpc<AiGatewayBalancePayload>({ method: "aiGatewayBalanceGet" });
}

export type AiGatewaySpendLogsQuery = {
  days_back?: number;
  start_date?: string;
  end_date?: string;
  page?: number;
  page_size?: number;
  sort_by?: string;
  sort_order?: string;
};

export function callAiGatewaySpendLogsGet(
  rpc: ProviderRpcCaller,
  query: AiGatewaySpendLogsQuery = {},
): Promise<ProviderRpcResult<AiGatewaySpendLogsPayload>> {
  return rpc<AiGatewaySpendLogsPayload>({ method: "aiGatewaySpendLogsGet", ...query });
}

export type AiGatewaySpendRollupQuery = {
  days_back?: number;
  start_date?: string;
  end_date?: string;
  report?: boolean;
};

export function callAiGatewaySpendRollupGet(
  rpc: ProviderRpcCaller,
  query: AiGatewaySpendRollupQuery = {},
): Promise<ProviderRpcResult<AiGatewaySpendRollupPayload>> {
  return rpc<AiGatewaySpendRollupPayload>({ method: "aiGatewaySpendRollupGet", ...query });
}

/**
 * Subscribe to Pixlwiz LiteLLM budget pushes (`hostPixlwizCredit`) from the Win32 host.
 */
export function onPixlwizCreditChange(
  listener: (credit: PixlwizCreditPayload) => void,
): () => void {
  return attachHostMessageListener({
    onMessage: (msg) => {
      if (msg?.kind === "hostPixlwizCredit")
        listener(normalizePixlwizCreditPayload(msg as Record<string, unknown>));
    },
  });
}

export type VfsDownloadStartRequest = {
  mount?: string;
  remotePath: string;
  localDir?: string;
  pattern?: string;
  overwrite?: boolean;
  resume?: boolean;
  retries?: number;
  endpoint?: "get" | "read";
  useReadEndpoint?: boolean;
};

export type VfsDownloadStartReply = {
  taskId: string;
  mount: string;
  remotePath: string;
  localRoot: string;
};

export type VfsDownloadTaskSnapshot = {
  taskId: string;
  phase: string;
  mount?: string;
  remotePath?: string;
  localRoot?: string;
  running?: boolean;
  filesOk?: number;
  filesFailed?: number;
  filesSkipped?: number;
  bytesWritten?: number;
  bytesTotal?: number;
  error?: string | null;
};

export type VfsDownloadProgressPayload = {
  taskId: string;
  mount?: string;
  remotePath?: string;
  bytesDone?: number;
  bytesTotal?: number;
  bytesPerSec?: number;
};

export type VfsDownloadFilePayload = {
  taskId: string;
  remotePath?: string;
  localPath?: string;
};

export type VfsDownloadCompletePayload = {
  taskId: string;
  mount?: string;
  remotePath?: string;
  localRoot?: string;
  filesOk?: number;
  filesFailed?: number;
  filesSkipped?: number;
  bytesWritten?: number;
};

export type VfsDownloadFailedPayload = {
  taskId: string;
  error?: string;
};

export type VfsDownloadEventPayload =
  | VfsDownloadProgressPayload
  | VfsDownloadFilePayload
  | VfsDownloadCompletePayload
  | VfsDownloadFailedPayload
  | { taskId: string };

export function callVfsDownloadStart(
  rpc: ProviderRpcCaller,
  request: VfsDownloadStartRequest,
): Promise<ProviderRpcResult<VfsDownloadStartReply>> {
  return rpc<VfsDownloadStartReply>({ method: "vfsDownloadStart", ...request });
}

export function callVfsDownloadCancel(
  rpc: ProviderRpcCaller,
  request: { taskId: string },
): Promise<ProviderRpcResult<{ taskId: string; cancelRequested?: boolean }>> {
  return rpc({ method: "vfsDownloadCancel", ...request });
}

export function callVfsDownloadTasksGet(
  rpc: ProviderRpcCaller,
): Promise<ProviderRpcResult<{ tasks: VfsDownloadTaskSnapshot[] }>> {
  return rpc({ method: "vfsDownloadTasksGet" });
}

/** Subscribe to `vfs.download.*` pm_host_event pushes from the native host. */
export function onVfsDownloadEvent(
  listener: (type: string, payload: VfsDownloadEventPayload) => void,
): () => void {
  return attachHostMessageListener({
    onHostEvent: (type, payload) => {
      if (!type.startsWith("vfs.download.")) return;
      listener(type, (payload ?? {}) as VfsDownloadEventPayload);
    },
  });
}

/** True when the native build exposes HG model download RPCs (`FEATURE_COMMAND_HG`). */
export function isHgCommandFeatureEnabled(features: Record<string, unknown> = readWindowRecord("APP_FEATURES")): boolean {
  const value = features.FEATURE_COMMAND_HG;
  return typeof value === "boolean" ? value : true;
}

export type HgCatalogEntry = {
  alias: string;
  repoId: string;
  storeName: string;
  format?: string;
  defaultVariant: string;
  description?: string;
};

export type HgVariantVram = {
  kvCacheBytesEst?: number;
  totalBytesEst?: number;
  totalGbEst?: number;
  contextAssumed?: number;
  heuristic?: boolean;
};

export type HgAccelCaps = {
  cpuLlama?: boolean;
  metal?: boolean;
  nvcuda?: boolean;
  llamaCuda?: boolean;
  llamaVulkan?: boolean;
  vulkan?: boolean;
  ortCpu?: boolean;
  ortCuda?: boolean;
};

export type HgMachineCaps = {
  gpuAvailable?: boolean;
  gpuName?: string;
  gpuTotalGb?: number;
  gpuUsedGb?: number;
  sysMemTotalGb?: number;
  sysMemUsedGb?: number;
  acceleration?: HgAccelCaps;
};

export type HgVariantInfo = {
  label: string;
  displayLabel?: string;
  bits?: number;
  totalBytes?: number;
  sizeGb?: number;
  sharded?: boolean;
  vram?: HgVariantVram;
};

export type HgRepoFileInfo = {
  path?: string;
  name?: string;
  bytes?: number;
  sizeGb?: number;
  lfs?: boolean;
};

export type HgGgufMeta = {
  architecture?: string;
  contextLength?: number;
  hasChatTemplate?: boolean;
  isMmproj?: boolean;
};

export type HgRepoCapabilities = {
  hasVision?: boolean;
  mmprojFiles?: HgRepoFileInfo[];
  recommendedMmproj?: HgRepoFileInfo | string;
};

export type HgGgufSummary = HgGgufMeta;

export type HgLlamaServerHints = {
  backend?: string;
  needsMmproj?: boolean;
  mmprojArg?: string | null;
  suggestedArgs?: Record<string, unknown>;
};

export type HgCatalogListReply = {
  modelsDir?: string;
  entries?: HgCatalogEntry[];
};

export type HgLocalStatusEntry = {
  repoId?: string;
  variant?: string;
  storeName?: string;
  alias?: string;
  localRoot?: string;
  sidecarPath?: string;
  bytes?: number;
  /** False when a listed weight or the named mmproj is not on disk. */
  complete?: boolean;
  mmprojOnDisk?: boolean;
  sidecar?: Record<string, unknown>;
};

export type HgLocalStatusReply = {
  modelsDir?: string;
  entries?: HgLocalStatusEntry[];
};

export type HgOrgListReply = {
  org?: string;
  count?: number;
  models?: Array<{ id?: string; modelId?: string; name?: string }>;
};

export type HgSearchHit = {
  id?: string;
  repoId?: string;
  modelId?: string;
  pipelineTag?: string;
  downloads?: number;
  likes?: number;
  tags?: string[];
  author?: string;
  lastModified?: string;
  createdAt?: string;
  library_name?: string;
  description?: string;
};

export type HgSearchReply = {
  query?: string;
  ggufOnly?: boolean;
  count?: number;
  models?: HgSearchHit[];
};

export type HgDiscoverSuggestion = {
  repoId?: string;
  repo_id?: string;
  paramsB?: number;
  params_b?: number;
  bpw?: number;
  verdict?: string;
  tight?: boolean;
  native?: string | null;
};

export type HgDiscoverReply = {
  usableGb?: number;
  weightBudgetGb?: number;
  contextTokens?: number;
  scanned?: number;
  suggestions?: HgDiscoverSuggestion[];
};

export type HgVariantsListReply = {
  aliasOrRepo?: string;
  repoId?: string;
  storeName?: string;
  repo?: HgRepoCapabilities;
  summary?: Record<string, unknown>;
  variants?: HgVariantInfo[];
};

export type HgMetaGetReply = {
  aliasOrRepo?: string;
  repoId?: string;
  storeName?: string;
  entry?: {
    alias?: string;
    repoId?: string;
    storeName?: string;
    format?: string;
    defaultVariant?: string;
    description?: string;
  };
  summary?: Record<string, unknown>;
  repo?: HgRepoCapabilities;
  modelInfo?: Record<string, unknown>;
  readme?: string;
};

export type HgDownloadStartRequest = {
  aliasOrRepo: string;
  variant: string;
  localDir?: string;
  overwrite?: boolean;
  remanifestOnly?: boolean;
  token?: string;
};

export type HgDownloadStartReply = {
  taskId: string;
  repoId?: string;
  aliasOrRepo?: string;
  variant?: string;
  localRoot?: string;
  modelsDir?: string;
};

export type HgDownloadTaskSnapshot = {
  taskId: string;
  phase: string;
  repoId?: string;
  aliasOrRepo?: string;
  variant?: string;
  localRoot?: string;
  modelsDir?: string;
  running?: boolean;
  paused?: boolean;
  bytesWritten?: number;
  error?: string | null;
};

export type HgDownloadProgressPayload = {
  taskId: string;
  repoId?: string;
  variant?: string;
  currentFile?: string;
  fileIndex?: number;
  fileCount?: number;
  bytesDone?: number;
  bytesTotal?: number;
  bytesPerSec?: number;
  paused?: boolean;
};

export type HgDownloadCompletePayload = {
  taskId: string;
  repoId?: string;
  variant?: string;
  localRoot?: string;
  modelsDir?: string;
  skipped?: boolean;
  bytesWritten?: number;
  files?: string[];
  manifest?: unknown;
  sidecar?: Record<string, unknown>;
  sidecarFile?: string;
};

export type HgDownloadFailedPayload = {
  taskId: string;
  error?: string;
};

export type HgDownloadEventPayload =
  | HgDownloadProgressPayload
  | HgDownloadCompletePayload
  | HgDownloadFailedPayload
  | { taskId: string };

export function callSettingsMachineCaps(
  rpc: ProviderRpcCaller,
): Promise<ProviderRpcResult<HgMachineCaps>> {
  return rpc<HgMachineCaps>({ method: "settingsMachineCaps" });
}

export function callHgCatalogList(
  rpc: ProviderRpcCaller,
): Promise<ProviderRpcResult<HgCatalogListReply>> {
  return rpc<HgCatalogListReply>({ method: "hgCatalogList" });
}

export function callHgLocalStatus(
  rpc: ProviderRpcCaller,
): Promise<ProviderRpcResult<HgLocalStatusReply>> {
  return rpc<HgLocalStatusReply>({ method: "settingsHgLocalStatus" });
}

export function callHgOrgList(
  rpc: ProviderRpcCaller,
  request: { orgOrUrl: string; limit?: number; token?: string },
): Promise<ProviderRpcResult<HgOrgListReply>> {
  return rpc<HgOrgListReply>({ method: "hgOrgList", ...request });
}

export function callHgSearch(
  rpc: ProviderRpcCaller,
  request: { query: string; limit?: number; ggufOnly?: boolean; token?: string },
): Promise<ProviderRpcResult<HgSearchReply>> {
  return rpc<HgSearchReply>({ method: "hgSearch", ...request });
}

export function callHgDiscover(
  rpc: ProviderRpcCaller,
  request: {
    gpuTotalGb?: number;
    sysMemGb?: number;
    metal?: boolean;
    contextTokens?: number;
    scan?: number;
    token?: string;
  },
): Promise<ProviderRpcResult<HgDiscoverReply>> {
  return rpc<HgDiscoverReply>({ method: "hgDiscover", ...request });
}

export function callHgVariantsList(
  rpc: ProviderRpcCaller,
  request: { aliasOrRepo: string; token?: string },
): Promise<ProviderRpcResult<HgVariantsListReply>> {
  return rpc<HgVariantsListReply>({ method: "hgVariantsList", ...request });
}

export function callHgMetaGet(
  rpc: ProviderRpcCaller,
  request: { aliasOrRepo: string; token?: string },
): Promise<ProviderRpcResult<HgMetaGetReply>> {
  return rpc<HgMetaGetReply>({ method: "hgMetaGet", ...request });
}

export function callHgModelInfo(
  rpc: ProviderRpcCaller,
  request: { aliasOrRepo: string; token?: string },
): Promise<ProviderRpcResult<HgMetaGetReply>> {
  return rpc<HgMetaGetReply>({ method: "hgModelInfo", ...request });
}

export function callHgProbe(
  rpc: ProviderRpcCaller,
  request: { aliasOrRepo: string; variant?: string; token?: string },
): Promise<ProviderRpcResult<HgVariantsListReply>> {
  return rpc<HgVariantsListReply>({ method: "hgProbe", ...request });
}

export function callHgDownloadStart(
  rpc: ProviderRpcCaller,
  request: HgDownloadStartRequest,
): Promise<ProviderRpcResult<HgDownloadStartReply>> {
  return rpc<HgDownloadStartReply>({ method: "hgDownloadStart", ...request });
}

export function callHgDownloadCancel(
  rpc: ProviderRpcCaller,
  request: { taskId: string },
): Promise<ProviderRpcResult<{ taskId: string; cancelRequested?: boolean }>> {
  return rpc({ method: "hgDownloadCancel", ...request });
}

export function callHgDownloadPause(
  rpc: ProviderRpcCaller,
  request: { taskId: string; paused?: boolean },
): Promise<ProviderRpcResult<{ taskId: string; paused?: boolean }>> {
  return rpc({ method: "hgDownloadPause", ...request });
}

export function callHgDownloadTasksGet(
  rpc: ProviderRpcCaller,
): Promise<ProviderRpcResult<{ tasks: HgDownloadTaskSnapshot[] }>> {
  return rpc({ method: "hgDownloadTasksGet" });
}

/** Subscribe to `hg.download.*` pm_host_event pushes from the native host. */
export function onHgDownloadEvent(
  listener: (type: string, payload: HgDownloadEventPayload) => void,
): () => void {
  return attachHostMessageListener({
    onHostEvent: (type, payload) => {
      if (!type.startsWith("hg.download.")) return;
      listener(type, (payload ?? {}) as HgDownloadEventPayload);
    },
  });
}

