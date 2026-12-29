import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { t } from "./i18n.js";

export type LiveSourceKind = "camera" | "screen" | "window" | "tab";

export type LiveSourceCard = {
  id: string;
  label: string;
  kind: LiveSourceKind;
};

export type LiveSourceCatalog = {
  cameras: LiveSourceCard[];
  screens: LiveSourceCard[];
  windows: LiveSourceCard[];
  tabs: LiveSourceCard[];
};

type Props = {
  open: boolean;
  catalog: LiveSourceCatalog;
  previews: Record<string, string>;
  lastSource: string;
  eager: boolean;
  standby: boolean;
  onEager: (value: boolean) => void;
  onStandby: (value: boolean) => void;
  onPreview: (id: string) => void;
  onRefresh: () => void;
  onPick?: () => void;
  onCancel: () => void;
  onStart: (source: string, eager: boolean, standby: boolean) => void;
  customSource?: LiveSourceCard | null;
};

const LAST_KEY = "pm-live-last-source";
const EAGER_KEY = "pm-live-eager";
const STANDBY_KEY = "pm-live-standby";

export function readLiveLastSource(): string {
  try {
    return localStorage.getItem(LAST_KEY) || "";
  } catch {
    return "";
  }
}

export function readLiveEager(): boolean {
  try {
    return localStorage.getItem(EAGER_KEY) === "1";
  } catch {
    return false;
  }
}

export function readLiveStandby(): boolean {
  try {
    return localStorage.getItem(STANDBY_KEY) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? "1" : "0");
  } catch {
    /* */
  }
}

