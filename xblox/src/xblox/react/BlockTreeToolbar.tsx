import { ArrowDown, ArrowLeft, ArrowUp, CornerDownRight, FolderOpen, PanelBottom, PanelLeft, PanelRight, Play, Redo2, Repeat, RotateCcw, Save, Search, Square, Trash2, Undo2, X, type LucideIcon } from "lucide-react";
import { useRef, type ChangeEvent, type ReactNode } from "react";

import { useT } from "@pm/shared/i18n/I18nContext";
import type { BlockNode, LoopSettings } from "@/schema/blocks-file";
import { xbloxGateway } from "@/xblox/rpc/gateway";
import { getChildren, type FolderFrame, type XbloxBlock } from "./BlockModel";

export type BlockTreeToolbarAction = {
  id: string;
  label: string;
  icon?: LucideIcon;
  shortcut?: string;
  disabled?: boolean;
};

export type BlockTreeToolbarAllowedActions = {
  save: boolean;
  run: boolean;
  runChain: boolean;
  stop: boolean;
  clearRunState: boolean;
  loop: boolean;
  undoRedo: boolean;
  clipboard: boolean;
  delete: boolean;
  move: boolean;
  navigate: boolean;
  search: boolean;
};

const PANEL_TOGGLE_ICONS: Record<string, LucideIcon> = {
  palette: PanelLeft,
  properties: PanelRight,
  "run-log": PanelBottom,
};

export type BlockTreeToolbarPanelToggle = {
  id: string;
  label: string;
  title: string;
  collapsed: boolean;
  stuck?: boolean;
  disabled?: boolean;
  onToggle: () => void;
};

type BlockTreeToolbarProps = {
  selectedPaths: Set<string>;
  selection: string | null;
  selectedBlock: XbloxBlock | null;
  currentLevelBlocks: BlockNode[];
  folderStack: FolderFrame[];
  running: boolean;
  onSave?: () => void;
  saveDisabled: boolean;
  documentPath?: string;
  diagramExportControl?: ReactNode;
  onRunChain?: (blocks: BlockNode[], listPath: string) => void | Promise<void>;
  onStopRun?: () => void;
  loop?: LoopSettings;
  onLoopChange?: (next: Partial<LoopSettings>) => void;
  clipboardActions: BlockTreeToolbarAction[];
  onExecuteAction: (actionId: string) => void | Promise<void>;
  onRunSelected: () => void;
  onRunCurrentChain: () => void;
  onRunAll?: () => void;
  onDeleteSelected: () => void;
  onMoveSelectedRows: (direction: -1 | 1) => void;
  onEnterSelectedBlock: () => void;
  onNavigateToParentBlock: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onClearRunState?: () => void;
  hasRunState: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  viewControl?: ReactNode;
  viewModeLabel?: string;
  panelToggles?: BlockTreeToolbarPanelToggle[];
  allowedActions?: BlockTreeToolbarAllowedActions;
};

type ToolbarRunIconVariant = "step" | "from" | "all";

function ToolbarRunIcon({ variant }: { variant: ToolbarRunIconVariant }) {
  return (
    <span className={`xblox-toolbar-run-icon xblox-toolbar-run-icon--${variant}`} aria-hidden="true">
      <Play />
      {variant === "step" ? <span className="xblox-toolbar-run-icon__badge">1</span> : null}
      {variant === "from" ? <CornerDownRight className="xblox-toolbar-run-icon__mark" /> : null}
      {variant === "all" ? <span className="xblox-toolbar-run-icon__badge xblox-toolbar-run-icon__badge--all">A</span> : null}
    </span>
  );
}

