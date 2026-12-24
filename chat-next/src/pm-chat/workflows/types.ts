/** Filmstrip + send contract for chat workflows. Host copies known keys onto Turn. */

export type WorkflowId = "general" | "pictures" | "video";

export type FilmstripLayout = "bag" | "wells";

/** Where the shared + picker should assign the next file path. */
export type FilmstripAddTarget = "bag" | "start" | "end" | "refs";

export type VideoWells = {
  start_frame: string;
  last_frame: string;
  references: string[];
};

/** Per-slot freeze for start / end. Independent of bag path locks. */
export type VideoWellLocks = {
  start: boolean;
  end: boolean;
};

export const EMPTY_VIDEO_LOCKS: VideoWellLocks = {
  start: false,
  end: false,
};

export type VideoParams = {
  duration?: 4 | 6 | 8;
  aspect_ratio?: "16:9" | "9:16";
  resolution?: "720p" | "1080p" | "4K";
};

export type VideoStyleKit = {
  id: string;
  name: string;
  guidelines: string;
  refs: string[];
};

/**
 * Generic Turn overlay. Chat-web owns the recipe; C++ stamps any present field.
 * Extend this instead of adding a parallel send path.
 */
export type WorkflowTurnOverride = {
  id: WorkflowId;
  /** Labeled context block. WorkflowFeature appends to system_extra and the planner user message. */
  inject?: string;
  /** Extra system text (appended; does not replace system-prompt.md). */
  system_extra?: string;
  prompt_prefix?: string;
  prompt_suffix?: string;
  create_video_ui_overrides?: Record<string, unknown>;
  allowed_path_tools?: string[];
  planner_path_tool_allowlist_set?: boolean;
  disabled_path_tools?: string[];
  tool_policy_override_set?: boolean;
  planner_enabled?: boolean;
  skills_enabled?: boolean;
  mcp_tools_enabled?: boolean;
  system_prompt_override?: string;
  system_prompt_override_set?: boolean;
  system_prompt_is_null?: boolean;
  planner_prompt_override?: string;
};

export type WorkflowSendContext = {
  prompt: string;
  contextPaths: string[];
  videoWells: VideoWells;
  videoParams: VideoParams;
  styleKit: VideoStyleKit | null;
};

export const EMPTY_VIDEO_WELLS: VideoWells = {
  start_frame: "",
  last_frame: "",
  references: [],
};

export const WORKFLOW_IDS: readonly WorkflowId[] = ["general", "pictures", "video"];

export function isWorkflowId(raw: unknown): raw is WorkflowId {
  return raw === "general" || raw === "pictures" || raw === "video";
}
