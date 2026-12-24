import { useCallback, useState } from "react";
import { Settings2 } from "lucide-react";

import { useT } from "@pm/shared/i18n/I18nContext";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  patchDiagramExportOptions,
  saveDiagramExportOptions,
  type DiagramExportOptions,
} from "@/xblox/diagram/diagram-export-options";
import { DiagramOptionsEditor } from "./DiagramOptionsEditor";
import { preventDismissOnNestedSelect } from "./radixOverlayGuards";

export function DiagramOptionsPopover({
  options,
  onOptionsChange,
  lockDiagramType = false,
}: {
  options: DiagramExportOptions;
  onOptionsChange: (next: DiagramExportOptions) => void;
  lockDiagramType?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);

  const patch = useCallback(
    (partial: Partial<DiagramExportOptions>) => {
      const next = patchDiagramExportOptions(options, partial);
      saveDiagramExportOptions(next);
      onOptionsChange(next);
    },
    [onOptionsChange, options],
  );

  const guardNestedSelect = useCallback((event: Event) => {
    preventDismissOnNestedSelect(event);
  }, []);

  return (
    <Popover open={open} onOpenChange={setOpen} modal={false}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="xblox-view-toggle-btn xblox-diagram-options-trigger"
          title={t.xbloxDiagramOptions}
          aria-label={t.xbloxDiagramOptions}
        >
          <Settings2 aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="xblox-diagram-options-popover"
        align="end"
        side="bottom"
        sideOffset={6}
        collisionPadding={12}
        onInteractOutside={guardNestedSelect}
        onFocusOutside={guardNestedSelect}
        onPointerDownOutside={guardNestedSelect}
      >
        <DiagramOptionsEditor draft={options} onPatch={patch} lockDiagramType={lockDiagramType} />
      </PopoverContent>
    </Popover>
  );
}
