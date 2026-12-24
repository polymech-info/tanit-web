import type { CSSProperties, ReactNode } from "react";

import { Select } from "../components/Select";
import { VariableTextField } from "./VariableBuilder";
import { CliOptionField } from "./CliOptionField";
import {
  editableCliOptions,
  getPositionalArgsText,
  optionPrimaryName,
  positionalCliOptions,
  positionalPickerKind,
  replaceSubcommandPath,
  schemaKeyForArgs,
  setPositionalArgsText,
  subcommandPathOptions,
  type PathPickKind,
} from "./cliArgs";
import type { CliHelpOption, CliHelpSchema, CommandVariableOption } from "./types";

type CliArgsEditorProps = {
  baseCommand: string;
  args?: string[];
  schemas: Record<string, CliHelpSchema>;
  variableOptions?: CommandVariableOption[];
  inputStyle?: CSSProperties;
  onPickPath?: (kind: PathPickKind) => Promise<string | undefined>;
  onChange: (args: string[]) => void;
};

function ParamField({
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

function CliArgGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="xblox-prop-group" open>
      <summary className="xblox-prop-group-title">
        <span className="xblox-prop-group-title__text">{title}</span>
      </summary>
      <div className="xblox-prop-group-body">{children}</div>
    </details>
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

export function CliArgsEditor({
  baseCommand,
  args,
  schemas,
  variableOptions,
  inputStyle,
  onPickPath,
  onChange,
}: CliArgsEditorProps) {
  const schemaKey = schemaKeyForArgs(baseCommand, args, schemas);
  const schema = schemas[schemaKey] || schemas[baseCommand];
  if (!schema) return null;

  const editable = editableCliOptions(schema);
  const positionalOptions = positionalCliOptions(schema);
  const nestedOptions = subcommandPathOptions(baseCommand, schemas);
  const selectedNestedPath = schemaKey === baseCommand ? "" : schemaKey.slice(baseCommand.length + 1);
  const groups: Array<{ name: string; options: CliHelpOption[] }> = [];
  for (const option of editable) {
    const name = option.group || "";
    const existing = groups.find((group) => group.name === name);
    if (existing) existing.options.push(option);
    else groups.push({ name, options: [option] });
  }
  for (const group of groups)
    group.options.sort((a, b) => optionPrimaryName(a).localeCompare(optionPrimaryName(b)));

  const pickInto = async (kind: PathPickKind, apply: (path: string) => void) => {
    if (!onPickPath) return;
    const picked = await onPickPath(kind);
    if (picked) apply(picked);
  };

  const renderOption = (option: CliHelpOption) => (
    <CliOptionField
      key={optionPrimaryName(option)}
      option={option}
      args={args}
      onChange={onChange}
      surface="xblox"
      variableOptions={variableOptions}
      inputStyle={inputStyle}
      onPickPath={onPickPath}
    />
  );

  const posKind = positionalPickerKind(positionalOptions);
  const positionalValue = getPositionalArgsText(baseCommand, schemaKey, schema, args);

  const fields = (
    <>
      {nestedOptions.length ? (
        <ParamField label="Subcommand">
          <Select
            value={selectedNestedPath}
            onChange={(next) => onChange(replaceSubcommandPath(baseCommand, args, schemas, next))}
            options={[
              { value: "", label: "(top level)" },
              ...nestedOptions,
            ]}
          />
        </ParamField>
      ) : null}
      {positionalOptions.length ? (
        <ParamField label="Positionals" tooltip="One token per line">
          <div className="xblox-path-field-row">
            <VariableTextField
              value={positionalValue}
              variables={variableOptions}
              rows={Math.max(2, Math.min(4, positionalOptions.length + 1))}
              onChange={(next) => onChange(setPositionalArgsText(baseCommand, schemaKey, schema, args, next))}
              inputStyle={inputStyle}
              placeholder="one token per line"
            />
            {onPickPath && (posKind === "file" || posKind === "both") ? (
              <PathPickButton kind="file" onClick={() => void pickInto("file", (path) => {
                onChange(setPositionalArgsText(baseCommand, schemaKey, schema, args, positionalValue ? `${positionalValue}\n${path}` : path));
              })} />
            ) : null}
            {onPickPath && (posKind === "folder" || posKind === "both") ? (
              <PathPickButton kind="folder" onClick={() => void pickInto("folder", (path) => {
                onChange(setPositionalArgsText(baseCommand, schemaKey, schema, args, positionalValue ? `${positionalValue}\n${path}` : path));
              })} />
            ) : null}
          </div>
        </ParamField>
      ) : null}
      {groups.map((group) => {
        const body = group.options.map(renderOption);
        return group.name ? (
          <CliArgGroup key={group.name} title={group.name}>{body}</CliArgGroup>
        ) : (
          <div key="__ungrouped__" className="xblox-cli-args-ungrouped">{body}</div>
        );
      })}
    </>
  );

  return <div className="xblox-cli-args-editor">{fields}</div>;
}
