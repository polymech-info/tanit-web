import type { ParamKind } from "@pm/shared/xblox/manifest";

export type WiringBindingKind =
  | "blockOutput"
  | "scopeVariable"
  | "previous"
  | "parameterOperation";

export type WiringBinding = {
  kind: WiringBindingKind;
  blockId?: string;
  output?: string;
  variable?: string;
  operation?: Record<string, unknown>;
};

export type WiringParamValueState = "unset" | "default" | "custom" | "bound";

export type WiringInputPort = {
  id: string;
  param: string;
  label?: string;
  group?: string;
  kind: ParamKind | "unknown";
  required?: boolean;
  usesPrevious?: boolean;
  binding?: WiringBinding;
  displayValue?: string;
  valueState: WiringParamValueState;
  tooltip?: string;
  typeMismatch?: string;
};

export type WiringOutputPort = {
  id: string;
  slot: string;
  label?: string;
  kind?: string;
  primary?: boolean;
  writesPrevious?: boolean;
  scopeExport?: boolean;
  exportName?: string;
  exportFromParam?: string;
  exportSuffix?: string;
  conditional?: boolean;
  dynamic?: boolean;
  supportedKinds?: string[];
};

export type WiringScopeVariable = {
  id: string;
  name: string;
  type: string;
  group?: string;
  template?: boolean;
  members?: string[];
  fullLabel?: string;
  displayValue?: string;
};

export type WiringEdgeDeleteAction =
  | {
    kind: "binding";
    blockPath: string;
    param: string;
  }
  | {
    kind: "clearParam";
    blockPath: string;
    param: string;
    variable?: string;
  }
  | {
    kind: "clearStoreAs";
    blockPath: string;
  };

export type WiringNode = {
  blockId: string;
  path: string;
  kind: string;
  label: string;
  enabled: boolean;
  depth: number;
  inputs: WiringInputPort[];
  outputs: WiringOutputPort[];
};

export type WiringEdgeKind =
  | "binding"
  | "previous"
  | "scope"
  | "scopeWrite"
  | "execution";

export type WiringEdge = {
  id: string;
  kind: WiringEdgeKind;
  sourceNodePath: string;
  sourcePortId: string;
  targetNodePath: string;
  targetPortId: string;
  diagnostic?: string;
  typeMismatch?: boolean;
  deletable?: boolean;
  deleteAction?: WiringEdgeDeleteAction;
};

export type WiringDiagnosticSeverity = "info" | "warning" | "error";

export type WiringDiagnostic = {
  severity: WiringDiagnosticSeverity;
  code: string;
  message: string;
  path?: string;
  param?: string;
};

export type WiringProjection = {
  nodes: WiringNode[];
  scopeVariables: WiringScopeVariable[];
  edges: WiringEdge[];
  diagnostics: WiringDiagnostic[];
};
