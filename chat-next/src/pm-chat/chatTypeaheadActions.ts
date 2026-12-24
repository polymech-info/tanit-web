import { Camera, File as FileIcon, Folder, Mic, Phone, Terminal, VolumeX, Zap } from "lucide-react";

import { filterExtraItems, type SearchExtraItem } from "@pm/shared/search/searchExtraItems";
import type { SearchScopeGroup } from "@pm/shared/search/SearchResults";

/** Prepended `@` typeahead sections (Files now; Video and others later). */
export type ChatTypeaheadActionGroup = {
  id: string;
  label: string;
  items: SearchExtraItem[];
  groups?: ChatTypeaheadActionGroup[];
};

/** Statusbar / home-widget inner lists — Files (MRU) and Outputs (xblox). */
export const RECENT_PER_INNER_GROUP = 5;
/** Filmstrip add dialog can show a longer recent list. */
export const RECENT_DIALOG_PER_GROUP = 20;

export type RecentPathRow = {
  path: string;
  label: string;
  description?: string;
};

export type PickContextActionPayload = {
  action: "pickContext";
  mode: "files" | "folder";
};

export type RunCustomCommandPayload = {
  action: "runCustomCommand";
  id: string;
};

export type ComposerHostActionVerb = "webcam" | "stt" | "realtime" | "speakStop";

export type ComposerHostActionPayload = {
  action: "composerHost";
  verb: ComposerHostActionVerb;
};

export type ChatCommandRow = {
  id: string;
  label: string;
  description?: string;
  group?: string;
  icon?: string;
  tint?: string;
};

/** `setVariable` prompt-inject toggles from `commands.json` (`chatCommandsList.injects`). */
export type ChatInjectCommandRow = {
  id: string;
  label: string;
  description?: string;
  group?: string;
  icon?: string;
  tint?: string;
  variable?: string;
  varType?: string;
  enumValue?: string;
  active?: boolean;
};

export function isPickContextAction(item: SearchExtraItem): boolean {
  if (item.kind !== "action" || !item.payload || typeof item.payload !== "object") return false;
  const payload = item.payload as Partial<PickContextActionPayload>;
  return payload.action === "pickContext" && (payload.mode === "files" || payload.mode === "folder");
}

export function pickContextMode(item: SearchExtraItem): "files" | "folder" | null {
  if (!isPickContextAction(item)) return null;
  return (item.payload as PickContextActionPayload).mode;
}

export function runCustomCommandId(item: SearchExtraItem): string | null {
  if (item.kind !== "action" || !item.payload || typeof item.payload !== "object") return null;
  const payload = item.payload as Partial<RunCustomCommandPayload>;
  if (payload.action !== "runCustomCommand") return null;
  const id = String(payload.id || "").trim();
  return id || null;
}

export function composerHostActionVerb(item: SearchExtraItem): ComposerHostActionVerb | null {
  if (item.kind !== "action" || !item.payload || typeof item.payload !== "object") return null;
  const payload = item.payload as Partial<ComposerHostActionPayload>;
  if (payload.action !== "composerHost") return null;
  const verb = payload.verb;
  if (verb === "webcam" || verb === "stt" || verb === "realtime" || verb === "speakStop") return verb;
  return null;
}

export function chatCommandsActionGroup(
  groupLabel: string,
  rows: ChatCommandRow[],
): ChatTypeaheadActionGroup | null {
  if (!rows.length) return null;
  return {
    id: "at-chat-commands",
    label: groupLabel,
    items: rows.map((row) => ({
      id: `at-cmd:${row.id}`,
      kind: "action",
      label: row.label || row.id,
      description: String(row.description || "").trim(),
      icon: Terminal,
      iconColor: String(row.tint || "").trim() || "#7c5cff",
      iconName: String(row.icon || "").trim() || undefined,
      payload: { action: "runCustomCommand", id: row.id } satisfies RunCustomCommandPayload,
    })),
  };
}

function actionGroupToScopeGroup(group: ChatTypeaheadActionGroup, query: string): SearchScopeGroup | null {
  const extraItems = filterExtraItems(group.items, query);
  const subgroups = (group.groups ?? [])
    .map((inner) => actionGroupToScopeGroup(inner, query))
    .filter((inner): inner is SearchScopeGroup => inner != null);
  if (extraItems.length === 0 && subgroups.length === 0) return null;
  return {
    id: group.id,
    label: group.label,
    extraItems,
    hitIndices: [],
    ...(subgroups.length ? { subgroups } : {}),
  };
}

export function actionGroupsToScopeGroups(
  groups: ChatTypeaheadActionGroup[],
  query: string,
): SearchScopeGroup[] {
  const out: SearchScopeGroup[] = [];
  for (const group of groups) {
    const next = actionGroupToScopeGroup(group, query);
    if (next) out.push(next);
  }
  return out;
}

