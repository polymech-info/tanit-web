import { useCallback, useEffect, useState, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ClipboardCopy, Download } from "lucide-react";

import { useT } from "@pm/shared/i18n/I18nContext";
import { Dialog, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog";
import type { BlocksFile } from "@/schema/blocks-file";
import {
  copyPngToClipboard,
  copySvgToClipboard,
  renderDocumentDiagram,
  saveDiagramFile,
} from "@/xblox/diagram/diagram-export";
import {
  patchDiagramExportOptions,
  saveDiagramExportOptions,
  type DiagramExportOptions,
} from "@/xblox/diagram/diagram-export-options";
import { DiagramOptionsEditor } from "./DiagramOptionsEditor";
import { preventDismissOnNestedSelect } from "./radixOverlayGuards";

type DiagramExportDialogProps = {
  open: boolean;
  document: BlocksFile;
  documentPath?: string;
  options: DiagramExportOptions;
  onOptionsChange: (next: DiagramExportOptions) => void;
  onClose: () => void;
  onStatus?: (message: string) => void;
};

function ExportActionButton({
  title,
  label,
  icon,
  disabled,
  onClick,
}: {
  title: string;
  label: string;
  icon: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="xblox-block-action-button"
      title={title}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export function DiagramExportDialog({
  open,
  document,
  documentPath,
  options,
  onOptionsChange,
  onClose,
  onStatus,
}: DiagramExportDialogProps) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(options);

  useEffect(() => {
    if (open) setDraft(options);
  }, [open, options]);

  const patch = useCallback(
    (partial: Partial<DiagramExportOptions>) => {
      setDraft((current) => patchDiagramExportOptions(current, partial));
    },
    [],
  );

  const persistAndApply = useCallback(() => {
    saveDiagramExportOptions(draft);
    onOptionsChange(draft);
    return draft;
  }, [draft, onOptionsChange]);

  const runExport = useCallback(
    async (action: "copy-svg" | "copy-png" | "save-svg" | "save-png") => {
      setBusy(true);
      try {
        const active = persistAndApply();
        const includePng = action === "copy-png" || action === "save-png";
        const rendered = await renderDocumentDiagram(document, active, includePng);
        if (action === "copy-svg") {
          await copySvgToClipboard(rendered.svg);
          onStatus?.(t.xbloxDiagramCopiedSvg);
        } else if (action === "save-svg") {
          const saved = await saveDiagramFile({
            documentPath,
            diagramType: active.diagramType,
            format: "svg",
            svg: rendered.svg,
            title: t.xbloxDiagramSaveSvg,
          });
          if (saved.cancelled) return;
          onStatus?.(t.xbloxDiagramSavedSvg);
        } else if (action === "copy-png") {
          if (!rendered.pngBase64) throw new Error(rendered.pngError || t.xbloxDiagramPngFailed);
          await copyPngToClipboard(rendered.pngBase64);
          onStatus?.(t.xbloxDiagramCopiedPng);
        } else {
          if (!rendered.pngBase64) throw new Error(rendered.pngError || t.xbloxDiagramPngFailed);
          const saved = await saveDiagramFile({
            documentPath,
            diagramType: active.diagramType,
            format: "png",
            pngBase64: rendered.pngBase64,
            title: t.xbloxDiagramSavePng,
          });
          if (saved.cancelled) return;
          onStatus?.(t.xbloxDiagramSavedPng);
        }
      } catch (error) {
        onStatus?.(error instanceof Error ? error.message : t.xbloxDiagramExportFailed);
      } finally {
        setBusy(false);
      }
    },
    [document, documentPath, onStatus, persistAndApply, t],
  );

  const handleOpenChange = useCallback((next: boolean) => {
    if (!next && !busy) onClose();
  }, [busy, onClose]);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogPortal>
        <DialogOverlay className="xblox-props-dialog-backdrop" />
        <DialogPrimitive.Content
          className="xblox-props-dialog xblox-diagram-export-dialog"
          aria-describedby={undefined}
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault();
          }}
          onInteractOutside={preventDismissOnNestedSelect}
          onFocusOutside={preventDismissOnNestedSelect}
          onPointerDownOutside={(event) => {
            if (busy) event.preventDefault();
            preventDismissOnNestedSelect(event);
          }}
        >
          <div className="xblox-props-dialog-head">
            <DialogTitle asChild>
              <h3>{t.xbloxDiagramExportTitle}</h3>
            </DialogTitle>
          </div>

          <div className="xblox-props-dialog-body xblox-diagram-export-body">
            <DiagramOptionsEditor draft={draft} onPatch={patch} />
          </div>

          <div className="xblox-props-dialog-foot xblox-diagram-export-foot">
            <div className="xblox-block-actions xblox-diagram-export-actions" role="toolbar" aria-label={t.xbloxDiagramExportTitle}>
              <ExportActionButton
                title={t.xbloxDiagramCopySvg}
                label={t.xbloxDiagramCopySvg}
                icon={<ClipboardCopy aria-hidden="true" />}
                disabled={busy}
                onClick={() => { void runExport("copy-svg"); }}
              />
              <ExportActionButton
                title={t.xbloxDiagramCopyPng}
                label={t.xbloxDiagramCopyPng}
                icon={<ClipboardCopy aria-hidden="true" />}
                disabled={busy}
                onClick={() => { void runExport("copy-png"); }}
              />
              <ExportActionButton
                title={t.xbloxDiagramSaveSvg}
                label={t.xbloxDiagramSaveSvg}
                icon={<Download aria-hidden="true" />}
                disabled={busy}
                onClick={() => { void runExport("save-svg"); }}
              />
              <ExportActionButton
                title={t.xbloxDiagramSavePng}
                label={t.xbloxDiagramSavePng}
                icon={<Download aria-hidden="true" />}
                disabled={busy}
                onClick={() => { void runExport("save-png"); }}
              />
            </div>
            <button type="button" className="xblox-props-dialog-cancel" disabled={busy} onClick={onClose}>
              {t.cancel}
            </button>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}

export function DiagramExportToolbarButton({
  busy,
  onOpenExport,
}: {
  busy?: boolean;
  onOpenExport: () => void;
}) {
  const t = useT();
  return (
    <button
      type="button"
      className="xblox-toolbar-export-btn"
      disabled={busy}
      onClick={onOpenExport}
      title={t.xbloxDiagramExportTitle}
    >
      <Download aria-hidden="true" />
      <span>{t.xbloxExport}</span>
    </button>
  );
}
