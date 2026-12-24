import { isWorkflowId, type VideoParams, type WorkflowId } from "./types";

const LS_WORKFLOW = "pmImageChat.workflowId";
const LS_VIDEO_PARAMS = "pmImageChat.videoParams";

export function loadWorkflowId(): WorkflowId {
  try {
    const raw = localStorage.getItem(LS_WORKFLOW);
    if (raw === "pictures") return "general";
    if (isWorkflowId(raw)) return raw;
  } catch {
    /* */
  }
  return "general";
}

export function saveWorkflowId(id: WorkflowId): void {
  try {
    localStorage.setItem(LS_WORKFLOW, id);
  } catch {
    /* */
  }
}

export function loadVideoParams(): VideoParams {
  try {
    const raw = localStorage.getItem(LS_VIDEO_PARAMS);
    if (!raw) return {};
    const o = JSON.parse(raw) as Record<string, unknown>;
    const out: VideoParams = {};
    if (o.duration === 4 || o.duration === 6 || o.duration === 8) out.duration = o.duration;
    if (o.aspect_ratio === "16:9" || o.aspect_ratio === "9:16") out.aspect_ratio = o.aspect_ratio;
    if (o.resolution === "720p" || o.resolution === "1080p" || o.resolution === "4K") {
      out.resolution = o.resolution;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveVideoParams(params: VideoParams): void {
  try {
    localStorage.setItem(LS_VIDEO_PARAMS, JSON.stringify(params));
  } catch {
    /* */
  }
}
