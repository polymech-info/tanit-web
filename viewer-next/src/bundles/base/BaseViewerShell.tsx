import { lazy } from "react";
import { isAppFeatureEnabled } from "@/bridge/appFeatures";
import { FileSpreadsheet, FileText, Image } from "lucide-react";
import { MiniViewerShell, PluginSuspense } from "@/bundles/shared/MiniViewerShell";

const OfficeCliViewerPane = lazy(() =>
  import(/* webpackChunkName: "office" */ "@/viewers/documents/OfficeCliViewerPane").then((m) => ({
    default: m.OfficeCliViewerPane,
  })),
);
const SpreadsheetViewerPane = lazy(() =>
  import(/* webpackChunkName: "spreadsheet" */ "@/viewers/documents/SpreadsheetViewerPane").then((m) => ({
    default: m.SpreadsheetViewerPane,
  })),
);
const ImageViewerPane = lazy(() =>
  import(/* webpackChunkName: "image" */ "@/viewers/image/ImageViewerPane").then((m) => ({
    default: m.ImageViewerPane,
  })),
);

function baseOptions() {
  const options = [
    {
      id: "image",
      label: "Image",
      icon: <Image className="h-3.5 w-3.5" />,
      description: "SVG / browser image preview",
    },
  ];
  if (isAppFeatureEnabled("FEATURE_OFFICECLI_VIEWER")) {
    options.push({
      id: "office",
      label: "Office",
      icon: <FileText className="h-3.5 w-3.5" />,
      description: "Word, Excel, and PowerPoint",
    });
  }
  options.push({
    id: "spreadsheet",
    label: "Spreadsheet",
    icon: <FileSpreadsheet className="h-3.5 w-3.5" />,
    description: "CSV / Excel viewer",
  });
  return options;
}

export function BaseViewerShell() {
  return (
    <MiniViewerShell
      automationId="viewer-base-app"
      defaultViewerKind="image"
      logTag="viewer-base"
      enableEditor
      acceptedHostKinds={["image", "office", "spreadsheet"]}
      options={baseOptions()}
      resolveHostKind={(status) => status.viewerKind || "image"}
      renderBody={(kind, status) => {
        if (kind === "office") {
          return (
            <PluginSuspense label="Office viewer">
              <OfficeCliViewerPane status={status} />
            </PluginSuspense>
          );
        }
        if (kind === "spreadsheet") {
          return (
            <PluginSuspense label="spreadsheet viewer">
              <SpreadsheetViewerPane status={status} />
            </PluginSuspense>
          );
        }
        return (
          <PluginSuspense label="image viewer">
            <ImageViewerPane status={status} />
          </PluginSuspense>
        );
      }}
    />
  );
}
