/**
 * Voice Command Center options — appended to the Audio & Video settings page
 * when APP_FEATURES.FEATURE_VOICE_COMMANDS is on.
 */

import { ModelStringTypeahead, type ModelStringOption } from "./ModelStringTypeahead";
import type { DeviceInfo } from "./AudioVideoDevicePanel";
import { Checkbox } from "./ui/checkbox";

export type VoiceCommandSettings = {
  enabled: boolean;
  wake_phrase: string;
  route: "trigger" | "agent";
  filter: "auto" | "off" | "deepfilter" | "gtcrn";
  filter_model: string;
  post_filter: boolean;
  filter_blend: number;
  provider: string;
  model: string;
  language: string;
  backend: "gpu" | "cpu";
  audio_input_device: string;
};

export const DEFAULT_VOICE_COMMAND_SETTINGS: VoiceCommandSettings = {
  enabled: true,
  wake_phrase: "Tanit",
  route: "trigger",
  filter: "auto",
  filter_model: "",
  post_filter: false,
  filter_blend: 1,
  provider: "",
  model: "",
  language: "auto",
  backend: "gpu",
  audio_input_device: "",
};

export type VoiceSttProviderOption = { id: string; label: string };

export type VoiceCommandSettingsLabels = {
  secVoiceCommands: string;
  descVoiceCommands: string;
  lblVoiceCommandsEnabled: string;
  lblVoiceWakePhrase: string;
  hintVoiceWakePhrase: string;
  lblVoiceAudioInputDevice: string;
  hintVoiceAudioInputFallback: string;
  lblVoiceRoute: string;
  optVoiceRouteTrigger: string;
  optVoiceRouteAgent: string;
  lblVoiceFilter: string;
  optVoiceFilterAuto: string;
  optVoiceFilterOff: string;
  optVoiceFilterDeepfilter: string;
  optVoiceFilterGtcrn: string;
  lblVoiceFilterModel: string;
  lblVoicePostFilter: string;
  lblVoiceFilterBlend: string;
  hintVoiceFilterBlend: string;
  lblSttProvider: string;
  lblSttModel: string;
  optVoiceSttDefault: string;
  lblVoiceLanguage: string;
  lblVoiceBackend: string;
  hintVoiceBackend: string;
  optVoiceBackendGpu: string;
  optVoiceBackendCpu: string;
};

type Props = {
  settings: VoiceCommandSettings;
  busy?: boolean;
  audioInputs?: DeviceInfo[];
  fallbackInputDevice?: string;
  sttProviderOptions?: VoiceSttProviderOption[];
  sttModelOptions?: ModelStringOption[];
  deepFilterAvailable?: boolean;
  gtcrnAvailable?: boolean;
  labels: VoiceCommandSettingsLabels;
  onChange: (next: VoiceCommandSettings) => void;
};

const groupClassName = "mt-2 rounded-[10px] border border-border bg-pane px-2.5 pb-2.5 pt-2";
const groupTitleClassName = "m-0 text-[0.92rem] font-semibold";
const groupDescClassName = "mt-1 mb-2 text-[0.8rem] text-muted-foreground";

export function normalizeVoiceCommandSettings(
  value: Partial<VoiceCommandSettings> | null | undefined,
): VoiceCommandSettings {
  const route = value?.route === "agent" ? "agent" : "trigger";
  const filter =
    value?.filter === "off" || value?.filter === "deepfilter" || value?.filter === "gtcrn"
      ? value.filter
      : "auto";
  const rawBlend = value?.filter_blend;
  const filter_blend =
    typeof rawBlend === "number" && Number.isFinite(rawBlend)
      ? Math.min(1, Math.max(0, rawBlend))
      : 1;
  return {
    enabled: value?.enabled !== false,
    wake_phrase: value?.wake_phrase == null
      ? DEFAULT_VOICE_COMMAND_SETTINGS.wake_phrase
      : value.wake_phrase.trim(),
    route,
    filter,
    filter_model: value?.filter_model ?? "",
    post_filter: !!value?.post_filter,
    filter_blend,
    provider: value?.provider ?? "",
    model: value?.model ?? "",
    language: value?.language?.trim() || "auto",
    backend: value?.backend === "cpu" ? "cpu" : "gpu",
    audio_input_device: value?.audio_input_device ?? "",
  };
}

