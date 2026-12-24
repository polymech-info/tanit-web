import { WIRING_DEFAULT_PIN_LAYOUT } from "./layout";
import { WiringBlockNode } from "./WiringBlockNode";
import { WiringScopeVariableNode } from "./WiringScopeVariableNode";

export const WIRING_NODE_TYPE = "xbloxWiringBlock" as const;
export const WIRING_SCOPE_NODE_TYPE = "xbloxWiringScopeVariable" as const;

/** Hidden handles for execution-order overlay edges (see WiringFlowOrderHandles). */
export const WIRING_EXECUTION_SOURCE_HANDLE = "__flow-out";
export const WIRING_EXECUTION_TARGET_HANDLE = "__flow-in";

export { WIRING_DEFAULT_PIN_LAYOUT };
export type { WiringPinLayoutVariant } from "./layout";
export type { WiringEdgeParamPreset, WiringEdgeDetailLevel, WiringEdgeDetailKey } from "./layout/render/edge/wiringEdgePorts";
export {
  WIRING_DEFAULT_EDGE_PARAM_PRESET,
  WIRING_DEFAULT_EDGE_DETAIL_LEVEL,
} from "./layout/render/edge/wiringEdgePorts";

export const WIRING_FLOW_INITIAL_ZOOM = 1.1;
export const WIRING_FLOW_MIN_ZOOM = 0.05;
export const WIRING_FLOW_MAX_ZOOM = 4;
/** Padding ratio for fit-all / layout-change fitView. */
export const WIRING_EDGE_FIT_PADDING = 0.12;
/** Tighter padding when focusing a link between two blocks. */
export const WIRING_NODE_FOCUS_PADDING = 0.06;
/** Fixed zoom when focusing a selected block (105%). */
export const WIRING_NODE_FOCUS_ZOOM = 1.05;
/** Minimum vertical gap between block nodes in edge / vertical pin layout. */
export const WIRING_EDGE_NODE_GAP_Y = 120;
/** Fit viewport to source/target nodes when a link is selected. */
export const WIRING_ZOOM_TO_LINK_BOUNDS = false;

export const WIRING_SCOPE_PICKER_OPTIONS = {
  showSearchBar: true,
  showJSONViewer: false,
  variableManager: true,
} as const;

export const wiringFlowNodeTypes = {
  [WIRING_NODE_TYPE]: WiringBlockNode,
  [WIRING_SCOPE_NODE_TYPE]: WiringScopeVariableNode,
} as const;

export const wiringFlowDefaultViewport = {
  x: 0,
  y: 0,
  zoom: WIRING_FLOW_INITIAL_ZOOM,
} as const;

export function formatWiringViewportZoom(zoom: number): string {
  return `${Math.round(zoom * 100)}%`;
}
