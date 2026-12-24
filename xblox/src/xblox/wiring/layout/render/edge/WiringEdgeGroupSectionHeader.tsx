import { wiringEdgeGroupColorClass, wiringEdgeTruncateText } from "./wiringEdgePorts";
import type { WiringEdgeInputGroupSection } from "./wiringEdgePorts";

export type WiringEdgeGroupSectionHeaderProps = {
  section: WiringEdgeInputGroupSection;
  inputGroupOrder: string[];
};

export function WiringEdgeGroupSectionHeader({
  section,
  inputGroupOrder,
}: WiringEdgeGroupSectionHeaderProps) {
  return (
    <div
      className={[
        "xblox-wiring-edge-group-section",
        wiringEdgeGroupColorClass(section.groupKey, inputGroupOrder),
      ].join(" ")}
      style={{ left: section.left, width: section.width }}
    >
      <span className="xblox-wiring-edge-group-section__label">
        {wiringEdgeTruncateText(section.label)}
      </span>
    </div>
  );
}
