import {
  chatPresetYoloEnabled,
  normalizeAgentRunnerPreset,
  normalizeChatSettings,
  type AgentRunnerPreset,
  type ChatPreset,
  type ChatSettings,
} from "./settings";

export type ChatPresetDirtyKey =
  | keyof ChatSettings
  | "runner"
  | "tanitMcp"
  | "yolo"
  | "agentMd"
  | "tools"
  | "skills";

type ToolsSlice = {
  disabled_path_tools?: string[] | null;
  mcp_tools_enabled?: boolean;
  disabled_mcp_servers?: string[] | null;
  disabled_mcp_tools?: string[] | null;
};

type SkillsSlice = {
  enabled?: boolean;
  roaming_enabled?: boolean;
  workspace_enabled?: boolean;
  pinned?: string[] | null;
  disabled?: string[] | null;
};

const CHAT_FIELDS: Array<keyof ChatSettings> = [
  "router",
  "base_url",
  "model",
  "api_mode",
  "realtime_router",
  "realtime_model",
  "realtime_voice",
  "live_router",
  "live_model",
  "live_voice",
  "live_delegation",
  "live_speech_eagerness",
  "live_idle_timeout_s",
  "max_iterations",
  "planner_enabled",
  "planner_router",
  "planner_model",
  "security_router",
  "security_model",
  "image_provider",
  "image_model",
  "image_recognition_provider",
  "image_recognition_model",
  "video_provider",
  "video_model",
  "ocr_provider",
  "ocr_model",
  "stt_provider",
  "stt_model",
  "tts_provider",
  "tts_model",
  "tts_voice_id",
  "vibevoice_model",
  "vibevoice_tokenizer",
  "vibevoice_voice",
];

function sameText(a: unknown, b: unknown) {
  return String(a ?? "").trim() === String(b ?? "").trim();
}

function sameStringList(a?: string[] | null, b?: string[] | null) {
  const left = [...(a || [])].map((item) => String(item).trim()).filter(Boolean).sort();
  const right = [...(b || [])].map((item) => String(item).trim()).filter(Boolean).sort();
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

function sameTools(live?: ToolsSlice, saved?: ToolsSlice) {
  const left = live || {};
  const right = saved || {};
  return sameStringList(left.disabled_path_tools, right.disabled_path_tools)
    && (left.mcp_tools_enabled !== false) === (right.mcp_tools_enabled !== false)
    && sameStringList(left.disabled_mcp_servers, right.disabled_mcp_servers)
    && sameStringList(left.disabled_mcp_tools, right.disabled_mcp_tools);
}

function sameSkills(live?: SkillsSlice, saved?: SkillsSlice) {
  const left = live || {};
  const right = saved || {};
  return (left.enabled !== false) === (right.enabled !== false)
    && (left.roaming_enabled !== false) === (right.roaming_enabled !== false)
    && (left.workspace_enabled !== false) === (right.workspace_enabled !== false)
    && sameStringList(left.pinned, right.pinned)
    && sameStringList(left.disabled, right.disabled);
}

export function collectChatPresetDirtyFields(input: {
  chat: ChatSettings;
  runner: AgentRunnerPreset;
  addTanitMcpServer: boolean;
  yolo: boolean;
  loadAgentMd: boolean;
  tools?: ToolsSlice;
  skills?: SkillsSlice;
  saved?: ChatPreset | null;
}): ChatPresetDirtyKey[] {
  const saved = input.saved;
  if (!saved) return [];

  const live = normalizeChatSettings(input.chat);
  const stored = normalizeChatSettings(saved.chat);
  const dirty: ChatPresetDirtyKey[] = [];

  for (const key of CHAT_FIELDS) {
    const a = live[key];
    const b = stored[key];
    const unchanged = key === "planner_enabled"
      ? Boolean(a) === Boolean(b)
      : key === "max_iterations"
        ? Number(a) === Number(b)
        : sameText(a, b);
    if (!unchanged) dirty.push(key);
  }
  if (normalizeAgentRunnerPreset(input.runner) !== normalizeAgentRunnerPreset(saved.runner))
    dirty.push("runner");
  if (Boolean(input.addTanitMcpServer) !== (saved.add_tanit_mcp_server !== false))
    dirty.push("tanitMcp");
  if (Boolean(input.yolo) !== chatPresetYoloEnabled(saved.consent_ui))
    dirty.push("yolo");
  if (Boolean(input.loadAgentMd) !== (saved.load_agent_md !== false))
    dirty.push("agentMd");
  if (input.tools !== undefined && !sameTools(input.tools, saved.tools as ToolsSlice | undefined))
    dirty.push("tools");
  if (input.skills !== undefined && !sameSkills(input.skills, saved.skills as SkillsSlice | undefined))
    dirty.push("skills");
  return dirty;
}
