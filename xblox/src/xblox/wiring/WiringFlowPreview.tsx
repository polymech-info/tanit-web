import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Edge } from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { ScopeVariablePickerDialog } from "@pm/shared/xblox/ScopeVariablePickerDialog";
import type { CommandVariableOption } from "@pm/shared/customCommands/types";
import type { BlockNode } from "@/schema/blocks-file";
import type { BlockRunState, NativePaletteBlock } from "@/xblox/react/xblox-builder";
import { applyWiringEdgeDelete, addBlockOutputBinding, setBlockStoreAs, setParamScopeReference } from "./mutateBindings";
import { projectDocument } from "./projectDocument";
import type { WiringEdgeDeleteAction } from "./types";
import {
  applyWiringFlowSelection,
  findWiringScopeNodeAt,
  centerWiringNodeInViewport,
  focusWiringEdgeParticipants,
  followWiringNodeInViewport,
  isWiringNodeInViewport,
  stepWiringViewportZoom,
  wiringFlowBounds,
  wiringProjectionToXYFlow,
} from "./toXYFlow";
import { useWiringBridge } from "./WiringBridge";
import { WiringFlowToolbar } from "./WiringFlowToolbar";
import { WiringFlowProvider } from "./WiringFlowContext";
import { inferEdgeRemovalAction } from "./edgeDeleteAction";
import {
  inferredScopeHandleForDrop,
  isValidWiringConnection,
  normalizeWiringConnection,
  normalizeHandleId,
  normalizeNodeId,
  parseWiringInputParam,
  parseWiringOutputSlot,
} from "./wiringConnection";
import { isScopeTemplateNodeId, isWiringScopeNodeId, scopeVariableNameFromNodeId } from "./scopeVariables";
import {
  WIRING_DEFAULT_EDGE_DETAIL_LEVEL,
  WIRING_DEFAULT_EDGE_PARAM_PRESET,
  WIRING_DEFAULT_PIN_LAYOUT,
  WIRING_EDGE_FIT_PADDING,
  WIRING_FLOW_INITIAL_ZOOM,
  WIRING_NODE_FOCUS_PADDING,
  WIRING_SCOPE_PICKER_OPTIONS,
  WIRING_ZOOM_TO_LINK_BOUNDS,
  type WiringEdgeDetailKey,
  type WiringEdgeParamPreset,
  type WiringPinLayoutVariant,
} from "./wiringFlowConstants";
import { WiringDiagnosticsBanner } from "./WiringDiagnosticsBanner";
import { WiringFlowCanvas } from "./WiringFlowCanvas";
import { useWiringFlowKeyboard, useWiringScopeNavigation } from "./useWiringFlowKeyboard";
import { useWiringScopePicker } from "./useWiringScopePicker";
import { loadWiringToolbarPrefs, saveWiringToolbarPrefs } from "./wiringToolbarPrefs";
import { wiringPortPropertyKey } from "./wiringPortPropertyKey";
import { WIRING_TOOLBAR_SHORTCUT_ACTIONS } from "./wiringToolbarShortcuts";

export type WiringFlowPreviewProps = {
  blocks: BlockNode[];
  context?: Record<string, unknown>;
  nativePalette?: NativePaletteBlock[];
  runState?: Record<string, BlockRunState>;
  selectedPath?: string | null;
  onSelectPath?: (path: string | null) => void;
  commitChange?: (next: BlockNode[]) => void;
  onBlocksChange?: (next: BlockNode[]) => void;
  variableOptions?: CommandVariableOption[];
  onContextChange?: (context: Record<string, unknown>) => void;
  /** Pin placement experiment: side (default) or top/bottom edge. */
  pinLayout?: WiringPinLayoutVariant;
};