export function BlockTreeToolbar({
  selectedPaths,
  selection,
  selectedBlock,
  currentLevelBlocks,
  folderStack,
  running,
  onSave,
  saveDisabled,
  documentPath,
  diagramExportControl,
  onRunChain,
  onStopRun,
  loop,
  onLoopChange,
  clipboardActions,
  onExecuteAction,
  onRunSelected,
  onRunCurrentChain,
  onRunAll,
  onDeleteSelected,
  onMoveSelectedRows,
  onEnterSelectedBlock,
  onNavigateToParentBlock,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onClearRunState,
  hasRunState,
  searchQuery,
  onSearchChange,
  viewControl,
  viewModeLabel,
  panelToggles = [],
  allowedActions,
}: BlockTreeToolbarProps) {
  const t = useT();
  const searchRef = useRef<HTMLInputElement>(null);
  const actions = allowedActions ?? {
    save: true,
    run: true,
    runChain: true,
    stop: true,
    clearRunState: true,
    loop: true,
    undoRedo: true,
    clipboard: true,
    delete: true,
    move: true,
    navigate: true,
    search: true,
  };

  const onLoopIntervalChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = Number(event.currentTarget.value);
    const ms = Number.isFinite(raw) ? Math.min(5000, Math.max(0, Math.round(raw))) : 100;
    onLoopChange?.({ intervalMs: ms });
  };

  return (
    <div className="xblox-block-toolbar" aria-label={t.xbloxToolbarAria}>
      <div className="xblox-toolbar-start">
      {actions.save && onSave ? (
        <div className="xblox-toolbar-group xblox-toolbar-group--file">
          <button type="button" onClick={onSave} disabled={saveDisabled} title={t.xbloxSaveTitle}>
            <Save aria-hidden="true" />
            <span>{t.xbloxSave}</span>
          </button>
          <button
            type="button"
            disabled={!documentPath}
            title={documentPath ? t.xbloxRevealInExplorerTitle : t.xbloxRevealInExplorerGeneric}
            aria-label={t.xbloxRevealInExplorer}
            onClick={() => {
              if (documentPath) xbloxGateway.revealInExplorer(documentPath);
            }}
          >
            <FolderOpen aria-hidden="true" />
            <span>{t.xbloxRevealInExplorer}</span>
          </button>
          {diagramExportControl}
        </div>
      ) : null}
      {actions.run || actions.runChain || actions.stop || actions.clearRunState || actions.loop ? (
      <div className="xblox-toolbar-group xblox-toolbar-group--run">
        {actions.run ? (
        <button type="button" onClick={onRunSelected} disabled={!selection || !selectedBlock} title={t.xbloxRunSelectedTitle}>
          <ToolbarRunIcon variant="step" />
          <span>{t.xbloxRunStep}</span>
        </button>
        ) : null}
        {actions.runChain ? (
        <button type="button" onClick={onRunCurrentChain} disabled={!onRunChain || !currentLevelBlocks.length} title={t.xbloxRunChainTitle}>
          <ToolbarRunIcon variant="from" />
          <span>{t.xbloxRunFromHere}</span>
        </button>
        ) : null}
        {actions.runChain && onRunAll ? (
        <button type="button" onClick={onRunAll} title={t.xbloxRunAllTitle}>
          <ToolbarRunIcon variant="all" />
          <span>{t.xbloxRunAll}</span>
        </button>
        ) : null}
        {actions.stop ? (
        // Always clickable when a handler exists — never gate on `running` so a
        // stuck/long native run (or RPC glitch) cannot trap the user without Stop.
        <button
          type="button"
          onClick={onStopRun}
          disabled={!onStopRun}
          aria-pressed={running}
          title={running ? t.xbloxStopTitle : `${t.xbloxStopTitle} (force)`}
        >
          <Square aria-hidden="true" />
          <span>{t.xbloxStop}</span>
        </button>
        ) : null}
        {actions.clearRunState && onClearRunState ? (
          <button type="button" onClick={onClearRunState} disabled={!hasRunState} title={t.xbloxClearTitle}>
            <RotateCcw aria-hidden="true" />
            <span>{t.xbloxClear}</span>
          </button>
        ) : null}
        {actions.loop && loop && onLoopChange ? (
          <div className="xblox-loop-controls">
            <button
              type="button"
              className={`xblox-loop-toggle${loop.enabled ? " xblox-loop-toggle--on" : ""}`}
              aria-pressed={loop.enabled}
              onClick={() => onLoopChange({ enabled: !loop.enabled })}
              title={loop.enabled ? t.xbloxLoopOnTitle : t.xbloxLoopOffTitle}
            >
              <Repeat aria-hidden="true" />
              <span>{t.xbloxLoop}</span>
            </button>
            <input
              type="number"
              className="xblox-loop-interval"
              min={0}
              max={5000}
              step={50}
              value={loop.intervalMs}
              disabled={!loop.enabled}
              onChange={onLoopIntervalChange}
              title={t.xbloxLoopIntervalTitle}
              aria-label={t.xbloxLoopIntervalAria}
            />
            <label className="xblox-loop-reset" title={t.xbloxResetTitle}>
              <input
                type="checkbox"
                checked={loop.reset}
                disabled={!loop.enabled}
                onChange={(event) => onLoopChange({ reset: event.currentTarget.checked })}
              />
              <span>{t.xbloxReset}</span>
            </label>
          </div>
        ) : null}
      </div>
      ) : null}
      {actions.undoRedo || actions.clipboard ? (
      <div className="xblox-toolbar-group xblox-toolbar-group--clipboard">
        {actions.undoRedo && onUndo ? (
          <button type="button" onClick={onUndo} disabled={!canUndo} title={t.xbloxUndoTitle}>
            <Undo2 aria-hidden="true" />
            <span>{t.xbloxUndo}</span>
          </button>
        ) : null}
        {actions.undoRedo && onRedo ? (
          <button type="button" onClick={onRedo} disabled={!canRedo} title={t.xbloxRedoTitle}>
            <Redo2 aria-hidden="true" />
            <span>{t.xbloxRedo}</span>
          </button>
        ) : null}
        {actions.clipboard ? clipboardActions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.id}
              type="button"
              onClick={() => void onExecuteAction(action.id)}
              disabled={action.disabled}
              title={action.shortcut ? `${action.label} (${action.shortcut})` : action.label}
            >
              {Icon ? <Icon aria-hidden="true" /> : null}
              <span>{action.label}</span>
            </button>
          );
        }) : null}
      </div>
      ) : null}
      {actions.delete || actions.move ? (
      <div className="xblox-toolbar-group xblox-toolbar-group--edit">
        {actions.delete ? (
        <button type="button" onClick={onDeleteSelected} disabled={!selectedPaths.size} title={t.xbloxDeleteTitle}>
          <Trash2 aria-hidden="true" />
          <span>{t.xbloxDelete}</span>
        </button>
        ) : null}
        {actions.move ? (
        <button type="button" onClick={() => onMoveSelectedRows(-1)} disabled={!selectedPaths.size} title={t.xbloxMoveUpTitle}>
          <ArrowUp aria-hidden="true" />
          <span>{t.xbloxMoveUp}</span>
        </button>
        ) : null}
        {actions.move ? (
        <button type="button" onClick={() => onMoveSelectedRows(1)} disabled={!selectedPaths.size} title={t.xbloxMoveDownTitle}>
          <ArrowDown aria-hidden="true" />
          <span>{t.xbloxMoveDown}</span>
        </button>
        ) : null}
      </div>
      ) : null}
      {actions.navigate ? (
      <div className="xblox-toolbar-group xblox-toolbar-group--nav">
        <button type="button" onClick={onEnterSelectedBlock} disabled={!selectedBlock || !getChildren(selectedBlock).length} title={t.xbloxOpenTitle}>
          <FolderOpen aria-hidden="true" />
          <span>{t.xbloxOpen}</span>
        </button>
        <button type="button" onClick={onNavigateToParentBlock} disabled={!folderStack.length} title={t.xbloxBackTitle}>
          <ArrowLeft aria-hidden="true" />
          <span>{t.xbloxBack}</span>
        </button>
      </div>
      ) : null}
      </div>
      <div className="xblox-toolbar-end">
      {actions.search ? (
      <div className="xblox-toolbar-group xblox-toolbar-group--search">
        <span className="xblox-toolbar-section-label">Search</span>
        <label className="xblox-toolbar-search" title={t.xbloxSearchTitle}>
          <Search aria-hidden="true" />
          <input
            ref={searchRef}
            type="search"
            value={searchQuery}
            placeholder={t.xbloxSearchPlaceholder}
            onChange={(e) => onSearchChange((e.target as HTMLInputElement).value)}
          />
          {searchQuery ? (
            <button type="button" onClick={() => onSearchChange("")} title={t.xbloxClearSearchTitle}>
              <X aria-hidden="true" />
            </button>
          ) : null}
        </label>
      </div>
      ) : null}
      {panelToggles.length ? (
        <div className="xblox-toolbar-group xblox-toolbar-group--panels" role="group" aria-label={t.xbloxPanelsAria}>
          <span className="xblox-toolbar-section-label">{t.xbloxViewTogglesLabel}</span>
          {panelToggles.map((toggle) => {
            const Icon = PANEL_TOGGLE_ICONS[toggle.id];
            return (
              <button
                key={toggle.id}
                type="button"
                className={[
                  "xblox-panel-toggle-btn",
                  !toggle.collapsed ? "xblox-panel-toggle-btn--active" : "",
                  toggle.stuck ? "xblox-panel-toggle-btn--stuck" : "",
                  toggle.disabled ? "xblox-panel-toggle-btn--disabled" : "",
                ].filter(Boolean).join(" ")}
                aria-pressed={!toggle.collapsed}
                aria-label={toggle.label}
                title={toggle.title}
                disabled={toggle.disabled}
                onClick={toggle.onToggle}
              >
                {Icon ? <Icon aria-hidden="true" /> : null}
                <span>{toggle.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
      {viewControl ? (
        <div className="xblox-toolbar-view-controls">
          <span className="xblox-toolbar-section-label">{viewModeLabel ?? t.xbloxViewModesFallback}</span>
          {viewControl}
        </div>
      ) : null}
      </div>
    </div>
  );
}
