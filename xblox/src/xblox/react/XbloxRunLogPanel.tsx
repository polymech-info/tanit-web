import { Suspense, lazy, useState, useEffect, useRef, type CSSProperties } from "react";
import { useT } from "@pm/shared/i18n/I18nContext";
import { HoverPeekPanel } from "@pm/shared/components/HoverPeekPanel";
import type { CommandVariableOption } from "@pm/shared/customCommands/types";
import { XBLOX_BUILD_FEATURES } from "@/xblox/features";

const LogsPage = XBLOX_BUILD_FEATURES.panels.runLog
  ? lazy(() => import(/* webpackChunkName: "logs" */ "@/components/logs/LogsPage"))
  : null;
const BlockHelpPanel = XBLOX_BUILD_FEATURES.panels.help
  ? lazy(() =>
      import(/* webpackChunkName: "help" */ "./BlockHelpPanel").then((module) => ({
        default: module.BlockHelpPanel,
      })),
    )
  : null;
const BottomVariablesPanel = lazy(() =>
  import(/* webpackChunkName: "variables" */ "./Variables").then((module) => ({
    default: module.Variables,
  })),
);

type PanelTab = "logs" | "help" | "variables" | "settings";

type XbloxRunLogPanelProps = {
  collapsed: boolean;
  events: unknown[];
  onToggleCollapse: () => void;
  onClearLog?: () => void;
  /** Root-level .xblox document description (persisted on save). */
  description?: string;
  onDescriptionChange?: (value: string) => void;
  /** Optional pre-computed Markdown; native help is otherwise loaded on demand. */
  helpMd?: string;
  /** Fallback description when helpMd is absent. */
  helpDescription?: string;
  /** Human-readable label for the selected block (used as help heading). */
  helpBlockLabel?: string;
  /**
   * Stable identity key for the selected block (e.g. block kind).
   * Used by the help tab content only; does not change the active panel tab.
   */
  helpBlockKind?: string;
  /** Full native param definitions for the selected block. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  helpNativeParams?: any[];
  /** ExecFlags from the native block manifest. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  helpExecFlags?: any;
  /** Full path of the currently open .xblox document (for adjacent .{lang}.md lookup). */
  helpDocumentPath?: string;
  /** Current field values of the selected block node (for "current:" display). */
  helpCurrentValues?: Record<string, unknown>;
  rootScopeDraft?: string;
  rootScopeError?: string | null;
  onRootScopeDraftChange?: (value: string) => void;
  onApplyRootScopeDraft?: () => void;
  canEditRootScope?: boolean;
  variableOptions?: CommandVariableOption[];
  rootScopeInputStyle?: CSSProperties;
  enabledTabs?: {
    logs?: boolean;
    help?: boolean;
    variables?: boolean;
    settings?: boolean;
  };
};

