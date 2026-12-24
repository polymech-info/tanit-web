import { TANIT_BROWSER_USE_PROTOCOL_VERSION } from "@pm/shared/inspect/protocol";
import { agentTookControl, controlsPage, showAgentControl } from "./agentControlSession";

const DOM_CMDS: Record<string, string> = {
  browser_read: "read",
  browser_find: "find",
  browser_scope: "scope",
  browser_click: "click",
  browser_type: "type",
  browser_select: "select",
  browser_batch: "batch",
};

const ARG_KEYS: Record<string, string> = {
  viewport_only: "viewportOnly",
  text_max_chars: "textMaxChars",
  viewport_threshold: "viewportThreshold",
  include_geometry: "includeGeometry",
  include_html: "includeHtml",
  max_index_chars: "maxIndexChars",
  within_ref: "withinRef",
  within_selector: "withinSelector",
  persist_scope: "persistScope",
  clear_scope: "clearScope",
  full_page: "fullPage",
};

export type ChromeTabSnap = {
  id: number;
  url: string;
  title: string;
  active: boolean;
};

export type ChromeBrowserSnapshot = {
  source: "chrome";
  windowId: number;
  tabId: number;
  currentUrl: string;
  currentTitle: string;
  tabs: ChromeTabSnap[];
};

let turnTabId = 0;
let turnWindowId = 0;

function isWebUrl(url: string): boolean {
  return url.startsWith("http://") || url.startsWith("https://");
}

function tabIdOf(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return Math.floor(value);
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
  return 0;
}

function mapArgs(raw: Record<string, unknown>): Record<string, unknown> {
  const args: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key === "tab") continue;
    args[ARG_KEYS[key] ?? key] = value;
  }
  return args;
}

export async function browserSnapshot(): Promise<ChromeBrowserSnapshot> {
  const tabs = await chrome.tabs.query({});
  const web = tabs.filter((tab) => typeof tab.id === "number" && isWebUrl(tab.url || tab.pendingUrl || ""));
  const [focused] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const focusedWeb =
    focused && typeof focused.id === "number" && isWebUrl(focused.url || focused.pendingUrl || "")
      ? focused
      : undefined;
  const active = focusedWeb ?? web.find((tab) => tab.active) ?? web[0];
  const snapshot: ChromeBrowserSnapshot = {
    source: "chrome",
    windowId: active?.windowId ?? tabs[0]?.windowId ?? 0,
    tabId: active?.id ?? 0,
    currentUrl: active?.url || active?.pendingUrl || "",
    currentTitle: active?.title || "",
    tabs: (active ? [active, ...web.filter((tab) => tab.id !== active.id)] : web).slice(0, 20).map((tab) => ({
      id: tab.id as number,
      url: tab.url || tab.pendingUrl || "",
      title: tab.title || "",
      active: tab.id === active?.id,
    })),
  };
  if (snapshot.tabId) turnTabId = snapshot.tabId;
  if (snapshot.windowId) turnWindowId = snapshot.windowId;
  return snapshot;
}

async function resolveTab(args: Record<string, unknown>): Promise<chrome.tabs.Tab | null> {
  const explicit = tabIdOf(args.tab);
  if (explicit) {
    try {
      return await chrome.tabs.get(explicit);
    } catch {
      return null;
    }
  }
  const [focused] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (focused?.id && isWebUrl(focused.url || focused.pendingUrl || "")) {
    turnTabId = focused.id;
    if (focused.windowId) turnWindowId = focused.windowId;
    return focused;
  }
  if (turnTabId) {
    try {
      return await chrome.tabs.get(turnTabId);
    } catch {
      turnTabId = 0;
    }
  }
  return focused ?? null;
}

function envelope(tool: string, ok: boolean, extra: Record<string, unknown>) {
  return { ok, tool, ...extra };
}

function restricted(tool: string, url: string) {
  return envelope(tool, false, {
    error: `This page cannot be scripted (${url || "unknown"}). Open an http(s) tab.`,
    code: "RESTRICTED_PAGE",
  });
}

async function waitForComplete(tabId: number, timeoutMs = 8000): Promise<void> {
  const current = await chrome.tabs.get(tabId).catch(() => null);
  if (current?.status === "complete") return;
  await new Promise<void>((resolve) => {
    const timer = globalThis.setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve();
    }, timeoutMs);
    const onUpdated = (id: number, info: chrome.tabs.OnUpdatedInfo) => {
      if (id !== tabId || info.status !== "complete") return;
      globalThis.clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve();
    };
    chrome.tabs.onUpdated.addListener(onUpdated);
  });
}

async function callDom(tabId: number, cmd: string, args: Record<string, unknown>) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["domUse.js"],
  });
  const request = {
    v: TANIT_BROWSER_USE_PROTOCOL_VERSION,
    id: crypto.randomUUID(),
    cmd,
    args: mapArgs(args),
  };
  const [injected] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (req: { v: number; id: string; cmd: string; args: Record<string, unknown> }) => {
      const api = (
        window as unknown as {
          __tanitBrowserUse?: { rpc: (value: unknown) => unknown };
        }
      ).__tanitBrowserUse;
      if (!api) return { ok: false, error: "domUse did not install" };
      return api.rpc(req);
    },
    args: [request],
  });
  return injected?.result;
}

