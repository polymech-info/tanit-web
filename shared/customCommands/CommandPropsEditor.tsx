import type { CSSProperties } from "react";
import { useEffect, useMemo, useState } from "react";

import { applyUserDataText, argsText, commandPayloadRows, devAppCommandOptions, devRibbonCommandOptions, fromArgsText, fromCsv, sortAppCommandOptions, sortCommandOptions, sortCommandOptionsByGroup, toCsv, userDataText, withCliCommandGroups } from "./helpers";
import type {
  AppCommandOption,
  CliCommandOption,
  CliHelpSchema,
  CommandVariableOption,
  CustomCommandItem,
  RibbonCommandOption,
  SetVariableUserData,
} from "./types";
import { VariableInputField, VariableTextField } from "./VariableBuilder";
import { Select } from "../components/Select";
import { Checkbox } from "../components/ui/checkbox";
import { XbloxVariablesEditor } from "../xblox/VariablesEditor";
import {
  ManifestParamFields,
  applyManifestParamPatch,
  manifestValuesFromCommand,
} from "../xblox/ManifestParamFields";
import { CliArgsEditor } from "./CliArgsEditor";
import {
  XBLOX_SCRIPT_COMMAND,
  XBLOX_SCRIPT_RUN_ARGS,
  isXbloxScriptCommand,
  setXbloxScopeArgsFromJson,
  setXbloxScriptPath,
  xbloxContextEditorValue,
  xbloxDialogParameterNames,
  xbloxScriptPath,
  xbloxVariableParams,
  type PathPickKind,
  type XbloxScriptInfo,
} from "./cliArgs";
import type { ManifestLoadOptions } from "../xblox/ManifestParamFields";
import { isChatWebEnabled, isVoiceCommandsEnabled } from "../settings/featurePolicy";

// ── setVariable userData helpers ─────────────────────────────────────────────

function asSetVarData(raw: unknown): SetVariableUserData {
  if (raw && typeof raw === "object" && !Array.isArray(raw))
    return raw as SetVariableUserData;
  return {};
}

function patchSetVarData(item: CustomCommandItem, patch: Partial<SetVariableUserData>): CustomCommandItem {
  const prev = asSetVarData(item.userData);
  return { ...item, userData: { ...prev, ...patch } };
}

function patchSetVarInjection(item: CustomCommandItem, patch: Partial<NonNullable<SetVariableUserData["injection"]>>): CustomCommandItem {
  const prev = asSetVarData(item.userData);
  return { ...item, userData: { ...prev, injection: { ...prev.injection, ...patch } } };
}

type CommandPropsEditorProps = {
  value: CustomCommandItem;
  onChange?: (value: CustomCommandItem) => void;
  inputStyle?: CSSProperties;
  readOnly?: boolean;
  hiddenFields?: readonly string[];
  cliCommands?: CliCommandOption[];
  appCommands?: AppCommandOption[];
  ribbonCommands?: RibbonCommandOption[];
  variableOptions?: CommandVariableOption[];
  cliCommandSchemas?: Record<string, CliHelpSchema>;
  onLoadCliSchemaTree?: (commandId: string) => Promise<Record<string, CliHelpSchema>>;
  onLoadXbloxScriptInfo?: (path: string) => Promise<XbloxScriptInfo>;
  onLoadOptions?: ManifestLoadOptions;
  onPickPath?: (kind: PathPickKind) => Promise<string | undefined>;
};

function setStringField(command: CustomCommandItem, key: keyof CustomCommandItem, value: string): CustomCommandItem {
  const next = { ...command };
  if (!value.trim()) {
    delete next[key];
  } else {
    (next as Record<string, unknown>)[key as string] = value;
  }
  return next;
}

function setBooleanField(command: CustomCommandItem, key: keyof CustomCommandItem, value: boolean): CustomCommandItem {
  return { ...command, [key]: value };
}

function clearActionFields(command: CustomCommandItem): CustomCommandItem {
  const next = { ...command };
  delete next.cliCommand;
  delete next.appCommand;
  delete next.ribbonCommand;
  delete next.externalCommand;
  delete next.url;
  delete next.path;
  return next;
}

