import type { NativeHostDiagnostics, StatusData } from "@pm/shared/inspect/protocol";

export const TANIT_NATIVE_HOST_NAME = "com.polymech.tanit.chrome";

/** Stable unpacked ID when built with the committed manifest.key. */
export const TANIT_EXPECTED_EXTENSION_ID = "hophhmifpnfjlknfgofjpbpgmahkhmhh";

const LOAD_UNPACKED_HINT =
  "Then chrome://extensions → Developer mode → Load unpacked → this extension folder.";

export function nativeHostInstallHint(
  extensionId: string,
  lastError?: string,
): string {
  const err = (lastError ?? "").toLowerCase();
  const idMismatch =
    extensionId.length > 0 && extensionId !== TANIT_EXPECTED_EXTENSION_ID;

  if (err.includes("specified native messaging host not found")) {
    return (
      "Chrome did not find HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\" +
      TANIT_NATIVE_HOST_NAME +
      ". A Store Connect writes that key in the package registry, which Chrome does not read. " +
      "Expected JSON: %APPDATA%\\PolyMech\\tanit-chat\\extension\\tanit-chrome\\" +
      TANIT_NATIVE_HOST_NAME +
      ".json with tanit-chrome-host.exe beside it, not under WindowsApps. " +
      LOAD_UNPACKED_HINT
    );
  }
  if (err.includes("access to the specified native messaging host is forbidden")) {
    return (
      "Host manifest rejected this extension ID. Run tanit-cli installer chrome, then " +
      LOAD_UNPACKED_HINT +
      " Expected ID " +
      TANIT_EXPECTED_EXTENSION_ID +
      "."
    );
  }
  if (idMismatch) {
    return (
      `Extension ID is ${extensionId}, expected ${TANIT_EXPECTED_EXTENSION_ID}. ` +
      "Load unpacked from your Tanit install's extension/tanit-chrome folder " +
      "(not a dev copy), then run tanit-cli installer chrome."
    );
  }
  if (err.includes("error when communicating with the native messaging host")) {
    return (
      "Chrome could not start the host. Do not run it from WindowsApps. " +
      "From any other folder: tanit-cli installer chrome. " +
      "A Store install copies tanit-chrome-host.exe into the Tanit chrome folder."
    );
  }
  return (
    "Run register-native-host.bat or tanit-cli installer chrome once on this PC. " +
    LOAD_UNPACKED_HINT
  );
}

export function buildNativeHostDiagnostics(input: {
  connected: boolean;
  lastError?: string | null;
  lastConnectAttemptMs: number;
  connectAttempts: number;
}): NativeHostDiagnostics {
  const extensionId = chrome.runtime.id;
  const lastError = input.lastError?.trim() || undefined;
  const diagnostics: NativeHostDiagnostics = {
    hostName: TANIT_NATIVE_HOST_NAME,
    extensionId,
    lastConnectAttemptMs: input.lastConnectAttemptMs,
    connectAttempts: input.connectAttempts,
  };
  if (lastError) diagnostics.lastError = lastError;
  if (!input.connected) {
    diagnostics.installHint = nativeHostInstallHint(extensionId, lastError);
  }
  return diagnostics;
}

const REGISTRY_KEY =
  "HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\" + TANIT_NATIVE_HOST_NAME;

export function nativeHostLookupLines(lastError?: string): string[] {
  const err = (lastError ?? "").toLowerCase();
  if (!err.includes("specified native messaging host not found")) return [];
  return [
    `registry: ${REGISTRY_KEY}`,
    "Chrome reads the real user registry. A Store app writes a private copy of HKCU.",
    `expected json: %APPDATA%\\PolyMech\\tanit-chat\\extension\\tanit-chrome\\${TANIT_NATIVE_HOST_NAME}.json`,
    "expected host: tanit-chrome-host.exe beside that JSON",
    "also check: %APPDATA%\\PolyMech\\tanit\\extension\\tanit-chrome\\",
    "reject a host path under WindowsApps",
  ];
}

export function formatNativeHostReport(status: StatusData | null, bridgeError?: string): string {
  const diagnostics = status?.nativeHostDiagnostics;
  const lines = [
    "Tanit Chat native host",
    `extension: ${status ? `v${status.extensionVersion}` : ""}`,
    `extensionId: ${diagnostics?.extensionId ?? ""}`,
    `bridge: ${status?.state ?? ""}`,
    `nativeHost: ${status?.nativeHost ?? ""}`,
    `hostName: ${diagnostics?.hostName ?? ""}`,
  ];
  if (diagnostics?.connectAttempts != null) {
    lines.push(`connectAttempts: ${diagnostics.connectAttempts}`);
  }
  if (diagnostics?.lastError) lines.push(`lastError: ${diagnostics.lastError}`);
  if (diagnostics?.installHint) lines.push(`installHint: ${diagnostics.installHint}`);
  lines.push(...nativeHostLookupLines(diagnostics?.lastError));
  if (
    diagnostics?.extensionId &&
    diagnostics.extensionId !== TANIT_EXPECTED_EXTENSION_ID
  ) {
    lines.push(`expectedId: ${TANIT_EXPECTED_EXTENSION_ID}`);
  }
  if (bridgeError) lines.push(`bridgeError: ${bridgeError}`);
  return lines.join("\n");
}

let lookupLogged = false;

export function logNativeHostDiagnostics(
  diagnostics: NativeHostDiagnostics,
  connected: boolean,
): void {
  const level = connected ? "info" : "error";
  const payload = {
    hostName: diagnostics.hostName,
    extensionId: diagnostics.extensionId,
    connected,
    lastError: diagnostics.lastError,
    connectAttempts: diagnostics.connectAttempts,
    installHint: diagnostics.installHint,
  };
  console[level]("[tanit-chrome] native host", payload);
  if (lookupLogged) return;
  const extra = nativeHostLookupLines(diagnostics.lastError);
  if (extra.length === 0) return;
  lookupLogged = true;
  for (const line of extra) console.error("[tanit-chrome]", line);
}
