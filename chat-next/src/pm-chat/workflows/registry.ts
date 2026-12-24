import { ChatWorkflow } from "./ChatWorkflow";
import { GeneralWorkflow } from "./GeneralWorkflow";
import { PicturesWorkflow } from "./PicturesWorkflow";
import type { WorkflowId } from "./types";
import { VideoWorkflow } from "./VideoWorkflow";

const general = new GeneralWorkflow();
const pictures = new PicturesWorkflow();
const video = new VideoWorkflow();

const BY_ID: Record<WorkflowId, ChatWorkflow> = {
  general,
  pictures,
  video,
};

export function getChatWorkflow(id: WorkflowId | string | undefined): ChatWorkflow {
  if (id && id in BY_ID) return BY_ID[id as WorkflowId];
  return general;
}

export { VideoWorkflow } from "./VideoWorkflow";
