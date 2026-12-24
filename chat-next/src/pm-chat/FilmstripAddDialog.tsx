import { useCallback, useEffect, useMemo, useState } from "react";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@pm/shared/components/ui/tabs";
import type { SearchExtraItem } from "@pm/shared/search/searchExtraItems";
import { fetchTablerFilledSvg } from "@pm/shared/tablerIcons/iconSvg";

import {
  buildAtMentionActionGroups,
  chatCommandsActionGroup,
  composerCaptureActionGroup,
  composerHostActionVerb,
  pickContextMode,
  recentActionGroup,
  RECENT_DIALOG_PER_GROUP,
  runCustomCommandId,
  type ChatTypeaheadActionGroup,
} from "./chatTypeaheadActions";
import {
  composerSpeakStop,
  composerTakeSnapshot,
  composerToggleRealtime,
  composerToggleStt,
} from "./composerHostActions";
import { isChromeChatHost, isWebChatHost } from "./chatHost";
import { useContextFileDropZone } from "./fileDrop";
import { postHost } from "./hostBridge";
import { t } from "./i18n.js";
import { useMediaSrc } from "./mediaSrc";
import { usePmChatStore } from "./pmChatStore";
import { CATEGORY_STYLE, getPathMimeCategory, pathFileName } from "./selectionPathIcons";
import { useChatAtCatalog } from "./useChatAtCatalog";

function isLikelyImagePath(path: string): boolean {
  return /\.(jpe?g|png|gif|webp|avif|svg|bmp|heic|heif)(\?.*)?$/i.test(pathFileName(path));
}

function parentFolderLabel(path: string): string {
  const clean = path.replace(/[\\/]+$/, "");
  const parts = clean.split(/[\\/]/).filter(Boolean);
  if (parts.length < 2) return "";
  return parts[parts.length - 2] || "";
}

function AddThumbTile({
  item,
  selected,
  inspect,
  onSelect,
  onActivate,
}: {
  item: SearchExtraItem;
  selected: boolean;
  inspect?: boolean;
  onSelect: () => void;
  onActivate: () => void;
}) {
  const path = typeof item.payload === "string" ? item.payload : "";
  const [failed, setFailed] = useState(false);
  const [tablerSvg, setTablerSvg] = useState("");
  const mediaUrl = useMediaSrc(path);
  const name = item.label || pathFileName(path);
  const showImg = Boolean(path) && isLikelyImagePath(path) && !failed && Boolean(mediaUrl);
  const cat = getPathMimeCategory(path || name);
  const { icon: TypeIcon, color: typeColor } = CATEGORY_STYLE[cat];
  const ActionIcon = item.icon;
  const iconName = item.iconName?.trim() || "";
  const tint = item.iconColor || typeColor;
  const desc = String(item.description || "").trim();
  const parent = path ? parentFolderLabel(path) : "";
  const descIsPath = Boolean(path) && desc.replace(/\\/g, "/").toLowerCase() === path.replace(/\\/g, "/").toLowerCase();
  const extra = !descIsPath && desc && desc !== name ? desc : "";
  const chip = Boolean(path) && extra ? extra : "";
  const meta = chip ? "" : extra || parent;
  const isFile = Boolean(path);

  useEffect(() => {
    if (!iconName) {
      setTablerSvg("");
      return;
    }
    let active = true;
    void fetchTablerFilledSvg(iconName).then((next) => {
      if (active) setTablerSvg(next);
    });
    return () => {
      active = false;
    };
  }, [iconName]);

  return (
    <li>
      <button
        type="button"
        className={`pm-filmstrip-add-thumb${selected ? " is-selected" : ""}${showImg ? "" : " is-glyph"}${!inspect && !isFile && meta ? " has-desc" : ""}`}
        style={!showImg && tint ? { ["--pm-thumb-tint" as string]: tint } : undefined}
        title={inspect ? name : desc || path || name}
        aria-pressed={inspect ? selected : undefined}
        onMouseEnter={onSelect}
        onFocus={onSelect}
        onClick={inspect ? onSelect : onActivate}
        onDoubleClick={inspect ? onActivate : undefined}
        onKeyDown={inspect ? (event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          onActivate();
        } : undefined}
      >
        {showImg ? (
          <img
            src={mediaUrl}
            alt=""
            className="pm-filmstrip-add-thumb-img"
            draggable={false}
            onError={() => setFailed(true)}
          />
        ) : tablerSvg ? (
          <span
            className="pm-filmstrip-add-thumb-glyph pm-filmstrip-add-thumb-tabler"
            style={{ color: tint }}
            aria-hidden
            dangerouslySetInnerHTML={{ __html: tablerSvg }}
          />
        ) : isFile ? (
          <span className="pm-filmstrip-add-thumb-glyph" aria-hidden>
            <TypeIcon size={36} strokeWidth={1.55} style={{ color: typeColor }} />
          </span>
        ) : (
          <span className="pm-filmstrip-add-thumb-glyph" aria-hidden>
            <ActionIcon size={36} strokeWidth={1.55} style={{ color: tint }} />
          </span>
        )}
        {!inspect && chip ? <span className="pm-filmstrip-add-thumb-chip">{chip}</span> : null}
        <span className="pm-filmstrip-add-thumb-scrim">
          <span className="pm-filmstrip-add-thumb-name">{name}</span>
          {!inspect && meta ? <span className="pm-filmstrip-add-thumb-meta">{meta}</span> : null}
        </span>
      </button>
    </li>
  );
}

