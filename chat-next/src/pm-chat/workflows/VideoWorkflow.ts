import { ChatWorkflow } from "./ChatWorkflow";
import type {
  FilmstripLayout,
  VideoParams,
  VideoWells,
  WorkflowSendContext,
  WorkflowTurnOverride,
} from "./types";

export const VIDEO_DURATIONS = [4, 6, 8] as const;
export const VIDEO_ASPECTS = ["16:9", "9:16"] as const;
export const VIDEO_RESOLUTIONS = ["720p", "1080p", "4K"] as const;

function samePath(a: string, b: string): boolean {
  return a.replace(/\\/g, "/").toLowerCase() === b.replace(/\\/g, "/").toLowerCase();
}

function bagReferencePaths(contextPaths: string[], start: string, end: string): string[] {
  const s = start.trim();
  const e = end.trim();
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of contextPaths) {
    const p = raw.trim();
    if (!p || samePath(p, s) || samePath(p, e)) continue;
    const key = p.replace(/\\/g, "/").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

function line(label: string, value: string | number | undefined): string {
  if (value == null || value === "") return "";
  return `  ${label} = ${value}\n`;
}

export function renderVideoInject(input: {
  wells: VideoWells;
  params: VideoParams;
  guidelines?: string;
}): string {
  let s = "Filmstrip: video\n";
  s += line("start_frame", input.wells.start_frame.trim());
  s += line("last_frame", input.wells.last_frame.trim());
  s += line("duration", input.params.duration);
  s += line("aspect_ratio", input.params.aspect_ratio);
  s += line("resolution", input.params.resolution);
  const refs = input.wells.references.map((p) => p.trim()).filter(Boolean);
  if (refs.length) {
    s += "  references:\n";
    for (const p of refs) s += `    - ${p}\n`;
  }
  const guidelines = input.guidelines?.trim() ?? "";
  if (guidelines) s += `  style_guidelines = ${guidelines}\n`;
  s +=
    "Pinned start_frame / last_frame are applied by the host. Do not also pass src or paths.\n" +
    "Other selected files are references, not keyframes.\n" +
    "Do not treat Selected files [0]/[1] as keyframes.\n";
  return s;
}

export function videoUiOverrides(input: {
  wells: VideoWells;
  params: VideoParams;
}): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  const start = input.wells.start_frame.trim();
  const end = input.wells.last_frame.trim();
  if (start) o.start_frame = start;
  if (end) o.last_frame = end;
  const refs = input.wells.references.map((p) => p.trim()).filter(Boolean);
  if (refs.length) o.reference_images = refs;
  if (input.params.duration != null) o.duration = input.params.duration;
  if (input.params.aspect_ratio) o.aspect_ratio = input.params.aspect_ratio;
  if (input.params.resolution) o.resolution = input.params.resolution;
  return o;
}

/**
 * Video workflow: well-labeled filmstrip, style-kit compose, and a full Turn stamp.
 * Host applies inject + create_video_ui_overrides; other override keys stay available.
 */
export class VideoWorkflow extends ChatWorkflow {
  readonly id = "video" as const;
  readonly labelKey = "workflowVideo";

  override filmstripLayout(): FilmstripLayout {
    return "wells";
  }

  override buildTurnOverride(ctx: WorkflowSendContext): WorkflowTurnOverride {
    const wells: VideoWells = {
      start_frame: ctx.videoWells.start_frame,
      last_frame: ctx.videoWells.last_frame,
      references: [
        ...bagReferencePaths(
          ctx.contextPaths,
          ctx.videoWells.start_frame,
          ctx.videoWells.last_frame,
        ),
        ...(ctx.styleKit?.refs ?? []).map((p) => p.trim()).filter(Boolean),
      ].filter((p, i, all) => {
        const key = p.replace(/\\/g, "/").toLowerCase();
        return all.findIndex((x) => x.replace(/\\/g, "/").toLowerCase() === key) === i;
      }),
    };
    const guidelines = ctx.styleKit?.guidelines ?? "";
    const overrides = videoUiOverrides({ wells, params: ctx.videoParams });
    return {
      id: this.id,
      inject: renderVideoInject({
        wells,
        params: ctx.videoParams,
        guidelines,
      }),
      create_video_ui_overrides: Object.keys(overrides).length ? overrides : undefined,
    };
  }
}
