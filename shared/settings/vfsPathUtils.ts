/** Normalize a VFS path inside a mount (no leading/trailing slashes, forward slashes). */
export function normalizeVfsRelativePath(path: string): string {
  return path
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
}

/** `vfs/{mount}/{path}` — matches tanit://view/vfs/… resource segment (see docs/url-schemes.md). */
export function formatVfsResourcePath(mount: string, path: string): string {
  const cleanMount = normalizeVfsRelativePath(mount);
  const cleanPath = normalizeVfsRelativePath(path);
  if (!cleanMount) return cleanPath ? `vfs/${cleanPath}` : "vfs";
  if (!cleanPath) return `vfs/${cleanMount}`;
  return `vfs/${cleanMount}/${cleanPath}`;
}

/** `tanit://view/vfs/{mount}/{path}` */
export function formatVfsViewUri(mount: string, path: string, appId = "tanit"): string {
  const resource = formatVfsResourcePath(mount, path).replace(/^vfs\//, "");
  return `${appId}://view/vfs/${resource}`;
}

/** `{server}/api/vfs/get/{mount}/{path}` */
export function formatVfsGetUrl(serverUrl: string, mount: string, path: string): string {
  const base = serverUrl.replace(/\/+$/, "");
  const cleanMount = normalizeVfsRelativePath(mount);
  const cleanPath = normalizeVfsRelativePath(path);
  const encodedPath = cleanPath
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  if (!encodedPath) return `${base}/api/vfs/get/${encodeURIComponent(cleanMount)}`;
  return `${base}/api/vfs/get/${encodeURIComponent(cleanMount)}/${encodedPath}`;
}

/** `{server}/api/vfs/ls/{mount}/{path}?includeSize=true` */
export function formatVfsLsUrl(
  serverUrl: string,
  mount: string,
  path = "",
  includeSize = true,
): string {
  const base = serverUrl.replace(/\/+$/, "");
  const cleanMount = normalizeVfsRelativePath(mount) || "home";
  const cleanPath = normalizeVfsRelativePath(path);
  const encodedPath = cleanPath
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  let url = `${base}/api/vfs/ls/${encodeURIComponent(cleanMount)}`;
  if (encodedPath) url += `/${encodedPath}`;
  if (includeSize) url += `${url.includes("?") ? "&" : "?"}includeSize=true`;
  return url;
}