export function VoiceCommandSettingsPanel({
  settings,
  busy,
  audioInputs = [],
  fallbackInputDevice = "",
  sttProviderOptions = [],
  sttModelOptions = [],
  deepFilterAvailable = false,
  gtcrnAvailable = false,
  labels,
  onChange,
}: Props) {
  function set<K extends keyof VoiceCommandSettings>(k: K, v: VoiceCommandSettings[K]) {
    onChange({ ...settings, [k]: v });
  }

  const deviceFallback = fallbackInputDevice
    ? `${labels.hintVoiceAudioInputFallback} (${fallbackInputDevice})`
    : labels.hintVoiceAudioInputFallback;
  const filterValue =
    (settings.filter === "gtcrn" && !gtcrnAvailable)
    || (settings.filter === "deepfilter" && !deepFilterAvailable)
      ? "auto"
      : settings.filter;

  const localWhisper =
    !settings.provider || settings.provider.toLowerCase() === "whisper";

  return (
    <div className={groupClassName}>
      <h2 className={groupTitleClassName}>{labels.secVoiceCommands}</h2>
      <p className={groupDescClassName}>{labels.descVoiceCommands}</p>
      <label className="pm-custom-check-field mt-2.5">
        <Checkbox
          checked={settings.enabled}
          disabled={busy}
          onCheckedChange={(value) => set("enabled", value === true)}
        />
        <span>{labels.lblVoiceCommandsEnabled}</span>
      </label>
      <div className="pm-row">
        <label>{labels.lblVoiceWakePhrase}</label>
        <input
          className="pm-input"
          type="text"
          value={settings.wake_phrase}
          disabled={busy || !settings.enabled}
          placeholder={labels.hintVoiceWakePhrase}
          onChange={(e) => set("wake_phrase", e.target.value)}
        />
      </div>
      <div className="pm-row">
        <label>{labels.lblVoiceAudioInputDevice}</label>
        <select
          className="pm-select"
          value={settings.audio_input_device}
          disabled={busy || !settings.enabled}
          onChange={(e) => set("audio_input_device", e.target.value)}
        >
          <option value="">{deviceFallback}</option>
          {audioInputs.map((d) => (
            <option key={d.name} value={d.name}>
              {d.name}
              {d.is_default ? " ★" : ""}
            </option>
          ))}
        </select>
      </div>
      <div className="pm-row">
        <label>{labels.lblSttProvider}</label>
        <select
          className="pm-select"
          value={settings.provider}
          disabled={busy || !settings.enabled}
          onChange={(e) => set("provider", e.target.value)}
        >
          <option value="">{labels.optVoiceSttDefault}</option>
          {sttProviderOptions.map((option) => (
            <option key={option.id} value={option.id}>{option.label}</option>
          ))}
        </select>
      </div>
      <div className="pm-row">
        <label>{labels.lblSttModel}</label>
        <ModelStringTypeahead
          value={settings.model}
          options={sttModelOptions}
          onChange={(model) => set("model", model)}
          disabled={busy || !settings.enabled}
          placeholder={labels.optVoiceSttDefault}
        />
      </div>
      <div className="pm-row">
        <label>{labels.lblVoiceBackend}</label>
        <select
          className="pm-select"
          value={settings.backend}
          disabled={busy || !settings.enabled || !localWhisper}
          title={labels.hintVoiceBackend}
          onChange={(e) => set("backend", e.target.value as VoiceCommandSettings["backend"])}
        >
          <option value="gpu">{labels.optVoiceBackendGpu}</option>
          <option value="cpu">{labels.optVoiceBackendCpu}</option>
        </select>
      </div>
      <div className="pm-row">
        <label>{labels.lblVoiceRoute}</label>
        <select
          className="pm-select"
          value={settings.route}
          disabled={busy || !settings.enabled}
          onChange={(e) => set("route", e.target.value as VoiceCommandSettings["route"])}
        >
          <option value="trigger">{labels.optVoiceRouteTrigger}</option>
          <option value="agent">{labels.optVoiceRouteAgent}</option>
        </select>
      </div>
      <div className="pm-row">
        <label>{labels.lblVoiceFilter}</label>
        <select
          className="pm-select"
          value={filterValue}
          disabled={busy || !settings.enabled}
          onChange={(e) => set("filter", e.target.value as VoiceCommandSettings["filter"])}
        >
          <option value="auto">{labels.optVoiceFilterAuto}</option>
          <option value="off">{labels.optVoiceFilterOff}</option>
          {deepFilterAvailable ? (
            <option value="deepfilter">{labels.optVoiceFilterDeepfilter}</option>
          ) : null}
          {gtcrnAvailable ? (
            <option value="gtcrn">{labels.optVoiceFilterGtcrn}</option>
          ) : null}
        </select>
      </div>
      <div className="pm-row">
        <label>{labels.lblVoiceFilterModel}</label>
        <input
          className="pm-input"
          type="text"
          value={settings.filter_model}
          disabled={busy || !settings.enabled || settings.filter === "off"}
          onChange={(e) => set("filter_model", e.target.value)}
        />
      </div>
      <label
        className={`pm-custom-check-field mt-2.5${
          busy || !settings.enabled || settings.filter === "off" || settings.filter === "gtcrn"
            ? " opacity-50"
            : ""
        }`}
      >
        <Checkbox
          checked={settings.post_filter}
          disabled={busy || !settings.enabled || settings.filter === "off" || settings.filter === "gtcrn"}
          onCheckedChange={(value) => set("post_filter", value === true)}
        />
        <span>{labels.lblVoicePostFilter}</span>
      </label>
      <div className="pm-row">
        <label>{labels.lblVoiceFilterBlend}</label>
        <input
          className="pm-input"
          type="number"
          min={0}
          max={1}
          step={0.05}
          value={settings.filter_blend}
          disabled={busy || !settings.enabled || settings.filter === "off"}
          title={labels.hintVoiceFilterBlend}
          onChange={(e) => {
            const n = Number(e.target.value);
            set(
              "filter_blend",
              Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1,
            );
          }}
        />
      </div>
      <div className="pm-row">
        <label>{labels.lblVoiceLanguage}</label>
        <input
          className="pm-input"
          type="text"
          value={settings.language}
          disabled={busy || !settings.enabled}
          onChange={(e) => set("language", e.target.value)}
        />
      </div>
    </div>
  );
}
