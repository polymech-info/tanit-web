/** @jsxImportSource preact */
import type { ComponentChildren } from "preact";
import type { ReactElement } from "react";

import { Checkbox } from "../ui/checkbox";
import { ModelStringTypeahead } from "../ModelStringTypeahead";
import {
  ELEVENLABS_VOICE_OPTIONS,
  LIVE_DELEGATION_OPTIONS,
  LIVE_EAGERNESS_OPTIONS,
  LIVE_MODEL_OPTIONS,
  LIVE_ROUTER_OPTIONS,
  OCR_PROVIDER_OPTIONS,
  REALTIME_MODEL_OPTIONS,
  REALTIME_ROUTER_OPTIONS,
  REALTIME_VOICE_OPTIONS,
  ROUTER_OPTIONS,
  STT_PROVIDER_OPTIONS,
  TTS_PROVIDER_OPTIONS,
  VIBEVOICE_VOICE_OPTIONS,
  type ProviderOption,
} from "./options";
import { CustomEndpointPresetSelect } from "./CustomEndpointPresetSelect";
import {
  chatUsesCustomRouterBase,
  type ChatSettings,
  type ModelRefreshScope,
  type TypeaheadOption,
  type AgentRunnerPreset,
} from "../../providers/settings";
import { AGENT_RUNNER_OPTIONS } from "./options";

export type ProviderSelectOption = {
  id: string;
  name: string;
};

export type ReplicateCollectionOption = {
  slug: string;
  name?: string;
};

export type ChatProviderSettingsLabels = {
  secText: string;
  lblRouter: string;
  lblModel: string;
  lblMaxIter: string;
  lblPlanner: string;
  secRealtime: string;
  secLive: string;
  lblApiMode: string;
  optApiModeCompletion: string;
  optApiModeResponses: string;
  lblRealtimeRouter: string;
  lblRealtimeModel: string;
  lblRealtimeVoice: string;
  lblLiveRouter: string;
  lblLiveModel: string;
  lblLiveVoice: string;
  lblLiveDelegation: string;
  lblLiveEagerness: string;
  lblLiveIdle: string;
  optLiveIdleOff: string;
  optLiveVoiceInherit: string;
  secPlanner: string;
  lblPlannerProvider: string;
  lblPlannerModel: string;
  secSecurityAgent: string;
  lblSecurityProvider: string;
  lblSecurityModel: string;
  optInheritFromPlanner: string;
  optInheritFromChat: string;
  secImage: string;
  secImageGeneration: string;
  lblImageProvider: string;
  lblImageModel: string;
  secImageVision: string;
  lblRecognitionProvider: string;
  lblRecognitionModel: string;
  secVideo: string;
  lblVideoProvider: string;
  lblVideoModel: string;
  secOcr: string;
  lblOcrProvider: string;
  lblOcrModel: string;
  secAudio: string;
  grpVoiceInput: string;
  lblSttProvider: string;
  lblSttModel: string;
  grpVoiceOutput: string;
  lblTtsProvider: string;
  lblTtsModel: string;
  lblTtsVoice: string;
  lblVibevoiceModel: string;
  lblVibevoiceTokenizer: string;
  lblVibevoiceVoice: string;
  lblCollection: string;
  phVibevoiceVoice: string;
  lblAgentRunner: string;
  lblAddTanitMcpServer: string;
  hintAddTanitMcpServer: string;
  lblYoloMode: string;
  hintYoloMode: string;
  lblLoadAgentMd: string;
  hintLoadAgentMd: string;
  lblBaseUrl: string;
  phCustomBaseUrl: string;
  hintCustomBaseUrl: string;
  lblCustomEndpointPreset: string;
  optCustomEndpointManual: string;
  grpCustomEndpointLocal: string;
  grpCustomEndpointCloud: string;
};

