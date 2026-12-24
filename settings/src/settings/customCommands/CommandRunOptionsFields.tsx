import type {
  CommandVariableOption,
  CustomCommandItem,
} from "@pm/shared/customCommands/types";
import { isXbloxScriptCommand, type PathPickKind } from "@pm/shared/customCommands/cliArgs";
import { useT, type Translation } from "@/i18n/I18nContext";
import { VariableInputField } from "@pm/shared/components/VariableFields";
import { CheckRow, FieldRow, PickerIconBtn, SelectField } from "./FormControls";

export type CommandProcessActionKind = "cli" | "external" | "xblox";

export function CommandNotifyFields({
  item,
  onChange,
  withHelp,
}: {
  item: CustomCommandItem;
  onChange: (patch: Partial<CustomCommandItem>) => void;
  withHelp?: boolean;
}) {
  const tr = useT();
  const runOptions = item.runOptions || {};
  return (
    <>
      <CheckRow
        label={tr.cmdLblNotifyOnFinish}
        title={tr.cmdHelpNotifyOnFinish}
        description={withHelp ? tr.cmdHelpNotifyOnFinish : undefined}
        checked={!!runOptions.notifyOnFinish}
        onChange={(checked) => onChange({
          runOptions: { ...runOptions, notifyOnFinish: checked || undefined },
        })}
      />
      <CheckRow
        label={tr.cmdLblNotifyUi}
        title={tr.cmdHelpNotifyUi}
        description={withHelp ? tr.cmdHelpNotifyUi : undefined}
        checked={!!runOptions.notifyUi}
        onChange={(checked) => onChange({
          runOptions: { ...runOptions, notifyUi: checked || undefined },
        })}
      />
      <CheckRow
        label={tr.cmdLblNotifyTts}
        title={tr.cmdHelpNotifyTts}
        description={withHelp ? tr.cmdHelpNotifyTts : undefined}
        checked={!!runOptions.notifyTts}
        onChange={(checked) => onChange({
          runOptions: { ...runOptions, notifyTts: checked || undefined },
        })}
      />
      <CheckRow
        label={tr.cmdLblOpenFileOnFinish}
        title={tr.cmdHelpOpenFileOnFinish}
        description={withHelp ? tr.cmdHelpOpenFileOnFinish : undefined}
        checked={!!runOptions.openFile}
        onChange={(checked) => onChange({
          runOptions: { ...runOptions, openFile: checked || undefined },
        })}
      />
      <CheckRow
        label={tr.cmdLblOpenInNewInstance}
        title={tr.cmdHelpOpenInNewInstance}
        description={withHelp ? tr.cmdHelpOpenInNewInstance : undefined}
        checked={!!runOptions.openInNewInstance}
        onChange={(checked) => onChange({
          runOptions: { ...runOptions, openInNewInstance: checked || undefined },
        })}
      />
    </>
  );
}

export function commandProcessActionKind(item: CustomCommandItem): CommandProcessActionKind | null {
  if (isXbloxScriptCommand(item)) return "xblox";
  if (item.cliCommand) return "cli";
  if (item.externalCommand) return "external";
  return null;
}

function logLevelOptions(tr: Translation) {
  return [
    { value: "", label: tr.cmdOptLogLevelDefault },
    { value: "trace", label: tr.cmdOptLogLevelTrace },
    { value: "debug", label: tr.cmdOptLogLevelDebug },
    { value: "info", label: tr.cmdOptLogLevelInfo },
    { value: "warn", label: tr.cmdOptLogLevelWarn },
    { value: "error", label: tr.cmdOptLogLevelError },
    { value: "critical", label: tr.cmdOptLogLevelCritical },
    { value: "off", label: tr.cmdOptLogLevelOff },
  ];
}

export function commandRunOptionsSearchTerms(tr: Translation, item: CustomCommandItem): Array<string | undefined> {
  const runOptions = item.runOptions || {};
  const source = item.source || {};
  const external = item.externalCommand || {};
  return [
    tr.cmdLblShowParameterDialog, tr.cmdLblToggle, tr.cmdLblSelectionMode,
    tr.cmdLblWorkingDir, tr.cmdLblLogLevel, tr.cmdLblSequential, tr.cmdLblRunInConsole,
    tr.cmdLblExternalProcess, tr.cmdLblNewShellWindow, tr.cmdLblCloseOnExit, tr.cmdLblCloseWithOwner,
    tr.cmdLblShowInQueue, tr.cmdScheduleSingleton, tr.cmdSecNotifications,
    tr.cmdLblNotifyOnFinish, tr.cmdLblNotifyUi,
    tr.cmdLblNotifyTts, tr.cmdLblOpenFileOnFinish, tr.cmdLblOpenInNewInstance,
    item.cwd, item.logLevel, source.selectionMode, external.cwd,
    runOptions.sequential === false ? "false" : undefined,
    runOptions.singleton ? "true" : undefined,
    runOptions.runInConsole ? "true" : undefined,
    runOptions.externalProcess ? "true" : undefined,
    runOptions.newShellWindow ? "true" : undefined,
    runOptions.closeOnExit ? "true" : undefined,
    runOptions.closePolicy, runOptions.showInQueue === false ? "false" : undefined,
    runOptions.notifyOnFinish ? "true" : undefined,
    runOptions.notifyUi ? "true" : undefined,
    runOptions.notifyTts ? "true" : undefined,
    runOptions.openFile ? "true" : undefined,
    runOptions.openInNewInstance ? "true" : undefined,
  ];
}

