// Mirror of the C++ block manifest emitted by `BlockDescriptor::to_manifest()`
// (src/xblox/blocks/block_registry.hpp) and surfaced to the UI via the host
// `nativeBlocks` payload / CLI `xblox info --json`. This is the single TS
// description of a plugin block: typed params, exec flags, and child lists —
// so the palette, property panel, and tree no longer hardcode per-kind shapes.

/** ParamKind drives the property-editor widget and validation. Mirrors the
 *  C++ `enum class ParamKind` (block_types.hpp). */
export type ParamKind =
  | "string"
  | "integer"
  | "float"
  | "boolean"
  | "expression"
  | "file_path"
  | "dir_path"
  | "audio_path"
  | "image_path"
  | "video_path"
  | "output_path"
  | "screen_input"
  | "args_list"
  | "json_value"
  | "enum"
  | "flags"
  | "variable_ref"
  | "color"
  | "duration_ms"
  | "device_name"
  | "video_input"
  | "prompt"
  | "shortcut"
  | "api_key"
  | "tool_name"
  | "stt_route";

/** Where the resolver sources a param when the block omits the field. */
export type ParamSource = "literal" | "previous" | "variable" | "expression";

export type BlockDynamicSchemaRef = {
  kind?: string;
  /** Dot-separated resolver routing key, e.g. "providers.whisper" or "providers.replicate.image".
   *  block_params_ui.cpp dispatches on the longest matching prefix segment.
   *  Unknown paths return null schema silently. Supersedes `mode` for new providers. */
  schema_path?: string;
  /** Legacy routing hint (stt, image, …). Kept for existing Whisper impl. */
  mode?: string;
  provider_field?: string;
  model_field?: string;
  schema_method?: string;
  value_field?: string;
  // ── options_list kind ───────────────────────────────────────────────────────
  /** Path template for fetching model/option lists via xbloxUiOptionsGet.
   *  {field} tokens are substituted with the current block record field value.
   *  Example: "providers.replicate.models.{replicateCollection}" */
  options_path_template?: string;
  /** If set, only activate when the named provider field matches this value. */
  provider_match?: string;
  /** RPC method name for fetching options (default: xbloxUiOptionsGet). */
  options_method?: string;
  preset_options_path?: string;
  provider_options_path?: string;
  model_options_path_template?: string;
};

export type BlockParamUi = {
  control?: string;
  options_path?: string;
  empty_label?: string;
  /** When true, this param's current value is used as the block row label. */
  block_label?: boolean;
  wide?: boolean;
  rows?: number;
  placeholder?: string;
  /** When true on an args_list param, each list row gets an inline file-picker button. */
  picks_path?: boolean;
  /** For args_list items, describes what each item is (e.g. "image_path"). */
  item_kind?: string;
  /** Field containing a script path used by dynamic controls such as xblox_context. */
  script_path_field?: string;
  /** Options path template, with {field} tokens substituted from the block record. */
  options_path_template?: string;
  /** Native path picker mode. `output_path` params default to `save` (Save As dialog). */
  pick_mode?: "file" | "folder" | "save";
  /** Optional action shown beside a path picker. `edit_script` opens the path in
   *  a new native editor instance through the shared host shell bridge. */
  path_action?: "edit_script";
  /** Conditionally hide this parameter when other record fields don't match.
   *  Map of { fieldName: expectedValue } — all conditions must match (AND).
   *  Array values are OR (any listed value matches). */
  visible_when?: Record<string, unknown>;
  /** For video_input: show camera device dropdown only (no screen/window picker). */
  camera_only?: boolean;
};

export type BlockParamFlag = {
  value: number;
  label: string;
  description?: string;
};

/** A single typed parameter definition (mirror of C++ `ParamDef::to_json()`). */
export type BlockManifestParam = {
  name: string;
  kind: ParamKind;
  /** Built-in groups like "input"/"output"/"options"/"advanced", or custom UI section ids. */
  group?: string;
  label?: string;
  description?: string;
  default?: unknown;
  required?: boolean;
  uses_previous?: boolean;
  hidden?: boolean;
  source?: ParamSource;
  source_ref?: string;
  enum_values?: string[];
  flags?: BlockParamFlag[];
  min?: number;
  max?: number;
  platform_mask?: number;
  /** Declared preconditions, e.g. ["must_exist","writable"]. */
  constraints?: string[];
  /** Composable resolution features, e.g. ["variables","globs","custom"]. */
  resolve?: string[];
  /** Optional dynamic provider/model option schema metadata. */
  dynamic_schema?: BlockDynamicSchemaRef;
  /** Optional declarative UI control metadata owned by the native block manifest. */
  ui?: BlockParamUi;
};