function groupSections(group: ChatTypeaheadActionGroup | null) {
  if (!group) return [];
  const out: { id: string; label?: string; items: SearchExtraItem[] }[] = [];
  if (group.items.length) out.push({ id: group.id, items: group.items });
  for (const inner of group.groups ?? []) {
    if (inner.items.length) out.push({ id: inner.id, label: inner.label, items: inner.items });
  }
  return out;
}

function ThumbSection({
  group,
  emptyLabel,
  inspect,
  onInspect,
  onActivate,
}: {
  group: ChatTypeaheadActionGroup | null;
  emptyLabel: string;
  inspect?: boolean;
  onInspect?: (item: SearchExtraItem | null) => void;
  onActivate: (item: SearchExtraItem) => void;
}) {
  const [selected, setSelected] = useState("");
  const sections = useMemo(() => groupSections(group), [group]);

  if (!sections.length) {
    return <p className="pm-filmstrip-add-empty">{emptyLabel}</p>;
  }

  const pick = (sectionId: string, item: SearchExtraItem) => {
    setSelected(`${sectionId}:${item.id}`);
    onInspect?.(item);
  };

  return (
    <div className="pm-filmstrip-add-list">
      {sections.map((section) => (
        <div key={section.id} className="pm-filmstrip-add-thumb-section">
          {section.label ? (
            <div className="pm-search-result-group-label">
              <span>{section.label}</span>
              <span>{section.items.length}</span>
            </div>
          ) : null}
          <ul className="pm-filmstrip-add-thumbs">
            {section.items.map((item) => {
              const rowKey = `${section.id}:${item.id}`;
              return (
                <AddThumbTile
                  key={item.id}
                  item={item}
                  selected={selected === rowKey}
                  inspect={inspect}
                  onSelect={() => pick(section.id, item)}
                  onActivate={() => onActivate(item)}
                />
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function FilmstripAddDialog() {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const open = usePmChatStore((s) => s.filmstripAddOpen);
  const setOpen = usePmChatStore((s) => s.setFilmstripAddOpen);
  const addTarget = usePmChatStore((s) => s.filmstripAddTarget);
  const ttsPlaying = usePmChatStore((s) => s.ttsPlaying);
  const catalog = useChatAtCatalog(open, RECENT_DIALOG_PER_GROUP);
  const [inspected, setInspected] = useState<SearchExtraItem | null>(null);
  const { dropZoneRef, dragOver } = useContextFileDropZone({
    active: open,
    clientRectKind: "pickDialogClientRect",
    hostDragOverKind: "hostPickDialogDragOver",
  });

  const filesGroup = useMemo(
    () =>
      buildAtMentionActionGroups({
        filesGroup: t("atGroupFiles"),
        selectFile: t("atActionSelectFile"),
        selectFileHint: t("atActionSelectFileHint"),
        selectFolder: t("atActionSelectFolder"),
        selectFolderHint: t("atActionSelectFolderHint"),
      })[0] ?? null,
    [i18nRev],
  );

  const commandsGroup = useMemo(
    () => chatCommandsActionGroup(t("filmstripTabCommands"), catalog.commands),
    [catalog.commands, i18nRev],
  );

  const recentGroup = useMemo(
    () =>
      recentActionGroup(
        {
          recent: t("atGroupRecent"),
          files: t("atRecentFiles"),
          outputs: t("atRecentOutputs"),
        },
        catalog.recentFiles,
        catalog.recentOutputs,
        RECENT_DIALOG_PER_GROUP,
      ),
    [catalog.recentFiles, catalog.recentOutputs, i18nRev],
  );

  const captureGroup = useMemo(
    () =>
      composerCaptureActionGroup(
        {
          captureGroup: t("filmstripTabCapture"),
          webcam: t("atActionTakePicture"),
          webcamHint: t("webcamCaptureTip"),
          speakStop: t("speakStop"),
          stt: t("sttRecordTip"),
          realtime: t("realtimeStartTip"),
        },
        { showSpeakStop: ttsPlaying },
      ),
    [i18nRev, ttsPlaying],
  );

  useEffect(() => {
    if (!open) setInspected(null);
  }, [open]);

  const close = useCallback(() => setOpen(false), [setOpen]);

  const onActivate = useCallback(
    (item: SearchExtraItem) => {
      const pickMode = pickContextMode(item);
      if (pickMode) {
        const store = usePmChatStore.getState();
        if (pickMode === "folder") store.pickContextFolders();
        else store.pickContextFiles();
        close();
        return;
      }
      const commandId = runCustomCommandId(item);
      if (commandId) {
        usePmChatStore.getState().runCustomCommand(commandId);
        close();
        return;
      }
      const verb = composerHostActionVerb(item);
      if (verb) {
        if (verb === "webcam") composerTakeSnapshot();
        else if (verb === "stt") composerToggleStt();
        else if (verb === "realtime") composerToggleRealtime();
        else composerSpeakStop();
        close();
        return;
      }
      const path = typeof item.payload === "string" ? item.payload.trim() : "";
      if (path) {
        const store = usePmChatStore.getState();
        store.assignPathToFilmstripTarget(path);
        // Desktop echoes addContextPaths back into the strip. Chrome's host
        // acks the message and never updates the panel, so attach locally.
        if (isChromeChatHost() || isWebChatHost()) store.appendContextExtraPaths([path]);
        else postHost({ kind: "addContextPaths", paths: [path] });
      }
      close();
    },
    [close],
  );

  return (
    // Use one DialogPrimitive module for Root/Portal/Content — mixing
    // `@pm/shared` dialog (pm-pics radix) with a second `@radix-ui/react-dialog`
    // (chat-next) breaks context: "DialogContent must be used within Dialog".
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <div ref={dropZoneRef} className="pm-filmstrip-add-drop-root">
          <DialogPrimitive.Overlay className="pm-filmstrip-add-overlay" />
          <DialogPrimitive.Content className={`pm-filmstrip-add-dialog${dragOver ? " is-drop" : ""}`}>
            <div className="pm-filmstrip-add-head">
              <div className="pm-filmstrip-add-head-row">
                <DialogPrimitive.Title className="pm-filmstrip-add-title">
                  {addTarget === "start"
                    ? t("filmstripAddWellStart")
                    : addTarget === "end"
                      ? t("filmstripAddWellEnd")
                      : addTarget === "refs"
                        ? t("filmstripAddWellRefs")
                        : t("filmstripAddTitle")}
                </DialogPrimitive.Title>
                <DialogPrimitive.Close className="pm-filmstrip-add-close" aria-label={t("qaClose")}>
                  <X className="h-3.5 w-3.5" />
                </DialogPrimitive.Close>
              </div>
              <DialogPrimitive.Description className="pm-filmstrip-add-hint">
                {dragOver ? t("selectionStripDropHint") : t("filmstripAddHint")}
              </DialogPrimitive.Description>
            </div>
            <Tabs defaultValue="files" className="pm-filmstrip-add-tabs">
              <TabsList className="pm-filmstrip-add-tablist">
                <TabsTrigger value="files" className="pm-filmstrip-add-tab">
                  {t("atGroupFiles")}
                </TabsTrigger>
                <TabsTrigger value="commands" className="pm-filmstrip-add-tab">
                  {t("filmstripTabCommands")}
                </TabsTrigger>
                <TabsTrigger value="recent" className="pm-filmstrip-add-tab">
                  {t("atGroupRecent")}
                </TabsTrigger>
                <TabsTrigger value="capture" className="pm-filmstrip-add-tab">
                  {t("filmstripTabCapture")}
                </TabsTrigger>
              </TabsList>
              <TabsContent value="files" className="pm-filmstrip-add-pane">
                <ThumbSection group={filesGroup} emptyLabel={t("filmstripEmptyFiles")} onActivate={onActivate} />
              </TabsContent>
              <TabsContent value="commands" className="pm-filmstrip-add-pane">
                <ThumbSection
                  group={commandsGroup}
                  emptyLabel={t("filmstripEmptyCommands")}
                  inspect
                  onInspect={setInspected}
                  onActivate={onActivate}
                />
                {commandsGroup ? (
                  <div className="pm-filmstrip-add-detail" aria-live="polite">
                    {inspected ? (
                      <>
                        <div className="pm-filmstrip-add-detail-head">
                          <span className="pm-filmstrip-add-detail-name">{inspected.label}</span>
                          <span className="pm-filmstrip-add-detail-hint">{t("filmstripCommandHint")}</span>
                        </div>
                        <p className="pm-filmstrip-add-detail-desc">
                          {String(inspected.description || "").trim() || t("filmstripCommandNoDesc")}
                        </p>
                      </>
                    ) : (
                      <p className="pm-filmstrip-add-detail-desc is-empty">{t("filmstripCommandPick")}</p>
                    )}
                  </div>
                ) : null}
              </TabsContent>
              <TabsContent value="recent" className="pm-filmstrip-add-pane">
                <ThumbSection group={recentGroup} emptyLabel={t("filmstripEmptyRecent")} onActivate={onActivate} />
              </TabsContent>
              <TabsContent value="capture" className="pm-filmstrip-add-pane">
                <ThumbSection group={captureGroup} emptyLabel={t("filmstripEmptyCapture")} onActivate={onActivate} />
              </TabsContent>
            </Tabs>
          </DialogPrimitive.Content>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
