/**
 * AudioVideoDevicePanel — shared UI for Audio & Video device overrides.
 *
 * Shows dropdowns for audio-input, audio-output, and video-capture device
 * selection, plus an "absent device" policy picker.  Works with any host app
 * that can supply a list of available devices and persist the user selection.
 */

export type DeviceInfo = {
  name: string;
  id?: string;
  is_default?: boolean;
};

export type AudioVideoDeviceSettings = {
  audio_input_device: string;
  audio_output_device: string;
  video_capture_device: string;
  audio_input_source: "mic" | "desktop" | "mix";
  desktop_audio_device: string;
  mic_gain: number;
  desktop_gain: number;
  absent_policy: "fallback_to_default" | "fail";
};

export type AudioVideoDevicePanelLabels = {
  secAudioInputDevice: string;
  secVideoDevice: string;
  lblAudioInputDevice: string;
  lblAudioOutputDevice: string;
  lblAudioInputSource: string;
  lblDesktopAudioDevice: string;
  lblMicGain: string;
  lblDesktopGain: string;
  optAudioSourceMic: string;
  optAudioSourceDesktop: string;
  optAudioSourceMix: string;
  lblVideoCaptureDevice: string;
  lblDeviceAbsentPolicy: string;
  optDeviceAbsentFallback: string;
  optDeviceAbsentFail: string;
  hintDeviceEmpty: string;
  btnRefreshDevices: string;
};

export type AudioVideoDeviceLists = {
  /** Available audio capture (microphone) devices. */
  audio_inputs: DeviceInfo[];
  /** Available audio playback (speaker/headphone) devices. */
  audio_outputs: DeviceInfo[];
  /** Available desktop/system loopback endpoints. */
  desktop_audio_inputs: DeviceInfo[];
  /** Available video capture (camera) devices. */
  video_captures: DeviceInfo[];
};

export type AudioVideoDevicePanelCapabilities = {
  audio?: boolean;
  video?: boolean;
};

type Props = {
  settings: AudioVideoDeviceSettings;
  devices: AudioVideoDeviceLists | null;
  capabilities?: AudioVideoDevicePanelCapabilities;
  busy?: boolean;
  labels: AudioVideoDevicePanelLabels;
  onChange: (next: AudioVideoDeviceSettings) => void;
  onRefresh: () => void;
};

const groupClassName = "mt-2 rounded-[10px] border border-border bg-pane px-2.5 pb-2.5 pt-2";
const groupHeaderClassName = "mb-2 flex items-center justify-between gap-2";
const groupTitleClassName = "m-0 text-[0.92rem] font-semibold";
const subgroupClassName = "mt-2.5 rounded-lg border border-dashed border-border bg-background px-2 pb-1 pt-2";
const subgroupTitleClassName = "mb-1 mt-0 text-[0.83rem] font-semibold text-muted-foreground";

function AbsentPolicySelect({
  value,
  labels,
  busy,
  onChange,
}: {
  value: AudioVideoDeviceSettings["absent_policy"];
  labels: Pick<AudioVideoDevicePanelLabels, "lblDeviceAbsentPolicy" | "optDeviceAbsentFallback" | "optDeviceAbsentFail">;
  busy?: boolean;
  onChange: (v: AudioVideoDeviceSettings["absent_policy"]) => void;
}) {
  return (
    <div className="pm-row">
      <label>{labels.lblDeviceAbsentPolicy}</label>
      <select
        className="pm-select"
        value={value}
        disabled={busy}
        onChange={(e) => onChange(e.target.value as AudioVideoDeviceSettings["absent_policy"])}
      >
        <option value="fallback_to_default">{labels.optDeviceAbsentFallback}</option>
        <option value="fail">{labels.optDeviceAbsentFail}</option>
      </select>
    </div>
  );
}

function DeviceSelect({
  value,
  devices,
  placeholder,
  onChange,
  busy,
}: {
  value: string;
  devices: DeviceInfo[];
  placeholder: string;
  onChange: (v: string) => void;
  busy?: boolean;
}) {
  return (
    <select
      className="pm-select"
      value={value}
      disabled={busy}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{placeholder}</option>
      {devices.map((d) => (
        <option key={d.name} value={d.name}>
          {d.name}
          {d.is_default ? " ★" : ""}
        </option>
      ))}
    </select>
  );
}

