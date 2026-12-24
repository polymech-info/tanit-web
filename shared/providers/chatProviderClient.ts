import type { PixlwizCreditPayload, ProviderRpcResult } from "../web/hostBridge";
import type { ChatPresetRow } from "./types";

export type ChatProviderRpc = <T = unknown>(request: { method: string; [key: string]: unknown }) => Promise<ProviderRpcResult<T>>;

export type ChatPlannerFields = {
  planner_enabled?: boolean;
};

export function chatCredit(data?: PixlwizCreditPayload) {
  if (!data || data.ok === false) return null;
  const spend = data.spend ?? 0;
  const max = typeof data.max_budget === "number" && data.max_budget >= 0 ? data.max_budget : null;
  const remaining = data.remaining ?? (max === null ? null : max - spend);
  return { spend, max, remaining, prepaid: data.remaining != null && data.remaining_source === "prepaid" };
}

export type ChatProviderClient = {
  getChatFields: () => Promise<ProviderRpcResult<ChatPlannerFields>>;
  saveChatFields: (fields: ChatPlannerFields) => Promise<ProviderRpcResult>;
  listChatPresets: () => Promise<ProviderRpcResult<{ presets: ChatPresetRow[] }>>;
  getCreditInfo: () => Promise<ProviderRpcResult<PixlwizCreditPayload>>;
};

export function createChatProviderClient(rpc: ChatProviderRpc): ChatProviderClient {
  return {
    getChatFields: () => rpc<ChatPlannerFields>({ method: "getChatFields" }),
    saveChatFields: (fields) => rpc({ method: "saveChatFields", ...fields }),
    listChatPresets: () => rpc<{ presets: ChatPresetRow[] }>({ method: "settingsChatPresetsGet" }),
    getCreditInfo: () => rpc<PixlwizCreditPayload>({ method: "getCreditInfo" }),
  };
}
