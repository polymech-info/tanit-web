/** @jsxImportSource preact */
// LlmAgentPicker — preset + router + model dropdowns for the LLM agent block.
//
// These are the real llm block ParamDefs (`preset`, `router`, `model`). Option
// lists are passed in (useLlmCatalog / host RPC). Empty = inherit from the
// chosen preset or App Settings. ✦ / From Variable bind those same field names.

import type { ComponentChildren } from "preact";
import type { ReactElement } from "react";

import { ModelStringTypeahead } from "@pm/shared/components/ModelStringTypeahead";
import { VariableBuilderButton } from "@pm/shared/customCommands/VariableBuilder";
import type { CommandVariableOption } from "@pm/shared/customCommands/types";
import { Select } from "../Select";
import { useT } from "../../i18n/I18nContext";
import { ROUTER_OPTIONS } from "./options";
import type { ChatPreset, LlmModelOption } from "./llmCatalog";

export type LlmAgentPickerProps = {
  preset: string;
  router: string;
  model: string;
  presets: ChatPreset[];
  modelOptions: LlmModelOption[];
  onPresetChange: (v: string) => void;
  onRouterChange: (v: string) => void;
  onModelChange: (v: string) => void;
  variables?: CommandVariableOption[];
  style?: Record<string, string>;
  className?: string;
};

function withCurrentOption(options: { value: string; label: string }[], value: string) {
  if (!value || options.some((option) => option.value === value)) return options;
  return [...options, { value, label: value }];
}

function VariableRow({
  fieldName,
  label,
  value,
  variables,
  onChange,
  children,
}: {
  fieldName: string;
  label: string;
  value: string;
  variables?: CommandVariableOption[];
  onChange: (value: string) => void;
  children: ComponentChildren;
}) {
  return (
    <div className="pm-variable-field pm-variable-field--select">
      {children}
      <VariableBuilderButton
        value={value}
        variables={variables}
        onChange={onChange}
        fieldName={fieldName}
        label={label}
        sourceValue={value}
      />
    </div>
  );
}

export function LlmAgentPicker({
  preset,
  router,
  model,
  presets,
  modelOptions,
  onPresetChange,
  onRouterChange,
  onModelChange,
  variables,
  style,
  className,
}: LlmAgentPickerProps): ReactElement {
  const tr = useT();

  const presetOptions = withCurrentOption([
    { value: "", label: tr.llmDefaultPreset },
    ...presets.map((p) => ({
      value: p.name,
      label: p.isDefault ? `${p.name} (default)` : p.name,
    })),
  ], preset);

  const routerSelectOptions = withCurrentOption([
    { value: "", label: tr.llmRouterFromPresetSettings },
    ...ROUTER_OPTIONS.map((o) => ({ value: o.id, label: o.label })),
  ], router);

  return (
    <div className={`pm-provider-picker pm-llm-agent-picker${className ? ` ${className}` : ""}`} style={style}>
      <VariableRow fieldName="preset" label="Preset" value={preset} variables={variables} onChange={onPresetChange}>
        <Select value={preset} options={presetOptions} onChange={onPresetChange} searchable />
      </VariableRow>
      <VariableRow fieldName="router" label="Router" value={router} variables={variables} onChange={onRouterChange}>
        <Select value={router} options={routerSelectOptions} onChange={onRouterChange} searchable />
      </VariableRow>
      <VariableRow fieldName="model" label="Model" value={model} variables={variables} onChange={onModelChange}>
        <ModelStringTypeahead
          value={model}
          options={modelOptions}
          onChange={onModelChange}
          placeholder={tr.llmModelFromPresetSettings}
          className="pm-typeahead"
        />
      </VariableRow>
    </div>
  ) as unknown as ReactElement;
}
