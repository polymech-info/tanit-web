import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { useEffect, useState, type JSX } from "react";

export const SETTINGS_SECTIONS = [
  { id: "general", route: "general" },
  { id: "devices", route: "devices" },
  { id: "wizard", route: "wizard" },
  { id: "directories", route: "directories" },
  { id: "advanced", route: "advanced" },
  { id: "providers", route: "providers" },
  { id: "chat", route: "chat" },
  { id: "sessions", route: "sessions" },
  { id: "commands", route: "commands" },
  { id: "variables", route: "variables" },
  { id: "mcp", route: "mcp" },
  { id: "tanit", route: "tanit" },
  { id: "tools", route: "tools" },
  { id: "skills", route: "skills" },
  { id: "workbench", route: "workbench" },
  { id: "audio_video", route: "audio-video" },
  { id: "models", route: "models" },
  { id: "keyboard_shortcuts", route: "keyboard-shortcuts" },
  { id: "security", route: "security" },
  { id: "report", route: "report" },
  { id: "services", route: "services" },
] as const;

export type SettingsTab = (typeof SETTINGS_SECTIONS)[number]["id"];
export type SettingsRouteSegment = (typeof SETTINGS_SECTIONS)[number]["route"];

const SETTINGS_ROUTE_TO_TAB = new Map<string, SettingsTab>(
  SETTINGS_SECTIONS.map(({ id, route }) => [route, id]),
);
const SETTINGS_TAB_TO_ROUTE = Object.fromEntries(
  SETTINGS_SECTIONS.map(({ id, route }) => [id, route]),
) as Record<SettingsTab, SettingsRouteSegment>;

export function tabFromPathname(pathname: string): SettingsTab | null {
  const section = pathname.replace(/^\/+|\/+$/g, "");
  if (!section) return "general";
  return SETTINGS_ROUTE_TO_TAB.get(section) ?? null;
}

export function settingsTabPath(tab: SettingsTab): `/${SettingsRouteSegment}` {
  return `/${SETTINGS_TAB_TO_ROUTE[tab]}`;
}

export function settingsTabHref(tab: SettingsTab): string {
  return `#${settingsTabPath(tab)}`;
}

export function navigateSettingsTab(tab: SettingsTab) {
  window.location.hash = settingsTabPath(tab);
}

function hashQueryParam(name: string, hash: string = window.location.hash): string {
  const queryStart = hash.indexOf("?");
  if (queryStart < 0) return "";
  const queryEnd = hash.indexOf("#", queryStart + 1);
  const query = hash.slice(queryStart + 1, queryEnd < 0 ? undefined : queryEnd);
  return new URLSearchParams(query).get(name) || "";
}

export function commandSettingsIdFromHash(hash: string = window.location.hash): string {
  return hashQueryParam("command", hash);
}

export function presetSettingsIdFromHash(hash: string = window.location.hash): string {
  return hashQueryParam("preset", hash);
}

/** Non-empty when `pair` opened Devices. Changes on every open so a second pair starts again. */
export function devicesPairNonceFromHash(hash: string = window.location.hash): string {
  if (hashQueryParam("pair", hash) !== "1") return "";
  return hashQueryParam("r", hash) || "1";
}

export function useDevicesPairNonce(enabled: boolean): string {
  const [value, setValue] = useState("");
  useEffect(() => {
    const sync = () => setValue(enabled ? devicesPairNonceFromHash() : "");
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [enabled]);
  return value;
}

/** Tracks a hash query key; soft-nav from the host does not change the router pathname. */
function useHashQueryId(enabled: boolean, name: "command" | "preset"): string {
  const [value, setValue] = useState("");

  useEffect(() => {
    const sync = () => setValue(enabled ? hashQueryParam(name) : "");
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [enabled, name]);

  return value;
}

/** Tracks ?command= in the hash; soft-nav from the host does not change the router pathname. */
export function useCommandSettingsIdFromHash(enabled: boolean): string {
  return useHashQueryId(enabled, "command");
}

/** Tracks ?preset= in the hash; host opens Settings on the selected chat preset. */
export function usePresetSettingsIdFromHash(enabled: boolean): string {
  return useHashQueryId(enabled, "preset");
}

export function createSettingsRouter(
  AppComponent: () => JSX.Element,
  CommandDialogComponent: () => JSX.Element,
  ActivityComponent: () => JSX.Element,
) {
  const rootRoute = createRootRoute();
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: AppComponent,
  });
  const sectionRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "$section",
    component: AppComponent,
  });
  const commandDialogRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "command/$commandId/ui",
    component: CommandDialogComponent,
  });
  const activityRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "activity/ui",
    component: ActivityComponent,
  });
  const routeTree = rootRoute.addChildren([indexRoute, commandDialogRoute, activityRoute, sectionRoute]);
  return createRouter({
    routeTree,
    history: createHashHistory(),
  });
}