function actionKind(command: CustomCommandItem) {
  if (isXbloxScriptCommand(command)) return "xblox";
  if (command.cliCommand) return "cli";
  if (command.appCommand) return "app";
  if (command.ribbonCommand) return "ribbon";
  if (command.externalCommand) return "external";
  if (command.url) return "url";
  if (command.path) return "path";
  return "metadata";
}

function textRows(value: string) {
  return value.includes("\n") ? 4 : 1;
}

export function CommandPropsEditor({
  value,
  onChange,
  inputStyle,
  readOnly,
  hiddenFields = [],
  cliCommands,
  appCommands: appCommandsProp,
  ribbonCommands: ribbonCommandsProp,
  variableOptions,
  cliCommandSchemas,
  onLoadCliSchemaTree,
  onLoadXbloxScriptInfo,
  onLoadOptions,
  onPickPath,
}: CommandPropsEditorProps) {
  // Empty arrays mean "host sent nothing" — fall back to the curated dev lists
  // so standalone / mock hosts still get a usable picker (settings + xblox).
  const appCommands = sortAppCommandOptions(appCommandsProp?.length ? appCommandsProp : devAppCommandOptions());
  const ribbonCommands = sortCommandOptions(ribbonCommandsProp?.length ? ribbonCommandsProp : devRibbonCommandOptions());
  const cliCommandOptions = sortCommandOptionsByGroup(withCliCommandGroups(cliCommands));
  const source = value.source || {};
  const output = value.output || {};
  const runOptions = value.runOptions || {};
  const external = value.externalCommand || {};
  const currentAction = actionKind(value);
  const hidden = new Set(hiddenFields);
  const show = (field: string) => !hidden.has(field);
  const scriptPath = currentAction === "xblox" ? xbloxScriptPath(value.args) : "";
  const [xbloxInfo, setXbloxInfo] = useState<XbloxScriptInfo | null>(null);
  const [loadedSchemas, setLoadedSchemas] = useState<Record<string, CliHelpSchema>>({});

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

  const selectedCli = value.cliCommand || "";
  useEffect(() => {
    let cancelled = false;
    if (currentAction !== "cli" || !selectedCli || !onLoadCliSchemaTree) return;
    onLoadCliSchemaTree(selectedCli)
      .then((schemas) => { if (!cancelled) setLoadedSchemas(schemas); })
      .catch(() => { if (!cancelled) setLoadedSchemas({}); });
    return () => { cancelled = true; };
  }, [currentAction, selectedCli, onLoadCliSchemaTree]);

  const schemas = useMemo(
    () => ({ ...loadedSchemas, ...(cliCommandSchemas || {}) }),
    [cliCommandSchemas, loadedSchemas],
  );
  const hasCliSchema = currentAction === "cli" && !!(schemas[selectedCli] || Object.keys(schemas).some((key) => key === selectedCli || key.startsWith(`${selectedCli} `)));

  if (readOnly || !onChange) {
    return (
      <section className="xblox-command-props">
        <h4>Command properties</h4>
        {commandPayloadRows(value as Record<string, unknown>).map(([key, rowValue]) => (
          <label key={key}>
            {key}
            <textarea readOnly value={rowValue} rows={textRows(rowValue)} style={inputStyle} />
          </label>
        ))}
      </section>
    );
  }

  const commit = onChange;

  function setAction(kind: string) {
    const next = clearActionFields(value);
    if (kind === "cli") commit({ ...next, cliCommand: cliCommandOptions.find((c) => c.available !== false)?.id || "resize" });
    else if (kind === "xblox") commit({ ...next, cliCommand: XBLOX_SCRIPT_COMMAND, args: [...XBLOX_SCRIPT_RUN_ARGS, ""] });
    else if (kind === "app") commit({ ...next, appCommand: appCommands[0]?.id || "chat" });
    else if (kind === "external") commit({ ...next, externalCommand: { mode: "shell", shellLine: "" } });
    else if (kind === "url") commit({ ...next, url: "" });
    else if (kind === "path") commit({ ...next, path: "" });
    else commit(next);
  }

  const callOnly = hidden.has("label") && hidden.has("id");

  return (
    <section className="xblox-command-props">
      {callOnly ? null : <h4>Command properties</h4>}
      {show("id") ? <label>
        ID
        <input value={value.id ?? ""} onChange={(event) => commit(setStringField(value, "id", event.target.value))} style={inputStyle} />
      </label> : null}
      {show("label") ? <label>
        Name
        <input value={value.label ?? ""} onChange={(event) => commit(setStringField(value, "label", event.target.value))} style={inputStyle} />
      </label> : null}
      {show("type") ? <label>
        Type
        <Select
          value={value.type || "button"}
          onChange={(v) => commit({ ...value, type: v as CustomCommandItem["type"] })}
          options={[
            { value: "button", label: "Button" },
            { value: "dropdown", label: "Dropdown" },
            { value: "separator", label: "Separator" },
          ]}
        />
      </label> : null}
      {show("tooltip") ? <label>
        Tooltip
        <input value={value.tooltip ?? ""} onChange={(event) => commit(setStringField(value, "tooltip", event.target.value))} style={inputStyle} />
      </label> : null}

      {/* ── Action kind selector ── */}
      <label className="xblox-param-field">
        Action
        <Select
          value={currentAction}
          onChange={setAction}
          options={[
            { value: "metadata", label: "None / metadata" },
            { value: "cli",      label: "CLI command" },
            { value: "xblox",    label: "XBlox script" },
            { value: "app",      label: "App command" },
            { value: "external", label: "External command" },
            { value: "url",      label: "Open URL" },
            { value: "path",     label: "Open path" },
          ]}
        />
      </label>

      {/* ── CLI command ── */}
      {currentAction === "cli" ? (
        <>
          <label className="xblox-param-field">
            CLI command
            {cliCommandOptions.length ? (
              <Select
                value={value.cliCommand ?? ""}
                onChange={(v) => commit({ ...value, cliCommand: v })}
                options={cliCommandOptions.map((c) => ({
                  value: c.id,
                  label: c.label || c.id,
                  disabled: c.available === false,
                  group: c.group,
                }))}
                searchable
                order="alpha"
              />
            ) : (
              <VariableInputField value={value.cliCommand ?? ""} variables={variableOptions} onChange={(next) => commit(setStringField(value, "cliCommand", next))} inputStyle={inputStyle} />
            )}
          </label>
          {hasCliSchema ? (
            <CliArgsEditor
              baseCommand={selectedCli}
              args={value.args}
              schemas={schemas}
              variableOptions={variableOptions}
              inputStyle={inputStyle}
              onPickPath={onPickPath}
              onChange={(nextArgs) => commit({ ...value, args: nextArgs })}
            />
          ) : (
            <label className="xblox-param-field xblox-prop-wide">
              Args
              <VariableTextField
                value={argsText(value.args)}
                variables={variableOptions}
                onChange={(text) => commit({ ...value, args: fromArgsText(text) })}
                rows={3}
                inputStyle={inputStyle}
                placeholder="one argument per line"
              />
            </label>
          )}
          <label className="xblox-param-field">
            Working directory
            <VariableInputField value={value.cwd ?? ""} variables={variableOptions} onChange={(next) => commit(setStringField(value, "cwd", next))} inputStyle={inputStyle} />
          </label>
          <label className="xblox-param-field">
            Log level
            <Select
              value={value.logLevel || ""}
              onChange={(v) => commit({ ...value, logLevel: v as CustomCommandItem["logLevel"] })}
              options={[
                { value: "",         label: "Use app default" },
                { value: "trace",    label: "Trace" },
                { value: "debug",    label: "Debug" },
                { value: "info",     label: "Info" },
                { value: "warn",     label: "Warn" },
                { value: "error",    label: "Error" },
                { value: "critical", label: "Critical" },
                { value: "off",      label: "Off" },
              ]}
            />
          </label>
        </>
      ) : null}

      {currentAction === "xblox" ? (
        <>
          <label>
            XBlox file
            <div className="pm-custom-input-row" style={{ display: "flex", gap: 6 }}>
              <VariableInputField
                value={scriptPath}
                variables={variableOptions}
                onChange={(path) => commit({ ...value, cliCommand: XBLOX_SCRIPT_COMMAND, args: setXbloxScriptPath(value.args, path) })}
                inputStyle={inputStyle}
                placeholder="path/to/script.xblox"
              />
              {onPickPath ? (
                <button
                  type="button"
                  style={inputStyle}
                  onClick={() => void onPickPath("file").then((path) => {
                    if (path) commit({ ...value, cliCommand: XBLOX_SCRIPT_COMMAND, args: setXbloxScriptPath(value.args, path) });
                  })}
                >File</button>
              ) : null}
            </div>
          </label>
          {xbloxInfo?.error ? <p className="xblox-prop-hint">{xbloxInfo.error}</p> : null}
          {scriptPath ? (
            <XbloxVariablesEditor
              title="XBlox context"
              value={xbloxContextEditorValue(xbloxInfo, value.args, { publicOnly: true })}
              error={null}
              canEdit
              inputStyle={inputStyle}
              variableOptions={variableOptions}
              emptyText="No public context variables."
              showActions={false}
              showVariableRowActions={false}
              showKindSelect={false}
              paramByName={xbloxVariableParams(xbloxInfo)}
              onLoadOptions={onLoadOptions}
              onPickPath={onPickPath}
              onChange={(contextJson) => commit({
                ...value,
                cliCommand: XBLOX_SCRIPT_COMMAND,
                args: setXbloxScopeArgsFromJson(
                  value.args,
                  contextJson,
                  xbloxDialogParameterNames(xbloxInfo, value.args),
                ),
              })}
              onApply={() => {}}
            />
          ) : null}
          <label>
            Extra args
            <VariableTextField
              value={argsText((value.args || []).slice(3))}
              variables={variableOptions}
              onChange={(text) => commit({
                ...value,
                cliCommand: XBLOX_SCRIPT_COMMAND,
                args: [...XBLOX_SCRIPT_RUN_ARGS, scriptPath, ...fromArgsText(text)],
              })}
              rows={2}
              inputStyle={inputStyle}
              placeholder="optional --name value overrides"
            />
          </label>
        </>
      ) : null}

      {/* ── App command ── */}
      {currentAction === "app" ? (
        <>
          <label>
            App command
            <Select
              value={value.appCommand ?? ""}
              onChange={(v) => commit({ ...value, appCommand: v })}
              options={appCommands.map((c) => ({
                value: c.id,
                label: c.label || c.id,
                disabled: c.available === false,
                group: c.group,
              }))}
              searchable
              order="alpha"
            />
          </label>
          {(() => {
            const selectedApp = appCommands.find((c) => c.id === value.appCommand);
            const appParams = selectedApp?.params || [];
            if (!appParams.length) {
              return (
                <label>
                  Args
                  <VariableTextField value={argsText(value.args)} variables={variableOptions} onChange={(text) => commit({ ...value, args: fromArgsText(text) })} rows={2} inputStyle={inputStyle} placeholder="one argument per line" />
                </label>
              );
            }
            return (
              <ManifestParamFields
                params={appParams}
                values={manifestValuesFromCommand(value, appParams)}
                variableOptions={variableOptions}
                onPickPath={onPickPath}
                inputStyle={inputStyle}
                onPatch={(patch) => commit({ ...value, ...applyManifestParamPatch(value, appParams, patch) })}
              />
            );
          })()}
        </>
      ) : null}

      {/* Legacy ribbon payloads still render if present; picker removed from Action. */}
      {currentAction === "ribbon" ? (
        <label>
          Ribbon command
          <Select
            value={value.ribbonCommand ?? ""}
            onChange={(v) => commit({ ...value, ribbonCommand: v })}
            options={ribbonCommands.map((c) => ({
              value: c.id,
              label: c.label || c.id,
              disabled: c.available === false,
            }))}
            searchable
            order="alpha"
          />
        </label>
      ) : null}

      {/* ── URL / path ── */}
      {currentAction === "url" ? (
        <label>
          URL
          <VariableInputField value={value.url ?? ""} variables={variableOptions} onChange={(next) => commit(setStringField(value, "url", next))} inputStyle={inputStyle} />
        </label>
      ) : null}
      {currentAction === "path" ? (
        <label>
          Path
          <VariableInputField value={value.path ?? ""} variables={variableOptions} onChange={(next) => commit(setStringField(value, "path", next))} inputStyle={inputStyle} />
        </label>
      ) : null}

      {/* ── External command ── */}
      {currentAction === "external" ? (
        <>
          <label>
            Mode
            <Select
              value={external.mode || "shell"}
              onChange={(v) => commit({ ...value, externalCommand: { ...external, mode: v as NonNullable<CustomCommandItem["externalCommand"]>["mode"] } })}
              options={[
                { value: "shell", label: "Shell line" },
                { value: "argv",  label: "Command + args" },
              ]}
            />
          </label>
          {(external.mode || "shell") === "shell" ? <label>
            Shell line
            <VariableTextField value={external.shellLine ?? ""} variables={variableOptions} onChange={(shellLine) => commit({ ...value, externalCommand: { ...external, shellLine } })} rows={2} inputStyle={inputStyle} placeholder="variables are safely quoted; use ${RAW:NAME} for shell syntax" />
          </label> : (
            <>
              <label>
                External command
                <VariableInputField value={external.command ?? ""} variables={variableOptions} onChange={(command) => commit({ ...value, externalCommand: { ...external, command } })} inputStyle={inputStyle} />
              </label>
              <label>
                External args (one argument per line)
                <VariableTextField value={argsText(external.args)} variables={variableOptions} onChange={(text) => commit({ ...value, externalCommand: { ...external, args: fromArgsText(text) } })} rows={4} inputStyle={inputStyle} placeholder={"--flag\n${CURRENT_FILE}"} />
              </label>
            </>
          )}
          <label>
            CWD
            <VariableInputField value={external.cwd ?? ""} variables={variableOptions} onChange={(cwd) => commit({ ...value, externalCommand: { ...external, cwd } })} inputStyle={inputStyle} />
          </label>
        </>
      ) : null}

      {/* ── Run options ── */}
      {show("runOptions") ? <label>
        <Checkbox checked={runOptions.sequential ?? true} onCheckedChange={(next) => commit({ ...value, runOptions: { ...runOptions, sequential: next === true } })} />
        Sequential
      </label> : null}
      {show("runOptions") ? <label>
        <Checkbox checked={!!runOptions.newShellWindow} onCheckedChange={(next) => commit({ ...value, runOptions: { ...runOptions, newShellWindow: next === true } })} />
        New shell window
      </label> : null}
      {show("runOptions") ? <label>
        <Checkbox checked={!!runOptions.externalProcess} onCheckedChange={(next) => commit({ ...value, runOptions: { ...runOptions, externalProcess: next === true } })} />
        External process
      </label> : null}
      {show("runOptions") ? <label>
        <Checkbox checked={!!runOptions.closeOnExit} onCheckedChange={(next) => commit({ ...value, runOptions: { ...runOptions, closeOnExit: next === true } })} />
        Close on exit
      </label> : null}
      {show("runOptions") ? <label>
        Close policy
        <Select
          value={runOptions.closePolicy || "persist"}
          onChange={(v) => commit({ ...value, runOptions: { ...runOptions, closePolicy: v as NonNullable<CustomCommandItem["runOptions"]>["closePolicy"] } })}
          options={[
            { value: "persist",        label: "Persist (detached)" },
            { value: "closeWithOwner", label: "Close with owner" },
          ]}
        />
      </label> : null}

      {/* ── Source/output (hidden by default in xblox context) ── */}
      {show("source") ? <label>
        Source kind
        <Select
          value={source.kind || "selection"}
          onChange={(v) => commit({ ...value, source: { ...source, kind: v as NonNullable<CustomCommandItem["source"]>["kind"] } })}
          options={[
            { value: "selection", label: "Current selection" },
            { value: "files",     label: "Files" },
            { value: "folders",   label: "Folders" },
            { value: "custom",    label: "Custom payload" },
          ]}
        />
      </label> : null}
      {show("source") ? <label>
        Source files
        <textarea value={toCsv(source.files)} onChange={(event) => commit({ ...value, source: { ...source, files: fromCsv(event.target.value) } })} rows={2} style={inputStyle} />
      </label> : null}
      {show("source") ? <label>
        Source folders
        <textarea value={toCsv(source.folders)} onChange={(event) => commit({ ...value, source: { ...source, folders: fromCsv(event.target.value) } })} rows={2} style={inputStyle} />
      </label> : null}
      {show("output") ? <label>
        Output directory
        <input value={output.directory ?? ""} onChange={(event) => commit({ ...value, output: { ...output, directory: event.target.value } })} style={inputStyle} />
      </label> : null}
      {show("output") ? <label>
        Filename pattern
        <input value={output.filenamePattern ?? ""} onChange={(event) => commit({ ...value, output: { ...output, filenamePattern: event.target.value } })} style={inputStyle} />
      </label> : null}

      {/* ── setVariable userData ── */}
      {value.appCommand === "setVariable" ? (() => {
        const sv = asSetVarData(value.userData);
        const inj = sv.injection || {};
        const varType = sv.type || "bool";
        return (
          <>
            <label>
              Variable name
              <input value={sv.variable ?? ""} placeholder="e.g. notify_when_done" onChange={(e) => commit(patchSetVarData(value, { variable: e.target.value || undefined }))} style={inputStyle} />
            </label>
            <label>
              Variable type
              <Select
                value={varType}
                onChange={(v) => commit(patchSetVarData(value, { type: v as SetVariableUserData["type"], value: undefined }))}
                options={[
                  { value: "bool", label: "Bool (toggle)" },
                  { value: "int",  label: "Int" },
                  { value: "enum", label: "Enum" },
                ]}
              />
            </label>
            {varType !== "bool" ? (
              <label>
                Value ({varType === "int" ? "number" : "enum string"})
                <input value={sv.value != null ? String(sv.value) : ""} onChange={(e) => commit(patchSetVarData(value, { value: varType === "int" ? Number(e.target.value) || 0 : e.target.value }))} style={inputStyle} />
              </label>
            ) : null}
            <label>
              Injection — system prompt
              <textarea value={inj.system ?? ""} rows={4} onChange={(e) => commit(patchSetVarInjection(value, { system: e.target.value || undefined }))} style={inputStyle} />
            </label>
            <label>
              Injection — planner hint
              <textarea value={inj.planner ?? ""} rows={2} onChange={(e) => commit(patchSetVarInjection(value, { planner: e.target.value || undefined }))} style={inputStyle} />
            </label>
          </>
        );
      })() : null}

      {show("showInAssistantBar") ? <label>
        <Checkbox checked={!!value.showInAssistantBar} onCheckedChange={(next) => commit(setBooleanField(value, "showInAssistantBar", next === true))} />
        Show in Assistant Bar
      </label> : null}
      {show("toggle") ? <label>
        <Checkbox checked={!!value.toggle} onCheckedChange={(next) => commit(setBooleanField(value, "toggle", next === true))} />
        Run toggle (start if idle, stop if running)
      </label> : null}
      {show("asLlmTool") && isChatWebEnabled() ? <label>
        <Checkbox checked={!!value.asLlmTool} onCheckedChange={(next) => commit(setBooleanField(value, "asLlmTool", next === true))} />
        Chat command
      </label> : null}
      {show("asVoiceCommand") && isVoiceCommandsEnabled() ? <label>
        <Checkbox checked={!!value.asVoiceCommand} onCheckedChange={(next) => commit(setBooleanField(value, "asVoiceCommand", next === true))} />
        Voice command
      </label> : null}
      {show("voiceCommand") && isVoiceCommandsEnabled() ? <label>
        Spoken phrases
        <input
          value={value.voiceCommand ?? ""}
          disabled={!value.asVoiceCommand}
          onChange={(e) => commit(setStringField(value, "voiceCommand", e.target.value))}
          placeholder="screenshot, screen shot"
          style={inputStyle}
        />
      </label> : null}
      {show("enabled") ? <label>
        <Checkbox checked={value.enabled ?? true} onCheckedChange={(next) => commit(setBooleanField(value, "enabled", next === true))} />
        Enabled
      </label> : null}
      {show("visible") ? <label>
        <Checkbox checked={value.visible ?? true} onCheckedChange={(next) => commit(setBooleanField(value, "visible", next === true))} />
        Visible
      </label> : null}

      {show("rawJson") ? <label>
        Raw JSON
        <textarea readOnly value={JSON.stringify(value, null, 2)} rows={6} style={inputStyle} />
      </label> : null}
    </section>
  );
}
