import { useCallback, type MouseEvent } from "react";
import { ChevronRight } from "lucide-react";
import {
  isCollapsibleWiringGroup,
  wiringInlinePortLabel,
  wiringInputPortBlockHeight,
  type WiringInputGroup,
} from "../../../nodeLayout";
import type { useWiringNodePortTooltips } from "../../../useWiringNodePortTooltips";
import type { WiringInputPort, WiringOutputPort } from "../../../types";
import { wiringInputPortLabel, wiringOutputPortLabel } from "../../../wiringPortUi";
import type { WiringEdgeDetailLevel } from "../edge/wiringEdgePorts";
import { WIRING_NODE_LAYOUT } from "../shared";
import { WiringInputPortBlock } from "../../../WiringInputPortBlock";
import { WiringOutputPortRow } from "../../../WiringOutputPortRow";
import { useWiringFlowContext } from "../../../WiringFlowContext";
import { wiringPortPropertyDoubleClick } from "../../../wiringPortPropertyOpen";

export type WiringBlockNodeSideBodyProps = {
  nodePath: string;
  outputs: WiringOutputPort[];
  inputGroups: WiringInputGroup[];
  edgeDetailLevel: WiringEdgeDetailLevel;
  expandedGroups?: ReadonlySet<string>;
  onToggleGroup?: (nodePath: string, groupKey: string) => void;
  portTooltipHandlers: ReturnType<typeof useWiringNodePortTooltips>["portTooltipHandlers"];
};

function renderGroupLeadSpacer(
  group: WiringInputGroup,
  expandedGroups: ReadonlySet<string> | undefined,
  groupHeaderHeight: number,
  portBlockHeight: number,
  showGroup: boolean,
) {
  const flat = group.key === "__flat__" || !showGroup;
  const collapsible = !flat && isCollapsibleWiringGroup(group.ports.length);
  const expanded = flat || !collapsible || (expandedGroups?.has(group.key) ?? false);
  const height = collapsible
    ? (expanded ? groupHeaderHeight + group.ports.length * portBlockHeight : groupHeaderHeight)
    : group.ports.length * portBlockHeight;

  return (
    <div
      key={group.key}
      className="xblox-wiring-node__outputs-lead-group"
      style={{ height }}
      aria-hidden="true"
    />
  );
}

function sideInputPortLabel(group: WiringInputGroup, port: WiringInputPort): string {
  if (group.key === "__flat__") return wiringInputPortLabel(port);
  return group.ports.length === 1
    ? wiringInlinePortLabel(group, port)
    : wiringInputPortLabel(port);
}

export function WiringBlockNodeSideBody({
  nodePath,
  outputs,
  inputGroups,
  edgeDetailLevel,
  expandedGroups,
  onToggleGroup,
  portTooltipHandlers,
}: WiringBlockNodeSideBodyProps) {
  const flow = useWiringFlowContext();
  const onPortPropertyDoubleClick = useCallback((portId: string, event: MouseEvent<HTMLElement>) => {
    wiringPortPropertyDoubleClick(event, nodePath, portId, flow?.openBlockPropertyField);
  }, [flow, nodePath]);
  const { rowHeight, groupHeaderHeight, valueRowHeight, valueRowGap } = WIRING_NODE_LAYOUT;
  const showGroup = edgeDetailLevel.showGroup;
  const portBlockHeight = edgeDetailLevel.showValues
    ? rowHeight + valueRowGap + valueRowHeight
    : rowHeight;

  return (
    <div className="xblox-wiring-node__body">
      <div className="xblox-wiring-node__inputs">
        {inputGroups.length ? inputGroups.map((group, groupIndex) => {
          const flat = group.key === "__flat__" || !showGroup;
          const collapsible = !flat && isCollapsibleWiringGroup(group.ports.length);
          const expanded = flat || !collapsible || (expandedGroups?.has(group.key) ?? false);

          return (
            <section key={group.key} className="xblox-wiring-node__group">
              {!flat && groupIndex > 0 ? <div className="xblox-wiring-node__group-divider" aria-hidden="true" /> : null}
              {collapsible ? (
                <>
                  <button
                    type="button"
                    className={[
                      "xblox-wiring-node__group-header",
                      expanded ? "xblox-wiring-node__group-header--expanded" : "",
                    ].filter(Boolean).join(" ")}
                    style={{ height: groupHeaderHeight }}
                    aria-expanded={expanded}
                    onClick={(event) => {
                      event.stopPropagation();
                      onToggleGroup?.(nodePath, group.key);
                    }}
                  >
                    <span className="xblox-wiring-node__group-header-label">{group.label}</span>
                    <span className="xblox-wiring-node__group-header-count">{group.ports.length}</span>
                    <ChevronRight className="xblox-wiring-node__group-chevron" aria-hidden="true" />
                  </button>
                  {expanded ? group.ports.map((port) => (
                    <WiringInputPortBlock
                      key={port.id}
                      port={port}
                      label={sideInputPortLabel(group, port)}
                      height={wiringInputPortBlockHeight(port, edgeDetailLevel)}
                      showTypeBadge={edgeDetailLevel.showTypes}
                      showValueRow={edgeDetailLevel.showValues}
                      tooltipHandlers={portTooltipHandlers(port.id)}
                      onDoubleClick={(event) => onPortPropertyDoubleClick(port.id, event)}
                    />
                  )) : null}
                </>
              ) : (
                group.ports.map((port) => (
                  <WiringInputPortBlock
                    key={port.id}
                    port={port}
                    label={sideInputPortLabel(group, port)}
                    height={wiringInputPortBlockHeight(port, edgeDetailLevel)}
                    showTypeBadge={edgeDetailLevel.showTypes}
                    showValueRow={edgeDetailLevel.showValues}
                    tooltipHandlers={portTooltipHandlers(port.id)}
                    onDoubleClick={(event) => onPortPropertyDoubleClick(port.id, event)}
                  />
                ))
              )}
            </section>
          );
        }) : (
          <div className="xblox-wiring-node__port-row xblox-wiring-node__port-row--empty">No inputs</div>
        )}
      </div>

      <div className="xblox-wiring-node__divider" aria-hidden="true" />

      <div className="xblox-wiring-node__outputs">
        {inputGroups.length ? (
          <div className="xblox-wiring-node__outputs-lead">
            {inputGroups.map((group, groupIndex) => (
              <div key={group.key}>
                {showGroup && group.key !== "__flat__" && groupIndex > 0 ? (
                  <div className="xblox-wiring-node__group-divider xblox-wiring-node__group-divider--spacer" />
                ) : null}
                {renderGroupLeadSpacer(group, expandedGroups, groupHeaderHeight, portBlockHeight, showGroup)}
              </div>
            ))}
          </div>
        ) : null}
        {outputs.length ? outputs.map((port) => (
          <WiringOutputPortRow
            key={port.id}
            port={port}
            rowHeight={rowHeight}
            label={wiringOutputPortLabel(port)}
            showTypeBadge={edgeDetailLevel.showTypes}
            tooltipHandlers={portTooltipHandlers(port.id)}
            onDoubleClick={(event) => onPortPropertyDoubleClick(port.id, event)}
          />
        )) : (
          <div className="xblox-wiring-node__port-row xblox-wiring-node__port-row--empty">No outputs</div>
        )}
      </div>
    </div>
  );
}
