import type { HostSearchEvent, PmHostApi, ProviderRpcRequest, ProviderRpcResult } from "@pm/shared/web/hostBridge";
import type { SearchHit } from "@pm/shared/search/SearchResults";
import type { SearchOptionsValue } from "@pm/shared/search/searchOptionsModel";

import {
  MOCK_ADAPTERS,
  MOCK_DOMAINS,
  MOCK_STORES,
  MOCK_WORKSPACE,
  filterMockHits,
} from "@/mock_search_data";

type MockSearchTask = {
  hits: SearchHit[];
  cancelled: boolean;
  options: Pick<
    SearchOptionsValue,
    "modes" | "backends" | "contents" | "regex" | "caseSensitive" | "wholeWord" | "sort"
  >;
};

type SearchEventListener = (event: HostSearchEvent) => void;

function pickSearchOptions(request: ProviderRpcRequest): MockSearchTask["options"] {
  const modes = Array.isArray(request.modes) ? request.modes.filter((v): v is string => typeof v === "string") : ["name", "grep"];
  const backends = Array.isArray(request.backends) ? request.backends.filter((v): v is string => typeof v === "string") : ["exact"];
  const contents = Array.isArray(request.contents) ? request.contents.filter((v): v is string => typeof v === "string") : ["any"];
  const sort = typeof request.sort === "string" ? request.sort as SearchOptionsValue["sort"] : "path";
  return {
    modes,
    backends,
    contents,
    sort,
    regex: request.regex === true,
    caseSensitive: request.caseSensitive === true,
    wholeWord: request.wholeWord === true,
  };
}

function emit(listener: SearchEventListener, event: HostSearchEvent) {
  listener(event);
}

async function streamMockSearch(
  taskId: string,
  query: string,
  options: MockSearchTask["options"],
  task: MockSearchTask,
  listeners: Set<SearchEventListener>,
  delayMs = 28,
) {
  const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

  for (const listener of listeners) {
    emit(listener, { event: "start", taskId, taskKind: "search" });
  }
  await sleep(delayMs);

  const combos = options.modes.flatMap((mode) =>
    options.backends.map((backend) => ({ mode, backend })),
  );

  for (const { mode, backend } of combos) {
    if (task.cancelled) break;
    for (const listener of listeners) {
      emit(listener, {
        event: "task",
        taskId,
        content: options.contents[0] ?? "any",
        mode,
        backend,
      });
    }
    await sleep(delayMs / 2);
  }

  for (let index = 0; index < task.hits.length; index += 1) {
    if (task.cancelled) break;
    const hit = task.hits[index];
    for (const listener of listeners) {
      emit(listener, { event: "hit", taskId, index, hit });
    }
    await sleep(delayMs);
  }

  const cancelled = task.cancelled;
  for (const listener of listeners) {
    emit(listener, {
      event: "done",
      taskId,
      ok: !cancelled,
      cancelled,
      matches: task.hits.length,
      stored: task.hits.length,
      query,
    });
  }
}