export function CommandRunOptionsFields({
  item,
  onChange,
  variableOptions = [],
  onPickPath,
  featureConsole,
  featureQueueView,
}: {
  item: CustomCommandItem;
  onChange: (patch: Partial<CustomCommandItem>) => void;
  variableOptions?: CommandVariableOption[];
  onPickPath?: (kind: PathPickKind) => Promise<string | undefined>;
  featureConsole?: boolean;
  featureQueueView?: boolean;
}) {
  const tr = useT();
  const actionKind = commandProcessActionKind(item);
  if (!actionKind) return null;

  const runOptions = item.runOptions || {};
  const source = item.source || {};
  const logLevels = logLevelOptions(tr);

  const pickPath = async (kind: PathPickKind, apply: (path: string) => void) => {
    if (!onPickPath) return;
    const path = await onPickPath(kind);
    if (path) apply(path);
  };

  return (
    <>
      {actionKind === "cli" || actionKind === "xblox" ? (
        <>
          <FieldRow label={tr.cmdLblWorkingDir} wide>
            <div className="pm-custom-input-row">
              <VariableInputField
                value={item.cwd || ""}
                variables={variableOptions}
                onChange={(cwd) => onChange({ cwd })}
                placeholder={tr.cmdPhWorkingDir}
              />
              {onPickPath ? (
                <PickerIconBtn
                  kind="folder"
                  title={tr.cmdBtnPickFolder}
                  onClick={() => void pickPath("folder", (cwd) => onChange({ cwd }))}
                />
              ) : null}
            </div>
          </FieldRow>
          <FieldRow label={tr.cmdLblLogLevel}>
            <SelectField
              value={item.logLevel || ""}
              options={logLevels}
              onChange={(value) => onChange({ logLevel: value as CustomCommandItem["logLevel"] })}
            />
          </FieldRow>
        </>
      ) : null}
      <FieldRow label={tr.cmdLblSelectionMode} wide>
        <SelectField
          value={source.selectionMode || "aggregate"}
          options={[
            { value: "aggregate", label: tr.cmdOptSelectionAggregate },
            { value: "perItem", label: tr.cmdOptSelectionPerItem },
          ]}
          onChange={(value) =>
            onChange({
              source: {
                ...source,
                selectionMode: value as NonNullable<CustomCommandItem["source"]>["selectionMode"],
              },
            })
          }
        />
      </FieldRow>
      <div className="pm-custom-toggle-grid">
        <CheckRow
          label={tr.cmdLblSequential}
          checked={runOptions.sequential !== false}
          onChange={(checked) => onChange({ runOptions: { ...runOptions, sequential: checked } })}
        />
        <CheckRow
          label={tr.cmdScheduleSingleton}
          checked={!!runOptions.singleton}
          onChange={(checked) => onChange({ runOptions: { ...runOptions, singleton: checked } })}
        />
        {featureConsole !== false ? (
          <CheckRow
            label={tr.cmdLblRunInConsole}
            checked={!!runOptions.runInConsole}
            onChange={(checked) => onChange({ runOptions: { ...runOptions, runInConsole: checked } })}
          />
        ) : null}
        {actionKind === "xblox" ? (
          <CheckRow
            label={tr.cmdLblExternalProcess}
            checked={!!runOptions.externalProcess}
            onChange={(checked) => onChange({ runOptions: { ...runOptions, externalProcess: checked } })}
          />
        ) : null}
        <CheckRow
          label={tr.cmdLblNewShellWindow}
          checked={!!runOptions.newShellWindow}
          onChange={(checked) => onChange({ runOptions: { ...runOptions, newShellWindow: checked } })}
        />
        <CheckRow
          label={tr.cmdLblCloseOnExit}
          checked={!!runOptions.closeOnExit}
          onChange={(checked) => onChange({ runOptions: { ...runOptions, closeOnExit: checked } })}
        />
        <CheckRow
          label={tr.cmdLblCloseWithOwner}
          checked={runOptions.closePolicy === "closeWithOwner"}
          onChange={(checked) => onChange({
            runOptions: { ...runOptions, closePolicy: checked ? "closeWithOwner" : "persist" },
          })}
        />
        {featureQueueView !== false ? (
          <CheckRow
            label={tr.cmdLblShowInQueue}
            checked={runOptions.showInQueue !== false}
            onChange={(checked) => onChange({ runOptions: { ...runOptions, showInQueue: checked } })}
          />
        ) : null}
      </div>
    </>
  );
}