/** Block-type-level execution model declarations (mirror of C++ `ExecFlags`). */
export type ExecFlags = {
  supports_background?: boolean;
  supports_cancel?: boolean;
  is_blocking?: boolean;
  is_container?: boolean;
  singleton?: boolean;
  min_duration_hint_ms?: number;
  has_side_effects?: boolean;
  iterable?: boolean;
};

/** A declared child block list on a container (mirror of C++ `ChildListDef`). */
export type ChildListDef = {
  key: string;
  label?: string;
  /** "body" | "consequent" | "alternate" | "case" */
  role?: string;
  accepts?: string[];
  min_items?: number;
  max_items?: number;
};

/** A declared runtime output slot (mirror of C++ `OutputDef::to_json()`). */
export type BlockManifestOutput = {
  slot: string;
  kind?: ParamKind | string;
  label?: string;
  primary?: boolean;
  writesPrevious?: boolean;
  scopeExport?: boolean;
  exportName?: string;
  exportFromParam?: string;
  exportSuffix?: string;
  conditional?: boolean;
  dynamic?: boolean;
  supportedKinds?: string[];
};

export type PreviousBehavior = "unknown" | "writes" | "preserves" | "clears";

/** The full block manifest as emitted by the host / CLI. */
export type BlockManifest = {
  kind: string;
  label?: string;
  description?: string;
  group?: string;
  color?: string;
  icon?: string;
  block?: Record<string, unknown>;
  params?: BlockManifestParam[];
  outputs?: BlockManifestOutput[];
  childLists?: ChildListDef[];
  execFlags?: ExecFlags;
  platformMask?: number;
  paletteVisible?: boolean;
  manifestVersion?: number;
  manifestCapabilities?: string[];
  previousBehavior?: PreviousBehavior;
};

/** Known xbloxUiOptionsGet paths (see block_params_ui.cpp resolve_options_path):
 *  - audio.devices.input / audio.devices.output
 *  - audio.sample_rates / audio.channels  (static capture format presets)
 *  - video.fps / video.bitrate_kbps  (recording presets)
 *  - video.camera.modes[.device]  (webcam native modes for cameraResolution)
 *  - video.sources.screens  (monitors + windows, same as video stream /sources)
 *  - video.cameras / video.devices  (webcam friendly names)
 *  - video.sources.live  (cameras + screens/windows for GPT-Live)
 *  - ocr.models.onnx / ocr.models.vlm / vision.models.vlm
 *  - providers.tts / providers.stt / providers.image / providers.vision / providers.ocr
 *  - providers.tts.models.{provider} / providers.stt.models.{provider}
 *  - providers.tts.voices.{model}  (OpenRouter speech voices; model slug may contain slashes)
 *  - providers.image.models.{provider} / providers.vision.models.{provider}
 *  - providers.ocr.models.{provider}
 *  - agent.consent_ui / agent.runners / agent.path_tools
 *  - agent.presets / agent.routers / agent.models.{preset}.{router}
 *  - providers.replicate.* / mcp.* / xblox.scriptContext.*
 */
const KNOWN_KINDS: ReadonlySet<string> = new Set<ParamKind>([
  "string", "integer", "float", "boolean", "expression",
  "file_path", "dir_path", "audio_path", "image_path", "video_path", "output_path", "screen_input",
  "args_list", "json_value", "enum", "flags", "variable_ref", "color", "duration_ms",
  "device_name", "video_input", "prompt", "shortcut", "api_key", "tool_name",
  "stt_route",
]);

/** Normalize a manifest param's `kind`, tolerating the legacy `type` field and
 *  older shorthand (`number`, `json`, `string[]`). Returns a stable ParamKind. */
export function paramKind(param: { kind?: unknown; type?: unknown }): ParamKind {
  const raw = typeof param.kind === "string" ? param.kind : typeof param.type === "string" ? param.type : "string";
  if (KNOWN_KINDS.has(raw)) return raw as ParamKind;
  if (raw === "number") return "float";
  if (raw === "json") return "json_value";
  if (raw === "string[]" || raw.endsWith("[]")) return "args_list";
  return "string";
}

const PATH_KINDS: ReadonlySet<ParamKind> = new Set<ParamKind>([
  "file_path", "dir_path", "audio_path", "image_path", "video_path", "output_path",
]);

export function isPathKind(kind: ParamKind): boolean {
  return PATH_KINDS.has(kind);
}

/** Resolve the native path-picker mode for a param kind / ui hint. */
export function pathPickModeForParam(
  kind: ParamKind,
  ui?: BlockParamUi,
): "file" | "folder" | "save" {
  const override = ui?.pick_mode;
  if (override === "file" || override === "folder" || override === "save") return override;
  if (kind === "dir_path") return "folder";
  if (kind === "output_path") return "save";
  return "file";
}
