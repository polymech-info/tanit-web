import type { CSSProperties, ReactNode } from "react";

import { Checkbox } from "../components/ui/checkbox";
import { VariableInputField, VariableSelectField, VariableTextField } from "./VariableBuilder";
import {
  getFlagsOptionValues,
  getOptionValue,
  humanizeCliChoiceLabel,
  optionFieldLabel,
  isRepeatablePathOption,
  optionChoices,
  optionPathKind,
  optionPrimaryName,
  resolveCliOptionEditorKind,
  setFlagsOptionValues,
  setOptionValue,
  type PathPickKind,
} from "./cliArgs";
import type { CliHelpOption, CommandVariableOption } from "./types";

export type CliOptionFieldSurface = "settings" | "xblox";

export type CliOptionFieldProps = {
  option: CliHelpOption;
  args?: string[];
  onChange: (args: string[]) => void;
  surface?: CliOptionFieldSurface;
  variableOptions?: CommandVariableOption[];
  inputStyle?: CSSProperties;
  onPickPath?: (kind: PathPickKind) => Promise<string | undefined>;
  /** Settings command dialog uses single-line inputs. */
  compactText?: boolean;
  textPlaceholder?: string;
  textHelp?: string;
  /** Wire value stays raw; label for display (defaults to humanize + future i18n via lookup). */
  choiceLabel?: (value: string, option: CliHelpOption) => string;
};

function optionPlaceholder(option: CliHelpOption) {
  const raw = (option.default || "").trim();
  if (!raw)
    return "";
  const typeName = (option.typeName || "").trim();
  if (typeName && raw.toUpperCase() === typeName.toUpperCase())
    return "";
  if (/^[A-Z][A-Z0-9_:{}\-]*$/.test(raw) && raw === typeName)
    return "";
  return raw;
}

function fieldTooltip(option: CliHelpOption, extra?: string) {
  const parts = [option.description, extra].filter(Boolean);
  return parts.length ? parts.join("\n") : undefined;
}

function XbloxField({
  label,
  tooltip,
  checkbox,
  children,
}: {
  label: string;
  tooltip?: string;
  checkbox?: boolean;
  children: ReactNode;
}) {
  return (
    <label
      className={checkbox ? "xblox-param-field xblox-checkbox-label" : "xblox-param-field"}
      {...(tooltip ? { "data-tooltip": tooltip } : {})}
    >
      {checkbox ? children : null}
      <span className="xblox-param-field__label">{label}</span>
      {checkbox ? null : children}
    </label>
  );
}

function SettingsField({
  label,
  title,
  wide,
  help,
  children,
}: {
  label: string;
  title?: string;
  wide?: boolean;
  help?: string;
  children: ReactNode;
}) {
  return (
    <div className={`pm-custom-field ${wide ? "wide" : ""}`}>
      <label title={title}>{label}</label>
      <div>
        {children}
        {help ? <small className="pm-custom-help">{help}</small> : null}
      </div>
    </div>
  );
}

function SettingsCheckField({
  label,
  title,
  description,
  checked,
  onChange,
}: {
  label: string;
  title?: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={`pm-custom-check-field${description ? " wide" : ""}`} title={title}>
      <Checkbox checked={checked} onCheckedChange={(value) => onChange(value === true)} />
      <span>{label}</span>
      {description ? <small className="pm-custom-help pm-custom-check-help">{description}</small> : null}
    </label>
  );
}

function PathPickButton({
  kind,
  onClick,
}: {
  kind: PathPickKind;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="xblox-path-pick-btn"
      title={kind === "folder" ? "Pick a folder" : "Pick a file"}
      onClick={onClick}
    >
      {kind === "folder" ? "Dir" : "…"}
    </button>
  );
}

function SettingsFlagsChoices({
  choices,
  selected,
  labelFor,
  onToggle,
}: {
  choices: string[];
  selected: Set<string>;
  labelFor: (value: string) => string;
  onToggle: (choice: string, checked: boolean) => void;
}) {
  return (
    <div className="pm-custom-toggle-grid">
      {choices.map((choice) => (
        <label key={choice} className="pm-custom-check-field" title={choice}>
          <Checkbox
            checked={selected.has(choice)}
            onCheckedChange={(value) => onToggle(choice, value === true)}
          />
          <span>{labelFor(choice)}</span>
        </label>
      ))}
    </div>
  );
}

function XbloxFlagsChoices({
  choices,
  selected,
  labelFor,
  onToggle,
}: {
  choices: string[];
  selected: Set<string>;
  labelFor: (value: string) => string;
  onToggle: (choice: string, checked: boolean) => void;
}) {
  return (
    <div className="pm-cli-flags-grid">
      {choices.map((choice) => (
        <label key={choice} className="xblox-checkbox-label" title={choice}>
          <input
            type="checkbox"
            checked={selected.has(choice)}
            onChange={(event) => onToggle(choice, event.target.checked)}
          />
          <span>{labelFor(choice)}</span>
        </label>
      ))}
    </div>
  );
}

