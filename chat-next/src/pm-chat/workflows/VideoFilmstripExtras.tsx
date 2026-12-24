import { useState } from "react";
import { ArrowLeftRight, Lock, LockOpen, Plus } from "lucide-react";

import { acceptContextPathOpen } from "../contextPathOpen";
import { t } from "../i18n.js";
import { useMediaSrc } from "../mediaSrc";
import { usePmChatStore } from "../pmChatStore";
import { pathFileName } from "../selectionPathIcons";
import { VIDEO_ASPECTS, VIDEO_DURATIONS, VIDEO_RESOLUTIONS } from "./VideoWorkflow";
import type { FilmstripAddTarget } from "./types";

function WellThumb({
  path,
  label,
  emptyLabel,
  thumbPx,
  well,
  dropOver,
  locked,
  onFill,
  onClear,
  onActivate,
  onToggleLock,
}: {
  path: string;
  label: string;
  emptyLabel: string;
  thumbPx: number;
  well: Exclude<FilmstripAddTarget, "bag">;
  dropOver: boolean;
  locked: boolean;
  onFill: () => void;
  onClear: () => void;
  onActivate: () => void;
  onToggleLock: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const mediaUrl = useMediaSrc(path);
  const filled = Boolean(path) && !failed;
  const showImg = filled && Boolean(mediaUrl);
  const btn = Math.max(22, Math.min(32, Math.round(thumbPx * 0.28)));
  const icon = Math.max(12, Math.min(16, Math.round(thumbPx * 0.16)));
  const lockTip = locked ? t("filmstripUnlock") : t("filmstripLock");

  return (
    <div
      data-video-well={well}
      className={`group pm-video-well${filled ? "" : " is-empty"}${dropOver ? " is-drop" : ""}`}
      style={{ width: thumbPx, height: thumbPx, minWidth: thumbPx, minHeight: thumbPx }}
    >
      {filled ? <span className="pm-video-well-label">{label}</span> : null}
      {filled ? (
        <button
          type="button"
          className={`pm-filmstrip-lock pm-filmstrip-lock--well${locked ? " is-on" : ""}`}
          style={{ width: btn, height: btn }}
          title={lockTip}
          aria-label={lockTip}
          aria-pressed={locked}
          onClick={(e) => {
            e.stopPropagation();
            onToggleLock();
          }}
        >
          {locked ? (
            <Lock className="shrink-0" strokeWidth={2.4} aria-hidden style={{ width: icon, height: icon }} />
          ) : (
            <LockOpen className="shrink-0" strokeWidth={2.4} aria-hidden style={{ width: icon, height: icon }} />
          )}
        </button>
      ) : null}
      {filled ? (
        <>
          <button
            type="button"
            className="pm-video-well-body"
            title={path}
            onClick={(e) => {
              e.preventDefault();
              if (!acceptContextPathOpen(path, e.detail)) return;
              onActivate();
            }}
          >
            {showImg ? (
              <img
                src={mediaUrl}
                alt={pathFileName(path)}
                className="pm-video-well-img"
                draggable={false}
                onError={() => setFailed(true)}
              />
            ) : null}
          </button>
          <button
            type="button"
            className="pm-video-well-clear"
            title={t("selectionStripRemoveTip")}
            aria-label={t("selectionStripRemoveTip")}
            onClick={(e) => {
              e.stopPropagation();
              onClear();
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </>
      ) : (
        <button type="button" className="pm-video-well-empty" onClick={onFill} title={emptyLabel}>
          <Plus className="opacity-50" strokeWidth={2} size={Math.max(18, Math.round(thumbPx * 0.28))} />
          <span>{emptyLabel}</span>
        </button>
      )}
    </div>
  );
}

function FlyRow<T extends string | number>({
  items,
  value,
  onToggle,
  format,
}: {
  items: readonly T[];
  value: T | undefined;
  onToggle: (next: T) => void;
  format?: (item: T) => string;
}) {
  const text = (item: T) => (format ? format(item) : String(item));
  return (
    <div className="pm-video-fly-row">
      {items.map((item) => (
        <button
          key={String(item)}
          type="button"
          className={`pm-video-chip pm-video-fly-chip${value === item ? " is-on" : ""}`}
          aria-pressed={value === item}
          onClick={() => onToggle(item)}
        >
          {text(item)}
        </button>
      ))}
    </div>
  );
}

export function VideoSideRail({ thumbPx }: { thumbPx: number }) {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const params = usePmChatStore((s) => s.videoParams);
  const patch = usePmChatStore((s) => s.patchVideoParams);
  const [open, setOpen] = useState(false);

  return (
    <div
      className={`pm-video-side${open ? " is-open" : ""}`}
      style={{ height: thumbPx }}
      aria-label={t("videoParamDuration")}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <div className="pm-video-fly-pane">
        <FlyRow
          items={VIDEO_DURATIONS}
          value={params.duration}
          onToggle={(d) => patch({ duration: params.duration === d ? undefined : d })}
          format={(d) => `${d}s`}
        />
        <FlyRow
          items={VIDEO_ASPECTS}
          value={params.aspect_ratio}
          onToggle={(a) => patch({ aspect_ratio: params.aspect_ratio === a ? undefined : a })}
        />
        <FlyRow
          items={VIDEO_RESOLUTIONS}
          value={params.resolution}
          onToggle={(r) => patch({ resolution: params.resolution === r ? undefined : r })}
        />
      </div>
      <div className="pm-video-side-stack">
        <button
          type="button"
          className={`pm-video-chip pm-video-fly-trigger${params.duration != null ? " is-on" : ""}`}
          title={t("videoParamDuration")}
        >
          {params.duration != null ? `${params.duration}s` : "s"}
        </button>
        <button
          type="button"
          className={`pm-video-chip pm-video-fly-trigger${params.aspect_ratio ? " is-on" : ""}`}
          title={t("videoParamAspect")}
        >
          {params.aspect_ratio ?? "AR"}
        </button>
        <button
          type="button"
          className={`pm-video-chip pm-video-fly-trigger${params.resolution ? " is-on" : ""}`}
          title={t("videoParamResolution")}
        >
          {params.resolution ?? "Res"}
        </button>
      </div>
    </div>
  );
}

export function VideoWellsRow({ thumbPx }: { thumbPx: number }) {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const wells = usePmChatStore((s) => s.videoWells);
  const dropTarget = usePmChatStore((s) => s.videoWellDropTarget);
  const wellLocks = usePmChatStore((s) => s.videoWellLocks);
  const toggleVideoWellLock = usePmChatStore((s) => s.toggleVideoWellLock);
  const removeSelectionPath = usePmChatStore((s) => s.removeSelectionPath);
  const swap = usePmChatStore((s) => s.swapVideoWells);
  const openAdd = usePmChatStore((s) => s.setFilmstripAddOpen);
  const openContextPath = usePmChatStore((s) => s.openContextPath);
  const openPath = (path: string) => {
    if (!path.trim()) return;
    openContextPath(path, { shiftKey: false, ctrlKey: false, metaKey: false });
  };

  const open = (target: FilmstripAddTarget) => openAdd(true, target);

  return (
    <>
      <div className="flex-shrink-0" role="listitem">
        <WellThumb
          path={wells.start_frame}
          label={t("videoWellStart")}
          emptyLabel={t("videoWellStartEmpty")}
          thumbPx={thumbPx}
          well="start"
          dropOver={dropTarget === "start"}
          locked={wellLocks.start}
          onFill={() => open("start")}
          onClear={() => removeSelectionPath(wells.start_frame)}
          onActivate={() => openPath(wells.start_frame)}
          onToggleLock={() => toggleVideoWellLock("start")}
        />
      </div>
      <div className="flex-shrink-0 self-center" role="listitem">
        <button
          type="button"
          className="pm-video-swap"
          title={t("videoWellSwap")}
          aria-label={t("videoWellSwap")}
          onClick={swap}
        >
          <ArrowLeftRight size={16} strokeWidth={2} />
        </button>
      </div>
      <div className="flex-shrink-0" role="listitem">
        <WellThumb
          path={wells.last_frame}
          label={t("videoWellEnd")}
          emptyLabel={t("videoWellEndEmpty")}
          thumbPx={thumbPx}
          well="end"
          dropOver={dropTarget === "end"}
          locked={wellLocks.end}
          onFill={() => open("end")}
          onClear={() => removeSelectionPath(wells.last_frame)}
          onActivate={() => openPath(wells.last_frame)}
          onToggleLock={() => toggleVideoWellLock("end")}
        />
      </div>
    </>
  );
}
