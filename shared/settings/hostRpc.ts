import { useEffect, useRef } from "react";

import {
  SettingsRpcError,
  type SettingsErrorDetail,
} from "./backupErrors";

import {
  attachHostMessageListener,
  normalizePixlwizAuthPayload,
  onHgDownloadEvent,
  onVfsDownloadEvent,
  type BrowserProfilesReply,
  type HgCatalogListReply,
  type HgDownloadEventPayload,
  type HgDownloadStartReply,
  type HgDownloadStartRequest,
  type HgDownloadTaskSnapshot,
  type HgLocalStatusReply,
  type HgMachineCaps,
  type HgDiscoverReply,
  type HgOrgListReply,
  type HgSearchReply,
  type HgMetaGetReply,
  type HgVariantsListReply,
  type PixlwizAuthPayload,
  type VfsDownloadEventPayload,
  type VfsDownloadStartReply,
  type VfsDownloadStartRequest,
  type VfsDownloadTaskSnapshot,
} from "../web/hostBridge";

export type HostRpcReply = {
  kind?: string;
  id?: string | number;
  ok?: boolean;
  error?: string;
  errorDetail?: Record<string, unknown>;
  data?: unknown;
};

export type SettingsLogLevel = "log" | "info" | "warn" | "error";

export type SettingsRpcDevFallback = <T>(
  method: string,
  payload: Record<string, unknown>,
) => Promise<T> | null;

export type SettingsRpcClient = {
  rpc: <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;
  hasHostBridge: () => boolean;
  hostPost: (msg: Record<string, unknown>) => void;
  postBeginMove: () => void;
  postWindowCommand: (t: "cweb_min" | "cweb_max" | "cweb_close") => void;
  settingsLog: (level: SettingsLogLevel, event: string, detail?: Record<string, unknown>) => void;
  browserProfilesGet: () => Promise<BrowserProfilesReply>;
  vfsDownloadStart: (request: VfsDownloadStartRequest) => Promise<VfsDownloadStartReply>;
  vfsDownloadCancel: (taskId: string) => Promise<{ taskId: string; cancelRequested?: boolean }>;
  vfsDownloadTasksGet: () => Promise<{ tasks: VfsDownloadTaskSnapshot[] }>;
  onVfsDownloadEvent: (listener: (type: string, payload: VfsDownloadEventPayload) => void) => () => void;
  hgCatalogList: () => Promise<HgCatalogListReply>;
  hgLocalStatus: () => Promise<HgLocalStatusReply>;
  settingsMachineCaps: () => Promise<HgMachineCaps>;
  hgOrgList: (orgOrUrl: string, limit?: number) => Promise<HgOrgListReply>;
  hgSearch: (query: string, limit?: number, ggufOnly?: boolean) => Promise<HgSearchReply>;
  hgDiscover: (request: {
    gpuTotalGb?: number;
    sysMemGb?: number;
    metal?: boolean;
    contextTokens?: number;
    scan?: number;
  }) => Promise<HgDiscoverReply>;
  hgVariantsList: (aliasOrRepo: string) => Promise<HgVariantsListReply>;
  hgMetaGet: (aliasOrRepo: string) => Promise<HgMetaGetReply>;
  hgModelInfo: (aliasOrRepo: string) => Promise<HgMetaGetReply>;
  hgDownloadStart: (request: HgDownloadStartRequest) => Promise<HgDownloadStartReply>;
  hgDownloadCancel: (taskId: string) => Promise<{ taskId: string; cancelRequested?: boolean }>;
  hgDownloadPause: (taskId: string, paused?: boolean) => Promise<{ taskId: string; paused?: boolean }>;
  hgDownloadTasksGet: () => Promise<{ tasks: HgDownloadTaskSnapshot[] }>;
  onHgDownloadEvent: (listener: (type: string, payload: HgDownloadEventPayload) => void) => () => void;
};

type CreateSettingsRpcClientOptions = {
  idPrefix?: string;
  devFallback?: SettingsRpcDevFallback;
};

