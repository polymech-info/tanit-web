import {
  TANIT_INSPECT_PROTOCOL_VERSION,
  type BridgeCommand,
  type BridgeRequest,
  type BridgeResponse,
} from "@pm/shared/inspect/protocol";

export interface HarnessRequest {
  command: BridgeCommand | string;
  payload?: unknown;
  protocolVersion?: number;
  requestId?: string;
}

async function request(input: HarnessRequest): Promise<BridgeResponse> {
  const message: BridgeRequest = {
    protocolVersion: input.protocolVersion ?? TANIT_INSPECT_PROTOCOL_VERSION,
    requestId: input.requestId ?? crypto.randomUUID(),
    command: input.command as BridgeCommand,
    payload: input.payload,
  };
  return chrome.runtime.sendMessage(message) as Promise<BridgeResponse>;
}

declare global {
  interface Window {
    tanitHarness: {
      protocolVersion: number;
      request: typeof request;
    };
  }
}

window.tanitHarness = {
  protocolVersion: TANIT_INSPECT_PROTOCOL_VERSION,
  request,
};

document.documentElement.dataset.tanitHarness = "ready";
