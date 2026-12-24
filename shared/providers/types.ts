export type ProviderRow = {
  id?: string;
  name?: string;
  label?: string;
  displayName?: string;
  apiKey?: string;
  baseUrl?: string;
  models?: string[];
};

export type ProviderOption = {
  id: string;
  label: string;
};

export type ProviderModelOption = {
  id: string;
  label: string;
  description?: string;
  url?: string;
};

export type ImageModelRow = ProviderModelOption;

export type ReplicateCollectionRow = {
  slug?: string;
  name?: string;
  description?: string;
};

export type ChatProviderFields = {
  router?: string;
  model?: string;
  api_mode?: "completion" | "responses" | "realtime" | "live";
  realtime_router?: string;
  realtime_model?: string;
  live_router?: string;
  live_model?: string;
  live_voice?: string;
  live_delegation?: "client" | "responses";
  live_speech_eagerness?: "low" | "medium" | "high";
  live_idle_timeout_s?: number;
  planner_enabled?: boolean;
  image_provider?: string;
  image_model?: string | null;
  video_provider?: string;
  video_model?: string | null;
  stt_provider?: string | null;
  stt_model?: string | null;
  tts_provider?: string | null;
  tts_model?: string | null;
  tts_voice_id?: string | null;
  image_recognition_provider?: string | null;
  image_recognition_model?: string | null;
};

export type ChatPresetRow = {
  id?: string;
  name?: string;
  /** native | claude-code | codex — defaults to native */
  runner?: string;
  /** Add Tanit's embedded MCP server to external runners; defaults to true. */
  add_tanit_mcp_server?: boolean;
  /** yolo | auto-deny | empty — same as CLI `--consent-ui` */
  consent_ui?: string;
  chat?: ChatProviderFields;
  /** True when this is the preset to use when `--preset` is not specified on the CLI. */
  isDefault?: boolean;
  is_default?: boolean;
};
