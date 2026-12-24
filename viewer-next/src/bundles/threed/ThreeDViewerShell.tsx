import { lazy } from "react";
import { FileBox } from "lucide-react";
import { MiniViewerShell, PluginSuspense } from "@/bundles/shared/MiniViewerShell";
import type { ViewerWebStatus } from "@/bridge/hostBridge";

const ThreeDViewerPane = lazy(() =>
  import(/* webpackChunkName: "threed" */ "@/viewers/three/ThreeDViewer").then((m) => ({
    default: m.ThreeDViewerPane,
  })),
);

function resolveHostKind(status: ViewerWebStatus): string {
  return status.viewerKind === "openscad" ? "openscad" : "three";
}

export function ThreeDViewerShell() {
  return (
    <MiniViewerShell
      automationId="viewer-3d-app"
      defaultViewerKind="three"
      logTag="viewer-3d"
      enableEditor
      acceptedHostKinds={["three", "openscad"]}
      resolveHostKind={resolveHostKind}
      options={[
        {
          id: "three",
          label: "3D Model",
          icon: <FileBox className="h-3.5 w-3.5" />,
          description: "3D mesh / CAD viewer",
        },
        {
          id: "openscad",
          label: "OpenSCAD",
          icon: <FileBox className="h-3.5 w-3.5" />,
          description: "OpenSCAD preview via generated mesh",
        },
      ]}
      renderBody={(_kind, status) => (
        <PluginSuspense label="3D viewer">
          <ThreeDViewerPane status={status} />
        </PluginSuspense>
      )}
    />
  );
}
