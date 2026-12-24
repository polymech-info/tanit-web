import { ChatWorkflow } from "./ChatWorkflow";
import { stillsBagTurnOverride } from "./stillsBag";
import type { WorkflowSendContext, WorkflowTurnOverride } from "./types";

export class GeneralWorkflow extends ChatWorkflow {
  readonly id = "general" as const;
  readonly labelKey = "workflowGeneral";

  override buildTurnOverride(ctx: WorkflowSendContext): WorkflowTurnOverride {
    return stillsBagTurnOverride(this.id, ctx.contextPaths);
  }
}
