import { useState } from "react";
import { isChatWebEnabled } from "@/bridge/appFeatures";
import {
  formatSessionDate,
  isLikelyImagePath,
  openChatSession,
  postPathCommand,
  thumbSrc,
  useHomeSessionData,
  type SessionArtifacts,
} from "./home-widget-shared";

interface Props {
  title?: string;
  maxItems?: number;
  showArtifacts?: boolean;
  isEditMode?: boolean;
  onPropsChange?: (props: Record<string, unknown>) => void;
}

function ArtifactChip({ path }: { path: string }) {
  const [imgFailed, setImgFailed] = useState(false);
  const name = path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || path;
  const showImg = isLikelyImagePath(path) && !imgFailed;
  return (
    <button
      type="button"
      title={path}
      onClick={() => postPathCommand("openPathInternal", path)}
      className="inline-flex max-w-[160px] items-center gap-1 truncate rounded-full border border-slate-300/45 bg-slate-200/35 px-2 py-0.5 text-xs text-slate-700 transition-colors hover:border-blue-500/40 hover:bg-blue-500/12 hover:text-blue-700 dark:border-white/12 dark:bg-white/7 dark:text-slate-300 dark:hover:border-blue-300/45 dark:hover:bg-blue-400/14 dark:hover:text-blue-200"
    >
      {showImg ? (
        <>
          <img
            src={thumbSrc(path)}
            alt=""
            draggable={false}
            onError={() => setImgFailed(true)}
            className="h-4 w-4 rounded object-cover shrink-0"
          />
          <span className="truncate">{name}</span>
        </>
      ) : (
        <span className="truncate">{name}</span>
      )}
    </button>
  );
}

export function HomeWidgetPastSessions({
  title = "Past Sessions",
  maxItems = 10,
  showArtifacts = true,
  isEditMode,
}: Props) {
  const { loading, sessions, sessionArtifacts, removeSession } = useHomeSessionData(maxItems);
  const rows = sessions.slice(0, maxItems);

  return (
    <div className="flex flex-col gap-1 p-1">
      {title && (
        <p className="px-1 pb-0.5 text-xs font-semibold uppercase tracking-wide text-neutral-500">
          {title}
        </p>
      )}
      {loading && rows.length === 0 && (
        <p className="text-sm text-neutral-400 px-2 py-4 text-center">Loading…</p>
      )}
      {!loading && rows.length === 0 && (
        <p className="text-sm text-neutral-400 px-2 py-4 text-center">
          {isChatWebEnabled() ? "No saved sessions yet." : "Chat sessions are not available in this build."}
        </p>
      )}
      {rows.map((s) => {
        const artifacts: SessionArtifacts = sessionArtifacts[s.id] ?? { files: [] };
        const shown = artifacts.files.slice(0, 4);
        return (
          <div
            key={s.id}
            className="group rounded-lg border border-slate-300/55 bg-white/80 px-3 py-2 transition-colors hover:border-sky-300/60 hover:bg-slate-100/80 dark:border-white/12 dark:bg-white/[0.04] dark:hover:border-sky-300/35 dark:hover:bg-white/[0.07]"
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isEditMode}
                onClick={() => openChatSession(s.id)}
                className="flex-1 min-w-0 text-left"
              >
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {s.title || "Chat"}
                  </span>
                  <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
                    {formatSessionDate(s.updatedAt)}
                  </span>
                </div>
              </button>
              <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                <button
                  type="button"
                  disabled={isEditMode}
                  title="Open in Chat"
                  onClick={() => openChatSession(s.id)}
                  className="rounded border border-slate-300/40 bg-white/45 p-1 text-slate-600 transition-colors hover:border-sky-300/45 hover:bg-slate-200/55 hover:text-slate-900 dark:border-white/0 dark:bg-transparent dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-100"
                >
                  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M3 8h8M8 4l4 4-4 4" />
                  </svg>
                </button>
                <button
                  type="button"
                  disabled={isEditMode}
                  title="Delete session"
                  onClick={() => void removeSession(s.id)}
                  className="rounded border border-slate-300/40 bg-white/45 p-1 text-slate-600 transition-colors hover:border-red-300/45 hover:bg-red-100/65 hover:text-red-700 dark:border-white/0 dark:bg-transparent dark:text-slate-400 dark:hover:bg-red-400/15 dark:hover:text-red-200"
                >
                  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M2 4h12M6 7v5M10 7v5M3 4l1 9h8l1-9" />
                  </svg>
                </button>
              </div>
            </div>
            {showArtifacts && shown.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {shown.map((path) => (
                  <ArtifactChip key={path} path={path} />
                ))}
                {artifacts.files.length > shown.length && (
                  <span className="self-center text-xs text-slate-500 dark:text-slate-400">
                    +{artifacts.files.length - shown.length}
                  </span>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
