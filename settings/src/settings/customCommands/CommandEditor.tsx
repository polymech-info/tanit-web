import React, { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  LlmAgentPicker,
  ProviderModelPicker,
  useLlmCatalog,
  type LlmRpc,
  type ProviderPickerMode,
} from "@pm/shared/components/provider";
import type {
  AppCommandOption,
  CliCommandOption,
  CliHelpOption,
  CliHelpSchema,
  CommandVariableOption,
  CustomCommandItem,
  CustomCommandOption,
  CustomCommandProviderDefaults,
  CustomCommandProviderScope,
  ExplorerFileType,
  SetVariableUserData,
  TablerIconOption,
} from "./types";
import {
  argsText,
  builtinCliCommandId,
  defaultAppCommandId,
  defaultCliCommandId,
  fromArgsText,
  settingsCommandActionKind,
  sortCommandOptionsByGroup,
  withCliCommandGroups,
} from "./helpers";
import { cloneExtensionMaps } from "@pm/shared/customCommands/extensionMaps";
import { isChatWebEnabled, isSchedulerEnabled, isVoiceCommandsEnabled } from "@pm/shared/settings/featurePolicy";
import { ScheduleCard, scheduleSearchTerms } from "@pm/shared/components/customCommands/schedule/ScheduleCard";
import { CheckRow, CollapsibleEditorSection, EditorSubhead, FieldRow, PickerIconBtn, SelectField, editorSearchMatches, normalizeEditorSearch } from "./FormControls";
import { CommandNotifyFields, CommandRunOptionsFields, commandProcessActionKind, commandRunOptionsSearchTerms } from "./CommandRunOptionsFields";
import { CommandExtensionMapsSection } from "./CommandExtensionMapsSection";
import { CommandMetadataSection } from "./CommandMetadataSection";
import { ColorPicker, IconPicker } from "./Pickers";
import { VariableInputField, VariableTextField } from "@pm/shared/components/VariableFields";
import { ShortcutInput } from "@pm/shared/components/ShortcutInput";
import { Checkbox } from "@/components/ui/checkbox";
import { FilePenLine } from "lucide-react";
import { XbloxVariablesEditor } from "@pm/shared/xblox/VariablesEditor";
import {
  ManifestParamFields,
  applyManifestParamPatch,
  manifestValuesFromCommand,
} from "@pm/shared/xblox/ManifestParamFields";
import { useT, type Translation } from "@/i18n/I18nContext";
import { CliOptionField } from "@pm/shared/customCommands/CliOptionField";
import {
  XBLOX_SCRIPT_COMMAND,
  XBLOX_SCRIPT_RUN_ARGS,
  getOptionValue,
  getOptionValues,
  getPositionalArgsText,
  getScalarPositionalValue,
  humanizeOptionLabel,
  optionFieldLabel,
  inferCliProviderPicker,
  inferProviderScope,
  isRepeatablePathOption,
  isXbloxScriptCommand,
  loadXbloxUiOptions,
  normalizedOptionName,
  optionPathKind,
  optionPrimaryName,
  optionValueIsSet,
  positionalPickerKind,
  scalarPositionalOptions,
  replaceSubcommandPath,
  resolveCliChoiceLabel,
  schemaKeyForArgs,
  setOptionValue,
  setPositionalArgsText,
  setScalarPositionalValue,
  setXbloxScopeArgsFromJson,
  setXbloxScriptPath,
  subcommandPathOptions,
  xbloxContextEditorValue,
  xbloxDialogParameterNames,
  xbloxScriptPath,
  xbloxVariableParams,
  summarizeXbloxScriptInfo,
  type PathPickKind,
  type XbloxScriptInfo,
} from "@pm/shared/customCommands/cliArgs";

export {
  isXbloxScriptCommand,
  loadXbloxUiOptions,
  schemaKeyForArgs,
  setXbloxScopeArgsFromJson,
  summarizeXbloxScriptInfo,
  xbloxContextEditorValue,
  xbloxDialogParameterNames,
  xbloxScriptPath,
  xbloxVariableParams,
  type XbloxScriptInfo,
};

const EXPLORER_FILE_TYPES: ExplorerFileType[] = ["image", "video", "audio", "text", "folder"];

function explorerFileTypeLabel(tr: Translation, ft: ExplorerFileType): string {
  switch (ft) {
    case "image": return tr.cmdFtImages;
    case "video": return tr.cmdFtVideo;
    case "audio": return tr.cmdFtAudio;
    case "text": return tr.cmdFtText;
    case "folder": return tr.cmdFtFolders;
  }
}

/** "Any" = absent/empty mask (registers on all Explorer targets, today's default). */
function ExplorerFileTypeChips({
  tr,
  value,
  onChange,
  description,
}: {
  tr: Translation;
  value: ExplorerFileType[] | undefined;
  onChange: (next: ExplorerFileType[] | undefined) => void;
  description?: string;
}) {
  const selected = Array.isArray(value) ? value.filter((v) => EXPLORER_FILE_TYPES.includes(v)) : [];
  const isAny = selected.length === 0;
  const chipClassName = (active: boolean) =>
    `inline-flex h-7 cursor-pointer items-center rounded-full border px-3 text-xs transition-colors focus-visible:outline-none  ${
      active
        ? "border-primary bg-primary text-primary-foreground"
        : "border-border bg-background text-muted-foreground hover:border-primary/60 hover:bg-accent hover:text-accent-foreground"
    }`;
  const toggle = (ft: ExplorerFileType) => {
    const next = selected.includes(ft) ? selected.filter((v) => v !== ft) : [...selected, ft];
    // Empty selection or all types selected → store undefined ("any").
    onChange(next.length === 0 || next.length === EXPLORER_FILE_TYPES.length ? undefined : next);
  };
  return (
    <div className="pm-custom-field wide">
      <label>{tr.cmdLblExplorerFileTypes}</label>
      {description ? <small className="pm-custom-help">{description}</small> : null}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          className={chipClassName(isAny)}
          aria-pressed={isAny}
          onClick={() => onChange(undefined)}
        >
          {tr.cmdFtAny}
        </button>
        {EXPLORER_FILE_TYPES.map((ft) => (
          <button
            key={ft}
            type="button"
            className={chipClassName(selected.includes(ft))}
            aria-pressed={selected.includes(ft)}
            onClick={() => toggle(ft)}
          >
            {explorerFileTypeLabel(tr, ft)}
          </button>
        ))}
      </div>
    </div>
  );
}


function cliPickerMode(kind: ReturnType<typeof inferCliProviderPicker>): ProviderPickerMode {
  if (kind === "vision") return "vision";
  if (kind === "stt") return "stt";
  if (kind === "tts") return "tts";
  if (kind === "ocr") return "ocr";
  if (kind === "llm") return "router";
  return "image";
}

function toPickerOptions(options?: CustomCommandOption[]) {
  if (!options?.length) return undefined;
  return options.map((option) => ({ id: option.id, label: option.label || option.id }));
}

function CliLlmArgsPicker({
  llmRpc,
  preset,
  router,
  model,
  fallbackModels,
  variableOptions,
  onPresetChange,
  onRouterChange,
  onModelChange,
}: {
  llmRpc: LlmRpc;
  preset: string;
  router: string;
  model: string;
  fallbackModels?: CustomCommandOption[];
  variableOptions?: CommandVariableOption[];
  onPresetChange: (value: string) => void;
  onRouterChange: (value: string) => void;
  onModelChange: (value: string) => void;
}) {
  const { presets, routerModels, ensureRouterModels } = useLlmCatalog(llmRpc);
  const presetRouter = useMemo(
    () => presets.find((item) => item.name === preset || item.id === preset)?.router ?? "",
    [presets, preset],
  );
  const effectiveRouter = router || presetRouter;
  useEffect(() => {
    if (effectiveRouter) ensureRouterModels(effectiveRouter);
  }, [effectiveRouter, ensureRouterModels]);
  const live = effectiveRouter ? routerModels[effectiveRouter] : undefined;
  const modelOptions = live?.length
    ? live
    : (toPickerOptions(fallbackModels) || []);
  return (
    <LlmAgentPicker
      preset={preset}
      router={router}
      model={model}
      presets={presets}
      modelOptions={modelOptions}
      variables={variableOptions}
      onPresetChange={onPresetChange}
      onRouterChange={onRouterChange}
      onModelChange={onModelChange}
    />
  );
}

