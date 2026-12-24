import type { WiringBlockNodeData } from "../../toXYFlow";

export type WiringBlockNodeRenderProps = {
  id: string;
  data: WiringBlockNodeData;
  selected: boolean;
  expandedGroups?: ReadonlySet<string>;
  toggleGroup?: (nodePath: string, groupKey: string) => void;
  openScopePicker?: (blockPath: string, portId: string) => void;
};
