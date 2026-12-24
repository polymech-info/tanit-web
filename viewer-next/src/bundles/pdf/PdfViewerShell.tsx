import { lazy } from "react";
import { FileText } from "lucide-react";
import { MiniViewerShell, PluginSuspense } from "@/bundles/shared/MiniViewerShell";

const PdfViewerPane = lazy(() =>
  import(/* webpackChunkName: "pdf" */ "@/viewers/documents/PdfViewerPane").then((m) => ({
    default: m.PdfViewerPane,
  })),
);

const pdfOption = {
  id: "pdf",
  label: "PDF",
  icon: <FileText className="h-3.5 w-3.5" />,
  description: "PDF document viewer",
};

export function PdfViewerShell() {
  return (
    <MiniViewerShell
      automationId="viewer-pdf-app"
      defaultViewerKind="pdf"
      logTag="viewer-pdf"
      enableEditor
      acceptedHostKinds={["pdf"]}
      options={[pdfOption]}
      renderBody={(_kind, status) => (
        <PluginSuspense label="PDF viewer">
          <PdfViewerPane status={status} />
        </PluginSuspense>
      )}
    />
  );
}