function cliFillHint(option: CliHelpOption) {
  const fill = (option.default || "").trim();
  const typeName = (option.typeName || "").trim();
  if (!fill || fill.toUpperCase() === typeName.toUpperCase()) return "";
  if (/^(PATH|TEXT|NUMBER|FLOAT|BOOL|FILE|INT|UINT)$/i.test(fill)) return "";
  return fill;
}

function positionalSummary(options: CliHelpOption[], tr: Translation) {
  return options.map((option) => {
    const required = option.required ? ` ${tr.cmdRequiredSuffix}` : "";
    const count = option.expectedMax < 0 || option.allowExtraArgs ? "..." : option.expectedMax > 1 ? ` x${option.expectedMax}` : "";
    return `${option.name || tr.cmdLblPositionals}${count}${required}`;
  }).join(", ");
}

export function CliArgsFields({
  baseCommand,
  schemaKey,
  schemas,
  schema,
  args,
  providerOptions,
  modelOptionsByProvider,
  scopedModelOptionsByProvider,
  routerOptions,
  routerModelOptionsByProvider,
  providerDefaults,
  variableOptions,
  llmRpc,
  variant = "editor",
  settingsQuery = "",
  showSetArgsOnly = false,
  onPickPath,
  onChange,
}: {
  baseCommand: string;
  schemaKey: string;
  schemas: Record<string, CliHelpSchema>;
  schema?: CliHelpSchema;
  args?: string[];
  providerOptions?: CustomCommandOption[];
  modelOptionsByProvider?: Record<string, CustomCommandOption[]>;
  scopedModelOptionsByProvider?: Partial<Record<CustomCommandProviderScope, Record<string, CustomCommandOption[]>>>;
  routerOptions?: CustomCommandOption[];
  routerModelOptionsByProvider?: Record<string, CustomCommandOption[]>;
  providerDefaults?: CustomCommandProviderDefaults;
  variableOptions?: CommandVariableOption[];
  llmRpc?: LlmRpc;
  variant?: "editor" | "dialog";
  settingsQuery?: string;
  showSetArgsOnly?: boolean;
  onPickPath?: (kind: PathPickKind) => Promise<string | undefined>;
  onChange: (args: string[]) => void;
}) {
  const tr = useT();
  const searching = normalizeEditorSearch(settingsQuery).length > 0;
  const filteringSetOnly = showSetArgsOnly;
  const editable = (schema?.options || []).filter((option) =>
    !option.positional &&
    !option.names.includes("--help") &&
    !option.names.includes("-h") &&
    option.group !== ""
  );
  if (!schema) return null;
  const positionalOptions = (schema.options || []).filter((option) => option.positional && option.group !== "");
  const scalarPositionals = scalarPositionalOptions(schema);
  const nestedOptions = subcommandPathOptions(baseCommand, schemas);
  const selectedNestedPath = schemaKey === baseCommand ? "" : schemaKey.slice(baseCommand.length + 1);
  const providerOption = editable.find((option) => normalizedOptionName(option) === "provider");
  const routerOption = editable.find((option) => normalizedOptionName(option) === "router");
  const modelOption = editable.find((option) => normalizedOptionName(option) === "model");
  const presetOption = editable.find((option) => normalizedOptionName(option) === "preset");
  const voiceOption = editable.find((option) => normalizedOptionName(option) === "voice");
  const pickerKind = inferCliProviderPicker(baseCommand, schemaKey);
  const providerScope = inferProviderScope(baseCommand, schemaKey, routerOption || providerOption || modelOption);
  const providerLikeOption = routerOption || providerOption;
  const selectedProvider = providerLikeOption ? getOptionValue(args, providerLikeOption) : "";
  const scopeDefaults = providerDefaults?.[providerScope];
  const effectiveProvider = selectedProvider || scopeDefaults?.providerId || "";
  const scopedRuntimeModels = pickerKind === "llm"
    ? routerModelOptionsByProvider
    : scopedModelOptionsByProvider?.[providerScope] || modelOptionsByProvider;
  const runtimeModelOptions = effectiveProvider ? scopedRuntimeModels?.[effectiveProvider] || [] : [];
  const useLlmPicker = pickerKind === "llm" && !!modelOption && !!(routerOption || presetOption);
  const useProviderPicker = !useLlmPicker && !!modelOption && !!(providerOption || routerOption);
  const pickerConsumed = new Set<string>(
    useLlmPicker
      ? ["preset", "router", "model"]
      : useProviderPicker
        ? ["provider", "router", "model", ...(voiceOption && pickerKind === "tts" ? ["voice"] : [])]
        : [],
  );

  // Group options by their CLI11 group field, preserving group declaration order.
  // Within each group, sort options alphabetically by primary name.
  const editableGroups: Array<{ name: string; options: typeof editable }> = [];
  for (const option of editable) {
    const g = option.group || "";
    const existing = editableGroups.find((eg) => eg.name === g);
    if (existing) existing.options.push(option);
    else editableGroups.push({ name: g, options: [option] });
  }
  for (const eg of editableGroups) {
    eg.options.sort((a, b) => optionPrimaryName(a).localeCompare(optionPrimaryName(b)));
  }

  function optionMatchesFilters(option: CliHelpOption) {
    if (filteringSetOnly && !searching && !optionValueIsSet(args, option)) return false;
    if (!searching) return true;
    const primary = optionPrimaryName(option);
    const humanLabel = humanizeOptionLabel(primary);
    const values = getOptionValues(args, option);
    return editorSearchMatches(
      settingsQuery,
      primary,
      humanLabel,
      option.description,
      option.group,
      option.typeName,
      ...values,
      ...option.names,
    );
  }

  function renderOption(option: CliHelpOption) {
    const primary = optionPrimaryName(option);
    const normalized = normalizedOptionName(option);
    if (pickerConsumed.has(normalized)) return null;

    const repeatPath = isRepeatablePathOption(option);
    const choiceLookup = (key: string) => (tr as Record<string, string | undefined>)[key];
    return (
      <CliOptionField
        key={primary}
        option={option}
        args={args}
        onChange={onChange}
        surface="settings"
        variableOptions={variableOptions}
        onPickPath={onPickPath}
        compactText={variant === "dialog"}
        textPlaceholder={repeatPath ? tr.cmdPhRepeatPath : cliFillHint(option)}
        textHelp={repeatPath ? tr.cmdHelpRepeatPath : option.description || tr.cmdHelpDefault}
        choiceLabel={(value, opt) => resolveCliChoiceLabel(opt, value, choiceLookup)}
      />
    );
  }

  const visibleEditableGroups = editableGroups
    .map(({ name, options }) => ({
      name,
      options: options.filter((option) =>
        !pickerConsumed.has(normalizedOptionName(option)) && optionMatchesFilters(option),
      ),
    }))
    .filter(({ options }) => options.length > 0);
  const visibleGroupHeaders = visibleEditableGroups.length > 1;
  const pickerIsSet = !!(
    (providerOption && getOptionValue(args, providerOption))
    || (routerOption && getOptionValue(args, routerOption))
    || (modelOption && getOptionValue(args, modelOption))
    || (presetOption && getOptionValue(args, presetOption))
  );
  const pickerMatches = (useLlmPicker || useProviderPicker)
    && (!filteringSetOnly || searching || pickerIsSet)
    && (!searching || editorSearchMatches(
      settingsQuery,
      "provider",
      "model",
      "router",
      "preset",
      pickerKind,
      selectedProvider,
      providerOption ? getOptionValue(args, providerOption) : "",
      routerOption ? getOptionValue(args, routerOption) : "",
      modelOption ? getOptionValue(args, modelOption) : "",
      presetOption ? getOptionValue(args, presetOption) : "",
    ));
  const positionalText = getPositionalArgsText(baseCommand, schemaKey, schema, args);
  const positionalIsSet = positionalText.trim().length > 0;
  const nestedIsSet = selectedNestedPath.trim().length > 0;
  const positionalMatches = (!filteringSetOnly || searching || positionalIsSet)
    && (!searching || editorSearchMatches(
      settingsQuery,
      tr.cmdLblPositionals,
      tr.cmdPhPositionals,
      positionalSummary(positionalOptions, tr),
      positionalText,
      ...positionalOptions.flatMap((option) => [option.name, option.description]),
    ));
  const nestedMatches = (!filteringSetOnly || searching || nestedIsSet)
    && (!searching || editorSearchMatches(
      settingsQuery,
      tr.cmdLblSubcommand,
      tr.cmdOptTopLevel,
      selectedNestedPath,
      ...nestedOptions.map((option) => option.label),
    ));
  const hasVisibleCliFields = positionalMatches
    || nestedMatches
    || pickerMatches
    || visibleEditableGroups.some(({ options }) => options.length > 0);

  if ((searching || filteringSetOnly) && !hasVisibleCliFields) return null;

  return (
    <CollapsibleEditorSection
      className="pm-custom-cli-args-section one-col"
      title={tr.cmdSecCliArgs}
      description={tr.cmdSecCliArgsDesc}
      searchQuery={settingsQuery}
      defaultOpen={variant === "dialog"}
      forceVisible={hasVisibleCliFields}
      forceOpen={variant === "dialog" || (filteringSetOnly && hasVisibleCliFields)}
    >
      {nestedOptions.length && nestedMatches ? (
        <FieldRow label={tr.cmdLblSubcommand} wide>
          <SelectField
            value={selectedNestedPath}
            searchable
            searchPlaceholder={tr.cmdSelectSearchPh}
            emptyLabel={tr.cmdSelectEmpty}
            options={[
              { value: "", label: tr.cmdOptTopLevel },
              ...nestedOptions.map((option) => ({ value: option.value, label: option.label })),
            ]}
            onChange={(value) => onChange(replaceSubcommandPath(baseCommand, args, schemas, value))}
          />
        </FieldRow>
      ) : null}
      {scalarPositionals.length && positionalMatches ? scalarPositionals.map((option) => {
        const value = getScalarPositionalValue(baseCommand, schemaKey, schema, args, option);
        const kind = optionPathKind(option);
        return (
          <FieldRow key={optionFieldLabel(option)} label={optionFieldLabel(option)} title={option.description} wide>
            <div className="pm-custom-input-row">
              <VariableTextField
                value={value}
                variables={variableOptions}
                rows={1}
                onChange={(next) => onChange(setScalarPositionalValue(baseCommand, schemaKey, schema, args, option, next))}
                placeholder={option.default || tr.cmdPhPositionals}
                className={variant === "dialog" ? "pm-command-dialog-arg-input" : undefined}
              />
              {onPickPath && (kind === "file" || kind === "both") ? (
                <PickerIconBtn
                  kind="file"
                  title={tr.cmdBtnPickFile}
                  onClick={() => void (async () => {
                    const picked = await onPickPath("file");
                    if (picked) onChange(setScalarPositionalValue(baseCommand, schemaKey, schema, args, option, picked));
                  })()}
                />
              ) : null}
              {onPickPath && (kind === "folder" || kind === "both") ? (
                <PickerIconBtn
                  kind="folder"
                  title={tr.cmdBtnPickFolder}
                  onClick={() => void (async () => {
                    const picked = await onPickPath("folder");
                    if (picked) onChange(setScalarPositionalValue(baseCommand, schemaKey, schema, args, option, picked));
                  })()}
                />
              ) : null}
            </div>
            {option.description ? <small className="pm-custom-help">{option.description}</small> : null}
          </FieldRow>
        );
      }) : null}
      {!scalarPositionals.length && positionalOptions.length && positionalMatches ? (
        <FieldRow label={`${tr.cmdLblPositionals}: ${positionalSummary(positionalOptions, tr)}`} wide>
          <div className="pm-custom-input-row">
            <VariableTextField
              value={getPositionalArgsText(baseCommand, schemaKey, schema, args)}
              variables={variableOptions}
              rows={variant === "dialog" ? 1 : Math.max(2, Math.min(5, positionalOptions.length + 1))}
              onChange={(value) => onChange(setPositionalArgsText(baseCommand, schemaKey, schema, args, value))}
              placeholder={tr.cmdPhPositionals}
              className={variant === "dialog" ? "pm-command-dialog-arg-input" : undefined}
            />
            {onPickPath && positionalPickerKind(positionalOptions) ? (
              <>
                {(["file", "both"].includes(positionalPickerKind(positionalOptions) || "")) ? (
                  <PickerIconBtn
                    kind="file"
                    title={tr.cmdBtnPickFile}
                    onClick={() => void (async () => {
                      const picked = await onPickPath("file");
                      if (!picked) return;
                      const current = getPositionalArgsText(baseCommand, schemaKey, schema, args);
                      onChange(setPositionalArgsText(baseCommand, schemaKey, schema, args, current ? `${current}\n${picked}` : picked));
                    })()}
                  />
                ) : null}
                {(["folder", "both"].includes(positionalPickerKind(positionalOptions) || "")) ? (
                  <PickerIconBtn
                    kind="folder"
                    title={tr.cmdBtnPickFolder}
                    onClick={() => void (async () => {
                      const picked = await onPickPath("folder");
                      if (!picked) return;
                      const current = getPositionalArgsText(baseCommand, schemaKey, schema, args);
                      onChange(setPositionalArgsText(baseCommand, schemaKey, schema, args, current ? `${current}\n${picked}` : picked));
                    })()}
                  />
                ) : null}
              </>
            ) : null}
          </div>
          <small className="pm-custom-help">
            {tr.cmdHelpPositionals}
            {positionalOptions.map((option) => option.description ? ` ${option.name}: ${option.description}` : "").join("")}
          </small>
        </FieldRow>
      ) : null}
      {pickerMatches ? (
        <FieldRow
          label={useLlmPicker ? "Preset / Router / Model" : "Provider / Model"}
          wide
        >
          {useLlmPicker && llmRpc && modelOption ? (
            <CliLlmArgsPicker
              llmRpc={llmRpc}
              preset={presetOption ? getOptionValue(args, presetOption) : ""}
              router={routerOption ? getOptionValue(args, routerOption) : ""}
              model={getOptionValue(args, modelOption)}
              fallbackModels={runtimeModelOptions}
              variableOptions={variableOptions}
              onPresetChange={(next) => {
                if (presetOption) onChange(setOptionValue(args, presetOption, next));
              }}
              onRouterChange={(next) => {
                if (routerOption) onChange(setOptionValue(args, routerOption, next));
              }}
              onModelChange={(next) => onChange(setOptionValue(args, modelOption, next))}
            />
          ) : useLlmPicker && modelOption ? (
            <ProviderModelPicker
              mode="router"
              providerValue={routerOption ? getOptionValue(args, routerOption) : ""}
              modelValue={getOptionValue(args, modelOption)}
              variables={variableOptions}
              onProviderChange={(next) => {
                if (routerOption) onChange(setOptionValue(args, routerOption, next));
              }}
              onModelChange={(next) => onChange(setOptionValue(args, modelOption, next))}
              dynamicModelOptions={toPickerOptions(runtimeModelOptions)}
            />
          ) : modelOption ? (
            <ProviderModelPicker
              mode={cliPickerMode(pickerKind)}
              providerValue={providerOption ? getOptionValue(args, providerOption) : selectedProvider}
              modelValue={getOptionValue(args, modelOption)}
              voiceValue={voiceOption ? getOptionValue(args, voiceOption) : ""}
              variables={variableOptions}
              onProviderChange={(next) => {
                if (providerOption) onChange(setOptionValue(args, providerOption, next));
              }}
              onModelChange={(next) => onChange(setOptionValue(args, modelOption, next))}
              onVoiceChange={voiceOption
                ? (next) => onChange(setOptionValue(args, voiceOption, next))
                : undefined}
              dynamicModelOptions={toPickerOptions(runtimeModelOptions)}
            />
          ) : null}
        </FieldRow>
      ) : null}
      {visibleEditableGroups.map(({ name, options }) => (
        <React.Fragment key={name || "__ungrouped__"}>
          {visibleGroupHeaders && name ? (
            <div className="pm-custom-cli-group-header">{name}</div>
          ) : null}
          {options.map(renderOption)}
        </React.Fragment>
      ))}
    </CollapsibleEditorSection>
  );
}