let rpcSeq = 0;
const rpcPending = new Map<string, (msg: HostRpcReply) => void>();

function nextRpcId(prefix: string): string {
  rpcSeq += 1;
  return `${prefix}-${rpcSeq}`;
}

export function hasSettingsHostBridge(): boolean {
  return typeof window.chrome?.webview?.postMessage === "function";
}

export function hostPost(msg: Record<string, unknown>): void {
  const post = window.chrome?.webview?.postMessage;
  if (typeof post !== "function") return;
  post(JSON.stringify(msg));
}

export function postBeginMove(): void {
  hostPost({ t: "cweb_begin_move", src: "alt_drag" });
}

export function postWindowCommand(t: "cweb_min" | "cweb_max" | "cweb_close"): void {
  hostPost({ t });
}

export function settingsLog(level: SettingsLogLevel, event: string, detail?: Record<string, unknown>): void {
  const suffix = detail ? ` ${JSON.stringify(detail)}` : "";
  const line = `[settings-app] ${event}${suffix}`;
  queueMicrotask(() => {
    if (level === "error") console.error(line);
    else if (level === "warn") console.warn(line);
    else if (level === "info") console.info(line);
    else console.log(line);
  });
}

const RPC_TIMEOUT_DEFAULT_MS = 30000;
const RPC_TIMEOUT_CATALOG_MS = 180000;

function rpcTimeoutMs(method: string, payload: Record<string, unknown>): number {
  if (
    method === "settingsRouterModelsGet"
    || method === "settingsProviderModelsGet"
    || method === "settingsReplicateCollectionsGet"
    || method === "hgVariantsList"
    || method === "hgMetaGet"
    || method === "hgModelInfo"
    || method === "hgProbe"
    || method === "hgOrgList"
    || method === "hgSearch"
    || method === "settingsGeneralCloudUpload"
    || method === "settingsGeneralCloudDownload"
    || method === "settingsGeneralExportPmbackup"
    || method === "settingsGeneralImportPmbackup"
    || method === "settingsGeneralExportCloudStorageKey"
    || method === "settingsGeneralImportCloudStorageKey"
    || method === "settingsGeneralRegenerateCloudStorageKey"
    || method === "settingsGeneralResetProfileEncryption"
    || method === "settingsCreateReport"
    || method === "settingsUpdateCheck"
  ) {
    return RPC_TIMEOUT_CATALOG_MS;
  }
  if (method === "settingsUpdateStage" || method === "settingsUpdateApply") {
    return 30 * 60 * 1000;
  }
  if (method === "settingsUpdateResult") {
    return 15_000;
  }
  if (
    method === "settingsCliCommandHelpGet"
    || method === "settingsCliCommandSchemaTreeGet"
    || method === "settingsResolveApplication"
  ) {
    return 60000;
  }
  if (payload.forceRefresh === true) {
    return RPC_TIMEOUT_CATALOG_MS;
  }
  return RPC_TIMEOUT_DEFAULT_MS;
}

type CallSettingsHostRpcOptions = {
  idPrefix?: string;
  devFallback?: SettingsRpcDevFallback;
  quiet?: boolean;
};