function describeTab(tab: chrome.tabs.Tab) {
  return {
    tabId: tab.id ?? 0,
    url: tab.url || tab.pendingUrl || "",
    title: tab.title || "",
  };
}

async function navigate(args: Record<string, unknown>) {
  const tool = "browser_navigate";
  let action = typeof args.action === "string" ? args.action : "";
  const url = typeof args.url === "string" ? args.url.trim() : "";
  if (!action) action = url ? "goto" : "tabs";

  if (action === "tabs") {
    const tabs = await chrome.tabs.query({});
    const rows = tabs
      .filter((tab) => typeof tab.id === "number")
      .map((tab) => ({
        id: tab.id,
        url: tab.url || tab.pendingUrl || "",
        title: tab.title || "",
        active: tab.active === true,
      }));
    return envelope(tool, true, { action, tabs: rows });
  }

  if (action === "new") {
    if (url && !isWebUrl(url)) return restricted(tool, url);
    const created = await chrome.tabs.create({
      url: url || "about:blank",
      active: true,
      windowId: turnWindowId || undefined,
    });
    if (created.id) {
      turnTabId = created.id;
      if (created.windowId) turnWindowId = created.windowId;
      await showAgentControl(created.id);
      if (url) await waitForComplete(created.id);
      if (agentTookControl()) {
        return envelope(tool, false, { error: "The user took control of the browser.", code: "USER_CONTROL" });
      }
      await showAgentControl(created.id);
    }
    return envelope(tool, true, { action, ...describeTab(created) });
  }

  const tab = await resolveTab(args);
  if (!tab?.id) {
    return envelope(tool, false, { error: "No Chrome tab to navigate.", code: "TAB_NOT_FOUND" });
  }

  if (action === "switch") {
    const focused = await chrome.tabs.update(tab.id, { active: true });
    turnTabId = tab.id;
    return envelope(tool, true, { action, ...describeTab(focused ?? tab) });
  }
  if (action === "close") {
    await chrome.tabs.remove(tab.id);
    if (turnTabId === tab.id) turnTabId = 0;
    return envelope(tool, true, { action, closed: tab.id });
  }
  if (action === "reload") {
    await showAgentControl(tab.id);
    await chrome.tabs.reload(tab.id);
    await waitForComplete(tab.id);
    if (agentTookControl()) {
      return envelope(tool, false, { error: "The user took control of the browser.", code: "USER_CONTROL" });
    }
    await showAgentControl(tab.id);
    const fresh = await chrome.tabs.get(tab.id);
    return envelope(tool, true, { action, ...describeTab(fresh) });
  }
  if (action === "back") {
    await showAgentControl(tab.id);
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        history.back();
      },
    });
    await waitForComplete(tab.id);
    if (agentTookControl()) {
      return envelope(tool, false, { error: "The user took control of the browser.", code: "USER_CONTROL" });
    }
    await showAgentControl(tab.id);
    const fresh = await chrome.tabs.get(tab.id);
    return envelope(tool, true, { action, ...describeTab(fresh) });
  }
  if (action === "goto") {
    if (!isWebUrl(url)) return restricted(tool, url);
    await showAgentControl(tab.id);
    await chrome.tabs.update(tab.id, { url, active: true });
    turnTabId = tab.id;
    await waitForComplete(tab.id);
    if (agentTookControl()) {
      return envelope(tool, false, { error: "The user took control of the browser.", code: "USER_CONTROL" });
    }
    await showAgentControl(tab.id);
    const fresh = await chrome.tabs.get(tab.id);
    return envelope(tool, true, { action, ...describeTab(fresh) });
  }
  return envelope(tool, false, { error: `Unknown navigate action: ${action}` });
}

const STEP_ACTIONS = new Set(["read", "find", "click", "type", "select", "wait"]);

function batchStepsAllowed(steps: unknown, depth: number): boolean {
  if (depth > 4 || !Array.isArray(steps) || steps.length === 0 || steps.length > 32) return false;
  for (const step of steps) {
    if (!step || typeof step !== "object") return false;
    const row = step as { action?: unknown; tool?: unknown; name?: unknown; steps?: unknown; arguments?: unknown };
    let action = typeof row.action === "string" ? row.action : typeof row.tool === "string" ? row.tool : typeof row.name === "string" ? row.name : "";
    if (action.startsWith("browser_")) action = action.slice("browser_".length);
    if (action === "batch") {
      const inner = row.arguments && typeof row.arguments === "object" ? (row.arguments as { steps?: unknown }).steps : row.steps;
      if (!batchStepsAllowed(inner, depth + 1)) return false;
      continue;
    }
    if (!STEP_ACTIONS.has(action) || row.steps != null || row.arguments != null) return false;
  }
  return true;
}