export type ChatProviderSettingsPanelProps = {
  chat: ChatSettings;
  labels: ChatProviderSettingsLabels;
  realtimeAvailable: boolean;
  liveAvailable?: boolean;
  audioAvailable?: boolean;
  videoAvailable?: boolean;
  providerOptions: ProviderSelectOption[];
  /** Credential-backed cloud providers allowed per media slot (subset of providerOptions). */
  imageCloudProviderOptions?: ProviderSelectOption[];
  visionCloudProviderOptions?: ProviderSelectOption[];
  videoCloudProviderOptions?: ProviderSelectOption[];
  ocrCloudProviderOptions?: ProviderSelectOption[];
  routerOptions?: ProviderOption[];
  realtimeRouterOptions?: ProviderOption[];
  liveRouterOptions?: ProviderOption[];
  ocrProviderOptions?: ProviderOption[];
  sttProviderOptions?: ProviderOption[];
  ttsProviderOptions?: ProviderOption[];
  /**
   * Local (non-credential) provider entries for image / vision / video / ocr slots.
   * Rendered as a separate optgroup above the cloud providers in those selects.
   */
  localMediaProviders?: ProviderSelectOption[];
  chatModelOptions: TypeaheadOption[];
  plannerModelOptions: TypeaheadOption[];
  securityModelOptions: TypeaheadOption[];
  realtimeModelOptions: TypeaheadOption[];
  liveModelOptions?: TypeaheadOption[];
  imageModelOptions: TypeaheadOption[];
  visionModelOptions: TypeaheadOption[];
  videoModelOptions: TypeaheadOption[];
  ocrModelOptions?: TypeaheadOption[];
  sttModelOptions: TypeaheadOption[];
  ttsModelOptions: TypeaheadOption[];
  ttsVoiceOptions?: TypeaheadOption[];
  replicateCollections: ReplicateCollectionOption[];
  replicateCollectionByScope: Record<"image" | "vision" | "video", string>;
  /** Preset-level agent backend (stored with chat preset, not global chat settings). */
  agentRunner?: AgentRunnerPreset;
  onAgentRunnerChange?: (runner: AgentRunnerPreset) => void;
  agentRunnerOptions?: ProviderOption[];
  addTanitMcpServer?: boolean;
  onAddTanitMcpServerChange?: (enabled: boolean) => void;
  /** Preset-level Yolo / auto-allow consent (CLI `--consent-ui yolo`). */
  yoloMode?: boolean;
  onYoloModeChange?: (enabled: boolean) => void;
  /** Preset-level Agent.md inject from the current folder. Default on. */
  loadAgentMd?: boolean;
  onLoadAgentMdChange?: (enabled: boolean) => void;
  renderRefreshButton: (scope: ModelRefreshScope) => ComponentChildren;
  onChatField: <K extends keyof ChatSettings>(key: K, value: ChatSettings[K]) => void;
  onReplicateCollectionChange: (scope: "image" | "vision" | "video", collection: string) => void;
  onResolveReplicateCollectionFromModel: (scope: "image" | "vision" | "video", model: string) => void;
  /** Preset fields that differ from the saved selected preset. */
  dirtyFields?: ReadonlySet<string> | readonly string[];
  /** Shown when Store trial ended and paid routers are hidden. */
  trialLockNotice?: string;
};

const emptyDirty = new Set<string>();
const fallbackCollections = [{ slug: "official", name: "official" }];

function dirtySet(fields?: ReadonlySet<string> | readonly string[]): ReadonlySet<string> {
  if (!fields) return emptyDirty;
  return fields instanceof Set ? fields : new Set(fields);
}

function rowClass(dirty: ReadonlySet<string>, field: string) {
  return dirty.has(field) ? "pm-row is-dirty" : "pm-row";
}

const layoutClassName = "mt-2.5";
const groupClassName = "mt-2 mb-2 rounded-[10px] border border-border bg-pane px-2.5 pb-2.5 pt-2";
const groupTitleClassName = "mb-2 mt-0 text-[0.92rem] font-semibold";
const subgroupClassName = "mt-2.5 rounded-lg border border-dashed border-border px-2 pb-1 pt-2";
const subgroupTitleClassName = "mb-1 mt-0 text-[0.83rem] font-semibold text-muted-foreground";

function ChatGroup({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <div className={groupClassName}>
      <h2 className={groupTitleClassName}>{title}</h2>
      {children}
    </div>
  );
}

function ChatSubgroup({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <div className={subgroupClassName}>
      <h3 className={subgroupTitleClassName}>{title}</h3>
      {children}
    </div>
  );
}

