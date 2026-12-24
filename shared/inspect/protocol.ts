import type {
  GetSelectedTextPayload,
  InspectAtPointPayload,
  InspectElementData,
  InspectSelectorPayload,
  SelectedTextData,
} from "./domTypes";

export const TANIT_INSPECT_PROTOCOL_VERSION = 1 as const;
/** Must match the `v` field `domUse` accepts. Chrome `callDom` sends this. */
export const TANIT_BROWSER_USE_PROTOCOL_VERSION = 3 as const;

export type BridgeCommand =
  | "ping"
  | "getStatus"
  | "inspectAtPoint"
  | "inspectSelector"
  | "getSelectedText"
  | "captureVisibleTab";

export interface BridgeRequest {
  protocolVersion: number;
  requestId: string;
  command: BridgeCommand;
  payload?: unknown;
}

export interface BridgeSender {
  context: "extension" | "tab";
  tabId?: number;
  frameId?: number;
  url?: string;
}

export type BridgeSuccessType =
  | "pong"
  | "status"
  | "elementInspected"
  | "selectedText"
  | "tabCaptured"
  | "browserUse";

export interface TabCapturedData {
  image: string;
}

export interface BridgeSuccess<T = unknown> {
  ok: true;
  protocolVersion: typeof TANIT_INSPECT_PROTOCOL_VERSION;
  requestId: string;
  type: BridgeSuccessType;
  data: T;
}

export type BridgeErrorCode =
  | "INVALID_REQUEST"
  | "PROTOCOL_MISMATCH"
  | "UNKNOWN_COMMAND"
  | "INTERNAL_ERROR"
  | "TAB_NOT_FOUND"
  | "ELEMENT_NOT_FOUND"
  | "INJECTION_FAILED";

export interface BridgeFailure {
  ok: false;
  protocolVersion: typeof TANIT_INSPECT_PROTOCOL_VERSION;
  requestId: string;
  type: "error";
  error: {
    code: BridgeErrorCode;
    message: string;
  };
}

export type BridgeResponse<T = unknown> = BridgeSuccess<T> | BridgeFailure;

export interface PingData {
  extensionVersion: string;
  echo: unknown;
  sender: BridgeSender;
  timestampMs: number;
}

export interface NativeHostDiagnostics {
  hostName: string;
  extensionId: string;
  /** chrome.runtime.lastError from the most recent connectNative attempt. */
  lastError?: string;
  lastConnectAttemptMs?: number;
  connectAttempts?: number;
  /** Actionable hint when the host is missing or rejected. */
  installHint?: string;
}

export interface StatusData {
  extensionVersion: string;
  protocolVersion: typeof TANIT_INSPECT_PROTOCOL_VERSION;
  state: "ready";
  nativeHost: "connected" | "disconnected";
  nativeHostDiagnostics?: NativeHostDiagnostics;
}

export type {
  GetSelectedTextPayload,
  InspectAtPointPayload,
  InspectElementData,
  InspectSelectorPayload,
  SelectedTextData,
};

export function isBridgeRequest(value: unknown): value is BridgeRequest {
  if (!value || typeof value !== "object") return false;
  const request = value as Partial<BridgeRequest>;
  return (
    typeof request.protocolVersion === "number" &&
    typeof request.requestId === "string" &&
    request.requestId.length > 0 &&
    typeof request.command === "string"
  );
}

export function isInspectAtPointPayload(value: unknown): value is InspectAtPointPayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as Partial<InspectAtPointPayload>;
  if (typeof payload.x !== "number" || typeof payload.y !== "number") return false;
  if (
    payload.coordinateSpace !== undefined &&
    payload.coordinateSpace !== "css" &&
    payload.coordinateSpace !== "physical"
  ) {
    return false;
  }
  return true;
}

export function isInspectSelectorPayload(value: unknown): value is InspectSelectorPayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as Partial<InspectSelectorPayload>;
  return typeof payload.selector === "string" && payload.selector.length > 0;
}

export function isGetSelectedTextPayload(value: unknown): value is GetSelectedTextPayload {
  if (value == null) return true;
  if (typeof value !== "object") return false;
  const payload = value as Partial<GetSelectedTextPayload>;
  if (payload.tabUrlIncludes !== undefined && typeof payload.tabUrlIncludes !== "string")
    return false;
  if (payload.tabTitleIncludes !== undefined && typeof payload.tabTitleIncludes !== "string")
    return false;
  if (payload.screenX !== undefined && typeof payload.screenX !== "number") return false;
  if (payload.screenY !== undefined && typeof payload.screenY !== "number") return false;
  return true;
}