export type PageIrZone = {
  zoneId: string;
  kind: string;
  purpose: string;
  name: string;
  liveRef: string;
  location: string;
  blocking: boolean;
  docChars: number;
  doc: string;
  items: number;
  itemNames: string[];
  durable: string[];
  dismiss: number;
  heading: string;
};

export type PageIrEvent = {
  type: string;
  zoneId: string;
};

export type PageIrSnapshot = {
  ok: boolean;
  error?: string;
  tabId: number;
  url: string;
  title: string;
  revision: number;
  zoneCount: number;
  zones: PageIrZone[];
  events: PageIrEvent[];
  ranked: number;
  /** Full domUse status payload: model, scope, epoch, fingerprints. */
  raw?: unknown;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function slimZone(raw: unknown): PageIrZone | null {
  const zone = asRecord(raw);
  if (!zone) return null;
  const items = Array.isArray(zone.collectionItems) ? zone.collectionItems : [];
  const durable = asRecord(zone.durable);
  const dismiss = Array.isArray(zone.dismissCandidates) ? zone.dismissCandidates : [];
  return {
    zoneId: str(zone.zoneId),
    kind: str(zone.kind),
    purpose: str(zone.purpose),
    name: str(zone.name),
    liveRef: str(zone.liveRef),
    location: str(zone.locationBucket),
    blocking: zone.blocking === true,
    docChars: str(zone.doc).length,
    doc: str(zone.doc).slice(0, 160),
    items: items.length,
    itemNames: items
      .map((item) => str(asRecord(item)?.name))
      .filter(Boolean)
      .slice(0, 6),
    durable: durable
      ? Object.entries(durable)
          .filter(([, value]) => str(value))
          .slice(0, 6)
          .map(([key, value]) => `${key}=${str(value).slice(0, 48)}`)
      : [],
    dismiss: dismiss.length,
    heading: str(zone.headingPath),
  };
}

/** Active-tab page model from domUse status, including the full status payload. */
export async function readPageIr(): Promise<PageIrSnapshot> {
  const empty: PageIrSnapshot = {
    ok: false,
    tabId: 0,
    url: "",
    title: "",
    revision: 0,
    zoneCount: 0,
    zones: [],
    events: [],
    ranked: 0,
  };
  const tab = await resolveTab({});
  if (!tab?.id) return { ...empty, error: "No Chrome tab is open." };
  const url = tab.url || tab.pendingUrl || "";
  if (!isWebUrl(url)) return { ...empty, tabId: tab.id, url, error: "Open an http(s) tab." };
  try {
    const result = asRecord(await callDom(tab.id, "status", {}));
    const data = asRecord(result?.data);
    const model = asRecord(data?.model) ?? asRecord(result?.model);
    if (!model) return { ...empty, tabId: tab.id, url, title: tab.title || "", error: "Page model missing." };
    const zones = (Array.isArray(model.zones) ? model.zones : [])
      .map(slimZone)
      .filter((zone): zone is PageIrZone => zone != null);
    const events = (Array.isArray(model.events) ? model.events : [])
      .map((raw) => {
        const row = asRecord(raw);
        return row ? { type: str(row.type), zoneId: str(row.zoneId) } : null;
      })
      .filter((row): row is PageIrEvent => row != null);
    return {
      ok: result?.ok !== false,
      tabId: tab.id,
      url,
      title: tab.title || "",
      revision: typeof model.revision === "number" ? model.revision : 0,
      zoneCount: zones.length,
      zones,
      events,
      ranked: Array.isArray(model.rankedZones) ? model.rankedZones.length : 0,
      raw: result,
    };
  } catch (error) {
    return {
      ...empty,
      tabId: tab.id,
      url,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function runBrowserTool(name: string, args: Record<string, unknown>) {
  if (agentTookControl()) {
    return envelope(name, false, {
      error: "The user took control of the browser.",
      code: "USER_CONTROL",
    });
  }
  if (name === "browser_navigate") return navigate(args);

  const cmd = DOM_CMDS[name];
  if (!cmd) return envelope(name, false, { error: `Unknown browser tool: ${name}` });
  if (name === "browser_batch" && !batchStepsAllowed(args.steps, 0)) {
    return envelope(name, false, { error: "tool is not allowed" });
  }

  const tab = await resolveTab(args);
  if (!tab?.id) {
    return envelope(name, false, { error: "No Chrome tab is open.", code: "TAB_NOT_FOUND" });
  }
  const url = tab.url || tab.pendingUrl || "";
  if (!isWebUrl(url)) return restricted(name, url);

  try {
    if (controlsPage(name, args)) await showAgentControl(tab.id);
    const result = await callDom(tab.id, cmd, args);
    if (result && typeof result === "object") {
      return { tool: name, tabId: tab.id, url, ...(result as Record<string, unknown>) };
    }
    return envelope(name, false, { error: "Empty browser-use result.", tabId: tab.id, url });
  } catch (error) {
    return envelope(name, false, {
      error: error instanceof Error ? error.message : String(error),
      code: "INJECTION_FAILED",
      tabId: tab.id,
      url,
    });
  }
}