export function callSettingsHostRpc<T>(
  method: string,
  payload: Record<string, unknown> = {},
  options: CallSettingsHostRpcOptions = {},
): Promise<T> {
  const idPrefix = options.idPrefix ?? "settings-rpc";
  if (!hasSettingsHostBridge()) {
    const local = options.devFallback?.<T>(method, payload);
    if (local) return local;
    return Promise.reject(new Error(`RPC unavailable: ${method}`));
  }
  const id = nextRpcId(idPrefix);
  const started = Date.now();
  const timeoutMs = rpcTimeoutMs(method, payload);
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      rpcPending.delete(id);
      settingsLog("error", "rpc:timeout", { rpcId: id, method, ms: Date.now() - started, timeoutMs });
      reject(new SettingsRpcError(`RPC timeout: ${method}`, {
        method,
        errorDetail: {
          code: "rpc_timeout",
          timeoutMs,
        },
      }));
    }, timeoutMs);
    rpcPending.set(id, (msg) => {
      window.clearTimeout(timer);
      const ms = Date.now() - started;
      if (!msg.ok) {
        if (!options.quiet) {
          settingsLog("error", "rpc:error", {
            rpcId: id,
            method,
            ms,
            error: msg.error || `RPC error: ${method}`,
            errorDetail: msg.errorDetail,
          });
        }
        reject(new SettingsRpcError(msg.error || `RPC error: ${method}`, {
          method,
          errorDetail: msg.errorDetail as SettingsErrorDetail | undefined,
        }));
        return;
      }
      if (!options.quiet) {
        const data = msg.data as Record<string, unknown> | unknown[] | undefined;
        const summary: Record<string, unknown> = { rpcId: id, method, ms };
        if (Array.isArray(data)) summary.count = data.length;
        else if (data && typeof data === "object") {
          if (Array.isArray((data as { models?: unknown[] }).models))
            summary.models = (data as { models: unknown[] }).models.length;
          if (Array.isArray((data as { collections?: unknown[] }).collections))
            summary.collections = (data as { collections: unknown[] }).collections.length;
          if (Array.isArray((data as { providers?: unknown[] }).providers))
            summary.providers = (data as { providers: unknown[] }).providers.length;
          if (Array.isArray((data as { tools?: unknown[] }).tools))
            summary.tools = (data as { tools: unknown[] }).tools.length;
        }
        settingsLog("info", "rpc:done", summary);
      }
      resolve(msg.data as T);
    });
    hostPost({ kind: "providerRpc", rpcId: id, method, ...payload });
  });
}

export function dispatchSettingsHostProviderRpc(reply: HostRpcReply): boolean {
  if (reply.kind !== "hostProviderRpc" || reply.id == null) return false;
  const key = String(reply.id);
  const cb = rpcPending.get(key);
  if (!cb) return false;
  rpcPending.delete(key);
  cb(reply);
  return true;
}

/** Wire hostProviderRpc replies into callSettingsHostRpc pending map (viewer, chat, etc.). */
export function installSettingsHostRpcDispatch(): () => void {
  return attachHostMessageListener({
    onProviderRpcReply: (message) => {
      dispatchSettingsHostProviderRpc(message as HostRpcReply);
    },
  });
}

export function createSettingsRpcClient({
  idPrefix = "settings-rpc",
  devFallback,
}: CreateSettingsRpcClientOptions = {}): SettingsRpcClient {
  function rpc<T>(method: string, payload: Record<string, unknown> = {}): Promise<T> {
    return callSettingsHostRpc<T>(method, payload, { idPrefix, devFallback });
  }

  return {
    rpc,
    hasHostBridge: hasSettingsHostBridge,
    hostPost,
    postBeginMove,
    postWindowCommand,
    settingsLog,
    browserProfilesGet: () => rpc<BrowserProfilesReply>("browserProfilesGet"),
    vfsDownloadStart: (request: VfsDownloadStartRequest) => rpc<VfsDownloadStartReply>("vfsDownloadStart", request),
    vfsDownloadCancel: (taskId: string) => rpc<{ taskId: string; cancelRequested?: boolean }>("vfsDownloadCancel", { taskId }),
    vfsDownloadTasksGet: () => rpc<{ tasks: VfsDownloadTaskSnapshot[] }>("vfsDownloadTasksGet"),
    onVfsDownloadEvent,
    hgCatalogList: () => rpc<HgCatalogListReply>("hgCatalogList"),
    hgLocalStatus: () => rpc<HgLocalStatusReply>("settingsHgLocalStatus"),
    settingsMachineCaps: () => rpc<HgMachineCaps>("settingsMachineCaps"),
    hgOrgList: (orgOrUrl: string, limit = 50) => rpc<HgOrgListReply>("hgOrgList", { orgOrUrl, limit }),
    hgSearch: (query: string, limit = 20, ggufOnly = true) =>
      rpc<HgSearchReply>("hgSearch", { query, limit, ggufOnly }),
    hgDiscover: (request) => rpc<HgDiscoverReply>("hgDiscover", request),
    hgVariantsList: (aliasOrRepo: string) => rpc<HgVariantsListReply>("hgVariantsList", { aliasOrRepo }),
    hgMetaGet: (aliasOrRepo: string) => rpc<HgMetaGetReply>("hgMetaGet", { aliasOrRepo }),
    hgModelInfo: (aliasOrRepo: string) => rpc<HgMetaGetReply>("hgModelInfo", { aliasOrRepo }),
    hgDownloadStart: (request: HgDownloadStartRequest) => rpc<HgDownloadStartReply>("hgDownloadStart", request),
    hgDownloadCancel: (taskId: string) => rpc<{ taskId: string; cancelRequested?: boolean }>("hgDownloadCancel", { taskId }),
    hgDownloadPause: (taskId: string, paused?: boolean) =>
      rpc<{ taskId: string; paused?: boolean }>("hgDownloadPause", { taskId, paused }),
    hgDownloadTasksGet: () => rpc<{ tasks: HgDownloadTaskSnapshot[] }>("hgDownloadTasksGet"),
    onHgDownloadEvent,
  };
}