function ChatProviderSettingsPanelImpl({
  chat,
  labels,
  realtimeAvailable,
  liveAvailable = false,
  audioAvailable = true,
  videoAvailable = true,
  providerOptions,
  imageCloudProviderOptions,
  visionCloudProviderOptions,
  videoCloudProviderOptions,
  ocrCloudProviderOptions,
  routerOptions = ROUTER_OPTIONS,
  realtimeRouterOptions = REALTIME_ROUTER_OPTIONS,
  liveRouterOptions = LIVE_ROUTER_OPTIONS,
  ocrProviderOptions = OCR_PROVIDER_OPTIONS,
  sttProviderOptions = STT_PROVIDER_OPTIONS,
  ttsProviderOptions = TTS_PROVIDER_OPTIONS,
  localMediaProviders = [],
  chatModelOptions,
  plannerModelOptions,
  securityModelOptions,
  realtimeModelOptions,
  liveModelOptions = [],
  imageModelOptions,
  visionModelOptions,
  videoModelOptions,
  ocrModelOptions = [],
  sttModelOptions,
  ttsModelOptions,
  ttsVoiceOptions = ELEVENLABS_VOICE_OPTIONS,
  replicateCollections,
  replicateCollectionByScope,
  agentRunner = "native",
  onAgentRunnerChange,
  agentRunnerOptions = AGENT_RUNNER_OPTIONS,
  addTanitMcpServer = true,
  onAddTanitMcpServerChange,
  yoloMode = false,
  onYoloModeChange,
  loadAgentMd = true,
  onLoadAgentMdChange,
  renderRefreshButton,
  onChatField,
  onReplicateCollectionChange,
  onResolveReplicateCollectionFromModel,
  dirtyFields,
  trialLockNotice,
}: ChatProviderSettingsPanelProps): ReactElement {
  const dirty = dirtySet(dirtyFields);
  const imageCloudProviders = imageCloudProviderOptions ?? providerOptions;
  const visionCloudProviders = visionCloudProviderOptions ?? providerOptions;
  const videoCloudProviders = videoCloudProviderOptions ?? providerOptions;
  const ocrCloudProviders = ocrCloudProviderOptions ?? providerOptions;
  const collections = replicateCollections.length ? replicateCollections : fallbackCollections;

  const replicateCollectionSelect = (scope: "image" | "vision" | "video") => (
    <div className="pm-row">
      <label>{labels.lblCollection}</label>
      <select
        className="pm-select"
        value={replicateCollectionByScope[scope]}
        onChange={(event) => onReplicateCollectionChange(scope, event.currentTarget.value)}
      >
        {collections.map((collection) => (
          <option key={collection.slug} value={collection.slug}>
            {collection.name || collection.slug}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <section className={layoutClassName}>
      {trialLockNotice ? (
        <p className="pm-license-trial-notice" role="status">{trialLockNotice}</p>
      ) : null}
      <ChatGroup title={labels.secText}>
        {onAgentRunnerChange ? (
          <div className={rowClass(dirty, "runner")}>
            <label>{labels.lblAgentRunner}</label>
            <select
              className="pm-select"
              value={agentRunner}
              onChange={(event) =>
                onAgentRunnerChange(event.currentTarget.value as AgentRunnerPreset)}
            >
              {agentRunnerOptions.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>
          </div>
        ) : null}
        {agentRunner !== "native" && onAddTanitMcpServerChange ? (
          <div className={rowClass(dirty, "tanitMcp")} title={labels.hintAddTanitMcpServer}>
            <label>{labels.lblAddTanitMcpServer}</label>
            <label className="pm-check-row">
              <Checkbox
                aria-label={labels.lblAddTanitMcpServer}
                checked={addTanitMcpServer}
                onCheckedChange={(value) => onAddTanitMcpServerChange(value === true)}
              />
            </label>
          </div>
        ) : null}
        {onYoloModeChange ? (
          <div className={rowClass(dirty, "yolo")} title={labels.hintYoloMode}>
            <label>{labels.lblYoloMode}</label>
            <label className="pm-check-row">
              <Checkbox
                aria-label={labels.lblYoloMode}
                checked={yoloMode}
                onCheckedChange={(value) => onYoloModeChange(value === true)}
              />
            </label>
          </div>
        ) : null}
        {onLoadAgentMdChange ? (
          <div className={rowClass(dirty, "agentMd")} title={labels.hintLoadAgentMd}>
            <label>{labels.lblLoadAgentMd}</label>
            <label className="pm-check-row">
              <Checkbox
                aria-label={labels.lblLoadAgentMd}
                checked={loadAgentMd}
                onCheckedChange={(value) => onLoadAgentMdChange(value === true)}
              />
            </label>
          </div>
        ) : null}
        <div className={rowClass(dirty, "router")}>
          <label>{labels.lblRouter}</label>
          <select
            className="pm-select"
            value={chat.router}
            onChange={(event) => {
              const router = event.currentTarget.value;
              onChatField("router", router);
              if ((router === "custom" || router === "ollama") && chat.api_mode === "responses")
                onChatField("api_mode", "completion");
            }}
          >
            {routerOptions.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </div>
        {chatUsesCustomRouterBase(chat) ? (
          <>
            <CustomEndpointPresetSelect
              baseUrl={chat.base_url}
              labels={labels}
              dirty={dirty.has("base_url")}
              onSelectUrl={(url) => {
                onChatField("base_url", url);
                if (chat.api_mode === "responses")
                  onChatField("api_mode", "completion");
              }}
            />
            <div className={rowClass(dirty, "base_url")} title={labels.hintCustomBaseUrl}>
              <label>{labels.lblBaseUrl}</label>
              <input
                type="url"
                value={chat.base_url}
                placeholder={labels.phCustomBaseUrl}
                onChange={(event) => onChatField("base_url", event.currentTarget.value)}
              />
            </div>
          </>
        ) : null}
        <div className={rowClass(dirty, "model")}>
          <label>{labels.lblModel}</label>
          <div className="pm-input-row">
            <ModelStringTypeahead value={chat.model} onChange={(value) => onChatField("model", value)} options={chatModelOptions} />
            {renderRefreshButton("router")}
          </div>
        </div>
        <div className={rowClass(dirty, "api_mode")}>
          <label>{labels.lblApiMode}</label>
          <select
            className="pm-select"
            value={chat.api_mode === "completion" ? "completion" : "responses"}
            onChange={(event) => onChatField("api_mode", event.currentTarget.value as ChatSettings["api_mode"])}
          >
            <option value="completion">{labels.optApiModeCompletion}</option>
            <option value="responses">{labels.optApiModeResponses}</option>
          </select>
        </div>
        <div className={rowClass(dirty, "max_iterations")}>
          <label>{labels.lblMaxIter}</label>
          <input
            type="number"
            min={1}
            max={99}
            value={chat.max_iterations}
            onChange={(event) => onChatField("max_iterations", Number(event.currentTarget.value || 8))}
          />
        </div>
        <div className={rowClass(dirty, "planner_enabled")}>
          <label>{labels.lblPlanner}</label>
          <label className="pm-check-row">
            <Checkbox
              aria-label={labels.lblPlanner}
              checked={chat.planner_enabled}
              onCheckedChange={(value) => onChatField("planner_enabled", value === true)}
            />
          </label>
        </div>
      </ChatGroup>

      {realtimeAvailable ? (
        <ChatGroup title={labels.secRealtime}>
          <div className={rowClass(dirty, "realtime_router")}>
            <label>{labels.lblRealtimeRouter}</label>
            <select
              className="pm-select"
              value={chat.realtime_router}
              onChange={(event) => {
                const router = event.currentTarget.value;
                onChatField("realtime_router", router);
                const defaults = REALTIME_MODEL_OPTIONS[router];
                if (defaults && defaults.length > 0 && !defaults.find((model) => model.id === chat.realtime_model))
                  onChatField("realtime_model", defaults[0].id);
              }}
            >
              {realtimeRouterOptions.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>
          </div>
          <div className={rowClass(dirty, "realtime_model")}>
            <label>{labels.lblRealtimeModel}</label>
            <div className="pm-input-row">
              <ModelStringTypeahead value={chat.realtime_model} onChange={(value) => onChatField("realtime_model", value)} options={realtimeModelOptions} />
              {renderRefreshButton("realtime")}
            </div>
          </div>
          <div className={rowClass(dirty, "realtime_voice")}>
            <label>{labels.lblRealtimeVoice}</label>
            <select className="pm-select" value={chat.realtime_voice} onChange={(event) => onChatField("realtime_voice", event.currentTarget.value)}>
              {REALTIME_VOICE_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>
          </div>
        </ChatGroup>
      ) : null}

      {liveAvailable ? (
        <ChatGroup title={labels.secLive}>
          <div className={rowClass(dirty, "live_router")}>
            <label>{labels.lblLiveRouter}</label>
            <select
              className="pm-select"
              value={chat.live_router}
              onChange={(event) => {
                const router = event.currentTarget.value;
                onChatField("live_router", router);
                const defaults = LIVE_MODEL_OPTIONS[router];
                if (defaults && defaults.length > 0 && !defaults.find((model) => model.id === chat.live_model))
                  onChatField("live_model", defaults[0].id);
              }}
            >
              {liveRouterOptions.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>
          </div>
          <div className={rowClass(dirty, "live_model")}>
            <label>{labels.lblLiveModel}</label>
            <div className="pm-input-row">
              <ModelStringTypeahead value={chat.live_model} onChange={(value) => onChatField("live_model", value)} options={liveModelOptions} />
              {renderRefreshButton("live")}
            </div>
          </div>
          <div className={rowClass(dirty, "live_voice")}>
            <label>{labels.lblLiveVoice}</label>
            <select className="pm-select" value={chat.live_voice} onChange={(event) => onChatField("live_voice", event.currentTarget.value)}>
              <option value="">{labels.optLiveVoiceInherit}</option>
              {REALTIME_VOICE_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>
          </div>
          <div className={rowClass(dirty, "live_delegation")}>
            <label>{labels.lblLiveDelegation}</label>
            <select
              className="pm-select"
              value={chat.live_delegation}
              onChange={(event) => onChatField("live_delegation", event.currentTarget.value as ChatSettings["live_delegation"])}
            >
              {LIVE_DELEGATION_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>
          </div>
          <div className={rowClass(dirty, "live_speech_eagerness")}>
            <label>{labels.lblLiveEagerness}</label>
            <select
              className="pm-select"
              value={chat.live_speech_eagerness}
              onChange={(event) => onChatField("live_speech_eagerness", event.currentTarget.value as ChatSettings["live_speech_eagerness"])}
            >
              {LIVE_EAGERNESS_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>
          </div>
          <div className={rowClass(dirty, "live_idle_timeout_s")}>
            <label>{labels.lblLiveIdle}</label>
            <select
              className="pm-select"
              value={String(chat.live_idle_timeout_s || 0)}
              onChange={(event) => onChatField("live_idle_timeout_s", Number(event.currentTarget.value))}
            >
              <option value="0">{labels.optLiveIdleOff}</option>
              {[5, 10, 15, 20, 30, 45, 60].map((seconds) => (
                <option key={seconds} value={String(seconds)}>{seconds}s</option>
              ))}
            </select>
          </div>
        </ChatGroup>
      ) : null}

      <ChatGroup title={labels.secPlanner}>
        <div className={rowClass(dirty, "planner_router")}>
          <label>{labels.lblPlannerProvider}</label>
          <select
            className="pm-select"
            value={chat.planner_router}
            disabled={!chat.planner_enabled}
            onChange={(event) => onChatField("planner_router", event.currentTarget.value)}
          >
            <option value="">{labels.optInheritFromChat}</option>
            {routerOptions.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </div>
        <div className={rowClass(dirty, "planner_model")}>
          <label>{labels.lblPlannerModel}</label>
          <div className="pm-input-row">
            <ModelStringTypeahead
              value={chat.planner_model}
              onChange={(value) => onChatField("planner_model", value)}
              options={plannerModelOptions}
              placeholder={chat.planner_model ? "" : labels.optInheritFromChat}
              disabled={!chat.planner_enabled}
            />
            {renderRefreshButton("planner")}
          </div>
        </div>
      </ChatGroup>

      <ChatGroup title={labels.secSecurityAgent}>
        <div className={rowClass(dirty, "security_router")}>
          <label>{labels.lblSecurityProvider}</label>
          <select
            className="pm-select"
            value={chat.security_router}
            onChange={(event) => onChatField("security_router", event.currentTarget.value)}
          >
            <option value="">{labels.optInheritFromPlanner}</option>
            {routerOptions.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </div>
        <div className={rowClass(dirty, "security_model")}>
          <label>{labels.lblSecurityModel}</label>
          <div className="pm-input-row">
            <ModelStringTypeahead
              value={chat.security_model}
              onChange={(value) => onChatField("security_model", value)}
              options={securityModelOptions}
              placeholder={chat.security_model ? "" : labels.optInheritFromPlanner}
            />
            {renderRefreshButton("security")}
          </div>
        </div>
      </ChatGroup>

      <ChatGroup title={labels.secImage}>
        <ChatSubgroup title={labels.secImageGeneration}>
          <div className={rowClass(dirty, "image_provider")}>
            <label>{labels.lblImageProvider}</label>
            <select
              className="pm-select"
              value={chat.image_provider}
              onChange={(event) => {
                const provider = event.currentTarget.value;
                onChatField("image_provider", provider);
                if (provider === "replicate" && chat.image_model) onResolveReplicateCollectionFromModel("image", chat.image_model);
              }}
            >
              {localMediaProviders.length > 0 && (
                <optgroup label="Local">
                  {localMediaProviders.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </optgroup>
              )}
              <optgroup label="Cloud">
                {imageCloudProviders.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
              </optgroup>
            </select>
          </div>
          {chat.image_provider === "replicate" ? replicateCollectionSelect("image") : null}
          <div className={rowClass(dirty, "image_model")}>
            <label>{labels.lblImageModel}</label>
            <div className="pm-input-row">
              <ModelStringTypeahead
                value={chat.image_model}
                onChange={(value) => {
                  onChatField("image_model", value);
                  if (chat.image_provider === "replicate") onResolveReplicateCollectionFromModel("image", value);
                }}
                options={imageModelOptions}
              />
              {renderRefreshButton("image")}
            </div>
          </div>
        </ChatSubgroup>
        <ChatSubgroup title={labels.secImageVision}>
          <div className={rowClass(dirty, "image_recognition_provider")}>
            <label>{labels.lblRecognitionProvider}</label>
            <select
              className="pm-select"
              value={chat.image_recognition_provider}
              onChange={(event) => {
                const provider = event.currentTarget.value;
                onChatField("image_recognition_provider", provider);
                if (provider === "replicate" && chat.image_recognition_model) onResolveReplicateCollectionFromModel("vision", chat.image_recognition_model);
              }}
            >
              {localMediaProviders.length > 0 && (
                <optgroup label="Local">
                  {localMediaProviders.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </optgroup>
              )}
              <optgroup label="Cloud">
                {visionCloudProviders.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
              </optgroup>
            </select>
          </div>
          {chat.image_recognition_provider === "replicate" ? replicateCollectionSelect("vision") : null}
          <div className={rowClass(dirty, "image_recognition_model")}>
            <label>{labels.lblRecognitionModel}</label>
            <div className="pm-input-row">
              <ModelStringTypeahead
                value={chat.image_recognition_model}
                onChange={(value) => {
                  onChatField("image_recognition_model", value);
                  if (chat.image_recognition_provider === "replicate") onResolveReplicateCollectionFromModel("vision", value);
                }}
                options={visionModelOptions}
              />
              {renderRefreshButton("vision")}
            </div>
          </div>
        </ChatSubgroup>
      </ChatGroup>

      {videoAvailable ? (
      <ChatGroup title={labels.secVideo}>
        <div className={rowClass(dirty, "video_provider")}>
          <label>{labels.lblVideoProvider}</label>
          <select
            className="pm-select"
            value={chat.video_provider}
            onChange={(event) => {
              const provider = event.currentTarget.value;
              onChatField("video_provider", provider);
              if (provider === "replicate" && chat.video_model) onResolveReplicateCollectionFromModel("video", chat.video_model);
            }}
          >
            {localMediaProviders.length > 0 && (
              <optgroup label="Local">
                {localMediaProviders.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </optgroup>
            )}
            <optgroup label="Cloud">
              {videoCloudProviders.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}
            </optgroup>
          </select>
        </div>
        {chat.video_provider === "replicate" ? replicateCollectionSelect("video") : null}
        <div className={rowClass(dirty, "video_model")}>
          <label>{labels.lblVideoModel}</label>
          <div className="pm-input-row">
            <ModelStringTypeahead
              value={chat.video_model}
              onChange={(value) => {
                onChatField("video_model", value);
                if (chat.video_provider === "replicate") onResolveReplicateCollectionFromModel("video", value);
              }}
              options={videoModelOptions}
            />
            {renderRefreshButton("video")}
          </div>
        </div>
      </ChatGroup>
      ) : null}

      <ChatGroup title={labels.secOcr}>
        <div className={rowClass(dirty, "ocr_provider")}>
          <label>{labels.lblOcrProvider}</label>
          <select
            className="pm-select"
            value={chat.ocr_provider}
            onChange={(event) => onChatField("ocr_provider", event.currentTarget.value)}
          >
            {ocrProviderOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>{opt.label}</option>
            ))}
            {ocrCloudProviders.length > 0 && (
              <optgroup label="Cloud">
                {ocrCloudProviders.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </optgroup>
            )}
          </select>
        </div>
        {chat.ocr_provider ? (
          <div className={rowClass(dirty, "ocr_model")}>
            <label>{labels.lblOcrModel}</label>
            <div className="pm-input-row">
              <ModelStringTypeahead
                value={chat.ocr_model}
                onChange={(value) => onChatField("ocr_model", value)}
                options={ocrModelOptions}
              />
              {renderRefreshButton("ocr")}
            </div>
          </div>
        ) : null}
      </ChatGroup>

      {audioAvailable ? (
      <ChatGroup title={labels.secAudio}>
        <ChatSubgroup title={labels.grpVoiceInput}>
          <div className={rowClass(dirty, "stt_provider")}>
            <label>{labels.lblSttProvider}</label>
            <select className="pm-select" value={chat.stt_provider} onChange={(event) => onChatField("stt_provider", event.currentTarget.value)}>
              {sttProviderOptions.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>
          </div>
          {chat.stt_provider !== "windows" ? (
            <div className={rowClass(dirty, "stt_model")}>
              <label>{labels.lblSttModel}</label>
              <ModelStringTypeahead value={chat.stt_model} onChange={(value) => onChatField("stt_model", value)} options={sttModelOptions} />
            </div>
          ) : null}
        </ChatSubgroup>
        <ChatSubgroup title={labels.grpVoiceOutput}>
          <div className={rowClass(dirty, "tts_provider")}>
            <label>{labels.lblTtsProvider}</label>
            <select className="pm-select" value={chat.tts_provider} onChange={(event) => onChatField("tts_provider", event.currentTarget.value)}>
              {ttsProviderOptions.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>
          </div>
          {chat.tts_provider !== "vibevoice" && chat.tts_provider !== "windows" ? (
            <div className={rowClass(dirty, "tts_model")}>
              <label>{labels.lblTtsModel}</label>
              <ModelStringTypeahead
                value={chat.tts_model}
                onChange={(value) => onChatField("tts_model", value)}
                options={ttsModelOptions}
              />
            </div>
          ) : null}
          {chat.tts_provider !== "vibevoice" ? (
            <div className={rowClass(dirty, "tts_voice_id")}>
              <label>{labels.lblTtsVoice}</label>
              <ModelStringTypeahead
                value={chat.tts_voice_id}
                onChange={(value) => onChatField("tts_voice_id", value)}
                options={ttsVoiceOptions}
                placeholder={chat.tts_provider === "tanit" ? "optional" : undefined}
                disabled={chat.tts_provider !== "elevenlabs" && chat.tts_provider !== "openrouter" && chat.tts_provider !== "openai" && chat.tts_provider !== "windows" && chat.tts_provider !== "tanit"}
              />
            </div>
          ) : null}
          {chat.tts_provider === "vibevoice" ? (
            <>
              <div className={rowClass(dirty, "vibevoice_model")}>
                <label>{labels.lblVibevoiceModel}</label>
                <ModelStringTypeahead
                  value={chat.vibevoice_model}
                  onChange={(value) => onChatField("vibevoice_model", value)}
                  options={[]}
                  placeholder="dist/models/vibevoice-realtime-0.5B-q8_0.gguf"
                />
              </div>
              <div className={rowClass(dirty, "vibevoice_tokenizer")}>
                <label>{labels.lblVibevoiceTokenizer}</label>
                <ModelStringTypeahead
                  value={chat.vibevoice_tokenizer}
                  onChange={(value) => onChatField("vibevoice_tokenizer", value)}
                  options={[]}
                  placeholder="dist/models/tokenizer.gguf"
                />
              </div>
              <div className={rowClass(dirty, "vibevoice_voice")}>
                <label>{labels.lblVibevoiceVoice}</label>
                <ModelStringTypeahead
                  value={chat.vibevoice_voice}
                  onChange={(value) => onChatField("vibevoice_voice", value)}
                  options={VIBEVOICE_VOICE_OPTIONS}
                  placeholder={labels.phVibevoiceVoice}
                />
              </div>
            </>
          ) : null}
        </ChatSubgroup>
      </ChatGroup>
      ) : null}
    </section>
  ) as unknown as ReactElement;
}

export const ChatProviderSettingsPanel = ChatProviderSettingsPanelImpl as unknown as (
  props: ChatProviderSettingsPanelProps,
) => ReactElement;
