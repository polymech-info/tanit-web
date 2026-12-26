import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { Select, type SelectOption } from "@pm/shared/components/Select";
import { pixlwizSessionState, type PixlwizAuthPayload } from "@pm/shared/web/hostBridge";
import { getColorSchemeDark, subscribeColorScheme, toggleColorScheme } from "@pm/shared/theme/colorScheme";
import { copyTextToClipboard } from "./textUtils";
import { getChromeHostLink, getChromeResuming, isChromeChatHost, subscribeChromeHostLink } from "./chatHost";
import { hasWebProviderHost, postHost } from "./hostBridge";
import { t } from "./i18n.js";
import { buildTranscriptMarkdown, collectTranscriptReportArtifacts } from "./chatTurnFormat";
import { ReportAiDialog } from "./ReportAiDialog";
import { useChatRootCompact } from "./chatLayout";
import { computeFilmstripShown, usePmChatStore } from "./pmChatStore";
import {
  IconBrain,
  IconBot,
  IconFilmstrip,
  IconMenu,
  IconMoon,
  IconPanelExpand,
  IconPastSessions,
  IconSettings,
  IconStop,
  IconSun,
  IconTrash,
} from "./svgIcons";

const CHAT_TOOLBAR_COMPACT_BREAKPOINT_PX = 440;

/** Format a USD dollar amount compactly: "$0.0042", "$1.234", "$12.34". */
function fmtUsd(v: number): string {
  if (v < 0.01) return `$${v.toFixed(4)}`;
  if (v < 10)   return `$${v.toFixed(3)}`;
  return `$${v.toFixed(2)}`;
}