export function AudioVideoDevicePanel({
  settings,
  devices,
  capabilities,
  busy,
  labels,
  onChange,
  onRefresh,
}: Props) {
  const showAudio = capabilities?.audio !== false;
  const showVideo = capabilities?.video !== false;
  const audioInputs = devices?.audio_inputs ?? [];
  const audioOutputs = devices?.audio_outputs ?? [];
  const desktopAudioInputs = devices?.desktop_audio_inputs ?? [];
  const videoCaptures = devices?.video_captures ?? [];
  const title = showAudio && showVideo
    ? `${labels.secAudioInputDevice} / ${labels.secVideoDevice}`
    : showAudio
      ? labels.secAudioInputDevice
      : labels.secVideoDevice;

  function set<K extends keyof AudioVideoDeviceSettings>(k: K, v: AudioVideoDeviceSettings[K]) {
    onChange({ ...settings, [k]: v });
  }

  return (
    <div className={groupClassName}>
      <div className={groupHeaderClassName}>
        <h2 className={groupTitleClassName}>{title}</h2>
        <button
          type="button"
          className="btn pm-refresh-btn"
          title={labels.btnRefreshDevices}
          aria-label={labels.btnRefreshDevices}
          disabled={busy}
          onClick={onRefresh}
        >
          ↻
        </button>
      </div>

      {showAudio ? (
        <div className={subgroupClassName}>
          <h3 className={subgroupTitleClassName}>{labels.secAudioInputDevice}</h3>
          <div className="pm-row">
            <label>{labels.lblAudioInputSource}</label>
            <select
              className="pm-select"
              value={settings.audio_input_source}
              disabled={busy}
              onChange={(e) =>
                set("audio_input_source", e.target.value as AudioVideoDeviceSettings["audio_input_source"])
              }
            >
              <option value="mic">{labels.optAudioSourceMic}</option>
              <option value="desktop">{labels.optAudioSourceDesktop}</option>
              <option value="mix">{labels.optAudioSourceMix}</option>
            </select>
          </div>
          {settings.audio_input_source !== "desktop" ? (
            <div className="pm-row">
              <label>{labels.lblAudioInputDevice}</label>
              <DeviceSelect
                value={settings.audio_input_device}
                devices={audioInputs}
                placeholder={labels.hintDeviceEmpty}
                onChange={(v) => set("audio_input_device", v)}
                busy={busy}
              />
            </div>
          ) : null}
          {settings.audio_input_source !== "mic" ? (
            <div className="pm-row">
              <label>{labels.lblDesktopAudioDevice}</label>
              <DeviceSelect
                value={settings.desktop_audio_device}
                devices={desktopAudioInputs}
                placeholder={labels.hintDeviceEmpty}
                onChange={(v) => set("desktop_audio_device", v)}
                busy={busy}
              />
            </div>
          ) : null}
          {settings.audio_input_source === "mix" ? (
            <div className="pm-row">
              <label>{labels.lblMicGain}</label>
              <input
                className="pm-input"
                type="number"
                min={0}
                max={4}
                step={0.1}
                value={settings.mic_gain}
                disabled={busy}
                onChange={(e) => set("mic_gain", Number(e.target.value))}
              />
            </div>
          ) : null}
          {settings.audio_input_source !== "mic" ? (
            <div className="pm-row">
              <label>{labels.lblDesktopGain}</label>
              <input
                className="pm-input"
                type="number"
                min={0}
                max={4}
                step={0.1}
                value={settings.desktop_gain}
                disabled={busy}
                onChange={(e) => set("desktop_gain", Number(e.target.value))}
              />
            </div>
          ) : null}
          <div className="pm-row">
            <label>{labels.lblAudioOutputDevice}</label>
            <DeviceSelect
              value={settings.audio_output_device}
              devices={audioOutputs}
              placeholder={labels.hintDeviceEmpty}
              onChange={(v) => set("audio_output_device", v)}
              busy={busy}
            />
          </div>
          <AbsentPolicySelect
            value={settings.absent_policy}
            labels={labels}
            busy={busy}
            onChange={(v) => set("absent_policy", v)}
          />
        </div>
      ) : null}

      {showVideo ? (
        <div className={subgroupClassName}>
          <h3 className={subgroupTitleClassName}>{labels.secVideoDevice}</h3>
          <div className="pm-row">
            <label>{labels.lblVideoCaptureDevice}</label>
            <DeviceSelect
              value={settings.video_capture_device}
              devices={videoCaptures}
              placeholder={labels.hintDeviceEmpty}
              onChange={(v) => set("video_capture_device", v)}
              busy={busy}
            />
          </div>
          <AbsentPolicySelect
            value={settings.absent_policy}
            labels={labels}
            busy={busy}
            onChange={(v) => set("absent_policy", v)}
          />
        </div>
      ) : null}
    </div>
  );
}