function basenamePath(path: string): string {
  const clean = path.replace(/[\\/]+$/, "");
  return clean.split(/[\\/]/).pop() || clean;
}

function recentPathItems(
  rows: RecentPathRow[],
  idPrefix: string,
  icon: SearchExtraItem["icon"],
  iconColor: string,
  limit = RECENT_PER_INNER_GROUP,
): SearchExtraItem[] {
  const seen = new Set<string>();
  const items: SearchExtraItem[] = [];
  for (const row of rows) {
    const path = String(row.path || "").trim();
    if (!path) continue;
    const key = path.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      id: `${idPrefix}:${path}`,
      kind: "file",
      label: row.label || basenamePath(path),
      description: row.description || path,
      icon,
      iconColor,
      payload: path,
    });
    if (items.length >= limit) break;
  }
  return items;
}

export function recentActionGroup(
  labels: { recent: string; files: string; outputs: string },
  files: RecentPathRow[],
  outputs: RecentPathRow[],
  limit = RECENT_PER_INNER_GROUP,
): ChatTypeaheadActionGroup | null {
  const fileSeen = new Set(files.map((row) => row.path.trim().toLowerCase()).filter(Boolean));
  const outputRows = outputs.filter((row) => !fileSeen.has(row.path.trim().toLowerCase()));
  const inner: ChatTypeaheadActionGroup[] = [];
  const fileItems = recentPathItems(files, "at-recent-file", FileIcon, "#0d9488", limit);
  if (fileItems.length) {
    inner.push({ id: "at-recent-files", label: labels.files, items: fileItems });
  }
  const outputItems = recentPathItems(outputRows, "at-recent-out", Zap, "#7c5cff", limit);
  if (outputItems.length) {
    inner.push({ id: "at-recent-outputs", label: labels.outputs, items: outputItems });
  }
  if (!inner.length) return null;
  return { id: "at-recent", label: labels.recent, items: [], groups: inner };
}

export type ComposerCaptureLabels = {
  captureGroup: string;
  webcam: string;
  webcamHint: string;
  speakStop: string;
  stt: string;
  realtime: string;
};

export function composerCaptureActionGroup(
  labels: ComposerCaptureLabels,
  options: { showSpeakStop?: boolean } = {},
): ChatTypeaheadActionGroup {
  const items: SearchExtraItem[] = [
    {
      id: "at-capture-webcam",
      kind: "action",
      label: labels.webcam,
      description: labels.webcamHint,
      icon: Camera,
      iconColor: "#0d9488",
      payload: { action: "composerHost", verb: "webcam" } satisfies ComposerHostActionPayload,
    },
    {
      id: "at-capture-stt",
      kind: "action",
      label: labels.stt,
      description: labels.stt,
      icon: Mic,
      iconColor: "#f59e0b",
      payload: { action: "composerHost", verb: "stt" } satisfies ComposerHostActionPayload,
    },
    {
      id: "at-capture-realtime",
      kind: "action",
      label: labels.realtime,
      description: labels.realtime,
      icon: Phone,
      iconColor: "#10b981",
      payload: { action: "composerHost", verb: "realtime" } satisfies ComposerHostActionPayload,
    },
  ];
  if (options.showSpeakStop) {
    items.unshift({
      id: "at-capture-speak-stop",
      kind: "action",
      label: labels.speakStop,
      description: labels.speakStop,
      icon: VolumeX,
      iconColor: "#f59e0b",
      payload: { action: "composerHost", verb: "speakStop" } satisfies ComposerHostActionPayload,
    });
  }
  return { id: "at-capture", label: labels.captureGroup, items };
}

export type AtMentionActionLabels = {
  filesGroup: string;
  selectFile: string;
  selectFileHint: string;
  selectFolder: string;
  selectFolderHint: string;
};

/** Action sections shown above search/MRU when `@` is active. */
export function buildAtMentionActionGroups(labels: AtMentionActionLabels): ChatTypeaheadActionGroup[] {
  return [
    {
      id: "at-files",
      label: labels.filesGroup,
      items: [
        {
          id: "at-files-select-file",
          kind: "action",
          label: labels.selectFile,
          description: labels.selectFileHint,
          icon: FileIcon,
          iconColor: "#0d9488",
          payload: { action: "pickContext", mode: "files" } satisfies PickContextActionPayload,
        },
        {
          id: "at-files-select-folder",
          kind: "action",
          label: labels.selectFolder,
          description: labels.selectFolderHint,
          icon: Folder,
          iconColor: "#0d9488",
          payload: { action: "pickContext", mode: "folder" } satisfies PickContextActionPayload,
        },
      ],
    },
    // Video (and other media groups) prepend here later.
  ];
}
