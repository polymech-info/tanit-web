import type {
  FilmstripLayout,
  WorkflowId,
  WorkflowSendContext,
  WorkflowTurnOverride,
} from "./types";

/** Base recipe. Subclasses override filmstrip layout and the send stamp. */
export abstract class ChatWorkflow {
  abstract readonly id: WorkflowId;
  abstract readonly labelKey: string;

  filmstripLayout(): FilmstripLayout {
    return "bag";
  }

  buildTurnOverride(_ctx: WorkflowSendContext): WorkflowTurnOverride {
    return { id: this.id };
  }
}
