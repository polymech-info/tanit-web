export const COMMAND_PLATFORMS = ["win32", "osx", "linux"] as const;

export type CommandPlatformId = (typeof COMMAND_PLATFORMS)[number];

type SystemContextOs = {
  platform?: string;
};

/** Best-effort host OS for command platform matching (native bootstrap or browser fallback). */
export function getHostCommandPlatform(): CommandPlatformId {
  const fromContext = (window as { SYSTEM_CONTEXT?: { os?: SystemContextOs } }).SYSTEM_CONTEXT?.os?.platform
    ?.toLowerCase();
  if (fromContext === "win32" || fromContext === "windows") return "win32";
  if (fromContext === "osx" || fromContext === "darwin" || fromContext === "mac") return "osx";
  if (fromContext === "linux") return "linux";

  const platform = navigator.platform?.toLowerCase() || "";
  const ua = navigator.userAgent.toLowerCase();
  if (platform.includes("win") || ua.includes("windows")) return "win32";
  if (platform.includes("mac") || ua.includes("mac os")) return "osx";
  return "linux";
}

export function isHostPlatformSupported(
  platforms: Partial<Record<CommandPlatformId, boolean>> | undefined,
  hostPlatform: CommandPlatformId = getHostCommandPlatform(),
): boolean {
  if (!platforms) return true;
  return platforms[hostPlatform] !== false;
}
