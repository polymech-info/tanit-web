import { Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PixlwizAuthPayload } from "@pm/shared/web/hostBridge";
import { deleteChatSession, listChatSessionsMeta, subscribeChatSessionsChanged } from "@pm/shared/chat/chatSessionsBackend";
import { layoutDesignPresetGroups } from "./designPresets";
import { t } from "./i18n.js";
import type { ChatSessionMeta } from "@pm/shared/chat/chatSessionStorage";
import { PixlwizCreditBadge, PixlwizStatusDot } from "./ChatToolbar";
import { usePmChatStore } from "./pmChatStore";
import { expandedResizePresetPrompt, type ResizePreset } from "./resizePresets";
import { isChromeChatHost } from "./chatHost";
import { openChatSearch } from "./chatSearchEvents";
import { IconChevLeft, IconPastSessions, IconPencil, IconSearch } from "./svgIcons";


function SidebarChromePromptSection({ onPresetApplied }: { onPresetApplied?: () => void }) {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const busy = usePmChatStore((s) => s.busy);
  const presets = usePmChatStore((s) => s.chromePromptPresets);
  const apply = usePmChatStore((s) => s.applyChromePromptPreset);
  const openEditor = usePmChatStore((s) => s.openChromePromptModal);
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem("pm-chat-next.sidebar.chromePromptsOpen") !== "0";
    } catch {
      return true;
    }
  });

  const persistOpen = (next: boolean) => {
    setOpen(next);
    try {
      localStorage.setItem("pm-chat-next.sidebar.chromePromptsOpen", next ? "1" : "0");
    } catch {
      /* */
    }
  };

  const applyPreset = useCallback((preset: (typeof presets)[number]) => {
    apply(preset);
    onPresetApplied?.();
  }, [apply, onPresetApplied]);

  return (
    <div className="border-t border-slate-200 dark:border-surface-mute">
      <div className="flex min-w-0 items-stretch">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 text-left text-[14px] font-semibold leading-snug tracking-wide text-slate-500 uppercase transition-colors hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-surface-mute/50"
          aria-expanded={open}
          onClick={() => persistOpen(!open)}
        >
          <span className="flex w-5 flex-shrink-0 justify-center text-sm text-slate-500" aria-hidden>
            {open ? "\u25BC" : "\u25B6"}
          </span>
          <span className="min-w-0 flex-1 truncate normal-case">{t("chromePromptPresets")}</span>
        </button>
        <button
          type="button"
          className="pm-icon-btn mx-1 flex-shrink-0 self-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-100"
          title={t("chromePromptEditTip")}
          onClick={() => openEditor()}
        >
          <span className="sr-only">{t("qaEdit")}</span>
          <IconPencil />
        </button>
      </div>
      {open ? (
        <div className="border-t border-slate-200/70 px-2 pb-2.5 pt-2 dark:border-surface-mute/50">
          <div className="flex flex-wrap gap-1.5">
            {presets.length === 0 ? (
              <span className="text-xs text-slate-400">{t("chromePromptNoPresets")}</span>
            ) : (
              presets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="inline-flex max-w-full items-center gap-1 rounded border border-slate-300 bg-slate-100 px-2 py-1 text-left text-xs text-slate-800 transition-colors hover:bg-slate-200 disabled:pointer-events-none disabled:opacity-40 dark:border-slate-600 dark:bg-surface-dimmed dark:text-slate-100 dark:hover:bg-surface-mute"
                  title={preset.prompt}
                  disabled={busy}
                  onClick={() => applyPreset(preset)}
                >
                  <span className="min-w-0 truncate">{preset.name}</span>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SidebarPresetsSection({ onPresetApplied }: { onPresetApplied?: () => void }) {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const busy = usePmChatStore((s) => s.busy);
  const quickActions = usePmChatStore((s) => s.quickActions);
  const designPresets = usePmChatStore((s) => s.designPresets);
  const resizePresets = usePmChatStore((s) => s.resizePresets);
  const applyQuickAction = usePmChatStore((s) => s.applyQuickAction);
  const applyResizePreset = usePmChatStore((s) => s.applyResizePreset);
  const openQaModal = usePmChatStore((s) => s.openQaModal);
  const openDesignPresetModal = usePmChatStore((s) => s.openDesignPresetModal);
  const openResizePresetModal = usePmChatStore((s) => s.openResizePresetModal);
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem("pm-chat-next.sidebar.presetsOpen") === "1";
    } catch {
      return true;
    }
  });

  const persistOpen = (next: boolean) => {
    setOpen(next);
    try {
      localStorage.setItem("pm-chat-next.sidebar.presetsOpen", next ? "1" : "0");
    } catch {
      /* */
    }
  };

  const chromeHost = isChromeChatHost();
  const designPresetGroups = useMemo(() => layoutDesignPresetGroups(designPresets), [designPresets]);
  const applySidebarQuickAction = useCallback((action: (typeof quickActions)[number]) => {
    applyQuickAction(action);
    onPresetApplied?.();
  }, [applyQuickAction, onPresetApplied]);
  const applySidebarResizePreset = useCallback((preset: ResizePreset) => {
    applyResizePreset(preset);
    onPresetApplied?.();
  }, [applyResizePreset, onPresetApplied]);

  return (
    <div className="border-t border-slate-200 dark:border-surface-mute">
      <button
        type="button"
        className="flex w-full items-center gap-1.5 px-2 py-1.5 text-left text-[14px] font-semibold leading-snug tracking-wide text-slate-500 uppercase transition-colors hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-surface-mute/50"
        aria-expanded={open}
        onClick={() => persistOpen(!open)}
      >
        <span className="flex w-5 flex-shrink-0 justify-center text-sm text-slate-500" aria-hidden>
          {open ? "\u25BC" : "\u25B6"}
        </span>
        <span className="truncate normal-case">{t("qaPresetsSection")}</span>
      </button>
      {open ? (
        <div className="space-y-3 border-t border-slate-200/70 px-2 pb-2.5 pt-2 dark:border-surface-mute/50">
          {/* Style Presets */}
          <div>
            <div className="mb-1.5 flex min-w-0 items-stretch gap-0.5">
              <div className="flex min-w-0 flex-1 items-center text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                {t("qaStylePresets")}
              </div>
              <button
                type="button"
                className="pm-icon-btn flex-shrink-0 text-slate-500 hover:text-slate-800 dark:hover:text-slate-100"
                title={t("qaEditTip")}
                onClick={() => openQaModal()}
              >
                <span className="sr-only">{t("qaEdit")}</span>
                <IconPencil />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {quickActions.length === 0 ? (
                <span className="text-xs text-slate-400">{t("qaNoPresets")}</span>
              ) : (
                quickActions.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className="inline-flex max-w-full items-center gap-1 rounded border border-slate-300 bg-slate-100 px-2 py-1 text-left text-xs text-slate-800 transition-colors hover:bg-slate-200 disabled:pointer-events-none disabled:opacity-40 dark:border-slate-600 dark:bg-surface-dimmed dark:text-slate-100 dark:hover:bg-surface-mute"
                    title={a.prompt}
                    disabled={busy}
                    onClick={() => applySidebarQuickAction(a)}
                  >
                    <span className="flex-shrink-0 select-none" aria-hidden>{a.icon || ""}</span>
                    <span className="min-w-0 truncate">{a.name}</span>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Design Presets */}
          <div className="border-t border-slate-200/50 pt-2 dark:border-slate-600/40">
            <div className="mb-1.5 flex min-w-0 items-stretch gap-0.5">
              <div className="flex min-w-0 flex-1 items-center text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                {t("qaDesignPresets")}
              </div>
              <button
                type="button"
                className="pm-icon-btn flex-shrink-0 text-slate-500 hover:text-slate-800 dark:hover:text-slate-100"
                title={t("qaDesignEditTip")}
                onClick={() => openDesignPresetModal()}
              >
                <span className="sr-only">{t("qaEdit")}</span>
                <IconPencil />
              </button>
            </div>
            {designPresets.length === 0 ? (
              <span className="text-xs text-slate-400">{t("qaNoDesignPresets")}</span>
            ) : (
              <div className="space-y-2">
                {designPresetGroups.slice(0, 2).map(({ title, items }) => (
                  <div key={title || "__ungrouped__"}>
                    {title ? (
                      <div className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-500">{title}</div>
                    ) : null}
                    <div className="flex flex-wrap gap-1.5">
                      {items.slice(0, 6).map((a) => (
                        <button
                          key={a.id}
                          type="button"
                          className="inline-flex max-w-full items-center gap-1 rounded border border-slate-300 bg-slate-100 px-2 py-1 text-left text-xs text-slate-800 transition-colors hover:bg-slate-200 disabled:pointer-events-none disabled:opacity-40 dark:border-slate-600 dark:bg-surface-dimmed dark:text-slate-100 dark:hover:bg-surface-mute"
                          title={a.prompt}
                          disabled={busy}
                          onClick={() => applySidebarQuickAction(a)}
                        >
                          <span className="flex-shrink-0 select-none" aria-hidden>{a.icon || ""}</span>
                          <span className="min-w-0 truncate">{a.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Resize presets stay on desktop. Chrome uses its own prompt list. */}
          {chromeHost ? null : (
          <div className="border-t border-slate-200/50 pt-2 dark:border-slate-600/40">
            <div className="mb-1.5 flex min-w-0 items-stretch gap-0.5">
              <div className="flex min-w-0 flex-1 items-center text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                {t("qaResizePresets")}
              </div>
              <button
                type="button"
                className="pm-icon-btn flex-shrink-0 text-slate-500 hover:text-slate-800 dark:hover:text-slate-100"
                title={t("qaResizeEditTip")}
                onClick={() => openResizePresetModal()}
              >
                <span className="sr-only">{t("qaEdit")}</span>
                <IconPencil />
              </button>
            </div>
            {resizePresets.length === 0 ? (
              <span className="text-xs text-slate-400">{t("qaNoResizePresets")}</span>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {resizePresets.slice(0, 8).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className="inline-flex max-w-full items-center gap-1 rounded border border-slate-300 bg-slate-100 px-2 py-1 text-left text-xs text-slate-800 transition-colors hover:bg-slate-200 disabled:pointer-events-none disabled:opacity-40 dark:border-slate-600 dark:bg-surface-dimmed dark:text-slate-100 dark:hover:bg-surface-mute"
                    title={expandedResizePresetPrompt(a)}
                    disabled={busy}
                    onClick={() => applySidebarResizePreset(a)}
                  >
                    <span className="flex-shrink-0 select-none" aria-hidden>{a.icon || ""}</span>
                    <span className="min-w-0 truncate">{a.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function SidebarVideoStylesSection({ onPresetApplied }: { onPresetApplied?: () => void }) {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const busy = usePmChatStore((s) => s.busy);
  const videoStyleKits = usePmChatStore((s) => s.videoStyleKits);
  const activeVideoStyleKitId = usePmChatStore((s) => s.activeVideoStyleKitId);
  const applyVideoStyleKit = usePmChatStore((s) => s.applyVideoStyleKit);
  const openVideoStyleKit = usePmChatStore((s) => s.setVideoStyleKitOpen);
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem("pm-chat-next.sidebar.videoStylesOpen") !== "0";
    } catch {
      return true;
    }
  });

  const persistOpen = (next: boolean) => {
    setOpen(next);
    try {
      localStorage.setItem("pm-chat-next.sidebar.videoStylesOpen", next ? "1" : "0");
    } catch {
      /* */
    }
  };

  const applySidebarVideoStyle = useCallback((id: string) => {
    applyVideoStyleKit(id);
    onPresetApplied?.();
  }, [applyVideoStyleKit, onPresetApplied]);

  return (
    <div className="border-t border-slate-200 dark:border-surface-mute">
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 text-left text-[14px] font-semibold leading-snug tracking-wide text-slate-500 uppercase transition-colors hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-surface-mute/50"
          aria-expanded={open}
          onClick={() => persistOpen(!open)}
        >
          <span className="flex w-5 flex-shrink-0 justify-center text-sm text-slate-500" aria-hidden>
            {open ? "\u25BC" : "\u25B6"}
          </span>
          <span className="truncate normal-case">{t("qaVideoStylesSection")}</span>
        </button>
        <button
          type="button"
          className="pm-icon-btn mr-1 flex-shrink-0 text-slate-500 hover:text-slate-800 dark:hover:text-slate-100"
          title={t("qaVideoStyleEditTip")}
          onClick={() => openVideoStyleKit(true)}
        >
          <span className="sr-only">{t("qaEdit")}</span>
          <IconPencil />
        </button>
      </div>
      {open ? (
        <div className="border-t border-slate-200/70 px-2 pb-2.5 pt-2 dark:border-surface-mute/50">
          {videoStyleKits.length === 0 ? (
            <span className="text-xs text-slate-400">{t("qaNoVideoStylePresets")}</span>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {videoStyleKits.map((k) => {
                const on = k.id === activeVideoStyleKitId;
                return (
                  <button
                    key={k.id}
                    type="button"
                    className={`inline-flex max-w-full items-center gap-1 rounded border px-2 py-1 text-left text-xs transition-colors disabled:pointer-events-none disabled:opacity-40 ${
                      on
                        ? "border-violet-400 bg-violet-100 text-violet-900 dark:border-violet-400/70 dark:bg-violet-950/50 dark:text-violet-100"
                        : "border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200 dark:border-slate-600 dark:bg-surface-dimmed dark:text-slate-100 dark:hover:bg-surface-mute"
                    }`}
                    title={on ? t("videoStylesClearTip") : (k.guidelines.trim() || k.name)}
                    disabled={busy}
                    onClick={() => applySidebarVideoStyle(k.id)}
                  >
                    <span className="min-w-0 truncate">{k.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function SidebarAgentInjectsSection({ onPresetApplied }: { onPresetApplied?: () => void }) {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const busy = usePmChatStore((s) => s.busy);
  const injects = usePmChatStore((s) => s.injectCommands);
  const toggle = usePmChatStore((s) => s.toggleInjectCommand);
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem("pm-chat-next.sidebar.agentInjectsOpen") !== "0";
    } catch {
      return true;
    }
  });

  const persistOpen = (next: boolean) => {
    setOpen(next);
    try {
      localStorage.setItem("pm-chat-next.sidebar.agentInjectsOpen", next ? "1" : "0");
    } catch {
      /* */
    }
  };

  return (
    <div className="border-t border-slate-200 dark:border-surface-mute">
      <button
        type="button"
        className="flex w-full items-center gap-1.5 px-2 py-1.5 text-left text-[14px] font-semibold leading-snug tracking-wide text-slate-500 uppercase transition-colors hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-surface-mute/50"
        aria-expanded={open}
        onClick={() => persistOpen(!open)}
      >
        <span className="flex w-5 flex-shrink-0 justify-center text-sm text-slate-500" aria-hidden>
          {open ? "\u25BC" : "\u25B6"}
        </span>
        <span className="truncate normal-case">{t("qaAgentInjectsSection")}</span>
      </button>
      {open ? (
        <div className="border-t border-slate-200/70 px-2 pb-2.5 pt-2 dark:border-surface-mute/50">
          {injects.length === 0 ? (
            <span className="text-xs text-slate-400">{t("qaNoAgentInjects")}</span>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {injects.map((cmd) => {
                const on = !!cmd.active;
                return (
                  <button
                    key={cmd.id}
                    type="button"
                    className={`inline-flex max-w-full items-center gap-1 rounded border px-2 py-1 text-left text-xs transition-colors disabled:pointer-events-none disabled:opacity-40 ${
                      on
                        ? "border-violet-400 bg-violet-100 text-violet-900 dark:border-violet-400/70 dark:bg-violet-950/50 dark:text-violet-100"
                        : "border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200 dark:border-slate-600 dark:bg-surface-dimmed dark:text-slate-100 dark:hover:bg-surface-mute"
                    }`}
                    title={cmd.description?.trim() || cmd.label}
                    disabled={busy}
                    aria-pressed={on}
                    onClick={() => {
                      void toggle(cmd.id);
                      onPresetApplied?.();
                    }}
                  >
                    <span className="min-w-0 truncate">{cmd.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

const SIDEBAR_WIDTH_LS = "pm-chat-next.sidebar.width";
const DEFAULT_SIDEBAR_WIDTH = 350; // pinned sidebar default; hover peek is 200px in CSS
const MIN_SIDEBAR_WIDTH = 200;
const MAX_SIDEBAR_WIDTH = 380;
/** Transcript column kept visible when the pinned sidebar is open in a narrow shell. */
const CHAT_COLUMN_MIN_PX = 240;

function sidebarWidthCap(shellWidth: number): number {
  if (shellWidth <= 0) return MAX_SIDEBAR_WIDTH;
  const reserve = Math.min(CHAT_COLUMN_MIN_PX, Math.floor(shellWidth * 0.58));
  return Math.min(MAX_SIDEBAR_WIDTH, Math.max(0, shellWidth - reserve));
}
const SIDEBAR_INNER_SPLIT_LS = "pm-chat-next.sidebar.sessionsSplitPercent";
const DEFAULT_SIDEBAR_INNER_SPLIT = 55;
const MIN_SIDEBAR_PANE_PERCENT = 20;

function readSidebarWidth(): number {
  try {
    const raw = localStorage.getItem(SIDEBAR_WIDTH_LS);
    if (!raw) return DEFAULT_SIDEBAR_WIDTH;
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n)) return DEFAULT_SIDEBAR_WIDTH;
    return Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, n));
  } catch {
    return DEFAULT_SIDEBAR_WIDTH;
  }
}

function clampSidebarInnerSplit(value: number): number {
  return Math.min(100 - MIN_SIDEBAR_PANE_PERCENT, Math.max(MIN_SIDEBAR_PANE_PERCENT, value));
}

function readSidebarInnerSplit(): number {
  try {
    const raw = localStorage.getItem(SIDEBAR_INNER_SPLIT_LS);
    if (!raw) return DEFAULT_SIDEBAR_INNER_SPLIT;
    const value = Number.parseFloat(raw);
    return Number.isFinite(value) ? clampSidebarInnerSplit(value) : DEFAULT_SIDEBAR_INNER_SPLIT;
  } catch {
    return DEFAULT_SIDEBAR_INNER_SPLIT;
  }
}

export type PastSessionsSidebarProps = {
  currentSessionId: string;
  variant?: "permanent" | "overlay";
  onPresetApplied?: () => void;
  onClose?: () => void;
  auth?: PixlwizAuthPayload | null;
};

export function PastSessionsSidebar({ currentSessionId, variant = "permanent", onPresetApplied, onClose, auth = null }: PastSessionsSidebarProps) {
  const navigate = useNavigate();
  const togglePastSessions = usePmChatStore((s) => s.togglePastSessions);
  const pixlwizAuthEnabled = usePmChatStore((s) => s.embedFeatures.pixlwizAuth);
  const sidebarTools = usePmChatStore((s) => s.embedFeatures.sidebarTools);
  const [rows, setRows] = useState<ChatSessionMeta[]>([]);
  const [width, setWidth] = useState(readSidebarWidth);
  const [shellWidth, setShellWidth] = useState(0);
  const [innerSplit, setInnerSplit] = useState(readSidebarInnerSplit);
  const asideRef = useRef<HTMLElement>(null);
  const shellWidthRef = useRef(0);
  const innerSplitRef = useRef<HTMLDivElement>(null);
  const isOverlay = variant === "overlay";
  const widthCap = isOverlay || shellWidth <= 0 ? MAX_SIDEBAR_WIDTH : sidebarWidthCap(shellWidth);
  const renderedWidth = Math.min(width, widthCap);

  useLayoutEffect(() => {
    if (isOverlay) return;
    const parent = asideRef.current?.parentElement;
    if (!parent) return;
    const measure = () => {
      const next = parent.getBoundingClientRect().width;
      shellWidthRef.current = next;
      setShellWidth(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [isOverlay]);

  const refresh = useCallback(() => {
    void listChatSessionsMeta().then(setRows);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    return subscribeChatSessionsChanged(refresh);
  }, [refresh]);

  const onDelete = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    void (async () => {
      await deleteChatSession(id);
      if (id === currentSessionId) {
        void navigate({ to: "/chat/$sessionId", params: { sessionId: crypto.randomUUID() } });
      }
      refresh();
    })();
  };

  const onResizePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startCap = sidebarWidthCap(shellWidthRef.current);
    const startShown = Math.min(width, startCap);
    let lastW = width;
    const move = (ev: PointerEvent) => {
      const capNow = sidebarWidthCap(shellWidthRef.current);
      const floor = Math.min(MIN_SIDEBAR_WIDTH, capNow);
      const shown = Math.min(capNow, Math.max(floor, startShown + (ev.clientX - startX)));
      if (shown < capNow) lastW = shown;
      else lastW = Math.min(MAX_SIDEBAR_WIDTH, Math.max(MIN_SIDEBAR_WIDTH, Math.max(width, shown)));
      setWidth(lastW);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      try {
        localStorage.setItem(SIDEBAR_WIDTH_LS, String(lastW));
      } catch {
        /* */
      }
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    };
    document.body.style.cursor = "ew-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }, [width]);

  const onInnerSplitPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const container = innerSplitRef.current;
    if (!container) return;
    e.preventDefault();
    let last = innerSplit;
    const move = (ev: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.height <= 0) return;
      last = clampSidebarInnerSplit(((ev.clientY - rect.top) / rect.height) * 100);
      setInnerSplit(last);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      try {
        localStorage.setItem(SIDEBAR_INNER_SPLIT_LS, String(last));
      } catch {
        /* */
      }
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    };
    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }, [innerSplit]);

  const adjustInnerSplit = useCallback((delta: number) => {
    setInnerSplit((current) => {
      const next = clampSidebarInnerSplit(current + delta);
      try {
        localStorage.setItem(SIDEBAR_INNER_SPLIT_LS, String(next));
      } catch {
        /* */
      }
      return next;
    });
  }, []);

  return (
    <aside
      ref={asideRef}
      className={`pm-past-sessions-sidebar relative flex min-h-0 shrink-0 flex-col self-stretch border-r border-[var(--pm-chat-border)] bg-[var(--pm-chat-shell)] dark:border-[var(--pm-chat-border)] dark:bg-[var(--pm-chat-shell)] ${
        isOverlay ? "h-full w-full rounded-r-2xl p-4 shadow-2xl shadow-slate-950/20 backdrop-blur-xl dark:shadow-black/45" : ""
      }`}
      style={{ width: isOverlay ? "100%" : renderedWidth, maxWidth: isOverlay ? undefined : "100%" }}
      aria-label={t("pastSessionsAria")}
    >
      {/* Resize handle */}
      {!isOverlay ? (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sidebar"
          className="group absolute top-0 right-0 z-10 flex h-full w-3 cursor-ew-resize touch-none items-center justify-end"
          onPointerDown={onResizePointerDown}
        >
          <span className="mr-0.5 h-8 w-0.5 rounded-full bg-slate-300 transition-colors group-hover:bg-violet-400 dark:bg-slate-600 dark:group-hover:bg-violet-500" />
        </div>
      ) : null}
      <div className="flex shrink-0 items-center gap-1 border-b border-slate-200 px-1.5 py-1 dark:border-surface-mute">
        {pixlwizAuthEnabled ? (
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <PixlwizStatusDot auth={auth} />
            <PixlwizCreditBadge auth={auth} />
          </div>
        ) : (
          <div className="min-w-0 flex-1" />
        )}
        <button
          type="button"
          className="pm-icon-btn shrink-0"
          title={onClose || !isOverlay ? t("pastSessionsCollapseTip") : t("btnPastSessionsShow")}
          aria-label={onClose || !isOverlay ? t("pastSessionsCollapseTip") : t("btnPastSessionsShow")}
          onClick={() => (onClose ? onClose() : togglePastSessions())}
        >
          {isOverlay && !onClose ? <IconPastSessions /> : <IconChevLeft />}
        </button>
      </div>
      {/* New + search — same row, search right-aligned */}
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          className="min-w-0 flex-1 truncate rounded-md border border-transparent px-1.5 py-1.5 text-left text-[14px] font-medium leading-snug text-slate-700 transition-colors hover:bg-slate-100/75 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-surface-dimmed/70 dark:hover:text-slate-50"
          title={t("pastSessionsNewTip")}
          onClick={() => {
            onClose?.();
            void navigate({ to: "/chat/$sessionId", params: { sessionId: crypto.randomUUID() } });
          }}
        >
          {t("pastSessionsNew")}
        </button>
        <button
          type="button"
          className="pm-icon-btn shrink-0"
          title={t("chatSearchOpenTip")}
          aria-label={t("chatSearchOpenTip")}
          onClick={() => {
            onClose?.();
            openChatSearch();
          }}
        >
          <IconSearch />
        </button>
      </div>
      <div
        ref={innerSplitRef}
        className={sidebarTools ? "grid min-h-0 flex-1" : "flex min-h-0 flex-1 flex-col"}
        style={
          sidebarTools
            ? { gridTemplateRows: `minmax(0, ${innerSplit}fr) 7px minmax(0, ${100 - innerSplit}fr)` }
            : undefined
        }
      >
        {/* Sessions list */}
        <nav className="pm-scroll flex min-h-0 flex-col overflow-y-auto p-1">
          {rows.length === 0 ? (
            <p className="px-1 py-1 text-center text-[14px] leading-snug text-slate-500 dark:text-slate-500">{t("pastSessionsEmpty")}</p>
          ) : (
            rows.map((s) => {
              const active = s.id === currentSessionId;
              return (
                <div key={s.id} className="group relative">
                  <Link
                    to="/chat/$sessionId"
                    params={{ sessionId: s.id }}
                    onClick={() => {
                      if (s.id === currentSessionId) usePmChatStore.getState().bumpSessionHydrate();
                      onClose?.();
                    }}
                    className={`block truncate rounded-md border px-1.5 py-1.5 pr-6 text-left text-[14px] leading-snug transition-colors ${
                      active
                        ? "border-blue-400/45 bg-blue-50 font-semibold text-slate-950 shadow-sm dark:border-blue-500/35 dark:bg-blue-950/45 dark:text-slate-50"
                        : "border-transparent font-normal text-slate-700 hover:bg-slate-100/75 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-surface-dimmed/70 dark:hover:text-slate-50"
                    }`}
                    title={s.title}
                  >
                    {s.title || s.id}
                  </Link>
                  <button
                    type="button"
                    className="absolute top-1/2 right-1 z-10 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-slate-400 opacity-60 hover:text-slate-700 group-hover:opacity-100 dark:hover:text-slate-200"
                    title={t("pastSessionsDeleteTip")}
                    aria-label={t("pastSessionsDeleteTip")}
                    onMouseDown={(ev) => {
                      ev.preventDefault();
                      ev.stopPropagation();
                    }}
                    onClick={(ev) => onDelete(ev, s.id)}
                  >
                    <span className="text-sm leading-none" aria-hidden>
                      ×
                    </span>
                  </button>
                </div>
              );
            })
          )}
        </nav>
        {sidebarTools ? (
          <>
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize sessions and presets"
              aria-valuemin={MIN_SIDEBAR_PANE_PERCENT}
              aria-valuemax={100 - MIN_SIDEBAR_PANE_PERCENT}
              aria-valuenow={Math.round(innerSplit)}
              tabIndex={0}
              className="group flex cursor-row-resize touch-none items-center border-y border-slate-200 bg-slate-100/60 outline-none hover:bg-violet-100/70 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-violet-500 dark:border-surface-mute dark:bg-surface-dimmed/45 dark:hover:bg-violet-950/35"
              onPointerDown={onInnerSplitPointerDown}
              onKeyDown={(ev) => {
                if (ev.key === "ArrowUp") {
                  ev.preventDefault();
                  adjustInnerSplit(-2);
                } else if (ev.key === "ArrowDown") {
                  ev.preventDefault();
                  adjustInnerSplit(2);
                } else if (ev.key === "Home") {
                  ev.preventDefault();
                  adjustInnerSplit(MIN_SIDEBAR_PANE_PERCENT - innerSplit);
                } else if (ev.key === "End") {
                  ev.preventDefault();
                  adjustInnerSplit(100 - MIN_SIDEBAR_PANE_PERCENT - innerSplit);
                }
              }}
            >
              <span className="mx-auto h-0.5 w-8 rounded-full bg-slate-300 transition-colors group-hover:bg-violet-400 dark:bg-slate-600 dark:group-hover:bg-violet-500" />
            </div>
            <div className="pm-scroll min-h-0 overflow-y-auto">
              {isChromeChatHost() ? <SidebarChromePromptSection onPresetApplied={onPresetApplied} /> : <SidebarPresetsSection onPresetApplied={onPresetApplied} />}
              {isChromeChatHost() ? null : <SidebarVideoStylesSection onPresetApplied={onPresetApplied} />}
              <SidebarAgentInjectsSection onPresetApplied={onPresetApplied} />
            </div>
          </>
        ) : null}
      </div>
    </aside>
  );
}