/** Inline spend/budget badge next to the auth dot. Hidden until first fetch. */
export function PixlwizCreditBadge({ auth }: { auth: PixlwizAuthPayload | null }) {
  const credit = usePmChatStore((s) => s.pixlwizCredit);
  const devNoWebview = typeof window !== "undefined" && !window.chrome?.webview;
  if ((auth || isChromeChatHost() || !devNoWebview) && pixlwizSessionState(auth) !== "active") return null;

  if (!credit && devNoWebview && !isChromeChatHost()) {
    return (
      <span
        className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums leading-none bg-slate-200/50 text-slate-400 dark:bg-slate-700/30 dark:text-slate-500"
        title={t("creditDevTitle")}
      >
        $?.?? / $?
      </span>
    );
  }

  if (!credit) {
    if (isChromeChatHost()) return null;
    return (
      <span className="shrink-0 font-mono text-[10px] tabular-nums leading-none text-slate-400 dark:text-slate-500">
        -
      </span>
    );
  }
  if (credit.prepaid) return null;
  const spentLabel = fmtUsd(credit.spend);
  const maxLabel   = credit.max !== null ? fmtUsd(credit.max) : "\u221E";
  const balance = credit.remaining === null ? null : t("budgetLeft", { amount: fmtUsd(credit.remaining) });
  const spent = t("creditSpentOf", { spent: spentLabel, max: maxLabel });
  const title = balance ? `${balance} · ${spent}` : spent;
  const nearLimit = credit.prepaid ? (credit.remaining ?? 1) <= 0
    : credit.max !== null && credit.max > 0 && credit.spend / credit.max > 0.85;
  return (
    <span
      className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] tabular-nums leading-none ${
        nearLimit
          ? "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
          : "bg-slate-200/70 text-slate-500 dark:bg-slate-700/50 dark:text-slate-400"
      }`}
      title={title}
      aria-label={title}
    >
      {balance ?? `${spentLabel} / ${maxLabel}`}
    </span>
  );
}

function ChatPresetSelect() {
  const presets = usePmChatStore((s) => s.chatPresets);
  const selected = usePmChatStore((s) => s.selectedChatPresetId);
  const setSelected = usePmChatStore((s) => s.setSelectedChatPresetId);
  const refresh = usePmChatStore((s) => s.refreshChatPresets);
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const options = useMemo<SelectOption[]>(() => {
    const rows: SelectOption[] = [];
    for (const p of presets) {
      const id = String(p.id || p.name || "");
      if (!id) continue;
      rows.push({ value: id, label: p.name || id });
    }
    return rows;
  }, [presets, i18nRev]);

  const selectedExists = !!selected && presets.some((p) => String(p.id || p.name || "") === selected);
  const value = selectedExists ? selected : "";

  return (
    <div className="shrink-0" title={t("chatPresetTip")}>
      <Select
        value={value}
        onChange={setSelected}
        options={options}
        placeholder={t("chatPresetDefault")}
        searchable={false}
        order="alpha"
        size="sm"
        className="max-w-[10rem] shrink-0"
      />
    </div>
  );
}

function postPixlwizLogin() {
  postHost({ kind: "pixlwizLogin" });
}

function PixlwizLoginDotButton({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="inline-flex shrink-0 cursor-pointer items-center rounded-full p-0.5 hover:opacity-90"
      title={title}
      aria-label={title}
      onClick={postPixlwizLogin}
    >
      {children}
    </button>
  );
}

/** Colored dot only; titles / aria carry full status (no user id in UI). */
export function PixlwizStatusDot({ auth }: { auth: PixlwizAuthPayload | null }) {
  const chromeLink = useSyncExternalStore(subscribeChromeHostLink, getChromeHostLink, () => "disconnected" as const);
  const chromeResuming = useSyncExternalStore(subscribeChromeHostLink, getChromeResuming, () => false);
  const state = pixlwizSessionState(auth);
  const pending = state === "refreshing" ? t("pixlwizAuthRefreshing")
    : state === "offline" ? t("pixlwizAuthOffline") : "";
  if (isChromeChatHost()) {
    const connected = chromeLink === "connected";
    const title = connected ? "Connected" : chromeResuming ? "Reconnecting" : "Disconnected";
    const account = auth?.read_error === "server_down" ? t("serverUnavailable")
      : !auth ? t("pixlwizAuthWaiting")
      : !auth.read_ok ? t("accountUnavailable")
      : pending ? pending
      : state === "active" ? t("pixlwizAuthSignedInToken")
      : state === "reauth_required" ? `${t("pixlwizAuthReauth")} · ${t("desktopSignIn")}`
      : t("desktopSignIn");
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 text-[10px]" title={connected ? `${title} · ${account}` : title}>
        <span
          className={connected
            ? "inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500 shadow-sm ring-2 ring-emerald-700/35 dark:bg-emerald-400 dark:ring-emerald-300/30"
            : "inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-slate-400 ring-2 ring-slate-500/25 dark:bg-slate-500 dark:ring-slate-400/20"}
          aria-label={title}
        />
        {connected ? account : title}
      </span>
    );
  }

  const devNoWebview = typeof window !== "undefined" && !window.chrome?.webview;

  if (!auth && devNoWebview) {
    return (
      <span
        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-slate-400/55 ring-2 ring-slate-400/25 dark:bg-slate-500/55 dark:ring-slate-500/30"
        title={t("pixlwizPillDevTitle")}
        aria-label={t("pixlwizPillDevAria")}
      />
    );
  }

  if (auth?.read_ok === false) {
    const title = auth.read_error ? `${t("pixlwizAuthReadError", { message: auth.read_error })} — ${t("pixlwizAuthLoginTip")}`
      : t("accountUnavailable");
    return (
      <PixlwizLoginDotButton title={title}>
        <span
          className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-red-500 shadow-sm ring-2 ring-red-900/40 dark:bg-red-400 dark:ring-red-300/35"
          aria-hidden
        />
      </PixlwizLoginDotButton>
    );
  }

  if (!auth || auth.read_ok === undefined) {
    return (
      <span
        className="inline-block h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-slate-400/70 ring-2 ring-slate-300/30 dark:bg-slate-500/70 dark:ring-slate-400/25"
        aria-label={t("pixlwizAuthWaiting")}
        title={t("pixlwizAuthWaiting")}
      />
    );
  }

  if (pending) {
    return (
      <span
        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500 ring-2 ring-amber-800/35 dark:bg-amber-400 dark:ring-amber-200/25"
        title={pending}
        aria-label={pending}
      />
    );
  }

  if (state === "active") {
    const id = auth.app_user_id || auth.zitadel_sub;
    const title = id ? `${t("pixlwizPillInTitle")} ${id}` : t("pixlwizAuthSignedInToken");
    return (
      <span
        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500 shadow-sm ring-2 ring-emerald-700/35 dark:bg-emerald-400 dark:ring-emerald-300/30"
        title={title.trim()}
        aria-label={title.trim()}
      />
    );
  }

  if (state === "reauth_required" || (!auth.session_state && auth.oauth_file_present)) {
    const title = state === "reauth_required" ? t("pixlwizAuthReauth")
      : `${t("pixlwizAuthFileNoToken")} — ${t("pixlwizAuthLoginTip")}`;
    return (
      <PixlwizLoginDotButton title={title}>
        <span
          className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500 shadow-sm ring-2 ring-amber-800/35 dark:bg-amber-400 dark:ring-amber-200/25"
          aria-hidden
        />
      </PixlwizLoginDotButton>
    );
  }

  return (
    <PixlwizLoginDotButton title={t("pixlwizAuthSignedOut")}>
      <span
        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500 shadow-sm ring-2 ring-rose-900/35 dark:bg-rose-400 dark:ring-rose-200/25"
        aria-hidden
      />
    </PixlwizLoginDotButton>
  );
}

export type ChatToolbarProps = {
  chromeAuth?: PixlwizAuthPayload | null;
  /** When false, hide Pixlwiz preset; other toolbar actions stay. */
  pixlwizAuthEnabled: boolean;
};

function ToolCallsToggleButton() {
  const showToolCalls = usePmChatStore((s) => s.showToolCalls);
  const toggleShowToolCalls = usePmChatStore((s) => s.toggleShowToolCalls);
  return (
    <button
      type="button"
      id="pm-tool-calls-toggle"
      className={`pm-icon-btn${showToolCalls ? " text-violet-600 dark:text-violet-300" : ""}`}
      title={showToolCalls ? t("toolCallsToggleHintOn") : t("toolCallsToggleHintOff")}
      aria-pressed={showToolCalls}
      onClick={() => toggleShowToolCalls()}
    >
      <span className="sr-only">{t("toolCallsToggleLabel")}</span>
      <IconBot />
    </button>
  );
}

function FilmstripToggleButton() {
  const enabled = usePmChatStore((s) => s.embedFeatures.filmstrip);
  const filmstripShown = usePmChatStore((s) => computeFilmstripShown(s));
  const toggleFilmstrip = usePmChatStore((s) => s.toggleFilmstrip);
  if (!enabled) return null;
  return (
    <button
      type="button"
      id="pm-filmstrip-toggle"
      className={`pm-icon-btn${filmstripShown ? " text-violet-600 dark:text-violet-300" : ""}`}
      title={filmstripShown ? t("filmstripHide") : t("filmstripShow")}
      aria-pressed={filmstripShown}
      onClick={() => toggleFilmstrip()}
    >
      <span className="sr-only">{filmstripShown ? t("filmstripHide") : t("filmstripShow")}</span>
      <IconFilmstrip off={!filmstripShown} />
    </button>
  );
}

function PastSessionsToggleButton() {
  const enabled = usePmChatStore((s) => s.embedFeatures.pastSessions);
  const pastSessionsOpen = usePmChatStore((s) => s.pastSessionsOpen);
  const sidebarDrawerOpen = usePmChatStore((s) => s.sidebarDrawerOpen);
  const togglePastSessions = usePmChatStore((s) => s.togglePastSessions);
  const toggleSidebarDrawer = usePmChatStore((s) => s.toggleSidebarDrawer);
  const compact = useChatRootCompact();
  if (!enabled) return null;
  const open = compact ? sidebarDrawerOpen : pastSessionsOpen;
  return (
    <button
      type="button"
      id="pm-past-sessions"
      className={`pm-icon-btn${open ? " text-blue-600 dark:text-blue-300" : ""}`}
      title={open ? t("btnPastSessionsHide") : t("btnPastSessionsShow")}
      aria-pressed={open}
      onClick={() => (compact ? toggleSidebarDrawer() : togglePastSessions())}
    >
      <span className="sr-only">{open ? t("btnPastSessionsHide") : t("btnPastSessionsShow")}</span>
      <IconPastSessions />
    </button>
  );
}

function openSelectedPresetSettings() {
  const id = usePmChatStore.getState().selectedChatPresetId;
  const section = id ? `chat?preset=${encodeURIComponent(id)}` : "chat";
  postHost({ kind: "settings", section });
}

function ChatToolbarIconActions({ compact }: { compact: boolean }) {
  const busy = usePmChatStore((s) => s.busy);
  const clearTranscript = usePmChatStore((s) => s.clearTranscript);
  const postStop = usePmChatStore((s) => s.postStop);
  const entries = usePmChatStore((s) => s.entries);
  const plannerEnabled = usePmChatStore((s) => s.plannerEnabled);
  const setPlannerEnabled = usePmChatStore((s) => s.setPlannerEnabled);
  const reportAi = usePmChatStore((s) => s.embedFeatures.reportAi);
  const [moreOpen, setMoreOpen] = useState(false);
  const [morePos, setMorePos] = useState<{ right: number; bottom: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMoreOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  const colorDark = useSyncExternalStore(subscribeColorScheme, getColorSchemeDark, () => false);

  const copyTranscript = useCallback(() => {
    if (!entries.length) return;
    void copyTextToClipboard(buildTranscriptMarkdown(entries)).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }, () => {});
  }, [entries]);

  const openReport = useCallback(() => {
    if (!entries.length) return;
    setReportOpen(true);
  }, [entries.length]);

  const copyIcon = copied ? (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d="M20 6L9 17l-5-5" />
    </svg>
  ) : (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
    </svg>
  );

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-1.5 gap-y-0.5">
      {reportAi && reportOpen ? (
        <ReportAiDialog
          text={`Chat transcript\n\n${buildTranscriptMarkdown(entries, { includeUsage: false, stripPaths: true })}`}
          files={collectTranscriptReportArtifacts(entries)}
          onClose={() => setReportOpen(false)}
        />
      ) : null}
      {/* Always visible: Stop */}
      <button
        type="button"
        id="pm-stop"
        className={`pm-icon-btn${busy ? " text-red-500 dark:text-red-400" : ""}`}
        title={t("btnStop")}
        onClick={() => postStop()}
      >
        <span className="sr-only">{t("btnStop")}</span>
        <IconStop />
      </button>

      {/* Always visible: Copy transcript */}
      <button
        type="button"
        id="pm-copy-md"
        className={`pm-icon-btn${copied ? " text-emerald-600 dark:text-emerald-400" : ""}${!entries.length ? " opacity-40" : ""}`}
        title={copied ? t("copyTranscriptDone") : t("copyTranscriptTip")}
        disabled={!entries.length}
        onClick={copyTranscript}
      >
        <span className="sr-only">{copied ? t("copyTranscriptDone") : t("copyTranscriptTip")}</span>
        {copyIcon}
      </button>

      {reportAi ? (
        <button
          type="button"
          id="pm-report-chat"
          className={`pm-icon-btn${!entries.length ? " opacity-40" : ""}`}
          title={t("reportTranscriptTip")}
          disabled={!entries.length}
          onClick={openReport}
        >
          <span className="sr-only">{t("reportTranscriptTip")}</span>
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
            <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
            <path d="M4 22V15" />
          </svg>
        </button>
      ) : null}

      <ToolCallsToggleButton />
      <FilmstripToggleButton />
      <PastSessionsToggleButton />

      {/* Collapsible icons — hidden when compact */}
      {!compact ? (
        <div className="flex items-center gap-x-1.5">
          {hasWebProviderHost() ? (
            <button
              type="button"
              id="pm-toggle-filetree"
              className="pm-icon-btn"
              title={t("btnExplorerTip")}
              onClick={() => postHost({ kind: "toggleFileTree" })}
            >
              <span className="sr-only">{t("btnExplorer")}</span>
              <IconPanelExpand />
            </button>
          ) : null}
          <button
            type="button"
            id="pm-theme"
            className="pm-icon-btn"
            title={colorDark ? t("btnThemeToLight") : t("btnThemeToDark")}
            onClick={() => toggleColorScheme()}
          >
            <span className="sr-only">{colorDark ? t("btnThemeToLight") : t("btnThemeToDark")}</span>
            {colorDark ? <IconSun /> : <IconMoon />}
          </button>
          <button
            type="button"
            id="pm-settings"
            className="pm-icon-btn"
            title={t("btnProviderTip")}
            onClick={() => openSelectedPresetSettings()}
          >
            <span className="sr-only">{t("btnProvider")}</span>
            <IconSettings />
          </button>
          <button
            type="button"
            id="pm-clear"
            className="pm-icon-btn"
            title={t("btnClearTip")}
            onClick={() => clearTranscript()}
          >
            <span className="sr-only">{t("btnClear")}</span>
            <IconTrash />
          </button>
          {/* Planner — brain icon */}
          <button
            type="button"
            id="pm-planner"
            className={`pm-icon-btn${plannerEnabled ? " text-violet-600 dark:text-violet-300" : ""}`}
            title={plannerEnabled ? "Planner on — click to disable" : "Planner off — click to enable"}
            aria-pressed={plannerEnabled}
            onClick={() => void setPlannerEnabled(!plannerEnabled)}
          >
            <span className="sr-only">Toggle planner</span>
            <IconBrain />
          </button>
        </div>
      ) : null}

      {/* Always visible: Hamburger (collapses everything above when compact) */}
      <div className={compact ? "relative" : "relative hidden"}>
        <button
          type="button"
          className="pm-icon-btn"
          title="More chat actions"
          aria-expanded={moreOpen}
          onClick={(e) => {
            if (moreOpen) {
              setMoreOpen(false);
              return;
            }
            const r = e.currentTarget.getBoundingClientRect();
            setMorePos({
              right: Math.max(6, window.innerWidth - r.right),
              bottom: Math.max(6, window.innerHeight - r.top + 4),
            });
            setMoreOpen(true);
          }}
        >
          <span className="sr-only">More chat actions</span>
          <IconMenu />
        </button>
        {moreOpen ? (
          <>
            <div className="fixed inset-0 z-[9998]" onClick={() => setMoreOpen(false)} aria-hidden />
            <div
              className="fixed z-[9999] flex min-w-[9rem] flex-col gap-1 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-surface-dark"
              style={{ right: morePos?.right ?? 8, bottom: morePos?.bottom ?? 36 }}
            >
              {hasWebProviderHost() ? (
                <button type="button" className="pm-toolbar-menu-item" onClick={() => { postHost({ kind: "toggleFileTree" }); setMoreOpen(false); }}>
                  <IconPanelExpand /> Show Explorer
                </button>
              ) : null}
              <button type="button" className="pm-toolbar-menu-item" onClick={() => { toggleColorScheme(); setMoreOpen(false); }}>
                {colorDark ? <IconSun /> : <IconMoon />} {colorDark ? t("btnThemeToLight") : t("btnThemeToDark")}
              </button>
              <button type="button" className="pm-toolbar-menu-item" onClick={() => { openSelectedPresetSettings(); setMoreOpen(false); }}>
                <IconSettings /> {t("btnProvider")}
              </button>
              <button type="button" className="pm-toolbar-menu-item" onClick={() => { clearTranscript(); setMoreOpen(false); }}>
                <IconTrash /> Clear
              </button>
              <div className="my-1 h-px bg-slate-200 dark:bg-slate-700" />
              <button
                type="button"
                className="pm-toolbar-menu-item"
                onClick={() => { void setPlannerEnabled(!plannerEnabled); setMoreOpen(false); }}
              >
                <IconBrain /> {plannerEnabled ? "Planner on" : "Planner off"}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

export function ChatToolbar({ pixlwizAuthEnabled, chromeAuth }: ChatToolbarProps) {
  const i18nRev = usePmChatStore((s) => s.i18nRev);
  void i18nRev;
  const [compact, setCompact] = useState(false);
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      setCompact(entry.contentRect.width < CHAT_TOOLBAR_COMPACT_BREAKPOINT_PX);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={toolbarRef}
      className="flex shrink-0 flex-wrap items-center gap-2 bg-slate-50/90 px-2 py-1.5 text-[13px] text-slate-600 dark:bg-surface-dark/95 dark:text-slate-400"
      role="region"
      aria-label={t("chatToolbarAria")}
    >
      <div className="flex shrink-0 items-center gap-x-2">
        {pixlwizAuthEnabled ? <ChatPresetSelect /> : null}
      </div>
      {pixlwizAuthEnabled && chromeAuth !== undefined && (isChromeChatHost() || chromeAuth) ? (
        <div className="flex flex-wrap items-center gap-2">
          <PixlwizStatusDot auth={chromeAuth} />
          <PixlwizCreditBadge auth={chromeAuth} />
        </div>
      ) : null}
      <div className="ml-auto flex min-w-0 shrink-0 items-center gap-x-2 gap-y-0.5">
        <ChatToolbarIconActions compact={compact} />
      </div>
    </div>
  );
}
