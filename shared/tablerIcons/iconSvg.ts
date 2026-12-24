import { callSettingsHostRpc, hasSettingsHostBridge, installSettingsHostRpcDispatch, settingsLog } from "../settings/hostRpc";

const svgCache = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();

let settingsDispatchInstalled = false;

/** Settings RPC posts `providerRpc`; chat/viewer must also route replies into that pending map. */
function ensureSettingsIconRpcDispatch(): void {
  if (settingsDispatchInstalled) return;
  settingsDispatchInstalled = true;
  installSettingsHostRpcDispatch();
}

async function fetchTablerSvgFromHost(name: string): Promise<string> {
  try {
    ensureSettingsIconRpcDispatch();
    const data = await callSettingsHostRpc<{ svg?: string }>(
      "settingsTablerIconSvgGet",
      { name },
      { quiet: true },
    );
    const svg = typeof data?.svg === "string" ? data.svg : "";
    if (!svg) {
      settingsLog("warn", "tablerIconSvg:empty", { name, host: hasSettingsHostBridge() });
    }
    return svg;
  } catch (err) {
    settingsLog("warn", "tablerIconSvg:rpc_failed", {
      name,
      error: err instanceof Error ? err.message : String(err),
    });
    return "";
  }
}

/** Fetch filled Tabler SVG from the native host (assets.pfs via PhysFS). */
export async function fetchTablerFilledSvg(name: string): Promise<string> {
  const cached = svgCache.get(name);
  if (cached) return cached;

  let pending = inflight.get(name);
  if (!pending) {
    pending = (async () => {
      const svg = hasSettingsHostBridge() ? await fetchTablerSvgFromHost(name) : "";
      if (svg) svgCache.set(name, svg);
      inflight.delete(name);
      return svg;
    })();
    inflight.set(name, pending);
  }
  return pending;
}
