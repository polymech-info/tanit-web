export type FolderGrant = "off" | "read" | "write";
export type CapGrant = "off" | "ask" | "on";
export type SearchGrant = "off" | "metadata" | "content";

export type PairedDevice = {
  id: string;
  name: string;
  scopes?: string[];
  vfs?: string;
  audio?: string;
  video?: string;
  inputControl?: string;
  chat?: string;
  tools?: string;
  wake?: string;
  commands?: string;
  search?: string;
  mounts?: string[];
  allMounts?: boolean;
  created?: string;
  lastSeen?: string;
  /** Dial hosts, without scheme or port. */
  addresses?: string[];
  revoked?: boolean;
  guest?: boolean;
  networks?: string[];
  sharePreset?: string;
  chatUntil?: number;
};

export type LanNetwork = { cidr: string; kind?: string; address?: string };
export type SharePreset = { id: string; name: string; chat?: boolean; path_tools?: boolean; mcp?: boolean };

function hostOf(value: string): string {
  const raw = value.trim();
  if (!raw) return "";
  const body = raw.replace(/^https:\/\//i, "");
  if (body.startsWith("[")) {
    const end = body.indexOf("]");
    return end > 1 ? body.slice(1, end) : "";
  }
  return body.split("/")[0]?.split(":")[0] ?? "";
}

/** Prefer an IPv4 dial address. Falls back to the first host. */
export function deviceAddress(device: PairedDevice): string {
  const hosts = (device.addresses || []).map(hostOf).filter(Boolean);
  return hosts.find((host) => /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) || hosts[0] || "";
}

/** Local date and time. Empty when the device has never been seen. */
export function formatDeviceSeen(iso: string | undefined): string {
  const raw = (iso || "").trim();
  if (!raw) return "";
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  const now = new Date();
  return date.toLocaleString(undefined, {
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export type DeviceGrant = {
  vfs: FolderGrant;
  audio: CapGrant;
  video: CapGrant;
  inputControl: CapGrant;
  chat: CapGrant;
  tools: CapGrant;
  wake: CapGrant;
  commands: CapGrant;
  search: SearchGrant;
};

export type SharedFolder = { name: string; label: string };

export function folderOn(device: PairedDevice, name: string): boolean {
  if (device.allMounts !== false) return true;
  return Array.isArray(device.mounts) && device.mounts.includes(name);
}

function folderGrant(device: PairedDevice): FolderGrant {
  if (device.vfs === "off" || device.vfs === "read" || device.vfs === "write")
    return device.vfs;
  return Array.isArray(device.scopes) && device.scopes.includes("files") ? "write" : "off";
}

function capGrant(
  device: PairedDevice,
  key: "audio" | "video" | "inputControl" | "chat" | "tools" | "wake" | "commands",
): CapGrant {
  const level = (device[key] || "").trim();
  if (level === "ask" || level === "on" || level === "off") return level;
  if (level === "use") return "on";
  const scopes = Array.isArray(device.scopes) ? device.scopes : [];
  const scopeKey = key === "inputControl" ? "input.control" : key === "commands" ? "host.commands" : key;
  return scopes.includes(scopeKey) ? "on" : "off";
}

function searchGrant(device: PairedDevice): SearchGrant {
  if (device.search === "metadata" || device.search === "content")
    return device.search;
  return "off";
}

export function grantOf(device: PairedDevice): DeviceGrant {
  return {
    vfs: folderGrant(device),
    audio: capGrant(device, "audio"),
    video: capGrant(device, "video"),
    inputControl: capGrant(device, "inputControl"),
    chat: capGrant(device, "chat"),
    tools: capGrant(device, "tools"),
    wake: capGrant(device, "wake"),
    commands: capGrant(device, "commands"),
    search: searchGrant(device),
  };
}

export function deviceLabel(device: PairedDevice): string {
  return (device.name || "").trim() || device.id;
}

export function isGuestDevice(device: PairedDevice): boolean {
  return !!device.guest || device.id.startsWith("web-");
}