export function CommandEditor({
  item,
  prefix,
  tablerIcons,
  cliCommands,
  appCommands,
  cliCommandSchemas,
  providerOptions,
  modelOptionsByProvider,
  scopedModelOptionsByProvider,
  routerOptions,
  routerModelOptionsByProvider,
  providerDefaults,
  variableOptions,
  llmRpc,
  compact,
  featureConsole,
  featureQueueView,
  settingsQuery = "",
  showSetArgsOnly = false,
  children,
  onChange,
  onReplace,
  onRemove,
  onAddChild,
  onPickPath,
  onEditScript,
  onLoadXbloxScriptInfo,
}: {
  item: CustomCommandItem;
  prefix: string;
  tablerIcons: TablerIconOption[];
  cliCommands: CliCommandOption[];
  appCommands: AppCommandOption[];
  cliCommandSchemas?: Record<string, CliHelpSchema>;
  providerOptions?: CustomCommandOption[];
  modelOptionsByProvider?: Record<string, CustomCommandOption[]>;
  scopedModelOptionsByProvider?: Partial<Record<CustomCommandProviderScope, Record<string, CustomCommandOption[]>>>;
  routerOptions?: CustomCommandOption[];
  routerModelOptionsByProvider?: Record<string, CustomCommandOption[]>;
  providerDefaults?: CustomCommandProviderDefaults;
  variableOptions?: CommandVariableOption[];
  llmRpc?: LlmRpc;
  compact?: boolean;
  /** Whether FEATURE_CONSOLE is enabled in this build (controls visibility of Run in console). */
  featureConsole?: boolean;
  /** Whether FEATURE_COMMAND_QUEUE_VIEW is enabled (controls visibility of Show in queue). */
  featureQueueView?: boolean;
  settingsQuery?: string;
  showSetArgsOnly?: boolean;
  children?: ReactNode;
  onChange: (patch: Partial<CustomCommandItem>) => void;
  onReplace: (item: CustomCommandItem) => void;
  onRemove: () => void;
  onAddChild?: () => void;
  onPickPath?: (kind: PathPickKind) => Promise<string | undefined>;
  onEditScript?: (path: string) => void;
  onLoadXbloxScriptInfo?: (path: string) => Promise<XbloxScriptInfo>;
}) {
  const tr = useT();
  const scriptPath = isXbloxScriptCommand(item) ? xbloxScriptPath(item.args) : "";
  const [xbloxInfo, setXbloxInfo] = useState<XbloxScriptInfo | null>(null);
  const searching = normalizeEditorSearch(settingsQuery).length > 0;

  useEffect(() => {
    let cancelled = false;
    if (!scriptPath || !onLoadXbloxScriptInfo) {
      setXbloxInfo(null);
      return;
    }
    onLoadXbloxScriptInfo(scriptPath)
      .then((info) => { if (!cancelled) setXbloxInfo(info); })
      .catch((error) => {
        if (!cancelled)
          setXbloxInfo({ path: scriptPath, variables: [], error: error instanceof Error ? error.message : String(error) });
      });
    return () => { cancelled = true; };
  }, [scriptPath, onLoadXbloxScriptInfo]);

  if (item.type === "separator") {
    return (
      <div className={`pm-custom-command-editor ${compact ? "compact" : ""}`}>
        <div className="pm-mcp-head">
          <strong>{prefix}: {tr.cmdLblSeparator}</strong>
          <button className="btn" type="button" onClick={onRemove}>{tr.cmdBtnRemove}</button>
        </div>
      </div>
    );
  }

  const external = item.externalCommand || {};
  const actionKind = settingsCommandActionKind(item);

  function setAction(kind: string) {
    const next = { ...item };
    delete next.ribbonCommand;
    delete next.cliCommand;
    delete next.appCommand;
    delete next.url;
    delete next.path;
    delete next.externalCommand;
    if (kind === "app") next.appCommand = defaultAppCommandId(appCommands);
    if (kind === "cli") {
      next.cliCommand = defaultCliCommandId(cliCommands);
      delete next.showInLauncher;
    }
    if (kind === "launcher") {
      next.cliCommand = defaultCliCommandId(cliCommands);
      next.showInLauncher = true;
    }
    if (kind === "xblox") {
      next.cliCommand = XBLOX_SCRIPT_COMMAND;
      next.args = [...XBLOX_SCRIPT_RUN_ARGS, ""];
      next.icon = next.icon || "blocks";
      next.label = next.label && next.label !== "Command" ? next.label : tr.cmdOptKindXblox;
    }
    if (kind === "url") next.url = "https://polymech.info";
    if (kind === "path") next.path = "";
    if (kind === "external") next.externalCommand = { command: "", args: [], cwd: "" };
    onReplace(next);
  }

  const selectedCli = item.cliCommand || cliCommands.find((c) => c.available !== false)?.id || "resize";
  const selectedLauncherCli = builtinCliCommandId(item, cliCommands);
  const schemas = cliCommandSchemas || {};
  const selectedSchemaKey = schemaKeyForArgs(
    actionKind === "launcher" ? selectedLauncherCli : selectedCli,
    item.args,
    schemas,
  );
  const schemaBaseCommand = actionKind === "launcher" ? selectedLauncherCli : selectedCli;
  const selectedSchema = schemas[selectedSchemaKey] || schemas[schemaBaseCommand];
  const hasProcessOptions = !!commandProcessActionKind(item);
  const xbloxPublicNames = xbloxDialogParameterNames(xbloxInfo, item.args);
  const pickPath = async (kind: PathPickKind, apply: (path: string) => void) => {
    if (!onPickPath) return;
    const picked = await onPickPath(kind);
    if (picked) apply(picked);
  };

  const cliSelectOptions = sortCommandOptionsByGroup(withCliCommandGroups(cliCommands)).map((c) => ({
    value: c.id,
    label: c.label || c.id,
    disabled: c.available === false,
    group: c.group,
  }));
  const appSelectOptions = appCommands.map((c) => ({
    value: c.id,
    label: c.label || c.id,
    disabled: c.available === false,
    group: c.group,
  }));
  const chatCommandAvailable = isChatWebEnabled();
  const voiceCommandAvailable = isVoiceCommandsEnabled();
  const generalSearchTerms = [
    tr.cmdLblEnabled, tr.cmdLblVisible, tr.cmdLblName, tr.cmdLblType,
    tr.cmdLblId, tr.cmdLblDescription, item.label, item.id, item.description,
    tr.cmdSecSurfaces, tr.cmdLblRegisterExplorer, tr.cmdLblRegisterStartmenu,
    tr.cmdLblShowInLauncher, tr.cmdLblShowInAssistantBar,
    ...(chatCommandAvailable ? [tr.cmdLblChatCommand] : []),
  ];
  const triggerSearchTerms = [
    tr.cmdLblShortcut, tr.cmdLblShortcutGlobal, item.shortcut,
    ...(voiceCommandAvailable ? [tr.cmdLblVoiceCommand, tr.cmdLblVoicePhrase, item.voiceCommand] : []),
    ...(isSchedulerEnabled() ? scheduleSearchTerms(tr) : []),
  ];
  const appearanceSearchTerms = [
    tr.cmdLblShowLabel, tr.cmdLblTooltip, item.icon, item.tint, item.tooltip,
  ];
  const selectedAppCommand = appCommands.find((c) => c.id === (item.appCommand || defaultAppCommandId(appCommands)));
  const actionSearchTerms = [
    tr.cmdLblKind, tr.cmdLblAppCommand, tr.cmdLblCliCommand, tr.cmdLblLauncherCommand, tr.cmdLblXbloxFile,
    tr.cmdLblArgs, tr.cmdLblUrl, tr.cmdLblPath, tr.cmdLblExternalCommand, tr.cmdLblShellLine,
    tr.cmdLblCwd, tr.cmdLblMode, item.appCommand, item.cliCommand, item.ribbonCommand, selectedLauncherCli,
    item.url, item.path, argsText(item.args), selectedCli, selectedAppCommand?.description,
    ...(selectedAppCommand?.params || []).flatMap((param) => [param.name, param.label, param.description]),
    external.command, external.shellLine, external.cwd, external.mode, argsText(external.args),
  ];
  const runOptionsSearchTerms = commandRunOptionsSearchTerms(tr, item);
  const extensionSearchTerms = [
    tr.cmdLblExplorerFileTypes, tr.cmdHelpExplorerFileTypes, tr.cmdSecExtensionMaps,
    tr.cmdLblAcceptsExtensions, tr.cmdLblGeneratesExtensions, tr.cmdLblExtensionMapDesc,
    tr.cmdBtnAddExtensionMap, tr.cmdHelpExtensionMaps,
    ...cloneExtensionMaps(item.extension_maps).flatMap((row) => [
      ...(row.description ? [row.description] : []),
      ...row.accepts,
      ...row.generates,
    ]),
  ];
  const hasVisibleEditorContent = !searching
    || editorSearchMatches(settingsQuery, tr.cmdSecGeneral, tr.cmdSecGeneralDesc, ...generalSearchTerms)
    || editorSearchMatches(settingsQuery, tr.cmdSecAppearance, tr.cmdSecAppearanceDesc, ...appearanceSearchTerms)
    || editorSearchMatches(settingsQuery, tr.cmdSecAction, tr.cmdSecActionDesc, ...actionSearchTerms)
    || editorSearchMatches(settingsQuery, tr.cmdSecIoExtensions, tr.cmdSecIoExtensionsDesc, ...extensionSearchTerms)
    || editorSearchMatches(settingsQuery, tr.cmdSecRunOptions, tr.cmdSecRunOptionsDesc, ...runOptionsSearchTerms)
    || editorSearchMatches(settingsQuery, tr.cmdSecTriggers, tr.cmdSecTriggersDesc, ...triggerSearchTerms)
    || (item.appCommand === "setVariable" && editorSearchMatches(settingsQuery, tr.cmdSecSetVariable, tr.cmdSecSetVariableDesc))
    || (actionKind === "xblox" && editorSearchMatches(
      settingsQuery,
      tr.cmdSecXbloxContext,
      tr.cmdSecXbloxContextDesc,
      ...xbloxPublicNames,
      ...(xbloxInfo?.variables || [])
        .filter((variable) => variable.public)
        .flatMap((variable) => [variable.name, variable.text, variable.type]),
    ))
    || ((actionKind === "cli" || actionKind === "launcher") && selectedSchema && editorSearchMatches(
      settingsQuery,
      tr.cmdSecCliArgs,
      tr.cmdSecCliArgsDesc,
      ...(selectedSchema.options || []).flatMap((option) => [
        optionPrimaryName(option),
        humanizeOptionLabel(optionPrimaryName(option)),
        option.description,
        option.group,
        ...option.names,
        getOptionValue(item.args, option),
      ]),
    ));

  return (
    <div className={`pm-custom-command-editor ${compact ? "compact" : ""}`}>
      <div className="pm-mcp-head">
        <strong>{prefix}: {item.label || item.id || tr.cmdLblItemPrefix}</strong>
        <div className="pm-custom-actions">
          {onAddChild ? <button className="btn" type="button" onClick={onAddChild}>{tr.cmdBtnAddChild}</button> : null}
          <button className="btn" type="button" onClick={onRemove}>{tr.cmdBtnRemove}</button>
        </div>
      </div>
      {searching && !hasVisibleEditorContent ? (
        <p className="muted pm-custom-editor-search-empty">{tr.cmdEditorSearchEmpty}</p>
      ) : null}
      <CollapsibleEditorSection
        title={tr.cmdSecGeneral}
        description={tr.cmdSecGeneralDesc}
        searchQuery={settingsQuery}
        searchTerms={generalSearchTerms}
      >
        <div className="pm-custom-toggle-grid">
          <CheckRow label={tr.cmdLblEnabled} checked={item.enabled !== false} onChange={(checked) => onChange({ enabled: checked })} />
          <CheckRow label={tr.cmdLblVisible} checked={item.visible !== false} onChange={(checked) => onChange({ visible: checked })} />
        </div>
        <FieldRow label={tr.cmdLblName}>
          <VariableInputField value={item.label || ""} variables={variableOptions} onChange={(label) => onChange({ label })} />
        </FieldRow>
        <FieldRow label={tr.cmdLblType}>
          <SelectField
            value={item.type || "button"}
            options={[
              { value: "button", label: tr.cmdOptTypeButton },
              { value: "dropdown", label: tr.cmdOptTypeDropdown },
            ]}
            onChange={(value) => onChange({ type: value as CustomCommandItem["type"] })}
          />
        </FieldRow>
        <FieldRow label={tr.cmdLblId} wide>
          <VariableInputField value={item.id || ""} variables={variableOptions} onChange={(id) => onChange({ id })} />
        </FieldRow>
        <FieldRow label={tr.cmdLblDescription} wide>
          <VariableTextField
            value={item.description || ""}
            variables={variableOptions}
            rows={2}
            onChange={(description) => onChange({ description })}
            placeholder={tr.cmdPhDescription}
          />
        </FieldRow>
        <EditorSubhead title={tr.cmdSecSurfaces} />
        <div className="pm-custom-toggle-grid">
          <CheckRow label={tr.cmdLblRegisterExplorer} checked={!!item.registerInExplorer} onChange={(checked) => onChange({ registerInExplorer: checked })} />
          <CheckRow label={tr.cmdLblRegisterStartmenu} checked={!!item.registerInStartmenu} onChange={(checked) => onChange({ registerInStartmenu: checked })} />
          <CheckRow label={tr.cmdLblShowInLauncher} checked={!!item.showInLauncher} onChange={(checked) => onChange({ showInLauncher: checked })} />
          <CheckRow label={tr.cmdLblShowInAssistantBar} checked={!!item.showInAssistantBar} onChange={(checked) => onChange({ showInAssistantBar: checked })} />
          {chatCommandAvailable ? (
            <CheckRow
              label={tr.cmdLblChatCommand}
              checked={!!item.asLlmTool}
              onChange={(checked) => onChange({ asLlmTool: checked || undefined })}
            />
          ) : null}
        </div>
      </CollapsibleEditorSection>

      <CollapsibleEditorSection
        title={tr.cmdSecAppearance}
        description={tr.cmdSecAppearanceDesc}
        className="one-col"
        searchQuery={settingsQuery}
        searchTerms={appearanceSearchTerms}
      >
        <IconPicker value={item.icon || ""} icons={tablerIcons} variables={variableOptions} onChange={(icon) => onChange({ icon })} />
        <ColorPicker value={item.tint || ""} variables={variableOptions} onChange={(tint) => onChange({ tint })} />
        <CheckRow
          label={tr.cmdLblShowLabel}
          checked={item.showLabel !== false}
          onChange={(checked) => onChange({ showLabel: checked ? undefined : false })}
        />
        <FieldRow label={tr.cmdLblTooltip} wide>
          <VariableInputField value={item.tooltip || ""} variables={variableOptions} onChange={(tooltip) => onChange({ tooltip })} />
        </FieldRow>
      </CollapsibleEditorSection>

      <CollapsibleEditorSection
        title={tr.cmdSecAction}
        description={tr.cmdSecActionDesc}
        searchQuery={settingsQuery}
        searchTerms={actionSearchTerms}
      >
        <FieldRow label={tr.cmdLblKind}>
          <SelectField
            value={actionKind}
            options={[
              { value: "none", label: tr.cmdOptKindNone },
              { value: "app", label: tr.cmdOptKindApp },
              { value: "cli", label: tr.cmdOptKindCli },
              { value: "launcher", label: tr.cmdOptKindLauncher },
              { value: "xblox", label: tr.cmdOptKindXblox },
              { value: "external", label: tr.cmdOptKindExternal },
              { value: "url", label: tr.cmdOptKindUrl },
              { value: "path", label: tr.cmdOptKindPath },
            ]}
            onChange={setAction}
          />
        </FieldRow>
        {actionKind === "app" ? (
          <>
            <FieldRow label={tr.cmdLblAppCommand}>
              <SelectField
                value={item.appCommand || defaultAppCommandId(appCommands)}
                options={appSelectOptions}
                searchable
                order="alpha"
                searchPlaceholder={tr.cmdSelectSearchPh}
                emptyLabel={tr.cmdSelectEmpty}
                onChange={(value) => onChange({ appCommand: value })}
              />
            </FieldRow>
            {selectedAppCommand?.params?.length ? (
              <ManifestParamFields
                params={selectedAppCommand.params}
                values={manifestValuesFromCommand(item, selectedAppCommand.params)}
                variableOptions={variableOptions}
                onPickPath={onPickPath}
                onLoadOptions={llmRpc
                  ? (path) => loadXbloxUiOptions(llmRpc, path)
                  : undefined}
                onPatch={(patch) => onChange(applyManifestParamPatch(item, selectedAppCommand.params, patch))}
                renderField={({ label, title, wide, children }) => (
                  <FieldRow label={label} title={title} wide={wide}>{children}</FieldRow>
                )}
              />
            ) : (
              <FieldRow label={tr.cmdLblArgs} wide>
                <VariableTextField value={argsText(item.args)} variables={variableOptions} rows={3} onChange={(value) => onChange({ args: fromArgsText(value) })} placeholder={tr.cmdPhArgs} />
              </FieldRow>
            )}
          </>
        ) : null}
        {actionKind === "cli" ? (
          <>
            <FieldRow label={tr.cmdLblCliCommand}>
              <SelectField
                value={selectedCli}
                options={cliSelectOptions}
                searchable
                order="alpha"
                searchPlaceholder={tr.cmdSelectSearchPh}
                emptyLabel={tr.cmdSelectEmpty}
                onChange={(value) => onChange({ cliCommand: value })}
              />
            </FieldRow>
            {!selectedSchema ? (
              <FieldRow label={tr.cmdLblArgs} wide>
                <VariableTextField value={argsText(item.args)} variables={variableOptions} rows={3} onChange={(value) => onChange({ args: fromArgsText(value) })} placeholder={tr.cmdPhArgs} />
              </FieldRow>
            ) : null}
          </>
        ) : null}
        {actionKind === "xblox" ? (
          <FieldRow label={tr.cmdLblXbloxFile} wide>
            <div className="pm-custom-input-row">
              <VariableInputField
                value={scriptPath}
                variables={variableOptions}
                onChange={(path) => onChange({ args: setXbloxScriptPath(item.args, path) })}
                placeholder="path/to/script.xblox"
              />
              {onPickPath ? (
                <PickerIconBtn kind="file" title={tr.cmdBtnPickFile} onClick={() => void pickPath("file", (path) => onChange({ args: setXbloxScriptPath(item.args, path) }))} />
              ) : null}
              {onEditScript ? (
                <button
                  className="pm-picker-icon-btn disabled:cursor-not-allowed disabled:opacity-50"
                  type="button"
                  title={tr.cmdBtnEditScript}
                  aria-label={tr.cmdBtnEditScript}
                  disabled={!scriptPath.trim()}
                  onClick={() => onEditScript(scriptPath.trim())}
                >
                  <FilePenLine size={14} aria-hidden="true" />
                </button>
              ) : null}
            </div>
            <small className="pm-custom-help">{tr.cmdHelpXbloxRun}</small>
          </FieldRow>
        ) : null}
        {actionKind === "launcher" ? (
          <>
            <FieldRow label={tr.cmdLblLauncherCommand}>
              <SelectField
                value={selectedLauncherCli}
                options={cliSelectOptions}
                searchable
                order="alpha"
                searchPlaceholder={tr.cmdSelectSearchPh}
                emptyLabel={tr.cmdSelectEmpty}
                onChange={(value) => onChange({
                  cliCommand: value,
                  ribbonCommand: undefined,
                  showInLauncher: true,
                })}
              />
            </FieldRow>
            {!selectedSchema ? (
              <FieldRow label={tr.cmdLblArgs} wide>
                <VariableTextField value={argsText(item.args)} variables={variableOptions} rows={3} onChange={(value) => onChange({ args: fromArgsText(value) })} placeholder={tr.cmdPhArgs} />
              </FieldRow>
            ) : null}
          </>
        ) : null}
        {actionKind === "url" ? (
          <FieldRow label={tr.cmdLblUrl} wide>
            <VariableInputField value={item.url || ""} variables={variableOptions} onChange={(url) => onChange({ url })} />
          </FieldRow>
        ) : null}
        {actionKind === "path" ? (
          <FieldRow label={tr.cmdLblPath} wide>
            <div className="pm-custom-input-row">
              <VariableInputField value={item.path || ""} variables={variableOptions} onChange={(path) => onChange({ path })} />
              {onPickPath ? (
                <>
                  <PickerIconBtn kind="file" title={tr.cmdBtnPickFile} onClick={() => void pickPath("file", (path) => onChange({ path }))} />
                  <PickerIconBtn kind="folder" title={tr.cmdBtnPickFolder} onClick={() => void pickPath("folder", (path) => onChange({ path }))} />
                </>
              ) : null}
            </div>
          </FieldRow>
        ) : null}
        {actionKind === "external" ? (
          <>
            <FieldRow label={tr.cmdLblMode}>
              <SelectField
                value={external.mode || "argv"}
                options={[
                  { value: "argv", label: tr.cmdOptModeArgv },
                  { value: "shell", label: tr.cmdOptModeShell },
                ]}
                onChange={(value) => onChange({ externalCommand: { ...external, mode: value as "argv" | "shell" } })}
              />
            </FieldRow>
            {(external.mode || "argv") === "shell" ? (
              <FieldRow label={tr.cmdLblShellLine} wide>
                <VariableTextField
                  value={external.shellLine || ""}
                  variables={variableOptions}
                  rows={2}
                  onChange={(shellLine) => onChange({ externalCommand: { ...external, shellLine } })}
                  placeholder={tr.cmdPhShellLine}
                />
                <small className="pm-custom-help">{tr.cmdHelpShellLine}</small>
              </FieldRow>
            ) : (
              <>
                <FieldRow label={tr.cmdLblExternalCommand} wide>
                  <div className="pm-custom-input-row">
                    <VariableInputField value={external.command || ""} variables={variableOptions} onChange={(command) => onChange({ externalCommand: { ...external, command } })} />
                    {onPickPath ? <PickerIconBtn kind="file" title={tr.cmdBtnPickFile} onClick={() => void pickPath("file", (command) => onChange({ externalCommand: { ...external, command } }))} /> : null}
                  </div>
                </FieldRow>
                <FieldRow label={tr.cmdLblArgs} wide>
                  <VariableTextField
                    value={argsText(external.args)}
                    variables={variableOptions}
                    rows={3}
                    onChange={(value) => onChange({ externalCommand: { ...external, args: fromArgsText(value) } })}
                    placeholder={tr.cmdPhExternalArgs}
                  />
                </FieldRow>
              </>
            )}
            <FieldRow label={tr.cmdLblCwd} wide>
              <div className="pm-custom-input-row">
                <VariableInputField value={external.cwd || ""} variables={variableOptions} onChange={(cwd) => onChange({ externalCommand: { ...external, cwd } })} />
                {onPickPath ? <PickerIconBtn kind="folder" title={tr.cmdBtnPickFolder} onClick={() => void pickPath("folder", (cwd) => onChange({ externalCommand: { ...external, cwd } }))} /> : null}
              </div>
            </FieldRow>
          </>
        ) : null}
      </CollapsibleEditorSection>

      {actionKind === "xblox" && scriptPath ? (
        <CollapsibleEditorSection
          className="pm-custom-xblox-context one-col"
          sectionId="xblox-context"
          title={tr.cmdSecXbloxContext}
          description={tr.cmdSecXbloxContextDesc}
          defaultOpen
          searchQuery={settingsQuery}
          searchTerms={[
            ...xbloxPublicNames,
            ...(xbloxInfo?.variables || [])
              .filter((variable) => variable.public)
              .flatMap((variable) => [variable.name, variable.text, variable.type]),
          ]}
          forceVisible={!!xbloxInfo?.error}
        >
          {xbloxInfo?.error ? <p className="pm-custom-help">{xbloxInfo.error}</p> : null}
          {xbloxPublicNames.length ? (
            <XbloxVariablesEditor
              value={xbloxContextEditorValue(xbloxInfo, item.args, { publicOnly: true })}
              error={null}
              canEdit
              showActions={false}
              showVariableRowActions={false}
              showKindSelect={false}
              emptyText={tr.cmdParameterDialogEmpty}
              variableOptions={variableOptions}
              paramByName={xbloxVariableParams(xbloxInfo)}
              onPickPath={onPickPath}
              onLoadOptions={llmRpc
                ? (path) => loadXbloxUiOptions(llmRpc, path)
                : undefined}
              onChange={(contextJson) => onChange({
                args: setXbloxScopeArgsFromJson(item.args, contextJson, xbloxPublicNames),
              })}
              onApply={() => {}}
            />
          ) : (
            <p className="muted">{tr.cmdParameterDialogEmpty}</p>
          )}
          <small className="pm-custom-help">{tr.cmdSecXbloxContextDesc}</small>
        </CollapsibleEditorSection>
      ) : null}

      {(actionKind === "cli" || actionKind === "launcher") ? (
        <CliArgsFields
          baseCommand={schemaBaseCommand}
          schemaKey={selectedSchemaKey}
          schemas={schemas}
          schema={selectedSchema}
          args={item.args}
          providerOptions={providerOptions}
          modelOptionsByProvider={modelOptionsByProvider}
          scopedModelOptionsByProvider={scopedModelOptionsByProvider}
          routerOptions={routerOptions}
          routerModelOptionsByProvider={routerModelOptionsByProvider}
          providerDefaults={providerDefaults}
          variableOptions={variableOptions}
          llmRpc={llmRpc}
          settingsQuery={settingsQuery}
          showSetArgsOnly={showSetArgsOnly}
          onPickPath={onPickPath}
          onChange={(args) => onChange({
            args,
            ...(actionKind === "launcher"
              ? { cliCommand: selectedLauncherCli, ribbonCommand: undefined, showInLauncher: true }
              : {}),
          })}
        />
      ) : null}

      <CollapsibleEditorSection
        title={tr.cmdSecIoExtensions}
        description={tr.cmdSecIoExtensionsDesc}
        className="one-col"
        searchQuery={settingsQuery}
        searchTerms={extensionSearchTerms}
        defaultOpen={!!item.extension_maps?.length || !!item.explorerFileTypes?.length || !!item.registerInExplorer}
      >
        <ExplorerFileTypeChips
          tr={tr}
          value={item.explorerFileTypes}
          onChange={(explorerFileTypes) => onChange({ explorerFileTypes })}
          description={tr.cmdHelpExplorerFileTypes}
        />
        <EditorSubhead title={tr.cmdSecExtensionMaps} />
        <CommandExtensionMapsSection tr={tr} item={item} onChange={onChange} />
      </CollapsibleEditorSection>

      <CollapsibleEditorSection
        title={tr.cmdSecRunOptions}
        description={tr.cmdSecRunOptionsDesc}
        searchQuery={settingsQuery}
        searchTerms={runOptionsSearchTerms}
      >
        <CheckRow
          label={tr.cmdLblShowParameterDialog}
          title={tr.cmdHelpShowParameterDialog}
          description={tr.cmdHelpShowParameterDialog}
          checked={!!item.showParameterDialog}
          onChange={(checked) => onChange({ showParameterDialog: checked || undefined })}
        />
        <CheckRow
          label={tr.cmdLblToggle}
          checked={!!item.toggle}
          onChange={(checked) => onChange({ toggle: checked || undefined })}
        />
        {hasProcessOptions ? (
          <CommandRunOptionsFields
            item={item}
            onChange={onChange}
            variableOptions={variableOptions}
            onPickPath={onPickPath}
            featureConsole={featureConsole}
            featureQueueView={featureQueueView}
          />
        ) : null}
        <EditorSubhead title={tr.cmdSecNotifications} />
        <CommandNotifyFields item={item} onChange={onChange} withHelp />
      </CollapsibleEditorSection>

      <CollapsibleEditorSection
        title={tr.cmdSecTriggers}
        description={tr.cmdSecTriggersDesc}
        searchQuery={settingsQuery}
        searchTerms={triggerSearchTerms}
        defaultOpen={!!item.shortcut || !!item.asVoiceCommand || !!item.voiceCommand || !!item.triggers?.schedules?.length}
      >
        <div className="pm-custom-field wide">
          <label>{tr.cmdLblShortcut}</label>
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <ShortcutInput
              value={item.shortcut || ""}
              emptyLabel={tr.kbsNoShortcut}
              recordingLabel={tr.kbsRecording}
              clearTip={tr.kbsClearTip}
              onChange={(shortcut) => onChange({
                shortcut: shortcut || undefined,
                shortcutGlobal: shortcut ? item.shortcutGlobal : undefined,
              })}
            />
            <label
              className={`pm-custom-check-field${!item.shortcut ? " opacity-50" : ""}`}
              title={tr.cmdHelpShortcutGlobal}
            >
              <Checkbox
                checked={!!item.shortcut && !!item.shortcutGlobal}
                disabled={!item.shortcut}
                onCheckedChange={(value) => onChange({ shortcutGlobal: value === true ? true : undefined })}
              />
              <span>{tr.cmdLblShortcutGlobal}</span>
            </label>
          </div>
        </div>
        {voiceCommandAvailable ? (
          <>
            <CheckRow
              label={tr.cmdLblVoiceCommand}
              checked={!!item.asVoiceCommand}
              onChange={(checked) => onChange({ asVoiceCommand: checked || undefined })}
            />
            <div className={!item.asVoiceCommand ? "opacity-50" : undefined}>
              <FieldRow label={tr.cmdLblVoicePhrase} wide title={tr.cmdHintVoiceCommand}>
                <VariableInputField
                  value={item.voiceCommand || ""}
                  variables={variableOptions}
                  readOnly={!item.asVoiceCommand}
                  onChange={(voiceCommand) => onChange({ voiceCommand: voiceCommand || undefined })}
                  placeholder={tr.cmdHintVoiceCommand}
                />
              </FieldRow>
            </div>
          </>
        ) : null}
        {isSchedulerEnabled() ? (
          <>
            <EditorSubhead title={tr.cmdSecSchedule} description={tr.cmdSecScheduleDesc} />
            <div className="col-span-full">
              <ScheduleCard item={item} onChange={onChange} compact={compact} />
            </div>
          </>
        ) : null}
      </CollapsibleEditorSection>

      {/* Sources and output overrides - hidden for now; restore when source/output overrides
          are wired through the host pipeline. Values stay on the JSON document.
      <details className="pm-custom-details">
        <summary>Sources and output overrides</summary>
        <EditorSection title="Sources" description="Optional input selection and output naming overrides.">
          <FieldRow label="Source">
            <SelectField
              value={source.kind || "selection"}
              options={[
                { value: "selection", label: "Current selection" },
                { value: "files", label: "Files" },
                { value: "folders", label: "Folders" },
                { value: "custom", label: "Custom payload" },
              ]}
              onChange={(value) => onChange({ source: { ...source, kind: value as NonNullable<CustomCommandItem["source"]>["kind"] } })}
            />
          </FieldRow>
          <FieldRow label="Files" wide>
            <VariableInputField value={toCsv(source.files)} variables={variableOptions} onChange={(value) => onChange({ source: { ...source, files: fromCsv(value) } })} />
            {onPickPath ? <button className="btn" type="button" onClick={() => void pickPath("file", (file) => onChange({ source: { ...source, files: [...(source.files || []), file] } }))}>Pick file</button> : null}
          </FieldRow>
          <FieldRow label="Folders" wide>
            <VariableInputField value={toCsv(source.folders)} variables={variableOptions} onChange={(value) => onChange({ source: { ...source, folders: fromCsv(value) } })} />
            {onPickPath ? <button className="btn" type="button" onClick={() => void pickPath("folder", (folder) => onChange({ source: { ...source, folders: [...(source.folders || []), folder] } }))}>Pick folder</button> : null}
          </FieldRow>
          <CheckRow label="Include subfolders" checked={!!source.includeSubfolders} onChange={(checked) => onChange({ source: { ...source, includeSubfolders: checked } })} />
          <FieldRow label="Output directory" wide>
            <VariableInputField value={output.directory || ""} variables={variableOptions} onChange={(directory) => onChange({ output: { ...output, directory } })} />
            {onPickPath ? <button className="btn" type="button" onClick={() => void pickPath("folder", (directory) => onChange({ output: { ...output, directory } }))}>Pick folder</button> : null}
          </FieldRow>
          <FieldRow label="Filename pattern" wide>
            <VariableInputField value={output.filenamePattern || ""} variables={variableOptions} onChange={(filenamePattern) => onChange({ output: { ...output, filenamePattern } })} placeholder="{name}-{op}.{ext}" />
          </FieldRow>
          <CheckRow label="Overwrite outputs" checked={!!output.overwrite} onChange={(checked) => onChange({ output: { ...output, overwrite: checked } })} />
        </EditorSection>
      </details>
      */}
      <CommandMetadataSection tr={tr} item={item} onChange={onChange} settingsQuery={settingsQuery} />
      {item.appCommand === "setVariable" ? (() => {
        const sv: SetVariableUserData = (item.userData && typeof item.userData === "object" && !Array.isArray(item.userData))
          ? item.userData as SetVariableUserData : {};
        const inj = sv.injection || {};
        const varType = sv.type || "bool";
        const patchSv = (patch: Partial<SetVariableUserData>) =>
          onReplace({ ...item, userData: { ...sv, ...patch } });
        const patchInj = (patch: Partial<NonNullable<SetVariableUserData["injection"]>>) =>
          onReplace({ ...item, userData: { ...sv, injection: { ...inj, ...patch } } });
        return (
          <CollapsibleEditorSection
            title={tr.cmdSecSetVariable}
            description={tr.cmdSecSetVariableDesc}
            searchQuery={settingsQuery}
            searchTerms={[
              tr.cmdLblVariable, tr.cmdLblVariableType, tr.cmdLblVariableIntValue,
              tr.cmdLblVariableEnumValue, tr.cmdLblInjectionSystem, tr.cmdLblInjectionPlanner,
            ]}
          >
              <FieldRow label={tr.cmdLblVariable} wide>
                <VariableInputField
                  value={sv.variable ?? ""}
                  variables={variableOptions}
                  onChange={(v) => patchSv({ variable: v || undefined })}
                />
                <small className="pm-custom-help">{tr.cmdHelpVariable}</small>
              </FieldRow>
              <FieldRow label={tr.cmdLblVariableType}>
                <SelectField
                  value={varType}
                  options={[
                    { value: "bool", label: tr.cmdOptVarBool },
                    { value: "int",  label: tr.cmdOptVarInt },
                    { value: "enum", label: tr.cmdOptVarEnum },
                  ]}
                  onChange={(v) => patchSv({ type: v as SetVariableUserData["type"], value: undefined })}
                />
              </FieldRow>
              {varType !== "bool" ? (
                <FieldRow label={varType === "int" ? tr.cmdLblVariableIntValue : tr.cmdLblVariableEnumValue} wide>
                  <VariableInputField
                    value={sv.value != null ? String(sv.value) : ""}
                    variables={variableOptions}
                    placeholder={varType === "int" ? tr.cmdPhVariableIntExample : tr.cmdPhVariableEnumExample}
                    onChange={(v) => patchSv({ value: varType === "int" ? (Number(v) || 0) : v })}
                  />
                </FieldRow>
              ) : null}
              <FieldRow label={tr.cmdLblInjectionSystem} wide>
                <VariableTextField
                  value={inj.system ?? ""}
                  variables={variableOptions}
                  rows={4}
                  placeholder={tr.cmdPhInjectionSystem}
                  onChange={(v) => patchInj({ system: v || undefined })}
                  className="pm-scroll"
                />
              </FieldRow>
              <FieldRow label={tr.cmdLblInjectionPlanner} wide>
                <VariableTextField
                  value={inj.planner ?? ""}
                  variables={variableOptions}
                  rows={2}
                  placeholder={tr.cmdPhInjectionPlanner}
                  onChange={(v) => patchInj({ planner: v || undefined })}
                  className="pm-scroll"
                />
              </FieldRow>
            </CollapsibleEditorSection>
        );
      })() : null}

      {/* User Data JSON - hidden for now; restore with Metadata when needed.
      <CollapsibleEditorSection
        title={tr.cmdSecAdvancedJson}
        description={tr.cmdSecAdvancedJsonDesc}
        searchQuery={settingsQuery}
        searchTerms={[userDataText(item)]}
      >
        <FieldRow label={tr.cmdLblJson} wide>
          <VariableTextField value={userDataText(item)} variables={variableOptions} rows={4} onChange={(value) => onReplace(applyUserDataText(item, value))} className="pm-scroll" />
        </FieldRow>
      </CollapsibleEditorSection>
      */}
      {children}
    </div>
  );
}
