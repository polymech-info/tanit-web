import { useMemo } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import {
  useViewerToolbarActions,
  viewerToolbarIconButtonClass,
} from "@/shell/ViewerToolbarContext";

type UsePdfViewerToolbarArgs = {
  showAppToolbar: boolean;
  numPages: number | undefined;
  scale: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
};

export function usePdfViewerToolbar({
  showAppToolbar,
  numPages,
  scale,
  onZoomIn,
  onZoomOut,
}: UsePdfViewerToolbarArgs) {
  const actions = useMemo(() => {
    const pageLabel = numPages ? `${numPages} page${numPages === 1 ? "" : "s"}` : "—";
    return (
      <>
        <span className="hidden shrink-0 text-xs tabular-nums text-slate-600 sm:inline dark:text-slate-400">
          {pageLabel}
        </span>
        <button
          type="button"
          title="Zoom out"
          aria-label="Zoom out"
          onClick={onZoomOut}
          className={`${viewerToolbarIconButtonClass()} w-7`}
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <span className="min-w-[3rem] text-center text-xs tabular-nums text-slate-700 dark:text-slate-300">
          {Math.round(scale * 100)}%
        </span>
        <button
          type="button"
          title="Zoom in"
          aria-label="Zoom in"
          onClick={onZoomIn}
          className={`${viewerToolbarIconButtonClass()} w-7`}
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
      </>
    );
  }, [numPages, onZoomIn, onZoomOut, scale]);

  useViewerToolbarActions(showAppToolbar ? actions : null);

  return { actions };
}
