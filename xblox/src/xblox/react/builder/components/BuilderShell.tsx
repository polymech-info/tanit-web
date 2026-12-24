import { useCallback } from "react";
import { useT } from "@pm/shared/i18n/I18nContext";

import { BlockTreeView } from "../../BlockTreeView";
import { BlockTreeToolbar } from "../../BlockTreeToolbar";
import { XbloxPalette } from "../../xblox-palette";
import { XbloxPropertyPanel } from "../../xblox-property-panel";
import { XbloxRunLogPanel } from "../../XbloxRunLogPanel";
import { builderRefs } from "../builderRefs";
import { useBuilderShellState } from "../hooks/useBuilderShellState";
import { BuilderOverlays } from "./BuilderOverlays";

export function BuilderShell() {
  const t = useT();
  const {
    className,
    shellStyle,
    panelsStyle,
    showPalettePanel,
    showPropertiesPanel,
    showRunLogPanel,
    palette,
    nativePalette,
    commandPalette,
    theme,
    paletteCollapsed,
    panelWidths,
    centerStackStyle,
    rows,
    currentRootListPath,
    selectedPaths,
    open,
    runState,
    treeSelection,
    searchQuery,
    centerTreePreview,
    logCollapsed,
    logHeight,
    logEvents,
    documentDescription,
    panels,
    effectiveNativeBlock,
    effectiveBlockLabel,
    effectiveBlockKind,
    palettePreviewKind,
    settledSelectedBlock,
    documentPath,
    rootScopeDraft,
    rootScopeError,
    variableOptions,
    onRootScopeChange,
    onDocumentDescriptionChange,
    propsCollapsed,
    settledNativeBlock,
    cliCommands,
    appCommands,
    options,
    focusedPropertyKey,
    propsDialogOpen,
    treeSelectedBlock,
    currentLevelBlocks,
    folderStack,
    running,
    onSave,
    saveDisabled,
    diagramExportControl,
    onRunChain,
    onStopRun,
    loop,
    onLoopChange,
    clipboardActions,
    onClearRunState,
    panelToggles,
    actionsAllowed,
    canUndo,
    canRedo,
    toolbarViewControl,
    toolbarViewLabel,
    onToggleTheme,
    onClearLog,
    actions: {
      selectRow,
      deselectAll,
      handleTreeKeyDown,
      activateRow,
      toggleRow,
      handleDropLine,
      canDropOnRow,
      canDropInsideRow,
      patchRow,
      openRow,
      openBlockPropertiesAtPath,
      contextMenuRow,
      dropIntoRoot,
      togglePaletteCollapsed,
      togglePropsCollapsed,
      setLogCollapsed,
      startResize,
      startLogResize,
      insertPaletteItem,
      openPaletteProperties,
      onPreviewKind,
      executeAction,
      runSelected,
      runCurrentChain,
      runAll,
      deleteSelected,
      moveSelectedRows,
      enterSelectedBlock,
      navigateToParentBlock,
      undo,
      redo,
      setSearchQuery,
      updateSelected,
      onRootScopeDraftChange,
      applyRootScopeDraft,
      commitDescriptionChange,
      setFocusedPropertyKey,
    },
  } = useBuilderShellState();

  const onRootScopeContextChange = useCallback((context: Record<string, unknown>) => {
    if (!onRootScopeChange) return;
    onRootScopeDraftChange(JSON.stringify(context, null, 2));
    onRootScopeChange(context);
  }, [onRootScopeChange, onRootScopeDraftChange]);

  return (
    <>
      <section ref={builderRefs.builder} className={className ?? "xblox-builder"} style={shellStyle}>
        <div className="xblox-builder-toolbar">
          <BlockTreeToolbar
            selectedPaths={selectedPaths}
            selection={treeSelection}
            selectedBlock={treeSelectedBlock}
            currentLevelBlocks={currentLevelBlocks}
            folderStack={folderStack}
            running={running}
            onSave={actionsAllowed.save ? onSave : undefined}
            saveDisabled={saveDisabled}
            documentPath={documentPath}
            diagramExportControl={diagramExportControl}
            onRunChain={actionsAllowed.runChain ? onRunChain : undefined}
            onStopRun={actionsAllowed.stop ? onStopRun : undefined}
            loop={actionsAllowed.loop ? loop : undefined}
            onLoopChange={actionsAllowed.loop ? onLoopChange : undefined}
            clipboardActions={clipboardActions}
            onExecuteAction={executeAction}
            onRunSelected={runSelected}
            onRunCurrentChain={runCurrentChain}
            onRunAll={actionsAllowed.runChain ? runAll : undefined}
            onDeleteSelected={deleteSelected}
            onMoveSelectedRows={moveSelectedRows}
            onEnterSelectedBlock={enterSelectedBlock}
            onNavigateToParentBlock={navigateToParentBlock}
            onUndo={actionsAllowed.undoRedo ? undo : undefined}
            onRedo={actionsAllowed.undoRedo ? redo : undefined}
            canUndo={canUndo}
            canRedo={canRedo}
            onClearRunState={actionsAllowed.clearRunState ? onClearRunState : undefined}
            hasRunState={runState ? Object.keys(runState).length > 0 : false}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            viewControl={toolbarViewControl}
            viewModeLabel={toolbarViewLabel}
            panelToggles={panelToggles}
            allowedActions={actionsAllowed}
          />
        </div>
        <div className="xblox-builder-panels" style={panelsStyle}>
          {showPalettePanel ? (
            <XbloxPalette
              palette={palette}
              nativePalette={nativePalette}
              commandPalette={commandPalette}
              theme={theme}
              onToggleTheme={actionsAllowed.theme ? onToggleTheme : undefined}
              collapsed={paletteCollapsed}
              onToggleCollapse={togglePaletteCollapsed}
              onPreviewKind={onPreviewKind}
              onInsertItem={insertPaletteItem}
              onOpenProperties={actionsAllowed.propertiesDialog ? openPaletteProperties : undefined}
            />
          ) : null}

          {showPalettePanel ? (
            <div
              className="xblox-panel-resizer"
              role="separator"
              aria-label="Resize block palette"
              aria-orientation="vertical"
              onPointerDown={(event) => {
                event.preventDefault();
                startResize("palette", event.clientX, panelWidths.palette);
              }}
            />
          ) : null}

          <div ref={builderRefs.centerStack} className="xblox-center-stack" style={centerStackStyle}>
            <button
              ref={builderRefs.insertMenuKeyboardAnchor}
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              className="xblox-insert-menu-keyboard-anchor"
            />
            <BlockTreeView
              rows={rows}
              currentRootListPath={currentRootListPath}
              selectedPaths={selectedPaths}
              open={open}
              runState={runState}
              selection={treeSelection}
              treeRef={builderRefs.tree}
              onKeyDown={handleTreeKeyDown}
              onSelectRow={selectRow}
              onDeselect={deselectAll}
              onActivateRow={activateRow}
              onToggleRow={toggleRow}
              onDropLine={handleDropLine}
              onCanDropOnRow={canDropOnRow}
              onCanDropInside={canDropInsideRow}
              onPatchRow={patchRow}
              onOpenRow={openRow}
              onOpenBlockProperties={actionsAllowed.propertiesDialog ? openBlockPropertiesAtPath : undefined}
              onContextMenuRow={contextMenuRow}
              onDropIntoRoot={dropIntoRoot}
              searchQuery={searchQuery}
              treePreview={centerTreePreview}
              palette={palette}
              nativePalette={nativePalette}
              commandPalette={commandPalette}
              theme={theme}
            />
            {showRunLogPanel && !logCollapsed ? (
              <div
                className="xblox-log-resizer"
                role="separator"
                aria-label={t.xbloxResizeRunLogAria}
                aria-orientation="horizontal"
                onPointerDown={(event) => {
                  event.preventDefault();
                  startLogResize(event.clientY, logHeight);
                }}
              />
            ) : null}
            {showRunLogPanel ? (
              <XbloxRunLogPanel
                collapsed={logCollapsed}
                events={panels.runLog ? logEvents : []}
                onToggleCollapse={() => setLogCollapsed((c) => !c)}
                onClearLog={panels.runLog ? onClearLog : undefined}
                description={onDocumentDescriptionChange ? documentDescription : undefined}
                onDescriptionChange={onDocumentDescriptionChange ? commitDescriptionChange : undefined}
                helpMd={panels.help ? effectiveNativeBlock?.helpMd as string | undefined : undefined}
                helpDescription={panels.help ? effectiveNativeBlock?.description as string | undefined : undefined}
                helpBlockLabel={panels.help ? effectiveBlockLabel : undefined}
                helpBlockKind={panels.help ? effectiveBlockKind : undefined}
                helpNativeParams={panels.help ? effectiveNativeBlock?.params as unknown[] | undefined : undefined}
                helpExecFlags={panels.help ? effectiveNativeBlock?.execFlags : undefined}
                helpDocumentPath={panels.help ? documentPath : undefined}
                helpCurrentValues={panels.help && !palettePreviewKind ? (settledSelectedBlock as Record<string, unknown> | null | undefined) ?? undefined : undefined}
                rootScopeDraft={rootScopeDraft}
                rootScopeError={rootScopeError}
                onRootScopeDraftChange={onRootScopeDraftChange}
                onApplyRootScopeDraft={applyRootScopeDraft}
                canEditRootScope={Boolean(onRootScopeChange)}
                variableOptions={variableOptions}
                enabledTabs={{
                  logs: panels.runLog,
                  help: panels.help,
                  variables: Boolean(onRootScopeChange),
                  settings: Boolean(onDocumentDescriptionChange),
                }}
              />
            ) : null}
          </div>

          {showPropertiesPanel ? (
            <div
              className="xblox-panel-resizer"
              role="separator"
              aria-label="Resize properties panel"
              aria-orientation="vertical"
              onPointerDown={(event) => {
                event.preventDefault();
                startResize("props", event.clientX, panelWidths.props);
              }}
            />
          ) : null}

          {showPropertiesPanel ? (
            <XbloxPropertyPanel
              block={settledSelectedBlock}
              onPatch={updateSelected}
              nativeParams={settledNativeBlock?.params}
              nativeExec={settledNativeBlock?.execFlags}
              cliCommands={cliCommands}
              appCommands={appCommands}
              variableOptions={variableOptions}
              options={options}
              searchQuery={searchQuery}
              focusedPropertyKey={propsDialogOpen ? null : focusedPropertyKey}
              onFocusedPropertyKeyHandled={() => setFocusedPropertyKey(null)}
              scopeContextValue={rootScopeDraft}
              onScopeContextChange={onRootScopeChange ? onRootScopeContextChange : undefined}
              rootScopeDraft={rootScopeDraft}
              rootScopeError={rootScopeError}
              onRootScopeDraftChange={onRootScopeDraftChange}
              onApplyRootScopeDraft={applyRootScopeDraft}
              canEditRootScope={Boolean(onRootScopeChange)}
              collapsed={propsCollapsed}
              onToggleCollapse={togglePropsCollapsed}
            />
          ) : null}
        </div>
      </section>
      <BuilderOverlays />
    </>
  );
}