export function createMockSearchHostApi(): PmHostApi {
  let taskSeq = 0;
  const tasks = new Map<string, MockSearchTask>();
  const searchListeners = new Set<SearchEventListener>();
  const messageListeners = new Set<(message: Record<string, unknown>) => void>();

  const context = {
    selection: [`${MOCK_WORKSPACE}\\src\\SearchApp.tsx`],
    explorerSelection: [],
    contextExtra: [],
    folder: `${MOCK_WORKSPACE}\\src`,
    selectionBytes: 0,
    workspace: MOCK_WORKSPACE,
  };

  const rpc = async <T = unknown>(request: ProviderRpcRequest): Promise<ProviderRpcResult<T>> => {
    const method = String(request.method || "");

    if (method === "searchConfigGet") {
      return { ok: true, data: { domains: MOCK_DOMAINS } as T };
    }
    if (method === "searchAdaptersGet") {
      return { ok: true, data: { adapters: MOCK_ADAPTERS } as T };
    }
    if (method === "searchStoresGet") {
      return { ok: true, data: { stores: MOCK_STORES } as T };
    }
    if (method === "searchThumbnailGet") {
      return { ok: true, data: { path: request.path, dataUrl: undefined } as T };
    }
    if (method === "searchCancel") {
      const taskId = String(request.taskId || "");
      const task = tasks.get(taskId);
      if (task) task.cancelled = true;
      return { ok: true, data: {} as T };
    }
    if (method === "searchPage") {
      const taskId = String(request.taskId || "");
      const task = tasks.get(taskId);
      const offset = typeof request.offset === "number" ? request.offset : 0;
      const limit = typeof request.limit === "number" ? request.limit : 50;
      const slice = task?.hits.slice(offset, offset + limit) ?? [];
      return {
        ok: true,
        data: {
          taskId,
          offset,
          returned: slice.length,
          total: task?.hits.length ?? 0,
          hits: slice,
        } as T,
      };
    }
    if (method === "searchStart") {
      const query = String(request.query || "").trim();
      if (!query) {
        return { ok: true, data: { accepted: false, error: "Query is empty" } as T };
      }
      const options = pickSearchOptions(request);
      const hits = filterMockHits(query, options);
      const taskId = `mock-search-${++taskSeq}`;
      const task: MockSearchTask = { hits, cancelled: false, options };
      tasks.set(taskId, task);
      void streamMockSearch(taskId, query, options, task, searchListeners);
      return { ok: true, data: { accepted: true, taskId } as T };
    }
    if (method === "indexStart" || method === "indexCancel") {
      return { ok: true, data: { accepted: false, error: "indexing disabled in playground mock" } as T };
    }

    return { ok: false, error: `playground mock: unsupported method ${method}` };
  };

  const api: PmHostApi = {
    host: {
      available: true,
      post: (message) => {
        messageListeners.forEach((listener) => listener(message));
      },
      send: (kind, payload = {}) => {
        messageListeners.forEach((listener) => listener({ kind, ...payload }));
      },
      rpc,
      onMessage: (listener) => {
        messageListeners.add(listener);
        return () => messageListeners.delete(listener);
      },
      onCommandRunEvent: () => () => {},
      onCommandOutputEvent: () => () => {},
      onSearchEvent: (listener) => {
        const wrapped: SearchEventListener = (event) => {
          listener(event, { kind: "hostSearchEvent", event });
        };
        searchListeners.add(wrapped);
        return () => searchListeners.delete(wrapped);
      },
    },
    bus: {
      send: () => {},
      broadcast: () => {},
      onMessage: () => () => {},
    },
    features: { playground: true },
    systemContext: {},
    context,
    args: () => ({
      raw: [],
      argv: [],
      executable: "",
      cwd: MOCK_WORKSPACE,
      args: [],
      options: { "--": [] },
    }),
    log: (level, ...args) => {
      const fn = console[level === "debug" ? "log" : level] ?? console.log;
      fn.call(console, "[playground-mock]", ...args);
    },
    setStatus: () => {},
    onContextChange: () => () => {},
    addContextPaths: () => {},
    removeContextPaths: () => {},
    pickContextPaths: () => {},
    openPathDefault: (path) => api.log("info", "openPathDefault", path),
    openProtocolUri: (uri) => api.log("info", "openProtocolUri", uri),
    openPathInternal: (path) => api.log("info", "openPathInternal", path),
    openFolderInExplorer: (path) => api.log("info", "openFolderInExplorer", path),
    selectPathInExplorer: (path) => api.log("info", "selectPathInExplorer", path),
    revealPathInExplorer: (path) => api.log("info", "revealPathInExplorer", path),
    startAppFullscreen: () => {},
    stopAppFullscreen: () => {},
    toggleAppFullscreen: () => {},
  };

  return api;
}
