import { ChatWorkflow } from "./ChatWorkflow";
import { stillsBagTurnOverride } from "./stillsBag";
import type { WorkflowSendContext, WorkflowTurnOverride } from "./types";

export class PicturesWorkflow extends ChatWorkflow {
  readonly id = "pictures" as const;
  readonly labelKey = "workflowPictures";

  override buildTurnOverride(ctx: WorkflowSendContext): WorkflowTurnOverride {
    return stillsBagTurnOverride(this.id, ctx.contextPaths);
  }
}