export function ChatLiveSourcePopup({
  open,
  catalog,
  previews,
  lastSource,
  eager,
  standby,
  onEager,
  onStandby,
  onPreview,
  onRefresh,
  onPick,
  onCancel,
  onStart,
  customSource,
}: Props) {
  const [tab, setTab] = useState<LiveSourceKind>("camera");
  const [selected, setSelected] = useState(lastSource);

  const cards = useMemo(() => {
    const base = tab === "screen" ? catalog.screens
      : tab === "window" ? catalog.windows
        : tab === "tab" ? (catalog.tabs ?? [])
          : catalog.cameras;
    if (customSource && customSource.kind === tab && !base.some((card) => card.id === customSource.id))
      return [customSource, ...base];
    return base;
  }, [catalog, tab, customSource]);

  useEffect(() => {
    if (!open) return;
    setSelected(lastSource);
    const known = [...(catalog.tabs ?? []), ...catalog.cameras, ...catalog.screens, ...catalog.windows];
    const match = known.find((card) => card.id === lastSource)
      || (customSource && customSource.id === lastSource ? customSource : undefined);
    if (match) setTab(match.kind);
    else if ((catalog.tabs ?? []).length) setTab("tab");
    else if (catalog.cameras.length) setTab("camera");
    else if (catalog.screens.length) setTab("screen");
    else setTab("window");
  }, [open, lastSource, catalog, customSource]);

  useEffect(() => {
    if (!open) return;
    for (const card of cards) {
      if (!previews[card.id]) onPreview(card.id);
    }
  }, [open, cards, previews, onPreview]);

  const commitStart = (source: string) => {
    setSelected(source);
    try {
      localStorage.setItem(LAST_KEY, source);
    } catch {
      /* */
    }
    onStart(source, eager && !!source, standby);
  };

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4">
      <div className="flex max-h-[min(36rem,90vh)] w-[min(40rem,96vw)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-700">
          <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">{t("liveShareTitle")}</div>
          <div className="flex items-center gap-1">
            {onPick && (tab === "screen" || tab === "window") ? (
              <button
                type="button"
                className="cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                onClick={onPick}
                title={t("liveSharePickHint")}
              >
                {t("liveSharePick")}
              </button>
            ) : null}
            <button
              type="button"
              className="cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              onClick={onRefresh}
              title={t("liveShareRefresh")}
            >
              {t("liveShareRefresh")}
            </button>
            <button type="button" className="pm-icon-btn" onClick={onCancel} title={t("liveShareCancel")}>
              ×
            </button>
          </div>
        </div>
        <div className="flex shrink-0 gap-1 px-4 pt-3">
          {(((catalog.tabs ?? []).length ? ["tab", "camera", "screen", "window"] : ["camera", "screen", "window"]) as LiveSourceKind[]).map((kind) => (
            <button
              key={kind}
              type="button"
              className={`cursor-pointer rounded-md px-3 py-1 text-xs font-medium ${
                tab === kind
                  ? "bg-slate-800 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              }`}
              onClick={() => setTab(kind)}
            >
              {kind === "tab" ? t("liveShareTab") : kind === "camera" ? t("liveShareCamera") : kind === "screen" ? t("liveShareScreen") : t("liveShareWindow")}
            </button>
          ))}
        </div>
        <div
          className="grid min-h-0 flex-1 grid-cols-2 gap-3 overflow-y-auto p-4 sm:grid-cols-3"
          style={{ gridAutoRows: "max-content" }}
        >
          <button
            type="button"
            className={`flex shrink-0 cursor-pointer flex-col overflow-hidden rounded-lg border text-left ${
              selected === ""
                ? "border-emerald-500 ring-2 ring-emerald-400/70"
                : "border-slate-200 dark:border-slate-700"
            }`}
            style={{ minHeight: "min-content" }}
            onClick={() => setSelected("")}
            onDoubleClick={() => commitStart("")}
          >
            <div className="flex aspect-video w-full items-center justify-center bg-slate-100 text-xs text-slate-500 dark:bg-slate-800">
              {t("liveShareVoiceOnly")}
            </div>
            <div className="truncate px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200">{t("liveShareVoiceOnly")}</div>
          </button>
          {cards.map((card) => (
            <button
              key={card.id}
              type="button"
              className={`flex shrink-0 cursor-pointer flex-col overflow-hidden rounded-lg border text-left ${
                selected === card.id
                  ? "border-emerald-500 ring-2 ring-emerald-400/70"
                  : "border-slate-200 dark:border-slate-700"
              }`}
              style={{ minHeight: "min-content" }}
              onClick={() => setSelected(card.id)}
              onDoubleClick={() => commitStart(card.id)}
            >
              <div className="aspect-video w-full bg-slate-100 dark:bg-slate-800">
                {previews[card.id] ? (
                  <img src={previews[card.id]} alt="" className="pointer-events-none h-full w-full object-contain" />
                ) : (
                  <div className="flex h-full items-center justify-center px-2 text-center text-[11px] text-slate-500">
                    {card.label}
                  </div>
                )}
              </div>
              <div className="truncate px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200">{card.label}</div>
            </button>
          ))}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-4 border-t border-slate-200 px-4 py-3 text-xs dark:border-slate-700">
          <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              className="cursor-pointer"
              checked={eager}
              onChange={(event) => {
                onEager(event.currentTarget.checked);
                writeFlag(EAGER_KEY, event.currentTarget.checked);
              }}
            />
            {t("liveShareEager")}
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              className="cursor-pointer"
              checked={standby}
              onChange={(event) => {
                onStandby(event.currentTarget.checked);
                writeFlag(STANDBY_KEY, event.currentTarget.checked);
              }}
            />
            {t("liveShareStandby")}
          </label>
          <div className="ml-auto flex gap-2">
            <button type="button" className="cursor-pointer rounded-md px-3 py-1.5 text-slate-600 dark:text-slate-300" onClick={onCancel}>
              {t("liveShareCancel")}
            </button>
            <button
              type="button"
              className="cursor-pointer rounded-md bg-emerald-600 px-3 py-1.5 font-medium text-white"
              onClick={() => commitStart(selected)}
            >
              {t("liveShareStart")}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