export function WiringFlowPreview({
  blocks,
  context = {},
  nativePalette = [],
  runState = {},
  selectedPath,
  onSelectPath,
  commitChange,
  onBlocksChange,
  variableOptions = [],
  onContextChange,
  pinLayout = WIRING_DEFAULT_PIN_LAYOUT,
}: WiringFlowPreviewProps) {
  const bridge = useWiringBridge();
  const commitBlocks = useCallback((next: BlockNode[]) => {
    if (bridge?.commitChange) {
      bridge.commitChange(next);
      return;
    }
    if (commitChange) {
      commitChange(next);
      return;
    }
    onBlocksChange?.(next);
  }, [bridge, commitChange, onBlocksChange]);

  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [selectedScopeId, setSelectedScopeId] = useState<string | null>(null);
  const initialPrefs = useMemo(() => loadWiringToolbarPrefs(), []);
  const [activePinLayout, setActivePinLayout] = useState<WiringPinLayoutVariant>(
    pinLayout !== WIRING_DEFAULT_PIN_LAYOUT ? pinLayout : initialPrefs.pinLayout,
  );
  const [edgeParamPreset, setEdgeParamPreset] = useState<WiringEdgeParamPreset>(initialPrefs.edgeParamPreset);
  const [edgeDetailLevel, setEdgeDetailLevel] = useState(initialPrefs.edgeDetailLevel);
  const [showCompleteFlow, setShowCompleteFlow] = useState(initialPrefs.showCompleteFlow);
  const [showScopeVariables, setShowScopeVariables] = useState(initialPrefs.showScopeVariables);
  const [expandedGroupsByNode, setExpandedGroupsByNode] = useState<Record<string, ReadonlySet<string>>>({});
  const [viewportZoom, setViewportZoom] = useState(WIRING_FLOW_INITIAL_ZOOM);
  const flowRef = useRef<import("@xyflow/react").ReactFlowInstance | null>(null);
  const scopeReturnBlockRef = useRef<string | null>(null);
  const layoutNodesRef = useRef<ReturnType<typeof wiringProjectionToXYFlow>["nodes"]>([]);
  const edgeFocusRequestRef = useRef(0);
  const initialSelectionDoneRef = useRef(false);
  const followNodePosRef = useRef<{ path: string; x: number; y: number } | null>(null);
  const selectedDeleteActionRef = useRef<WiringEdgeDeleteAction | null>(null);
  const connectCompletedRef = useRef(false);

  const contextJson = useMemo(
    () => JSON.stringify(context && typeof context === "object" ? context : {}, null, 2),
    [context],
  );

  const projection = useMemo(
    () => projectDocument(blocks, nativePalette, context, {
      completeFlow: showCompleteFlow,
    }),
    [blocks, nativePalette, context, activePinLayout, showCompleteFlow],
  );

  const toggleGroup = useCallback((nodePath: string, groupKey: string) => {
    setExpandedGroupsByNode((prev) => {
      const current = prev[nodePath];
      const nextSet = new Set(current ?? []);
      if (nextSet.has(groupKey)) nextSet.delete(groupKey);
      else nextSet.add(groupKey);
      return { ...prev, [nodePath]: nextSet };
    });
  }, []);

  const {
    scopePickerRequest,
    setScopePickerRequest,
    openScopePicker,
    confirmScopePicker,
  } = useWiringScopePicker({
    blocks,
    projection,
    commitBlocks,
    onSelectPath,
    onScopeEntered: (scopeId, returnBlockPath) => {
      setSelectedScopeId(scopeId);
      scopeReturnBlockRef.current = returnBlockPath;
    },
  });

  const openBlockPropertyField = useCallback((blockPath: string, portId: string) => {
    const propertyKey = wiringPortPropertyKey(portId);
    if (!propertyKey) return;
    onSelectPath?.(blockPath);
    bridge?.openBlockProperties?.(blockPath, propertyKey);
  }, [bridge, onSelectPath]);

  useEffect(() => {
    setActivePinLayout(pinLayout);
  }, [pinLayout]);

  const scheduleFitView = useCallback(() => {
    window.requestAnimationFrame(() => {
      flowRef.current?.fitView({
        padding: WIRING_EDGE_FIT_PADDING,
        duration: 280,
      });
    });
  }, []);

  const handlePinLayoutChange = useCallback((next: WiringPinLayoutVariant) => {
    setActivePinLayout(next);
    saveWiringToolbarPrefs({ pinLayout: next });
    scheduleFitView();
  }, [scheduleFitView]);

  const handleEdgeParamPresetChange = useCallback((next: WiringEdgeParamPreset) => {
    setEdgeParamPreset(next);
    saveWiringToolbarPrefs({ edgeParamPreset: next });
  }, []);

  const toggleEdgeDetail = useCallback((key: WiringEdgeDetailKey) => {
    setEdgeDetailLevel((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      saveWiringToolbarPrefs({ edgeDetailLevel: next });
      return next;
    });
  }, []);

  const flowContextValue = useMemo(() => ({
    projection,
    pinLayout: activePinLayout,
    edgeParamPreset,
    edgeDetailLevel,
    toggleEdgeDetail,
    expandedGroupsByNode,
    toggleGroup,
    openScopePicker,
    openBlockPropertyField,
  }), [
    projection,
    activePinLayout,
    edgeParamPreset,
    edgeDetailLevel,
    toggleEdgeDetail,
    expandedGroupsByNode,
    toggleGroup,
    openScopePicker,
    openBlockPropertyField,
  ]);

  const layout = useMemo(
    () => wiringProjectionToXYFlow(
      projection,
      runState,
      expandedGroupsByNode,
      activePinLayout,
      edgeParamPreset,
      edgeDetailLevel,
      showScopeVariables,
    ),
    [
      projection,
      runState,
      expandedGroupsByNode,
      activePinLayout,
      edgeParamPreset,
      edgeDetailLevel,
      showScopeVariables,
    ],
  );

  layoutNodesRef.current = layout.nodes;

  useEffect(() => {
    if (!selectedPath || selectedScopeId || selectedEdgeId) return;
    const instance = flowRef.current;
    if (!instance) return;
    const node = layout.nodes.find((entry) => entry.id === selectedPath);
    if (!node) return;

    const prev = followNodePosRef.current;
    const moved = prev?.path === selectedPath
      && (prev.x !== node.position.x || prev.y !== node.position.y);
    followNodePosRef.current = {
      path: selectedPath,
      x: node.position.x,
      y: node.position.y,
    };

    const shouldFollow = moved
      || !isWiringNodeInViewport(instance, selectedPath, layout.nodes);
    if (!shouldFollow) return;

    window.requestAnimationFrame(() => {
      followWiringNodeInViewport(instance, selectedPath, layoutNodesRef.current, {
        duration: 80,
        onlyIfOutside: true,
      });
    });
  }, [layout, selectedEdgeId, selectedPath, selectedScopeId]);

  const { nodes, edges } = useMemo(
    () => applyWiringFlowSelection(layout, selectedPath, selectedEdgeId, selectedScopeId),
    [layout, selectedPath, selectedEdgeId, selectedScopeId],
  );

  const translateExtent = useMemo(() => wiringFlowBounds(layout.nodes), [layout.nodes]);

  const { enterScope, exitScopeToBlock, onScopeNodeClick } = useWiringScopeNavigation({
    projection,
    selectedScopeId,
    selectedPath,
    scopeReturnBlockRef,
    onSelectPath,
    setSelectedScopeId,
  });

  const syncSelectedEdge = useCallback((edgeId: string | null, deleteAction: WiringEdgeDeleteAction | null) => {
    setSelectedEdgeId(edgeId);
    selectedDeleteActionRef.current = deleteAction;
  }, []);

  useEffect(() => {
    if (showScopeVariables) return;
    setSelectedScopeId(null);
    scopeReturnBlockRef.current = null;
    const selectedEdge = projection.edges.find((edge) => edge.id === selectedEdgeId);
    if (selectedEdge?.kind === "scope" || selectedEdge?.kind === "scopeWrite") {
      syncSelectedEdge(null, null);
    }
  }, [projection.edges, selectedEdgeId, showScopeVariables, syncSelectedEdge]);

  const deleteSelectedEdge = useCallback(() => {
    const projectionEdge = selectedEdgeId
      ? projection.edges.find((entry) => entry.id === selectedEdgeId)
      : undefined;
    const deleteAction = selectedDeleteActionRef.current
      ?? inferEdgeRemovalAction(projection, projectionEdge)
      ?? edges.find((entry) => entry.id === selectedEdgeId)?.data?.deleteAction
      ?? projectionEdge?.deleteAction
      ?? null;
    if (!deleteAction) return;

    const next = applyWiringEdgeDelete(blocks, deleteAction);
    commitBlocks(next);
    selectedDeleteActionRef.current = null;
    setSelectedEdgeId(null);
  }, [blocks, commitBlocks, edges, projection, selectedEdgeId]);

  const selectBlockFromKeyboard = useCallback((path: string) => {
    // Selection + viewport follow are handled by onSelectPath and the selectedPath effect
    // (only pans when the node is off-screen). Avoid a forced 200ms pan on every arrow key.
    onSelectPath?.(path);
  }, [onSelectPath]);

  const focusSelection = useCallback(() => {
    const instance = flowRef.current;
    if (!instance) return;
    if (selectedEdgeId) {
      focusWiringEdgeParticipants(instance, selectedEdgeId, projection, layoutNodesRef.current, {
        padding: WIRING_NODE_FOCUS_PADDING,
        duration: 240,
      });
      return;
    }
    if (selectedPath && !selectedScopeId) {
      centerWiringNodeInViewport(instance, selectedPath, layoutNodesRef.current, { duration: 240 });
    }
  }, [projection, selectedEdgeId, selectedPath, selectedScopeId]);

  const stepViewportZoom = useCallback((direction: 1 | -1) => {
    const instance = flowRef.current;
    if (!instance) return;
    stepWiringViewportZoom(instance, direction);
  }, []);

  const fitFlowView = useCallback(() => {
    flowRef.current?.fitView({
      padding: WIRING_EDGE_FIT_PADDING,
      duration: 280,
    });
  }, []);

  const runWiringToolbarShortcut = useCallback((index: number) => {
    const action = WIRING_TOOLBAR_SHORTCUT_ACTIONS[index];
    if (!action) return;
    switch (action.kind) {
      case "pinLayout":
        handlePinLayoutChange(action.value);
        break;
      case "toggleScopeVariables":
        setShowScopeVariables((current) => {
          const next = !current;
          saveWiringToolbarPrefs({ showScopeVariables: next });
          return next;
        });
        break;
      case "edgeParamPreset":
        handleEdgeParamPresetChange(action.value);
        break;
      case "toggleEdgeDetail":
        toggleEdgeDetail(action.key);
        break;
      case "toggleCompleteFlow":
        setShowCompleteFlow((current) => {
          const next = !current;
          saveWiringToolbarPrefs({ showCompleteFlow: next });
          return next;
        });
        break;
      case "fitView":
        fitFlowView();
        break;
      default:
        break;
    }
  }, [
    fitFlowView,
    handleEdgeParamPresetChange,
    handlePinLayoutChange,
    toggleEdgeDetail,
  ]);

  useWiringFlowKeyboard({
    projection,
    selectedPath,
    selectedEdgeId,
    selectedScopeId,
    showScopeVariables,
    splitScopeSides: showScopeVariables && (activePinLayout === "side" || activePinLayout === "edge"),
    scopeReturnBlockRef,
    onSelectPath,
    onKeyboardSelectPath: selectBlockFromKeyboard,
    setSelectedScopeId,
    syncSelectedEdge,
    deleteSelectedEdge,
    enterScope,
    exitScopeToBlock,
    onFocusSelection: focusSelection,
    onViewportZoomStep: stepViewportZoom,
    onToolbarShortcut: runWiringToolbarShortcut,
  });

  const onConnectStart = useCallback(() => {
    connectCompletedRef.current = false;
  }, []);

  const applyNormalizedConnection = useCallback((connection: import("@xyflow/react").Connection) => {
    const normalized = normalizeWiringConnection(connection);
    if (!normalized || !isValidWiringConnection(normalized)) return false;

    if (isWiringScopeNodeId(normalized.source)) {
      const variableName = scopeVariableNameFromNodeId(normalized.source);
      const param = parseWiringInputParam(normalized.targetHandle ?? "");
      if (!variableName || !param) return false;
      const targetNode = projection.nodes.find((node) => node.path === normalized.target);
      const input = targetNode?.inputs.find((port) => port.param === param);
      const next = setParamScopeReference(
        blocks,
        normalized.target,
        param,
        variableName,
        input?.kind ?? "string",
      );
      commitBlocks(next);
      syncSelectedEdge(`${normalized.sourceHandle}->${normalized.targetHandle}`, {
        kind: "clearParam",
        blockPath: normalized.target,
        param,
        variable: variableName,
      });
      setSelectedScopeId(null);
      onSelectPath?.(normalized.target);
      return true;
    }

    if (isWiringScopeNodeId(normalized.target)) {
      const variableName = scopeVariableNameFromNodeId(normalized.target);
      if (!variableName) return false;
      const next = setBlockStoreAs(blocks, normalized.source, variableName);
      commitBlocks(next);
      syncSelectedEdge(`scope-write:${normalized.sourceHandle}->${normalized.target}`, {
        kind: "clearStoreAs",
        blockPath: normalized.source,
      });
      setSelectedScopeId(null);
      onSelectPath?.(normalized.source);
      return true;
    }

    const param = parseWiringInputParam(normalized.targetHandle ?? "");
    const outputSlot = parseWiringOutputSlot(normalized.sourceHandle ?? "");
    const sourceBlockId = projection.nodes.find(
      (node) => node.path === normalized.source,
    )?.blockId;
    if (!param || !outputSlot || !sourceBlockId) return false;

    const next = addBlockOutputBinding(
      blocks,
      normalized.target,
      param,
      sourceBlockId,
      outputSlot,
    );
    commitBlocks(next);
    const newEdgeId = `${normalized.source}:out:${outputSlot}->${normalized.target}:in:${param}`;
    syncSelectedEdge(newEdgeId, {
      kind: "binding",
      blockPath: normalized.target,
      param,
    });
    setSelectedScopeId(null);
    onSelectPath?.(normalized.target);
    return true;
  }, [blocks, commitBlocks, onSelectPath, projection.nodes, syncSelectedEdge]);

  const onConnect = useCallback((connection: import("@xyflow/react").Connection) => {
    if (applyNormalizedConnection(connection)) {
      connectCompletedRef.current = true;
    }
  }, [applyNormalizedConnection]);

  const onConnectEnd: import("@xyflow/react").OnConnectEnd = useCallback((event, state) => {
    if (connectCompletedRef.current) return;
    if (!("fromHandle" in state) || !state.fromHandle || !state.fromNode) return;

    const fromHandle = normalizeHandleId(state.fromHandle.id);
    const fromNodeId = normalizeNodeId(state.fromNode);
    let toNodeId = normalizeNodeId(state.toNode);
    if (!fromHandle || !fromNodeId) return;

    if (!toNodeId && flowRef.current && "clientX" in event) {
      const flowPoint = flowRef.current.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      toNodeId = findWiringScopeNodeAt(layoutNodesRef.current, flowPoint)?.id ?? null;
    }

    if (toNodeId && isWiringScopeNodeId(toNodeId) && !isScopeTemplateNodeId(toNodeId)) {
      const applied = applyNormalizedConnection({
        source: fromNodeId,
        target: toNodeId,
        sourceHandle: fromHandle,
        targetHandle: inferredScopeHandleForDrop(toNodeId, fromHandle),
      });
      if (applied) {
        connectCompletedRef.current = true;
        return;
      }
    }

    if (state.toNode && state.isValid) return;
    if (isWiringScopeNodeId(fromNodeId)) return;

    if (fromHandle.includes(":in:") || fromHandle.includes(":out:")) {
      openScopePicker(fromNodeId, fromHandle);
    }
  }, [applyNormalizedConnection, openScopePicker]);

  const onInit = useCallback((instance: import("@xyflow/react").ReactFlowInstance) => {
    flowRef.current = instance;
  }, []);

  const onViewportMove = useCallback((viewport: import("@xyflow/react").Viewport) => {
    setViewportZoom(viewport.zoom);
  }, []);

  useEffect(() => {
    if (initialSelectionDoneRef.current || !projection.nodes.length) return;
    initialSelectionDoneRef.current = true;
    setSelectedScopeId(null);
    setSelectedEdgeId(null);
    scopeReturnBlockRef.current = null;
    onSelectPath?.(projection.nodes[0].path);
  }, [onSelectPath, projection.nodes]);

  useEffect(() => {
    if (!WIRING_ZOOM_TO_LINK_BOUNDS) return;
    const instance = flowRef.current;
    if (!instance || !selectedEdgeId) return;

    const requestId = ++edgeFocusRequestRef.current;
    const edgeId = selectedEdgeId;
    const run = () => {
      if (requestId !== edgeFocusRequestRef.current) return;
      focusWiringEdgeParticipants(instance, edgeId, projection, layoutNodesRef.current, {
        padding: WIRING_NODE_FOCUS_PADDING,
        duration: 240,
      });
    };
    window.requestAnimationFrame(() => window.requestAnimationFrame(run));
  }, [projection, selectedEdgeId]);

  const onNodeClick: import("@xyflow/react").NodeMouseHandler = (_, node) => {
    syncSelectedEdge(null, null);
    if (node.id.startsWith("scope:")) {
      onScopeNodeClick(node.id);
      return;
    }
    setSelectedScopeId(null);
    scopeReturnBlockRef.current = null;
    onSelectPath?.(node.id);
  };

  const onEdgeClick: import("@xyflow/react").EdgeMouseHandler = (event, edge) => {
    event.stopPropagation();
    const projectionEdge = projection.edges.find((entry) => entry.id === edge.id);
    syncSelectedEdge(
      edge.id,
      inferEdgeRemovalAction(projection, projectionEdge)
        ?? (edge.data?.deleteAction as WiringEdgeDeleteAction | undefined)
        ?? projectionEdge?.deleteAction
        ?? null,
    );
    setSelectedScopeId(null);
    scopeReturnBlockRef.current = null;
    onSelectPath?.(null);
  };

  const onPaneClick = () => {
    syncSelectedEdge(null, null);
    setSelectedScopeId(null);
    scopeReturnBlockRef.current = null;
  };

  if (!projection.nodes.length && !projection.scopeVariables.length) {
    return <div className="xblox-preview-empty">No blocks to wire.</div>;
  }

  return (
    <section className="xblox-preview-panel xblox-wiring-preview" aria-label="Wiring preview">
      <WiringDiagnosticsBanner diagnostics={projection.diagnostics} />

      <div className="xblox-wiring-canvas">
        <WiringFlowProvider value={flowContextValue}>
          <WiringFlowCanvas
            nodes={nodes}
            edges={edges as Edge[]}
            translateExtent={translateExtent}
            onInit={onInit}
            onConnectStart={onConnectStart}
            onConnect={onConnect}
            onConnectEnd={onConnectEnd}
            onNodeClick={onNodeClick}
            onEdgeClick={onEdgeClick}
            onPaneClick={onPaneClick}
            onViewportMove={onViewportMove}
          />
        </WiringFlowProvider>
      </div>

      <WiringFlowToolbar
        projection={projection}
        selectedEdgeId={selectedEdgeId}
        selectedPath={selectedPath}
        pinLayout={activePinLayout}
        onPinLayoutChange={handlePinLayoutChange}
        edgeParamPreset={edgeParamPreset}
        onEdgeParamPresetChange={handleEdgeParamPresetChange}
        edgeDetailLevel={edgeDetailLevel}
        onToggleEdgeDetail={toggleEdgeDetail}
        showCompleteFlow={showCompleteFlow}
        onToggleCompleteFlow={() => {
          setShowCompleteFlow((current) => {
            const next = !current;
            saveWiringToolbarPrefs({ showCompleteFlow: next });
            return next;
          });
        }}
        showScopeVariables={showScopeVariables}
        onToggleScopeVariables={() => {
          setShowScopeVariables((current) => {
            const next = !current;
            saveWiringToolbarPrefs({ showScopeVariables: next });
            return next;
          });
        }}
        onFitView={fitFlowView}
        onFocusSelection={focusSelection}
        viewportZoom={viewportZoom}
        onRemoveLink={deleteSelectedEdge}
      />

      <ScopeVariablePickerDialog
        open={scopePickerRequest != null}
        onOpenChange={(open) => {
          if (!open) setScopePickerRequest(null);
        }}
        title={scopePickerRequest?.direction === "output"
          ? "Store output in scope variable"
          : "Bind scope variable"}
        description={scopePickerRequest
          ? scopePickerRequest.direction === "output"
            ? `Output: ${scopePickerRequest.portLabel ?? scopePickerRequest.outputSlot}`
            : `Input: ${scopePickerRequest.portLabel ?? scopePickerRequest.param}`
          : undefined}
        contextValue={contextJson}
        variableOptions={variableOptions}
        pickerOptions={WIRING_SCOPE_PICKER_OPTIONS}
        initialPickedName={scopePickerRequest?.initialPickedName ?? null}
        onConfirm={confirmScopePicker}
        onContextChange={onContextChange}
      />
    </section>
  );
}

export type { WiringPinLayoutVariant } from "./wiringFlowConstants";
