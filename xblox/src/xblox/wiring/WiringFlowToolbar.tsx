import { Columns2, Crosshair, GitBranch, Layers, ListTree, Maximize2, Rows3, Trash2, Type, TextQuote, Variable, Workflow } from "lucide-react";
import type { WiringEdgeDetailKey, WiringEdgeDetailLevel, WiringEdgeParamPreset } from "./layout/render/edge/wiringEdgePorts";
import type { WiringPinLayoutVariant } from "./layout";
import { formatWiringViewportZoom } from "./wiringFlowConstants";
import { wiringToolbarShortcutHint } from "./wiringToolbarShortcuts";
import { WiringLinkDetails, wiringLinkDetailsForEdge } from "./WiringLinkDetails";
import type { WiringProjection } from "./types";

const PIN_LAYOUT_OPTIONS: ReadonlyArray<{
  value: WiringPinLayoutVariant;
  label: string;
  icon: typeof Columns2;
}> = [
  { value: "side", label: "Side pins", icon: Columns2 },
  { value: "edge", label: "Vertical pins", icon: Rows3 },
];

const EDGE_PARAM_PRESETS: ReadonlyArray<{
  value: WiringEdgeParamPreset;
  label: string;
  icon: typeof GitBranch;
}> = [
  { value: "wired", label: "Wired params", icon: GitBranch },
  { value: "all", label: "All params", icon: ListTree },
];

const EDGE_DETAIL_TOGGLES: ReadonlyArray<{
  key: WiringEdgeDetailKey;
  label: string;
  icon: typeof Type;
}> = [
  { key: "showGroup", label: "Show group", icon: Layers },
  { key: "showTypes", label: "Show types", icon: Type },
  { key: "showValues", label: "Show set values", icon: TextQuote },
];

type WiringFlowToolbarProps = {
  projection: WiringProjection;
  selectedEdgeId: string | null;
  selectedPath?: string | null;
  pinLayout: WiringPinLayoutVariant;
  onPinLayoutChange: (layout: WiringPinLayoutVariant) => void;
  edgeParamPreset: WiringEdgeParamPreset;
  onEdgeParamPresetChange: (preset: WiringEdgeParamPreset) => void;
  edgeDetailLevel: WiringEdgeDetailLevel;
  onToggleEdgeDetail: (key: WiringEdgeDetailKey) => void;
  showCompleteFlow: boolean;
  onToggleCompleteFlow: () => void;
  showScopeVariables: boolean;
  onToggleScopeVariables: () => void;
  onFitView?: () => void;
  onFocusSelection?: () => void;
  viewportZoom?: number;
  onRemoveLink?: () => void;
};

