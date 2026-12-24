export type XbloxFeaturePanels = {
  commandStrip: boolean;
  debug: boolean;
  palette: boolean;
  properties: boolean;
  runLog: boolean;
  help: boolean;
  mermaid: boolean;
  wiring: boolean;
};

export type XbloxFeatureActions = {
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
  theme: boolean;
  mermaidFullscreen: boolean;
  propertiesDialog: boolean;
};

export type XbloxFeatures = {
  panels: XbloxFeaturePanels;
  actions: XbloxFeatureActions;
};

declare const __XBLOX_PANEL_COMMAND_STRIP__: boolean;
declare const __XBLOX_PANEL_DEBUG__: boolean;
declare const __XBLOX_PANEL_PALETTE__: boolean;
declare const __XBLOX_PANEL_PROPERTIES__: boolean;
declare const __XBLOX_PANEL_RUN_LOG__: boolean;
declare const __XBLOX_PANEL_HELP__: boolean;
declare const __XBLOX_PANEL_MERMAID__: boolean;
declare const __XBLOX_PANEL_WIRING__: boolean;
declare const __XBLOX_ACTION_SAVE__: boolean;
declare const __XBLOX_ACTION_RUN__: boolean;
declare const __XBLOX_ACTION_RUN_CHAIN__: boolean;
declare const __XBLOX_ACTION_STOP__: boolean;
declare const __XBLOX_ACTION_CLEAR_RUN_STATE__: boolean;
declare const __XBLOX_ACTION_LOOP__: boolean;
declare const __XBLOX_ACTION_UNDO_REDO__: boolean;
declare const __XBLOX_ACTION_CLIPBOARD__: boolean;
declare const __XBLOX_ACTION_DELETE__: boolean;
declare const __XBLOX_ACTION_MOVE__: boolean;
declare const __XBLOX_ACTION_NAVIGATE__: boolean;
declare const __XBLOX_ACTION_SEARCH__: boolean;
declare const __XBLOX_ACTION_THEME__: boolean;
declare const __XBLOX_ACTION_MERMAID_FULLSCREEN__: boolean;
declare const __XBLOX_ACTION_PROPERTIES_DIALOG__: boolean;

const buildFeatures: XbloxFeatures = {
  panels: {
    commandStrip: __XBLOX_PANEL_COMMAND_STRIP__,
    debug: __XBLOX_PANEL_DEBUG__,
    palette: __XBLOX_PANEL_PALETTE__,
    properties: __XBLOX_PANEL_PROPERTIES__,
    runLog: __XBLOX_PANEL_RUN_LOG__,
    help: __XBLOX_PANEL_HELP__,
    mermaid: __XBLOX_PANEL_MERMAID__,
    wiring: __XBLOX_PANEL_WIRING__,
  },
  actions: {
    save: __XBLOX_ACTION_SAVE__,
    run: __XBLOX_ACTION_RUN__,
    runChain: __XBLOX_ACTION_RUN_CHAIN__,
    stop: __XBLOX_ACTION_STOP__,
    clearRunState: __XBLOX_ACTION_CLEAR_RUN_STATE__,
    loop: __XBLOX_ACTION_LOOP__,
    undoRedo: __XBLOX_ACTION_UNDO_REDO__,
    clipboard: __XBLOX_ACTION_CLIPBOARD__,
    delete: __XBLOX_ACTION_DELETE__,
    move: __XBLOX_ACTION_MOVE__,
    navigate: __XBLOX_ACTION_NAVIGATE__,
    search: __XBLOX_ACTION_SEARCH__,
    theme: __XBLOX_ACTION_THEME__,
    mermaidFullscreen: __XBLOX_ACTION_MERMAID_FULLSCREEN__,
    propertiesDialog: __XBLOX_ACTION_PROPERTIES_DIALOG__,
  },
};

export const XBLOX_BUILD_FEATURES = buildFeatures;

function hostFlag(name: string): boolean | undefined {
  const raw = typeof window !== "undefined" ? window.APP_FEATURES?.[name] : undefined;
  if (typeof raw === "boolean") return raw;
  return undefined;
}

function enabled(name: string, compiled: boolean): boolean {
  if (!compiled) return false;
  return hostFlag(`XBLOX_${name}`) ?? hostFlag(`FEATURE_XBLOX_${name}`) ?? true;
}

export const xbloxFeatures: XbloxFeatures = {
  panels: {
    commandStrip: enabled("PANEL_COMMAND_STRIP", buildFeatures.panels.commandStrip),
    debug: enabled("PANEL_DEBUG", buildFeatures.panels.debug),
    palette: enabled("PANEL_PALETTE", buildFeatures.panels.palette),
    properties: enabled("PANEL_PROPERTIES", buildFeatures.panels.properties),
    runLog: enabled("PANEL_RUN_LOG", buildFeatures.panels.runLog),
    help: enabled("PANEL_HELP", buildFeatures.panels.help),
    mermaid: enabled("PANEL_MERMAID", buildFeatures.panels.mermaid),
    wiring: enabled("PANEL_WIRING", buildFeatures.panels.wiring),
  },
  actions: {
    save: enabled("ACTION_SAVE", buildFeatures.actions.save),
    run: enabled("ACTION_RUN", buildFeatures.actions.run),
    runChain: enabled("ACTION_RUN_CHAIN", buildFeatures.actions.runChain),
    stop: enabled("ACTION_STOP", buildFeatures.actions.stop),
    clearRunState: enabled("ACTION_CLEAR_RUN_STATE", buildFeatures.actions.clearRunState),
    loop: enabled("ACTION_LOOP", buildFeatures.actions.loop),
    undoRedo: enabled("ACTION_UNDO_REDO", buildFeatures.actions.undoRedo),
    clipboard: enabled("ACTION_CLIPBOARD", buildFeatures.actions.clipboard),
    delete: enabled("ACTION_DELETE", buildFeatures.actions.delete),
    move: enabled("ACTION_MOVE", buildFeatures.actions.move),
    navigate: enabled("ACTION_NAVIGATE", buildFeatures.actions.navigate),
    search: enabled("ACTION_SEARCH", buildFeatures.actions.search),
    theme: enabled("ACTION_THEME", buildFeatures.actions.theme),
    mermaidFullscreen: enabled("ACTION_MERMAID_FULLSCREEN", buildFeatures.actions.mermaidFullscreen),
    propertiesDialog: enabled("ACTION_PROPERTIES_DIALOG", buildFeatures.actions.propertiesDialog),
  },
};
