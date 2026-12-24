import {
  attachHostMessageListener,
  createProviderRpcClient,
  hasWebviewHost,
  installPolyMechHostApi,
  postToHost,
  type ProviderRpcRequest,
  type ProviderRpcResult,
} from "../web/hostBridge";

export type { ProviderRpcResult } from "../web/hostBridge";
export {
  requestPendingChange,
  resolvePendingChange,
} from "../web/changesBridge";
export type {
  ChangesGetResult,
  ChangesResolveResult,
  PendingChangeSummary,
} from "../web/changesBridge";
export const pmHost = installPolyMechHostApi();

const providerRpcClient = createProviderRpcClient({
  idPrefix: "r",
  post: postHost,
  hasHost: hasWebProviderHost,
});

let providerRpcReplyDetach: (() => void) | null = null;

export function hasWebProviderHost(): boolean {
  return hasWebviewHost();
}

export function postHost(msg: Record<string, unknown>): void {
  if (hasWebviewHost()) postToHost(msg);
}

function ensureProviderRpcReplyBridge(): void {
  if (providerRpcReplyDetach) return;
  providerRpcReplyDetach = attachHostMessageListener({
    onProviderRpcReply: (message) => {
      providerRpcClient.handleHostProviderRpc(message);
    },
  });
}

export function callProviderRpc<T = unknown>(req: ProviderRpcRequest): Promise<ProviderRpcResult<T>> {
  ensureProviderRpcReplyBridge();
  return providerRpcClient.call<T>(req);
}