export function WiringFlowToolbar({
  projection,
  selectedEdgeId,
  selectedPath,
  pinLayout,
  onPinLayoutChange,
  edgeParamPreset,
  onEdgeParamPresetChange,
  edgeDetailLevel,
  onToggleEdgeDetail,
  showCompleteFlow,
  onToggleCompleteFlow,
  showScopeVariables,
  onToggleScopeVariables,
  onFitView,
  onFocusSelection,
  viewportZoom,
  onRemoveLink,
}: WiringFlowToolbarProps) {
  const details = wiringLinkDetailsForEdge(projection, selectedEdgeId);

  return (
    <footer className="xblox-wiring-link-bar" aria-label="Wiring flow toolbar (Ctrl+1…9, Ctrl+0)">
      <div className="xblox-wiring-link-bar__content">
        <div className="xblox-wiring-link-bar__main">
          {selectedEdgeId && details ? (
            <WiringLinkDetails projection={projection} selectedEdgeId={selectedEdgeId} />
          ) : (
            <div className="xblox-wiring-link-bar__empty">
              Select a link to inspect source → target wiring.
            </div>
          )}
        </div>

        <div className="xblox-wiring-link-bar__actions xblox-wiring-link-bar__actions--nowrap">
          <div className="xblox-toolbar-group xblox-toolbar-group--view" role="group" aria-label="Pin layout (Ctrl+1, Ctrl+2)">
            {PIN_LAYOUT_OPTIONS.map((option, index) => {
              const Icon = option.icon;
              const shortcut = wiringToolbarShortcutHint(index);
              return (
                <button
                  key={option.value}
                  type="button"
                  className={[
                    "xblox-view-toggle-btn",
                    pinLayout === option.value ? "xblox-view-toggle-btn--active" : "",
                  ].filter(Boolean).join(" ")}
                  aria-pressed={pinLayout === option.value}
                  aria-label={`${option.label} (${shortcut})`}
                  title={`${option.label} (${shortcut})`}
                  onClick={() => onPinLayoutChange(option.value)}
                >
                  <Icon aria-hidden="true" />
                </button>
              );
            })}
          </div>

          <div className="xblox-toolbar-group xblox-toolbar-group--view" role="group" aria-label="Scope variables">
            <button
              type="button"
              className={[
                "xblox-view-toggle-btn",
                showScopeVariables ? "xblox-view-toggle-btn--active" : "",
              ].filter(Boolean).join(" ")}
              aria-pressed={showScopeVariables}
              aria-label={`Show scope variables (${wiringToolbarShortcutHint(2)})`}
              title={`Show scope variables (${wiringToolbarShortcutHint(2)})`}
              onClick={onToggleScopeVariables}
            >
              <Variable aria-hidden="true" />
            </button>
          </div>

          <div className="xblox-toolbar-group xblox-toolbar-group--view" role="group" aria-label="Parameter presets">
            {EDGE_PARAM_PRESETS.map((option, index) => {
              const Icon = option.icon;
              const shortcut = wiringToolbarShortcutHint(index + 3);
              return (
                <button
                  key={option.value}
                  type="button"
                  className={[
                    "xblox-view-toggle-btn",
                    edgeParamPreset === option.value ? "xblox-view-toggle-btn--active" : "",
                  ].filter(Boolean).join(" ")}
                  aria-pressed={edgeParamPreset === option.value}
                  aria-label={`${option.label} (${shortcut})`}
                  title={`${option.label} (${shortcut})`}
                  onClick={() => onEdgeParamPresetChange(option.value)}
                >
                  <Icon aria-hidden="true" />
                </button>
              );
            })}
          </div>

          <div className="xblox-toolbar-group xblox-toolbar-group--view" role="group" aria-label="Parameter detail">
            {EDGE_DETAIL_TOGGLES.map((option, index) => {
              const Icon = option.icon;
              const active = edgeDetailLevel[option.key];
              const shortcut = wiringToolbarShortcutHint(index + 5);
              return (
                <button
                  key={option.key}
                  type="button"
                  className={[
                    "xblox-view-toggle-btn",
                    active ? "xblox-view-toggle-btn--active" : "",
                  ].filter(Boolean).join(" ")}
                  aria-pressed={active}
                  aria-label={`${option.label} (${shortcut})`}
                  title={`${option.label} (${shortcut})`}
                  onClick={() => onToggleEdgeDetail(option.key)}
                >
                  <Icon aria-hidden="true" />
                </button>
              );
            })}
            <button
              type="button"
              className={[
                "xblox-view-toggle-btn",
                showCompleteFlow ? "xblox-view-toggle-btn--active" : "",
              ].filter(Boolean).join(" ")}
              aria-pressed={showCompleteFlow}
              aria-label={`Show complete data flow (${wiringToolbarShortcutHint(8)})`}
              title={`Show complete data flow (${wiringToolbarShortcutHint(8)})`}
              onClick={onToggleCompleteFlow}
            >
              <Workflow aria-hidden="true" />
            </button>
          </div>

          <div className="xblox-toolbar-group xblox-toolbar-group--view" role="group" aria-label="Flow view">
            <button
              type="button"
              className="xblox-view-toggle-btn"
              aria-label={`Fit flow to view (${wiringToolbarShortcutHint(9)})`}
              title={`Fit flow to view (${wiringToolbarShortcutHint(9)})`}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onFitView?.();
              }}
            >
              <Maximize2 aria-hidden="true" />
            </button>
            <button
              type="button"
              className="xblox-view-toggle-btn"
              aria-label={selectedEdgeId
                ? "Focus selected link"
                : selectedPath
                  ? "Focus selected block"
                  : "Select a link or block to focus"}
              title={selectedEdgeId
                ? "Focus selected link"
                : selectedPath
                  ? "Focus selected block"
                  : "Select a link or block to focus"}
              disabled={!selectedEdgeId && !selectedPath}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onFocusSelection?.();
              }}
            >
              <Crosshair aria-hidden="true" />
            </button>
          </div>

          {details ? (
            <div className="xblox-toolbar-group xblox-toolbar-group--edit" role="group" aria-label="Link actions">
              <button
                type="button"
                aria-label={details.deletable ? "Remove binding" : "Clear link value"}
                title={details.deletable
                  ? "Remove binding"
                  : details.removable
                    ? "Clear the field value for this link"
                    : details.readOnlyReason ?? "This link cannot be removed here"}
                disabled={!details.removable}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (!details.removable) return;
                  onRemoveLink?.();
                }}
              >
                <Trash2 aria-hidden="true" />
                <span>{details.deletable ? "Remove" : "Clear"}</span>
              </button>
            </div>
          ) : null}

          <div
            className="xblox-wiring-link-bar__zoom"
            aria-label="Canvas zoom level"
            title="Canvas zoom level"
          >
            {formatWiringViewportZoom(viewportZoom ?? 1)}
          </div>
        </div>
      </div>
    </footer>
  );
}
