export type DiagramShowParameters = "none" | "set" | "all";
export type DiagramType = "flow" | "sequence";
export type DiagramDirection = "TD" | "LR" | "BT" | "RL";
export type DiagramTheme = "light" | "dark";
export type DiagramLinkStyle = "straight" | "bezier" | "waypoints";
export type DiagramVariableLinkStyle = "arrow" | "unicode" | "colon" | "dot" | "equals" | "none";
export type DiagramVariableInputStyle = "at" | "parens" | "bracket" | "none";

/** Matches dist/shared/xblox-diagram-constants.json render defaults + CLI diagram flags. */
export type DiagramExportOptions = {
  diagramType: DiagramType;
  mermaidDirection: DiagramDirection;
  theme: DiagramTheme;
  stylesPath: string;
  showArrows: boolean;
  showLinks: boolean;
  showDisabled: boolean;
  showVariables: boolean;
  showGroups: boolean;
  humanizeNodeNames: boolean;
  showVariableDelimiters: boolean;
  expandParameters: boolean;
  showParameters: DiagramShowParameters;
  showParametersGrouped: boolean;
  showParameterValues: boolean;
  linkStyle: DiagramLinkStyle;
  variableLinkStyle: DiagramVariableLinkStyle;
  variableInputStyle: DiagramVariableInputStyle;
  exclude: string[];
};

export const DEFAULT_DIAGRAM_EXPORT_OPTIONS: DiagramExportOptions = {
  diagramType: "flow",
  mermaidDirection: "TD",
  theme: "light",
  stylesPath: "${TANIT_SHARED}/xblox-diagram-constants.json",
  showArrows: false,
  showLinks: false,
  showDisabled: false,
  showVariables: true,
  showGroups: true,
  humanizeNodeNames: true,
  showVariableDelimiters: false,
  expandParameters: false,
  showParameters: "none",
  showParametersGrouped: false,
  showParameterValues: false,
  linkStyle: "waypoints",
  variableLinkStyle: "unicode",
  variableInputStyle: "at",
  exclude: ["stdout"],
};

const STORAGE_KEY = "pm.xblox.diagramExportOptions.v1";

export function loadDiagramExportOptions(appTheme: DiagramTheme = DEFAULT_DIAGRAM_EXPORT_OPTIONS.theme): DiagramExportOptions {
  if (typeof window === "undefined") return { ...DEFAULT_DIAGRAM_EXPORT_OPTIONS, theme: appTheme };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DIAGRAM_EXPORT_OPTIONS, theme: appTheme };
    const parsed = JSON.parse(raw) as Partial<DiagramExportOptions>;
    return {
      ...DEFAULT_DIAGRAM_EXPORT_OPTIONS,
      ...parsed,
      theme: appTheme,
      exclude: parsed.exclude ?? DEFAULT_DIAGRAM_EXPORT_OPTIONS.exclude,
    };
  } catch {
    return { ...DEFAULT_DIAGRAM_EXPORT_OPTIONS, theme: appTheme };
  }
}

export function saveDiagramExportOptions(options: DiagramExportOptions): void {
  if (typeof window === "undefined") return;
  const { theme: _theme, ...persisted } = options;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
}

export function patchDiagramExportOptions(
  current: DiagramExportOptions,
  partial: Partial<DiagramExportOptions>,
): DiagramExportOptions {
  const next = { ...current, ...partial };
  if (partial.expandParameters) next.showParameters = "all";
  if (partial.showParameters === "all") next.expandParameters = true;
  if (partial.showParameters && partial.showParameters !== "all") next.expandParameters = false;
  return next;
}

export function diagramExportRpcPayload(options: DiagramExportOptions): Record<string, unknown> {
  return {
    diagramType: options.diagramType,
    mermaidDirection: options.mermaidDirection,
    theme: options.theme,
    stylesPath: options.stylesPath,
    showArrows: options.showArrows,
    showLinks: options.showLinks,
    showDisabled: options.showDisabled,
    showVariables: options.showVariables,
    showGroups: options.showGroups,
    humanizeNodeNames: options.humanizeNodeNames,
    showVariableDelimiters: options.showVariableDelimiters,
    expandParameters: options.expandParameters,
    showParameters: options.showParameters,
    showParametersGrouped: options.showParametersGrouped,
    showParameterValues: options.showParameterValues,
    linkStyle: options.linkStyle,
    variableLinkStyle: options.variableLinkStyle,
    variableInputStyle: options.variableInputStyle,
    exclude: options.exclude,
  };
}

export function diagramExportBasename(documentPath?: string, diagramType: DiagramType = "flow"): string {
  const stem = documentPath
    ? documentPath.replace(/^.*[/\\]/, "").replace(/\.[^./\\]+$/, "")
    : "diagram";
  return `${stem || "diagram"}-${diagramType}`;
}
