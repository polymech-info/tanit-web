import {
  Background,
  Controls,
  ReactFlow,
  type Connection,
  type Edge,
  type EdgeMouseHandler,
  type NodeMouseHandler,
  type OnConnect,
  type OnConnectEnd,
  type OnMove,
  type ReactFlowInstance,
  type Viewport,
} from "@xyflow/react";
import { useCallback } from "react";
import { WiringConnectionLine } from "./WiringConnectionLine";
import { WiringInsertArms } from "./WiringInsertArms";
import {
  WIRING_FLOW_MAX_ZOOM,
  WIRING_FLOW_MIN_ZOOM,
  wiringFlowDefaultViewport,
  wiringFlowNodeTypes,
} from "./wiringFlowConstants";
import { isValidWiringConnection } from "./wiringConnection";

export type WiringFlowCanvasProps = {
  nodes: ReturnType<typeof import("./toXYFlow").applyWiringFlowSelection>["nodes"];
  edges: Edge[];
  translateExtent: [[number, number], [number, number]];
  onInit: (instance: ReactFlowInstance) => void;
  onConnectStart: () => void;
  onConnect: OnConnect;
  onConnectEnd: OnConnectEnd;
  onNodeClick: NodeMouseHandler;
  onEdgeClick: EdgeMouseHandler;
  onPaneClick: () => void;
  onViewportMove?: (viewport: Viewport) => void;
};

export function WiringFlowCanvas({
  nodes,
  edges,
  translateExtent,
  onInit,
  onConnectStart,
  onConnect,
  onConnectEnd,
  onNodeClick,
  onEdgeClick,
  onPaneClick,
  onViewportMove,
}: WiringFlowCanvasProps) {
  const handleMove: OnMove = useCallback((_event, viewport) => {
    onViewportMove?.(viewport);
  }, [onViewportMove]);

  const handleInit = useCallback((instance: ReactFlowInstance) => {
    onInit(instance);
    onViewportMove?.(instance.getViewport());
  }, [onInit, onViewportMove]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={wiringFlowNodeTypes}
      onInit={handleInit}
      translateExtent={translateExtent}
      minZoom={WIRING_FLOW_MIN_ZOOM}
      maxZoom={WIRING_FLOW_MAX_ZOOM}
      defaultViewport={wiringFlowDefaultViewport}
      nodesDraggable={false}
      nodesConnectable
      elevateEdgesOnSelect={false}
      elementsSelectable
      edgesFocusable
      deleteKeyCode={null}
      panOnScroll
      zoomOnScroll
      zoomOnDoubleClick={false}
      proOptions={{ hideAttribution: true }}
      connectionLineComponent={WiringConnectionLine}
      isValidConnection={(connection: Connection) => isValidWiringConnection(connection)}
      onConnectStart={onConnectStart}
      onConnect={onConnect}
      onConnectEnd={onConnectEnd}
      onNodeClick={onNodeClick}
      onEdgeClick={onEdgeClick}
      onPaneClick={onPaneClick}
      onMove={handleMove}
      onMoveEnd={handleMove}
    >
      <Background gap={18} size={1} />
      <WiringInsertArms />
      <Controls showInteractive={false} position="bottom-left" />
    </ReactFlow>
  );
}
