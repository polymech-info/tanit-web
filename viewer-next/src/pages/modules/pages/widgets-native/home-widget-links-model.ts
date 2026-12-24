import { resolveCommandVariables } from "@pm/shared/customCommands/resolveCommandVariables";
import { isProtocolUri, isSystemBrowserUrl, openUrlDefault } from "@pm/shared/web/externalUrl";
import { callCommandRun, openProtocolUri, type ProviderRpcCaller } from "@pm/shared/web/hostBridge";

import { parentFolder, postPathCommand } from "./home-widget-shared";

/** Where a file or folder opens. http(s) and tanit:// targets ignore this. */
export type HomeLinkOpen = "app" | "default" | "explorer";

export const HOME_LINK_OPEN_OPTIONS: { value: HomeLinkOpen; label: string }[] = [
  { value: "app", label: "In app" },
  { value: "default", label: "Default app" },
  { value: "explorer", label: "Explorer" },
];

export type HomeLink = {
  id: string;
  label: string;
  href: string;
  open: HomeLinkOpen;
};

export type HomeLinkVerb = "view" | "open" | "browse" | "app";

export type HomeLinkKind = "web" | HomeLinkVerb | "path" | "variable" | "empty";

export function normalizeHomeLinkOpen(value: unknown): HomeLinkOpen {
  if (value === "default" || value === "explorer" || value === "app") return value;
  return "app";
}

export function homeLinkOpenLabel(open: HomeLinkOpen): string {
  return HOME_LINK_OPEN_OPTIONS.find((option) => option.value === open)?.label ?? "In app";
}

export function normalizeHomeLinks(value: unknown): HomeLink[] {
  if (!Array.isArray(value)) return [];
  const links: HomeLink[] = [];
  for (const [index, item] of value.entries()) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const id = typeof row.id === "string" && row.id.trim() ? row.id.trim() : `link-${index + 1}`;
    const label = typeof row.label === "string" ? row.label : "";
    const href = typeof row.href === "string" ? row.href : "";
    links.push({ id, label, href, open: normalizeHomeLinkOpen(row.open) });
  }
  return links;
}

export function classifyHomeLink(href: string): HomeLinkKind {
  const trimmed = href.trim();
  if (!trimmed) return "empty";
  if (isSystemBrowserUrl(trimmed)) return "web";
  const verb = /^tanit:\/\/([^/?#]+)/i.exec(trimmed)?.[1]?.toLowerCase();
  if (verb === "view" || verb === "open" || verb === "browse" || verb === "app") return verb;
  if (trimmed.includes("${")) return "variable";
  return "path";
}

export function linkCaption(link: HomeLink): string {
  const label = link.label.trim();
  if (label) return label;
  const href = link.href.trim();
  if (!href) return "Link";
  const tail = href.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || href;
  try {
    return decodeURIComponent(tail);
  } catch {
    return tail;
  }
}

type ResolvedLink = {
  target: string;
  kind?: "file" | "folder";
  path?: string;
};

async function resolveLinkTarget(raw: string): Promise<ResolvedLink | null> {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const needsResolve = trimmed.includes("${") || (!isProtocolUri(trimmed) && !isSystemBrowserUrl(trimmed));
  if (!needsResolve) return { target: trimmed };

  const result = await resolveCommandVariables(trimmed);
  const resolved = result.resolved.trim();
  if (!resolved || resolved.includes("${")) return null;
  const kind = result.kind === "file" || result.kind === "folder" ? result.kind : undefined;
  return { target: resolved, kind, path: result.path };
}

function isFolderTarget(local: string, kind: ResolvedLink["kind"], hrefKind: HomeLinkKind): boolean {
  return kind === "folder" || hrefKind === "browse" || /[\\/]$/.test(local);
}

function hostRpc(): ProviderRpcCaller | null {
  if (typeof window === "undefined") return null;
  const rpc = (window as { pm?: { host?: { rpc?: ProviderRpcCaller } } }).pm?.host?.rpc;
  return typeof rpc === "function" ? rpc : null;
}

/** `tanit://browse/{path}[?instance=new|same]`. Default instance is this window. */
function browseCommand(uri: string): { path: string; instance: "new" | "same" } | null {
  const match = /^tanit:\/\/browse\/([^?#]*)(?:\?([^#]*))?/i.exec(uri.trim());
  if (!match) return null;
  let path = match[1] ?? "";
  try {
    path = decodeURIComponent(path);
  } catch {
    // keep the raw path segment
  }
  path = path.replace(/\//g, "\\");
  const params = new URLSearchParams(match[2] ?? "");
  const instance = (params.get("instance") || "same").toLowerCase() === "new" ? "new" : "same";
  return path ? { path, instance } : null;
}

function openLocal(local: string, folder: boolean, open: HomeLinkOpen): void {
  if (open === "explorer") {
    postPathCommand("openFolderInExplorer", folder ? local : parentFolder(local));
    return;
  }
  if (open === "default") {
    postPathCommand("openPathDefault", local);
    return;
  }
  if (folder) {
    postPathCommand("selectPathInExplorer", local);
    return;
  }
  postPathCommand("openPathInternal", local);
}

export async function openHomeLink(raw: string, open: HomeLinkOpen = "app"): Promise<void> {
  const resolved = await resolveLinkTarget(raw);
  if (!resolved) return;
  const hrefKind = classifyHomeLink(resolved.target);

  if (isSystemBrowserUrl(resolved.target)) {
    openUrlDefault(resolved.target);
    return;
  }

  // browse stays in this window unless ?instance=new. Other tanit:// verbs still
  // go through the registered scheme (that path starts another process).
  const browse = hrefKind === "browse" ? browseCommand(resolved.target) : null;
  if (browse) {
    const rpc = hostRpc();
    if (rpc) {
      const command = browse.instance === "new"
        ? `browse|${browse.path}|new`
        : `browse|${browse.path}`;
      void callCommandRun(rpc, { appCommand: command });
      return;
    }
    openProtocolUri(resolved.target);
    return;
  }

  if (isProtocolUri(resolved.target)) {
    openProtocolUri(resolved.target);
    return;
  }

  const path = resolved.path || resolved.target;
  openLocal(path, isFolderTarget(path, resolved.kind, hrefKind), open);
}