export function XbloxRunLogPanel({
  collapsed,
  events,
  onToggleCollapse,
  onClearLog,
  description = "",
  onDescriptionChange,
  helpMd,
  helpDescription,
  helpBlockLabel,
  helpBlockKind,
  helpNativeParams,
  helpExecFlags,
  helpDocumentPath,
  helpCurrentValues,
  rootScopeDraft = "",
  rootScopeError = null,
  onRootScopeDraftChange,
  onApplyRootScopeDraft,
  canEditRootScope = false,
  variableOptions,
  rootScopeInputStyle,
  enabledTabs,
}: XbloxRunLogPanelProps) {
  const t = useT();
  const logsEnabled = Boolean(LogsPage) && enabledTabs?.logs !== false;
  const helpEnabled = Boolean(BlockHelpPanel) && enabledTabs?.help !== false;
  const variablesEnabled = enabledTabs?.variables !== false && Boolean(onRootScopeDraftChange && onApplyRootScopeDraft);
  const settingsEnabled = enabledTabs?.settings !== false && Boolean(onDescriptionChange);
  const firstEnabledTab: PanelTab = logsEnabled
    ? "logs"
    : helpEnabled
      ? "help"
      : variablesEnabled
        ? "variables"
        : settingsEnabled
          ? "settings"
          : "logs";
  const [activeTab, setActiveTab] = useState<PanelTab>(firstEnabledTab);
  const [descriptionDraft, setDescriptionDraft] = useState(description);
  const descriptionFocusedRef = useRef(false);

  useEffect(() => {
    if (!descriptionFocusedRef.current) {
      setDescriptionDraft(description);
    }
  }, [description]);

  useEffect(() => {
    if ((activeTab === "logs" && !logsEnabled)
      || (activeTab === "help" && !helpEnabled)
      || (activeTab === "variables" && !variablesEnabled)
      || (activeTab === "settings" && !settingsEnabled)) {
      setActiveTab(firstEnabledTab);
    }
  }, [activeTab, firstEnabledTab, helpEnabled, logsEnabled, settingsEnabled, variablesEnabled]);

  const commitDescriptionDraft = () => {
    if (!onDescriptionChange) return;
    onDescriptionChange(descriptionDraft);
  };

  const tabs: { id: PanelTab; label: string; disabled?: boolean }[] = [
    { id: "logs", label: t.xbloxPanelTabLogs, disabled: !logsEnabled },
    { id: "help", label: t.xbloxPanelTabHelp, disabled: !helpEnabled },
    { id: "variables", label: t.xbloxPanelTabVariables, disabled: !variablesEnabled },
    { id: "settings", label: t.xbloxPanelTabSettings, disabled: !settingsEnabled },
  ];

  return (
    <HoverPeekPanel
      className="xblox-run-log-panel"
      collapsedClassName="xblox-run-log-panel--collapsed"
      peekClassName="xblox-run-log-panel--peek"
      buttonClassName="xblox-panel-collapse-btn"
      collapsed={collapsed}
      side="bottom"
      title={t.xbloxExpandRunLog}
      ariaLabel={t.xbloxExpandRunLog}
      onToggle={onToggleCollapse}
    >
      <div className="xblox-panel-tabs" role="tablist" aria-label={t.xbloxExpandRunLog}>
        <button
          type="button"
          className="xblox-panel-collapse-btn xblox-panel-collapse-btn--inline xblox-panel-collapse-btn--leading"
          onClick={onToggleCollapse}
          title={collapsed ? t.xbloxExpandRunLog : t.xbloxCollapseRunLog}
          aria-label={collapsed ? t.xbloxExpandRunLog : t.xbloxCollapseRunLog}
          aria-expanded={!collapsed}
        >
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            {collapsed ? (
              <path d="M2 8l4-4 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            ) : (
              <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            )}
          </svg>
        </button>
        {tabs.map(({ id, label, disabled }) => (
          <button
            key={id}
            role="tab"
            aria-selected={activeTab === id}
            aria-controls={`xblox-panel-tab-${id}`}
            disabled={disabled}
            className={[
              "xblox-panel-tab",
              activeTab === id ? "xblox-panel-tab--active" : "",
              disabled ? "xblox-panel-tab--disabled" : "",
            ].filter(Boolean).join(" ")}
            onClick={() => !disabled && setActiveTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div
        id="xblox-panel-tab-logs"
        role="tabpanel"
        hidden={activeTab !== "logs"}
        className="xblox-panel-tabpanel"
      >
        {logsEnabled && LogsPage ? (
        <Suspense fallback={null}>
        <LogsPage
          events={events}
          title=""
          emptyMessage={t.xbloxRunLogEmpty}
          onClearLog={onClearLog}
        />
        </Suspense>
        ) : null}
      </div>

      <div
        id="xblox-panel-tab-help"
        role="tabpanel"
        hidden={activeTab !== "help"}
        className="xblox-panel-tabpanel"
      >
        {activeTab === "help" && helpEnabled && BlockHelpPanel ? (
        <Suspense fallback={null}>
        <BlockHelpPanel
          helpMd={helpMd}
          blockKind={helpBlockKind}
          description={helpDescription}
          blockLabel={helpBlockLabel}
          nativeParams={helpNativeParams}
          execFlags={helpExecFlags}
          documentPath={helpDocumentPath}
          currentValues={helpCurrentValues}
        />
        </Suspense>
        ) : null}
      </div>

      <div
        id="xblox-panel-tab-variables"
        role="tabpanel"
        hidden={activeTab !== "variables"}
        className="xblox-panel-tabpanel xblox-bottom-variables"
      >
        {activeTab === "variables" && variablesEnabled ? (
          <Suspense fallback={null}>
            <BottomVariablesPanel
              value={rootScopeDraft}
              error={rootScopeError}
              onChange={onRootScopeDraftChange!}
              onApply={onApplyRootScopeDraft!}
              canEdit={canEditRootScope}
              inputStyle={rootScopeInputStyle}
              variableOptions={variableOptions}
            />
          </Suspense>
        ) : null}
      </div>

      <div
        id="xblox-panel-tab-settings"
        role="tabpanel"
        hidden={activeTab !== "settings"}
        className="xblox-panel-tabpanel xblox-document-settings"
      >
        {settingsEnabled ? (
          <label className="xblox-document-settings-field">
            <span className="xblox-document-settings-label">{t.xbloxDocumentDescription}</span>
            <textarea
              className="xblox-document-settings-textarea"
              value={descriptionDraft}
              rows={6}
              spellCheck
              onFocus={() => {
                descriptionFocusedRef.current = true;
              }}
              onBlur={() => {
                descriptionFocusedRef.current = false;
                commitDescriptionDraft();
              }}
              onChange={(event) => setDescriptionDraft(event.target.value)}
            />
          </label>
        ) : null}
      </div>
    </HoverPeekPanel>
  );
}
