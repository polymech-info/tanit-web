import { useShallow } from "zustand/react/shallow";

import { useBuilderStore } from "../builderStore";

export function useBuilderOverlaysState() {
  return useBuilderStore(useShallow((s) => ({
    contextMenu: s.contextMenu,
    contextMenuBlock: s.contextMenuBlock,
    contextMenuCanOpen: s.contextMenuCanOpen,
    clipboardActions: s.clipboardActions,
    actionsAllowed: s.actionsAllowed,
    propsDialogOpen: s.propsDialogOpen,
    propsDialogEditor: s.propsDialogEditor,
    palettePreviewBlock: s.propsDialogBlock,
    palettePreviewActive: s.palettePreviewActive,
    effectiveBlockLabel: s.effectiveBlockLabel,
    insertMenuRequest: s.insertMenuRequest,
    diagramDialogOpen: s.diagramDialogOpen,
    diagramOptions: s.diagramOptions,
    exportDocument: s.props.exportDocument,
    documentPath: s.props.documentPath,
    palette: s.props.palette,
    nativePalette: s.props.nativePalette,
    commandPalette: s.props.commandPalette,
    theme: s.props.theme,
    treePreviewBridge: s.props.treePreviewBridge,
    onRunBlock: s.props.onRunBlock,
    onRunChain: s.props.onRunChain,
    actions: s.actions,
  })));
}
