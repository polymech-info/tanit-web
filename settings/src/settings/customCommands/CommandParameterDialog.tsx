import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  AppCommandOption,
  CliHelpSchema,
  CommandVariableOption,
  CustomCommandItem,
} from "@pm/shared/customCommands/types";
import { settingsCommandActionKind } from "@pm/shared/customCommands/helpers";
import {
  ManifestParamFields,
  applyManifestParamPatch,
  manifestValuesFromCommand,
} from "@pm/shared/xblox/ManifestParamFields";
import type { SettingsCommandRpc } from "@pm/shared/settings/commandsClient";
import { postWindowCommand, settingsLog } from "@pm/shared/settings/hostRpc";
import { fetchTablerFilledSvg } from "@pm/shared/tablerIcons/iconSvg";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useT } from "@/i18n/I18nContext";
import {
  CommandEditorSearchRow,
  EditorSection,
  FieldRow,
  editorSearchMatches,
  normalizeEditorSearch,
} from "./FormControls";
import {
  CommandNotifyFields,
  CommandRunOptionsFields,
  commandProcessActionKind,
  commandRunOptionsSearchTerms,
} from "./CommandRunOptionsFields";
import { argsText, fromArgsText } from "./helpers";
import { VariableTextField } from "@pm/shared/components/VariableFields";
import { XbloxVariablesEditor } from "@pm/shared/xblox/VariablesEditor";
import { shouldCloseSettingsOnEscape } from "@pm/shared/ui/overlayTrap";
import {
  getOptionValue,
  humanizeOptionLabel,
  optionPrimaryName,
  withSchemaDefaults,
  optionValueIsSet,
} from "@pm/shared/customCommands/cliArgs";
import {
  CliArgsFields,
  isXbloxScriptCommand,
  schemaKeyForArgs,
  setXbloxScopeArgsFromJson,
  loadXbloxUiOptions,
  xbloxContextEditorValue,
  xbloxDialogParameterNames,
  xbloxScriptPath,
  xbloxVariableParams,
  summarizeXbloxScriptInfo,
  type XbloxScriptInfo,
} from "./CommandEditor";

type PathPickKind = "file" | "folder";

type CommandDialogGetReply = {
  command: CustomCommandItem & { iconPath?: string };
  variables?: CommandVariableOption[];
  appCommands?: AppCommandOption[];
};

function commandIconName(item: CustomCommandItem & { iconPath?: string }) {
  const fromField = item.icon?.trim();
  if (fromField)
    return fromField;
  const path = String(item.iconPath || "").replace(/\\/g, "/");
  const match = path.match(/([^/]+)\.svg$/i);
  return match?.[1] || "";
}

