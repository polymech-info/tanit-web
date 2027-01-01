import { useState } from "react";

import { openChatSearch } from "./chatSearchEvents";
import { t } from "./i18n.js";
import { IconSearch } from "./svgIcons";

export type ChatPaneTab = "chat" | "log" | "report" | "debug";

function tabClass(active: boolean): string {
  return `relative px-3 py-1.5 text-[13px] font-medium transition-colors ${
    active
      ? "text-slate-900 dark:text-slate-100 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-t after:bg-slate-700 dark:after:bg-slate-300"
      : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
  }`;
}

export function ChatPaneTabBar({
  active,
  onChange,
  showLog,
  showReport,
  showDebug,
  logLive,
  onReload,
}: {
  active: ChatPaneTab;
  onChange: (tab: ChatPaneTab) => void;
  showLog: boolean;
  showReport: boolean;
  showDebug?: boolean;
  logLive?: boolean;
  onReload?: () => Promise<unknown>;
}) {
  const [reloading, setReloading] = useState(false);
  if (!showLog && !showReport && !showDebug) return null;
  return (
    <div className="flex shrink-0 items-center gap-0 border-b border-slate-200/80 px-2 dark:border-slate-700/60">
      <button type="button" onClick={() => onChange("chat")} className={tabClass(active === "chat")}>
        {t("tabChat")}
      </button>
      {showLog ? (
        <button
          type="button"
          onClick={() => onChange("log")}
          className={`flex items-center gap-1.5 ${tabClass(active === "log")}`}
        >
          {t("tabLog")}
          {logLive ? <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" /> : null}
        </button>
      ) : null}
      {showReport ? (
        <button type="button" onClick={() => onChange("report")} className={tabClass(active === "report")}>
          {t("tabReport")}
        </button>
      ) : null}
      {showDebug ? (
        <button type="button" onClick={() => onChange("debug")} className={tabClass(active === "debug")}>
          {t("tabDebug")}
        </button>
      ) : null}
      <button
        type="button"
        className="ml-auto mr-1 inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100"
        title={t("chatSearchOpenTip")}
        aria-label={t("chatSearchOpenTip")}
        onClick={() => openChatSearch()}
      >
        <IconSearch />
      </button>
      {onReload ? (
        <button
          type="button"
          className="mr-1 inline-flex h-7 w-7 items-center justify-center rounded text-slate-500 hover:text-slate-800 disabled:opacity-50 dark:text-slate-400 dark:hover:text-slate-100"
          title={t("tabReloadAgent")}
          aria-label={t("tabReloadAgent")}
          disabled={reloading}
          onClick={() => {
            setReloading(true);
            void onReload().finally(() => setReloading(false));
          }}
        >
          <svg
            className={`h-4 w-4${reloading ? " animate-spin" : ""}`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden
          >
            <path d="M21 12a9 9 0 0 1-15.5 6.3L3 16" />
            <path d="M3 21v-5h5" />
            <path d="M3 12a9 9 0 0 1 15.5-6.3L21 8" />
            <path d="M21 3v5h-5" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}