export function CliOptionField({
  option,
  args,
  onChange,
  surface = "xblox",
  variableOptions,
  inputStyle,
  onPickPath,
  compactText = false,
  textPlaceholder,
  textHelp,
  choiceLabel,
}: CliOptionFieldProps) {
  const primary = optionPrimaryName(option);
  const label = optionFieldLabel(option);
  const value = getOptionValue(args, option);
  const tooltip = fieldTooltip(option, primary);
  const kind = resolveCliOptionEditorKind(option);
  const choices = optionChoices(option);
  const labelForChoice = (choiceValue: string) =>
    choiceLabel?.(choiceValue, option) ?? humanizeCliChoiceLabel(choiceValue);

  const pickInto = async (pathKind: PathPickKind, apply: (path: string) => void) => {
    if (!onPickPath) return;
    const picked = await onPickPath(pathKind);
    if (picked) apply(picked);
  };

  if (kind === "flag") {
    const checked = value === "true";
    const toggle = (next: boolean) => onChange(setOptionValue(args, option, next ? "true" : ""));
    if (surface === "settings") {
      return (
        <SettingsCheckField
          label={label}
          title={primary}
          description={option.description || undefined}
          checked={checked}
          onChange={toggle}
        />
      );
    }
    return (
      <XbloxField label={label} tooltip={tooltip} checkbox>
        <input type="checkbox" checked={checked} onChange={(event) => toggle(event.target.checked)} />
      </XbloxField>
    );
  }

  if (kind === "flags" && choices) {
    const selected = new Set(getFlagsOptionValues(args, option));
    const onToggle = (choice: string, checked: boolean) => {
      const next = new Set(selected);
      if (checked) next.add(choice);
      else next.delete(choice);
      onChange(setFlagsOptionValues(args, option, Array.from(next)));
    };
    const body = surface === "settings" ? (
      <SettingsFlagsChoices
        choices={choices}
        selected={selected}
        labelFor={labelForChoice}
        onToggle={onToggle}
      />
    ) : (
      <XbloxFlagsChoices
        choices={choices}
        selected={selected}
        labelFor={labelForChoice}
        onToggle={onToggle}
      />
    );
    if (surface === "settings") {
      return (
        <SettingsField label={label} title={primary} wide help={option.description || undefined}>
          {body}
        </SettingsField>
      );
    }
    return (
      <XbloxField label={label} tooltip={tooltip}>
        {body}
      </XbloxField>
    );
  }

  if (kind === "enum" && choices) {
    const emptyLabel = option.default || (surface === "settings" ? "" : "(default)");
    const select = (
      <VariableSelectField
        value={value}
        variables={variableOptions}
        fieldName={primary}
        label={label}
        sourceValue={value}
        searchable
        onChange={(next) => onChange(setOptionValue(args, option, next))}
        options={[
          { value: "", label: emptyLabel || "(default)" },
          ...choices.map((choice) => ({ value: choice, label: labelForChoice(choice) })),
        ]}
      />
    );
    if (surface === "settings") {
      return (
        <SettingsField label={label} title={primary} wide help={option.description || undefined}>
          {select}
        </SettingsField>
      );
    }
    return (
      <XbloxField label={label} tooltip={tooltip}>
        {select}
      </XbloxField>
    );
  }

  const repeatPath = isRepeatablePathOption(option);
  const pickerKind = optionPathKind(option);
  const showFile = Boolean(onPickPath && (pickerKind === "file" || pickerKind === "both"));
  const showFolder = Boolean(onPickPath && (pickerKind === "folder" || pickerKind === "both"));
  const placeholder = textPlaceholder ?? (repeatPath ? undefined : optionPlaceholder(option) || option.typeName);
  const control = repeatPath ? (
    <VariableTextField
      value={value}
      variables={variableOptions}
      rows={compactText ? 1 : 2}
      onChange={(next) => onChange(setOptionValue(args, option, next, true))}
      inputStyle={inputStyle}
      placeholder={placeholder}
      className={compactText ? "pm-command-dialog-arg-input" : undefined}
    />
  ) : (
    <VariableInputField
      value={value}
      variables={variableOptions}
      onChange={(next) => onChange(setOptionValue(args, option, next))}
      inputStyle={showFile || showFolder ? { ...inputStyle, flex: "1" } : inputStyle}
      placeholder={placeholder}
      className={compactText ? "pm-command-dialog-arg-input" : undefined}
    />
  );

  const pathRow = showFile || showFolder ? (
    <div className={surface === "settings" ? "pm-custom-input-row" : "xblox-path-field-row"}>
      {control}
      {showFile ? (
        <PathPickButton kind="file" onClick={() => void pickInto("file", (path) => {
          onChange(setOptionValue(args, option, repeatPath && value ? `${value}\n${path}` : path, repeatPath));
        })} />
      ) : null}
      {showFolder ? (
        <PathPickButton kind="folder" onClick={() => void pickInto("folder", (path) => {
          onChange(setOptionValue(args, option, repeatPath && value ? `${value}\n${path}` : path, repeatPath));
        })} />
      ) : null}
    </div>
  ) : control;

  const help = textHelp ?? option.description;
  if (surface === "settings") {
    return (
      <SettingsField label={label} title={primary} wide help={help || undefined}>
        {pathRow}
      </SettingsField>
    );
  }
  return (
    <XbloxField label={label} tooltip={tooltip}>
      {pathRow}
    </XbloxField>
  );
}