function CommandDialogTitleIcon({ name }: { name: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    if (!name) {
      setSvg("");
      return;
    }
    let active = true;
    void fetchTablerFilledSvg(name).then((next) => {
      if (active) setSvg(next);
    });
    return () => {
      active = false;
    };
  }, [name]);
  if (!svg) return null;
  return (
    <span
      className="pm-command-dialog-title-icon"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

type CommandParameterDialogProps = {
  commandId: string;
  rpc: SettingsCommandRpc;
  loadCliSchemaTree: (commandId: string) => Promise<Array<readonly [string, CliHelpSchema]>>;
  hostPost: (msg: Record<string, unknown>) => void;
  onPickPath?: (kind: PathPickKind) => Promise<string | undefined>;
  reloadKey?: string;
};

function commandActionKind(item: CustomCommandItem) {
  const kind = settingsCommandActionKind(item);
  return kind === "none" ? "unknown" : kind;
}

export function CommandParameterDialog({
  commandId,
  rpc,
  loadCliSchemaTree,
  hostPost,
  onPickPath,
  reloadKey = "",
}: CommandParameterDialogProps) {
  const tr = useT();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [item, setItem] = useState<CustomCommandItem | null>(null);
  const [variables, setVariables] = useState<CommandVariableOption[]>([]);
  const [appCommands, setAppCommands] = useState<AppCommandOption[]>([]);
  const [schemas, setSchemas] = useState<Record<string, CliHelpSchema>>({});
  const [xbloxInfo, setXbloxInfo] = useState<XbloxScriptInfo | null>(null);
  const [query, setQuery] = useState("");
  const [showSetArgsOnly, setShowSetArgsOnly] = useState(false);
  const [tab, setTab] = useState("parameters");
  const [openTick, setOpenTick] = useState(0);
  const seenVisibleRef = useRef(false);
  const title = item?.label || item?.tooltip || item?.id || commandId;
  const iconName = item ? commandIconName(item) : "";

  useEffect(() => {
    if (title) document.title = title;
  }, [title]);

  useEffect(() => {
    setTab("parameters");
  }, [commandId, reloadKey, openTick]);

  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState !== "visible")
        return;
      setTab("parameters");
      if (!seenVisibleRef.current) {
        seenVisibleRef.current = true;
        return;
      }
      setOpenTick((n) => n + 1);
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("pageshow", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    setBusy(true);
    setError("");
    setItem(null);
    setXbloxInfo(null);
    rpc<CommandDialogGetReply>("settingsCommandDialogGet", { commandId })
      .then(async (data) => {
        if (!mounted) return;
        const command = data.command || { id: commandId };
        setItem(command);
        setVariables(Array.isArray(data.variables) ? data.variables : []);
        setAppCommands(Array.isArray(data.appCommands) ? data.appCommands : []);
        if (isXbloxScriptCommand(command)) {
          const path = xbloxScriptPath(command.args);
          settingsLog("info", "commandDialog:xbloxInfo:fetch", {
            commandId,
            path,
            reloadKey,
            openTick,
          });
          try {
            const info = await rpc<XbloxScriptInfo>("settingsXbloxScriptInfoGet", { path });
            if (!mounted) return;
            const params = xbloxVariableParams(info);
            settingsLog("info", "commandDialog:xbloxInfo:ok", {
              commandId,
              path: info?.path,
              requestedPath: path,
              variables: summarizeXbloxScriptInfo(info),
              paramNames: Object.keys(params),
              paramKinds: Object.fromEntries(
                Object.entries(params).map(([name, param]) => [name, param.kind]),
              ),
              error: info?.error,
            });
            setXbloxInfo(info);
          } catch (e) {
            if (!mounted) return;
            const message = e instanceof Error ? e.message : String(e);
            settingsLog("error", "commandDialog:xbloxInfo:error", {
              commandId,
              path,
              error: message,
            });
            setXbloxInfo({ path, variables: [], error: message });
          }
        } else {
          const schemaCommand = command.cliCommand || command.ribbonCommand;
          if (schemaCommand) {
            try {
              const entries = await loadCliSchemaTree(schemaCommand);
              if (mounted) setSchemas(Object.fromEntries(entries));
            } catch {
              if (mounted) setSchemas({});
            }
          }
        }
      })
      .catch((e) => {
        if (mounted) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (mounted) setBusy(false);
      });
    return () => {
      mounted = false;
    };
  }, [commandId, loadCliSchemaTree, rpc, reloadKey, openTick]);

  const actionKind = item ? commandActionKind(item) : "unknown";
  const isXblox = !!item && isXbloxScriptCommand(item);
  const xbloxPath = isXblox ? xbloxScriptPath(item?.args) : "";
  const external = item?.externalCommand || {};
  const selectedCli = item?.cliCommand || item?.ribbonCommand || "";
  const selectedSchemaKey = useMemo(
    () => selectedCli ? schemaKeyForArgs(selectedCli, item?.args, schemas) : "",
    [selectedCli, item?.args, schemas],
  );
  const selectedSchema = selectedSchemaKey ? schemas[selectedSchemaKey] || schemas[selectedCli] : undefined;
  const processKind = item ? commandProcessActionKind(item) : null;
  const publicNames = isXblox ? xbloxDialogParameterNames(xbloxInfo, item?.args) : [];
  const xbloxHasParams = publicNames.length > 0;
  const xbloxParams = useMemo(() => xbloxVariableParams(xbloxInfo), [xbloxInfo]);

  useEffect(() => {
    if (!isXblox) return;
    settingsLog("info", "commandDialog:xbloxRender", {
      commandId,
      showXblox: !!(isXblox && xbloxPath),
      xbloxHasParams,
      publicNames,
      paramNames: Object.keys(xbloxParams),
      paramKinds: Object.fromEntries(Object.entries(xbloxParams).map(([name, param]) => [name, param.kind])),
      error: xbloxInfo?.error,
    });
  }, [commandId, isXblox, xbloxPath, xbloxHasParams, publicNames, xbloxParams, xbloxInfo?.error]);
  const searching = normalizeEditorSearch(query).length > 0;
  const appParams = item && actionKind === "app"
    ? (appCommands.find((c) => c.id === item.appCommand)?.params || [])
    : [];
  const showXblox = !!(isXblox && xbloxPath && (!searching || editorSearchMatches(
    query,
    tr.cmdSecParameters,
    tr.cmdSecParametersDesc,
    ...publicNames,
    ...(xbloxInfo?.variables || [])
      .filter((variable) => publicNames.includes(variable.name))
      .flatMap((variable) => [
        variable.name,
        variable.description,
        variable.text,
        variable.value == null ? "" : String(variable.value),
      ]),
    ...publicNames.flatMap((name) => {
      const args = item?.args || [];
      const index = args.indexOf(`--${name}`);
      return index >= 0 ? [args[index + 1] || ""] : [];
    }),
  )));
  const showCliSchema = !!(!isXblox && (actionKind === "cli" || actionKind === "launcher") && selectedCli && selectedSchema);
  const showCliRaw = !!(!isXblox && (actionKind === "cli" || actionKind === "launcher") && selectedCli && !selectedSchema && (!searching || editorSearchMatches(
    query,
    tr.cmdSecParameters,
    tr.cmdLblArgs,
    argsText(item?.args),
  )));
  const showApp = !!(actionKind === "app" && (!searching || editorSearchMatches(
    query,
    tr.cmdSecParameters,
    tr.cmdLblArgs,
    argsText(item?.args),
    ...appParams.flatMap((param) => [
      param.name,
      param.label,
      param.description,
      item ? String(manifestValuesFromCommand(item, appParams)[param.name] ?? "") : "",
    ]),
  )));
  const showExternal = !!(actionKind === "external" && !item?.cliSchema && (!searching || editorSearchMatches(
    query,
    tr.cmdSecParameters,
    tr.cmdLblArgs,
    argsText(external.args),
  )));
  const showAmbient = !!(actionKind === "external" && item?.cliSchema && item.cliSchema.options?.length && (!searching || (item.cliSchema.options || []).some((option) => editorSearchMatches(
    query,
    optionPrimaryName(option),
    humanizeOptionLabel(optionPrimaryName(option)),
    option.description,
    option.group,
    getOptionValue(external.args, option),
    ...option.names,
  ))));
  const showRun = !!(processKind && item && (!searching || editorSearchMatches(
    query,
    tr.cmdSecRunOptions,
    tr.cmdSecRunOptionsDesc,
    ...commandRunOptionsSearchTerms(tr, item),
  )));
  const cliSearchHit = !!(showCliSchema && selectedSchema && (
    !searching
      ? !showSetArgsOnly || (selectedSchema.options || []).some((option) => optionValueIsSet(item?.args, option))
      : (selectedSchema.options || []).some((option) => editorSearchMatches(
        query,
        optionPrimaryName(option),
        humanizeOptionLabel(optionPrimaryName(option)),
        option.description,
        option.group,
        getOptionValue(item?.args, option),
        ...option.names,
      ))
  ));
  const hasVisibleDialogContent = showXblox || cliSearchHit || showCliRaw || showApp || showExternal || showAmbient;

  const patch = (next: Partial<CustomCommandItem>) => {
    setItem((current) => current ? { ...current, ...next } : current);
  };

  useEffect(() => {
    setItem((current) => {
      const schema = current?.cliSchema;
      const external = current?.externalCommand;
      if (!schema?.name || !external) return current;
      const next = withSchemaDefaults(schema.name, schema.path || schema.name, schema, external.args);
      const prev = external.args || [];
      if (next.length === prev.length && next.every((value, index) => value === prev[index]))
        return current;
      return { ...current, externalCommand: { ...external, args: next } };
    });
  }, [item?.cliSchema]);

  const ok = () => {
    if (!item) return;
    hostPost({ t: "command_param_dialog_ok", command: item });
  };

  const cancel = () => hostPost({ t: "command_param_dialog_cancel" });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!shouldCloseSettingsOnEscape(event)) return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  return (
    <I18nShell>
      <div className="pm-window pm-command-dialog">
        <div
          id="titlebar"
          className="pm-drag-strip"
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest(".pm-window-controls")) return;
            postWindowCommand("cweb_max");
          }}
        >
          <div className="pm-drag-title">
            {iconName ? <CommandDialogTitleIcon name={iconName} /> : null}
            <span>{title}</span>
          </div>
          <div id="tb-btns" className="pm-window-controls" aria-label={tr.windowControls}>
            <button id="wbtn-min" type="button" title={tr.windowMinimize} aria-label={tr.windowMinimize} onClick={() => postWindowCommand("cweb_min")}>
              &minus;
            </button>
            <button id="wbtn-max" type="button" title={tr.windowMaximizeRestore} aria-label={tr.windowMaximizeRestore} onClick={() => postWindowCommand("cweb_max")}>
              □
            </button>
            <button id="wbtn-close" className="close" type="button" title={tr.windowClose} aria-label={tr.windowClose} onClick={cancel}>
              ×
            </button>
          </div>
        </div>
        <main className="pm-command-dialog-body">
          {error ? <p className="pm-error">{error}</p> : null}
          {busy ? <p className="muted">{tr.loading}</p> : null}
          {item ? (
            <Tabs value={tab} onValueChange={setTab} className="pm-command-dialog-tabs">
              <TabsList className="pm-command-dialog-tablist">
                <TabsTrigger value="general">{tr.cmdSecGeneral}</TabsTrigger>
                <TabsTrigger value="parameters">{tr.cmdSecParameters}</TabsTrigger>
                <TabsTrigger value="options">{tr.cmdSecRunOptions}</TabsTrigger>
              </TabsList>
              <TabsContent value="general" forceMount className="pm-command-dialog-tab">
                <EditorSection title={tr.cmdSecNotifications} className="one-col">
                  <CommandNotifyFields item={item} onChange={patch} withHelp />
                </EditorSection>
              </TabsContent>
              <TabsContent value="parameters" forceMount className="pm-command-dialog-tab">
              <CommandEditorSearchRow
                query={query}
                onQueryChange={setQuery}
                showSetArgsOnly={showSetArgsOnly}
                onShowSetArgsOnlyChange={setShowSetArgsOnly}
              />
              {searching && !hasVisibleDialogContent ? (
                <p className="muted pm-custom-editor-search-empty">{tr.cmdEditorSearchEmpty}</p>
              ) : null}
              {showXblox ? (
                <EditorSection
                  title={tr.cmdSecParameters}
                  description={tr.cmdSecParametersDesc}
                  className="one-col"
                >
                  {xbloxInfo?.error ? <p className="pm-error">{xbloxInfo.error}</p> : null}
                  {!xbloxInfo ? (
                    <p className="muted">{tr.loading}</p>
                  ) : xbloxHasParams ? (
                    <XbloxVariablesEditor
                      title=""
                      value={xbloxContextEditorValue(xbloxInfo, item.args, { publicOnly: true })}
                      error={null}
                      canEdit
                      showActions={false}
                      showVariableRowActions={false}
                      showKindSelect={false}
                      emptyText={tr.cmdParameterDialogEmpty}
                      variableOptions={variables}
                      paramByName={xbloxParams}
                      onPickPath={onPickPath}
                      onLoadOptions={(path) => loadXbloxUiOptions(rpc, path)}
                      onChange={(contextJson) => patch({
                        args: setXbloxScopeArgsFromJson(item.args, contextJson, publicNames),
                      })}
                      onApply={() => {}}
                    />
                  ) : (
                    <p className="muted">{tr.cmdParameterDialogEmpty}</p>
                  )}
                </EditorSection>
              ) : null}
              {showCliSchema ? (
                <CliArgsFields
                  baseCommand={selectedCli}
                  schemaKey={selectedSchemaKey}
                  schemas={schemas}
                  schema={selectedSchema}
                  args={item.args}
                  variableOptions={variables}
                  llmRpc={(method, payload) => rpc(method, payload)}
                  onPickPath={onPickPath}
                  variant="dialog"
                  settingsQuery={query}
                  showSetArgsOnly={showSetArgsOnly}
                  onChange={(args) => patch({ args })}
                />
              ) : null}
              {showCliRaw ? (
                <EditorSection title={tr.cmdSecParameters} description={tr.cmdSecParametersDesc} className="one-col">
                  <FieldRow label={tr.cmdLblArgs} wide>
                    <VariableTextField
                      value={argsText(item.args)}
                      variables={variables}
                      rows={1}
                      className="pm-command-dialog-arg-input"
                      onChange={(value) => patch({ args: fromArgsText(value) })}
                      placeholder={tr.cmdPhArgs}
                    />
                  </FieldRow>
                </EditorSection>
              ) : null}
              {showApp ? (
                <EditorSection title={tr.cmdSecParameters} description={tr.cmdSecParametersDesc} className="one-col">
                  {(() => {
                    if (appParams.length) {
                      return (
                        <ManifestParamFields
                          params={appParams}
                          values={manifestValuesFromCommand(item, appParams)}
                          variableOptions={variables}
                          onPickPath={onPickPath}
                          onLoadOptions={(path) => loadXbloxUiOptions(rpc, path)}
                          onPatch={(next) => patch(applyManifestParamPatch(item, appParams, next))}
                          renderField={({ label, title, wide, children }) => (
                            <FieldRow label={label} title={title} wide={wide}>{children}</FieldRow>
                          )}
                        />
                      );
                    }
                    return (
                      <FieldRow label={tr.cmdLblArgs} wide>
                        <VariableTextField
                          value={argsText(item.args)}
                          variables={variables}
                          rows={1}
                          className="pm-command-dialog-arg-input"
                          onChange={(value) => patch({ args: fromArgsText(value) })}
                          placeholder={tr.cmdPhArgs}
                        />
                      </FieldRow>
                    );
                  })()}
                </EditorSection>
              ) : null}
              {showAmbient && item.cliSchema ? (
                <CliArgsFields
                  baseCommand={item.cliSchema.name}
                  schemaKey={item.cliSchema.path || item.cliSchema.name}
                  schemas={{ [item.cliSchema.name]: item.cliSchema }}
                  schema={item.cliSchema}
                  args={external.args}
                  variableOptions={variables}
                  llmRpc={(method, payload) => rpc(method, payload)}
                  onPickPath={onPickPath}
                  variant="dialog"
                  settingsQuery={query}
                  showSetArgsOnly={showSetArgsOnly}
                  onChange={(args) => patch({ externalCommand: { ...external, args } })}
                />
              ) : null}
              {showExternal ? (
                <EditorSection title={tr.cmdSecParameters} description={tr.cmdSecParametersDesc} className="one-col">
                  <FieldRow label={tr.cmdLblArgs} wide>
                    <VariableTextField
                      value={argsText(external.args)}
                      variables={variables}
                      rows={1}
                      className="pm-command-dialog-arg-input"
                      onChange={(value) => patch({ externalCommand: { ...external, args: fromArgsText(value) } })}
                      placeholder={tr.cmdPhExternalArgs}
                    />
                  </FieldRow>
                </EditorSection>
              ) : null}
              </TabsContent>
              <TabsContent value="options" forceMount className="pm-command-dialog-tab">
                {processKind ? (
                  <CommandRunOptionsFields
                    item={item}
                    onChange={patch}
                    variableOptions={variables}
                    onPickPath={onPickPath}
                  />
                ) : (
                  <p className="muted">{tr.cmdSecRunOptionsDesc}</p>
                )}
              </TabsContent>
            </Tabs>
          ) : null}
        </main>
        <footer className="pm-footer">
          <div className="pm-footer-right">
            <button className="btn" type="button" onClick={cancel}>{tr.cancel}</button>
            <button className="btn pm-btn-primary" type="button" disabled={busy || !item} onClick={ok}>{tr.ok}</button>
          </div>
        </footer>
      </div>
    </I18nShell>
  );
}

function I18nShell({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
