import type { ProviderRpcRequest, ProviderRpcResult, XbloxHostBridgeHandlers } from "@pm/shared/web/hostBridge";
import { xbloxGateway, type XbloxRuntimeBackend } from "./gateway";

export type XbloxRpcTransport = XbloxRuntimeBackend;

export type XbloxRpcClient = {
  readonly transport: XbloxRpcTransport;
  call: <T = unknown>(request: ProviderRpcRequest) => Promise<ProviderRpcResult<T>>;
  attach: (handlers: XbloxHostBridgeHandlers) => () => void;
  available: () => boolean;
};

export const xbloxRpc: XbloxRpcClient = {
  transport: xbloxGateway.backend,
  call: (request) => xbloxGateway.call(request),
  attach: (handlers) => xbloxGateway.attach(handlers),
  available: () => xbloxGateway.available(),
};

export const xbloxQueryKeys = {
  uiOptions: (path: string) => ["xblox-ui-options", path] as const,
  scriptContext: (path: string) => ["xblox-script-context", path] as const,
  providerSchema: (method: string, schemaPath: string, provider: string, model: string, blockKind: string, extra = "") =>
    ["xblox-provider-schema", method, schemaPath, provider, model, blockKind, extra] as const,
};
