/** @jsxImportSource preact */

import { CUSTOM_ENDPOINT_PRESETS, matchCustomEndpointPreset } from "./options";

export type CustomEndpointPresetSelectLabels = {
  lblCustomEndpointPreset: string;
  optCustomEndpointManual: string;
  grpCustomEndpointLocal: string;
  grpCustomEndpointCloud: string;
};

type Props = {
  baseUrl: string;
  labels: CustomEndpointPresetSelectLabels;
  disabled?: boolean;
  dirty?: boolean;
  onSelectUrl: (baseUrl: string) => void;
};

export function CustomEndpointPresetSelect({
  baseUrl,
  labels,
  disabled,
  dirty,
  onSelectUrl,
}: Props) {
  const selected = matchCustomEndpointPreset(baseUrl);
  const local = CUSTOM_ENDPOINT_PRESETS.filter((p) => p.group === "local");
  const cloud = CUSTOM_ENDPOINT_PRESETS.filter((p) => p.group === "cloud");

  return (
    <div className={dirty ? "pm-row is-dirty" : "pm-row"}>
      <label>{labels.lblCustomEndpointPreset}</label>
      <select
        className="pm-select"
        value={selected}
        disabled={disabled}
        onChange={(event) => {
          const preset = CUSTOM_ENDPOINT_PRESETS.find((p) => p.id === event.currentTarget.value);
          if (preset) onSelectUrl(preset.baseUrl);
        }}
      >
        <option value="">{labels.optCustomEndpointManual}</option>
        <optgroup label={labels.grpCustomEndpointLocal}>
          {local.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </optgroup>
        <optgroup label={labels.grpCustomEndpointCloud}>
          {cloud.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </optgroup>
      </select>
    </div>
  );
}