export type HostMessageBridgeHandlers = {
  onPixlwizAuth?: (payload: PixlwizAuthPayload) => void;
  /** Fired when the host re-shows this hideOnClose window (ShowOrFocus reuse). */
  onShown?: () => void;
};

export function applyTheme(theme: "light" | "dark"): void {
  document.documentElement.classList.toggle("dark", theme === "dark");
}

export function useSettingsHostMessageBridge(handlers: HostMessageBridgeHandlers = {}): void {
  const handlersRef = useRef(handlers);
  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    const prev = (window as unknown as { cwWebOnHostMessage?: (msg: unknown) => void }).cwWebOnHostMessage;
    (window as unknown as { cwWebOnHostMessage?: (msg: unknown) => void }).cwWebOnHostMessage = (msg: unknown) => {
      const data = (msg && typeof msg === "object" ? msg : {}) as Record<string, unknown>;
      if (data.t === "cweb_theme") {
        const t = data.theme === "dark" ? "dark" : "light";
        applyTheme(t);
        return;
      }
      if (data.t === "cweb_btnhover") {
        const btn = typeof data.btn === "number" ? data.btn : -1;
        ["wbtn-min", "wbtn-max", "wbtn-close"].forEach((id, i) => {
          document.getElementById(id)?.classList.toggle("hovered", i === btn);
        });
        return;
      }
      if (data.t === "cweb_wndstate") {
        const maxBtn = document.getElementById("wbtn-max");
        if (maxBtn) maxBtn.textContent = data.maximized ? "❐" : "□";
        return;
      }
      if (data.t === "cweb_shown") {
        handlersRef.current.onShown?.();
        return;
      }
      if (data.kind === "hostPixlwizAuth") {
        handlersRef.current.onPixlwizAuth?.(normalizePixlwizAuthPayload(data));
      }
      const hostReply = data as HostRpcReply;
      if (hostReply.kind === "hostProviderRpc" && hostReply.id != null) {
        if (!dispatchSettingsHostProviderRpc(hostReply)) {
          const rpcId = String(hostReply.id);
          if (rpcId.startsWith("settings-rpc-")) {
            settingsLog("warn", "rpc:orphan_reply", {
              rpcId,
              ok: hostReply.ok,
              error: hostReply.error,
            });
          }
        }
      }
      if (typeof prev === "function") {
        prev(msg);
      }
    };
    return () => {
      (window as unknown as { cwWebOnHostMessage?: (msg: unknown) => void }).cwWebOnHostMessage = prev;
    };
  }, []);
}
