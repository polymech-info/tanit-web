import { useMemo, type ReactNode } from "react";
import {
  BoxSelect,
  Cuboid,
  Grid3x3,
  Lightbulb,
  ListTree,
  Maximize,
  Minimize,
  MousePointer2,
  Move,
  SlidersHorizontal,
  ZoomIn,
} from "lucide-react";
import {
  useViewerToolbarActions,
  viewerToolbarToggleButtonClass,
} from "@/shell/ViewerToolbarContext";

type NavMode = "orbit" | "pan" | "zoom";
type RenderMode = "solid" | "wireframe" | "edges";

type UseThreeDViewerToolbarArgs = {
  showAppToolbar: boolean;
  is3D: boolean;
  navMode: NavMode;
  onNavMode: (mode: NavMode) => void;
  renderMode: RenderMode;
  onRenderMode: (mode: RenderMode) => void;
  extraLights: boolean;
  onToggleLights: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  showTree: boolean;
  onToggleTree: () => void;
  showOpenScad: boolean;
  onToggleOpenScad: () => void;
  canShowOpenScad: boolean;
};

function ToolButton({
  pressed,
  title,
  onClick,
  children,
}: {
  pressed?: boolean;
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={pressed}
      onClick={onClick}
      className={`${viewerToolbarToggleButtonClass(!!pressed)} w-7`}
    >
      {children}
    </button>
  );
}

export function useThreeDViewerToolbar(args: UseThreeDViewerToolbarArgs) {
  const actions = useMemo(
    () => (
      <>
        {args.is3D ? (
          <>
            <div className="flex items-center gap-0.5">
              <ToolButton pressed={args.navMode === "orbit"} title="Orbit camera" onClick={() => args.onNavMode("orbit")}>
                <MousePointer2 className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton pressed={args.navMode === "pan"} title="Pan camera" onClick={() => args.onNavMode("pan")}>
                <Move className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton pressed={args.navMode === "zoom"} title="Zoom camera" onClick={() => args.onNavMode("zoom")}>
                <ZoomIn className="h-3.5 w-3.5" />
              </ToolButton>
            </div>
            <div className="flex items-center gap-0.5">
              <ToolButton pressed={args.renderMode === "solid"} title="Solid mesh" onClick={() => args.onRenderMode("solid")}>
                <Cuboid className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton pressed={args.renderMode === "edges"} title="Faces with edges" onClick={() => args.onRenderMode("edges")}>
                <BoxSelect className="h-3.5 w-3.5" />
              </ToolButton>
              <ToolButton pressed={args.renderMode === "wireframe"} title="Wireframe" onClick={() => args.onRenderMode("wireframe")}>
                <Grid3x3 className="h-3.5 w-3.5" />
              </ToolButton>
            </div>
            <ToolButton pressed={args.extraLights} title="Toggle headlight" onClick={args.onToggleLights}>
              <Lightbulb className="h-3.5 w-3.5" />
            </ToolButton>
          </>
        ) : null}
        <ToolButton
          pressed={args.isFullscreen}
          title={args.isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          onClick={args.onToggleFullscreen}
        >
          {args.isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
        </ToolButton>
        {args.is3D ? (
          <ToolButton pressed={args.showTree} title="Model tree" onClick={args.onToggleTree}>
            <ListTree className="h-3.5 w-3.5" />
          </ToolButton>
        ) : null}
        {args.canShowOpenScad ? (
          <ToolButton pressed={args.showOpenScad} title="OpenSCAD parameters" onClick={args.onToggleOpenScad}>
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </ToolButton>
        ) : null}
      </>
    ),
    [
      args.is3D,
      args.navMode,
      args.onNavMode,
      args.renderMode,
      args.onRenderMode,
      args.extraLights,
      args.onToggleLights,
      args.isFullscreen,
      args.onToggleFullscreen,
      args.showTree,
      args.onToggleTree,
      args.showOpenScad,
      args.onToggleOpenScad,
      args.canShowOpenScad,
    ],
  );

  useViewerToolbarActions(args.showAppToolbar ? actions : null);

  return { actions };
}
