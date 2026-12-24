/** @jsxImportSource preact */
// ProviderModelPicker — composited provider select + model typeahead.
//
// Three modes:
//   "router"  — LLM router + model  (e.g. xblox LLM blocks)
//   "stt"     — STT provider + model
//   "tts"     — TTS provider + model + optional voice
//
// Empty string values mean "use the app-level setting" (shown as placeholder).
// All option lists come from options.ts (shared with the settings UI).

import { useMemo } from "preact/hooks";
import type { ReactElement, ReactNode } from "react";

import { ModelStringTypeahead } from "@pm/shared/components/ModelStringTypeahead";
import { VariableSelectRow } from "@pm/shared/customCommands/VariableBuilder";
import type { CommandVariableOption } from "@pm/shared/customCommands/types";
import { Select } from "../Select";
import { useT } from "../../i18n/I18nContext";
import {
  ELEVENLABS_VOICE_OPTIONS,
  ttsVoiceOptions,
  IMAGE_PROVIDER_OPTIONS,
  PDF_OCR_PROVIDER_OPTIONS,
  ROUTER_OPTIONS,
  STT_PROVIDER_OPTIONS,
  TTS_PROVIDER_OPTIONS,
  VIDEO_PROVIDER_OPTIONS,
  VISION_PROVIDER_OPTIONS,
  imageModelOptions,
  sttModelOptions,
  ttsModelOptions,
  videoModelOptions,
  visionModelOptions,
  type ProviderOption,
} from "./options";
import { filterProvidersForBuild } from "./providerGate";

export type ProviderPickerMode = "router" | "stt" | "tts" | "image" | "vision" | "video" | "ocr";

export type ProviderModelPickerProps = {
  mode: ProviderPickerMode;
  /** Currently-selected provider / router id. Empty = "inherit from settings". */
  providerValue: string;
  /** Currently-selected model id. Empty = "inherit from settings". */
  modelValue: string;
  /** TTS-only: voice id. Empty = "inherit from settings". */
  voiceValue?: string;
  onProviderChange: (v: string) => void;
  onModelChange: (v: string) => void;
  onVoiceChange?: (v: string) => void;
  variables?: CommandVariableOption[];
  /**
   * Optional override for model typeahead options, fetched dynamically by the host
   * from block param metadata (dyn.kind === "options_list"). When provided, replaces
   * the static model option list from options.ts.
   */
  dynamicModelOptions?: ProviderOption[];
  /** TTS voice list from the block's voice param (providers.tts.voices.{model}). */
  dynamicVoiceOptions?: ProviderOption[];
  /**
   * Optional override for the provider select, fetched from a C++ `options_path`
   * (e.g. providers.tts). Already compile-gated; APP_FEATURES is applied again
   * as a last resort so standalone / stale lists still match the current SKU.
   */
  dynamicProviderOptions?: ProviderOption[];
  /**
   * Optional slot rendered between the provider select and the model typeahead.
   * Use for provider-context controls like a collection/sub-category select.
   * The host passes this based on declarative param metadata — no provider-specific
   * knowledge required in this component.
   */
  midSlot?: ReactNode;
  /** Inline style passed to the wrapping <div>. */
  style?: Record<string, string>;
  className?: string;
};

export function ProviderModelPicker({
  mode,
  providerValue,
  modelValue,
  voiceValue = "",
  onProviderChange,
  onModelChange,
  onVoiceChange,
  variables,
  dynamicModelOptions,
  dynamicVoiceOptions,
  dynamicProviderOptions,
  midSlot,
  style,
  className,
}: ProviderModelPickerProps): ReactElement {
  const tr = useT();
  const providerOptions = useMemo(() => {
    const raw = dynamicProviderOptions
      ?? (mode === "router" ? ROUTER_OPTIONS
        : mode === "stt"    ? STT_PROVIDER_OPTIONS
        : mode === "tts"    ? TTS_PROVIDER_OPTIONS
        : mode === "image"  ? IMAGE_PROVIDER_OPTIONS
        : mode === "video"  ? VIDEO_PROVIDER_OPTIONS
        : mode === "ocr"    ? PDF_OCR_PROVIDER_OPTIONS
        :                     VISION_PROVIDER_OPTIONS);
    return filterProvidersForBuild(raw);
  }, [dynamicProviderOptions, mode]);

  const staticModelOptions = useMemo(() => {
    if (mode === "router") return [];
    if (mode === "stt")    return sttModelOptions(providerValue || "tanit");
    if (mode === "tts")    return ttsModelOptions(providerValue || "tanit");
    if (mode === "image")  return imageModelOptions(providerValue || "tanit");
    if (mode === "video")  return videoModelOptions(providerValue || "tanit");
    if (mode === "ocr")    return [];
    return visionModelOptions(providerValue || "tanit");
  }, [mode, providerValue]);

  const modelOptions = dynamicModelOptions ?? staticModelOptions;

  const providerPlaceholder =
    mode === "router" ? tr.providerRouterFromSettings :
    mode === "stt"    ? tr.providerSttFromSettings :
    mode === "tts"    ? tr.providerTtsFromSettings :
    mode === "image"  ? tr.providerImageFromSettings :
    mode === "video"  ? tr.providerVideoFromSettings :
    mode === "ocr"    ? tr.providerOcrFromSettings :
                        tr.providerVisionFromSettings;

  const modelPlaceholder = tr.providerModelFromSettings;

  const showVoice = (mode === "tts") && onVoiceChange !== undefined;

  const providerSelectOptions = [
    { value: "", label: providerPlaceholder },
    ...(providerOptions as ProviderOption[]).map((o) => ({ value: o.id, label: o.label })),
  ];
  const providerField = mode === "router" ? "router" : "provider";

  return (
    <div className={`pm-provider-picker${className ? ` ${className}` : ""}`} style={style}>
      <VariableSelectRow
        value={providerValue}
        variables={variables}
        onChange={onProviderChange}
        fieldName={providerField}
        label="Provider"
      >
        <Select
          value={providerValue}
          options={providerSelectOptions}
          onChange={onProviderChange}
          searchable
        />
      </VariableSelectRow>
      {midSlot}
      <VariableSelectRow
        value={modelValue}
        variables={variables}
        onChange={onModelChange}
        fieldName="model"
        label="Model"
      >
        <ModelStringTypeahead
          value={modelValue}
          options={modelOptions}
          onChange={onModelChange}
          placeholder={modelPlaceholder}
          className="pm-typeahead"
        />
      </VariableSelectRow>
      {showVoice ? (
        <VariableSelectRow
          value={voiceValue}
          variables={variables}
          onChange={onVoiceChange!}
          fieldName="voice"
          label="Voice"
        >
          <ModelStringTypeahead
            value={voiceValue}
            options={
              dynamicVoiceOptions?.length
                ? dynamicVoiceOptions
                : (providerValue === "openrouter"
                    ? ttsVoiceOptions("openrouter", modelValue)
                    : ELEVENLABS_VOICE_OPTIONS)
            }
            onChange={onVoiceChange!}
            placeholder={tr.providerVoiceFromSettings}
            className="pm-typeahead"
          />
        </VariableSelectRow>
      ) : null}
    </div>
  ) as unknown as ReactElement;
}
