import { ArrowDown, ArrowUp, ClipboardPaste, Copy, FolderOpen, PanelRight, Play, Trash2 } from "lucide-react";

import { useT } from "@pm/shared/i18n/I18nContext";

import { BlockInsertMenu } from "../../BlockInsertMenu";
import { DiagramExportDialog } from "../../DiagramExportDialog";
import { builderRefs } from "../builderRefs";
import { useBuilderOverlaysState } from "../hooks/useBuilderOverlaysState";

export function BuilderOverlays() {
  const t = useT();
  const {
    contextMenu,
    contextMenuBlock,
    contextMenuCanOpen,
    clipboardActions,
    actionsAllowed,
    propsDialogOpen,
    propsDialogEditor,
    palettePreviewBlock,
    palettePreviewActive,
    effectiveBlockLabel,
    insertMenuRequest,
    diagramDialogOpen,
    diagramOptions,
    exportDocument,
    documentPath,
    palette,
    nativePalette,
    commandPalette,
    theme,
    treePreviewBridge,
    onRunBlock,
    onRunChain,
    actions: {
      executeAction,
      closePropsDialog,
      insertPalettePreviewAndClose,
      onInsertMenuPick,
      closeInsertMenu,
      setContextMenu,
      openRowFromMenu,
      openBlockPropertiesFromMenu,
      runBlockFromMenu,
      runChainFromMenu,
      moveRowsFromMenu,
      deleteFromMenu,
      setDiagramDialogOpen,
      setDiagramOptions,
    },
  } = useBuilderOverlaysState();

  return (
    <>
      {contextMenu ? (
        <div
          className="xblox-context-menu"
          role="menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
        >
          {actionsAllowed.clipboard ? clipboardActions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                type="button"
                role="menuitem"
                disabled={action.disabled}
                onClick={() => {
                  setContextMenu(null);
                  void executeAction(action.id, {
                    path: contextMenu.path,
                    afterSelection: treePreviewBridge,
                  });
                }}
              >
                {Icon ? <Icon aria-hidden="true" /> : null}
                <span>{action.label}</span>
                {action.shortcut ? <small>{action.shortcut}</small> : null}
              </button>
            );
          }) : null}
          {actionsAllowed.clipboard && (actionsAllowed.run || actionsAllowed.runChain) ? <hr /> : null}
          {actionsAllowed.run ? (
            <button
              type="button"
              role="menuitem"
              disabled={!onRunBlock || !contextMenuBlock}
              onClick={() => {
                if (contextMenuBlock) runBlockFromMenu(contextMenu.path, contextMenuBlock);
              }}
            >
              <Play aria-hidden="true" />
              <span>{t.xbloxRunStep}</span>
              <small>{t.xbloxRunShortcut}</small>
            </button>
          ) : null}
          {actionsAllowed.runChain ? (
            <button
              type="button"
              role="menuitem"
              disabled={!onRunChain || !contextMenuBlock}
              onClick={() => {
                runChainFromMenu(contextMenu.path);
              }}
            >
              <Play aria-hidden="true" />
              <span>{t.xbloxRunFromHere}</span>
              <small>ctrl+r</small>
            </button>
          ) : null}
          {(actionsAllowed.run || actionsAllowed.runChain) && ((actionsAllowed.navigate && contextMenuCanOpen) || actionsAllowed.propertiesDialog) ? <hr /> : null}
          {actionsAllowed.navigate && contextMenuCanOpen ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                openRowFromMenu(contextMenu.path);
              }}
            >
              <FolderOpen aria-hidden="true" />
              <span>{t.xbloxOpen}</span>
              <small>{actionsAllowed.propertiesDialog ? "ctrl+enter" : t.xbloxPropertiesShortcut}</small>
            </button>
          ) : null}
          {actionsAllowed.propertiesDialog ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                openBlockPropertiesFromMenu(contextMenu.path);
              }}
            >
              <PanelRight aria-hidden="true" />
              <span>{t.xbloxProperties}</span>
              <small>{t.xbloxPropertiesShortcut}</small>
            </button>
          ) : null}
          {(actionsAllowed.move && (actionsAllowed.clipboard || actionsAllowed.run || actionsAllowed.runChain || (actionsAllowed.navigate && contextMenuCanOpen) || actionsAllowed.propertiesDialog)) ? <hr /> : null}
          {actionsAllowed.move ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                moveRowsFromMenu(contextMenu.path, -1);
              }}
            >
              <ArrowUp aria-hidden="true" />
              <span>{t.xbloxMoveUp}</span>
              <small>ctrl+↑</small>
            </button>
          ) : null}
          {actionsAllowed.move ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                moveRowsFromMenu(contextMenu.path, 1);
              }}
            >
              <ArrowDown aria-hidden="true" />
              <span>{t.xbloxMoveDown}</span>
              <small>ctrl+↓</small>
            </button>
          ) : null}
          {actionsAllowed.delete && (actionsAllowed.clipboard || actionsAllowed.run || actionsAllowed.runChain || (actionsAllowed.navigate && contextMenuCanOpen) || actionsAllowed.propertiesDialog || actionsAllowed.move) ? <hr /> : null}
          {actionsAllowed.delete ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                deleteFromMenu();
              }}
            >
              <Trash2 aria-hidden="true" />
              <span>{t.xbloxDelete}</span>
              <small>{t.xbloxDeleteShortcut}</small>
            </button>
          ) : null}
        </div>
      ) : null}
      {actionsAllowed.propertiesDialog && propsDialogOpen ? (
        <div className="xblox-props-dialog-backdrop" role="presentation" onMouseDown={closePropsDialog}>
          <div
            ref={builderRefs.propsDialog}
            className="xblox-props-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={t.xbloxBlockPropertiesAria}
            tabIndex={-1}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="xblox-props-dialog-head">
              <h3>{palettePreviewBlock ? (effectiveBlockLabel ?? t.xbloxBlockPropertiesTitle) : t.xbloxBlockPropertiesTitle}</h3>
            </div>
            <div className="xblox-props-dialog-body">{propsDialogEditor}</div>
            <div className="xblox-props-dialog-foot">
              {palettePreviewActive ? (
                <button type="button" className="xblox-props-dialog-cancel" onClick={closePropsDialog}>
                  {t.cancel}
                </button>
              ) : null}
              <button
                type="button"
                className="xblox-props-dialog-ok"
                onClick={palettePreviewActive ? insertPalettePreviewAndClose : closePropsDialog}
                aria-label={t.xbloxCloseBlockPropertiesAria}
              >
                {t.ok}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {insertMenuRequest ? (
        <BlockInsertMenu
          palette={palette}
          nativePalette={nativePalette}
          commandPalette={commandPalette}
          theme={theme}
          anchorRef={builderRefs.insertMenuAnchor}
          onPick={onInsertMenuPick}
          onClose={closeInsertMenu}
        />
      ) : null}
      {exportDocument ? (
        <DiagramExportDialog
          open={diagramDialogOpen}
          document={exportDocument}
          documentPath={documentPath}
          options={diagramOptions}
          onOptionsChange={setDiagramOptions}
          onClose={() => setDiagramDialogOpen(false)}
        />
      ) : null}
    </>
  );
}
