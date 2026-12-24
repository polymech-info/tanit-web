import { useEffect, useRef, useState } from "react";

import { postHost } from "./hostBridge";
import { t } from "./i18n.js";
import { usePmChatStore } from "./pmChatStore";

type ReportReply = {
  id?: string | number;
  ok?: boolean;
  url?: string;
  title?: string;
  error?: string;
  needLogin?: boolean;
  uploadErrors?: string[];
};

const REPORT_TIMEOUT_MS = 180_000;

export function ReportAiDialog({
  text,
  files,
  onClose,
}: {
  text: string;
  files: string[];
  onClose: () => void;
}) {
  const appendText = usePmChatStore((s) => s.appendText);
  const [comment, setComment] = useState("");
  const [includeFiles, setIncludeFiles] = useState(false);
  const [busy, setBusy] = useState(false);
  const [needLogin, setNeedLogin] = useState(false);
  const [error, setError] = useState("");
  const idRef = useRef(`report-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const onCloseRef = useRef(onClose);
  const timerRef = useRef(0);
  onCloseRef.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy]);

  useEffect(() => {
    const onReport = (ev: Event) => {
      const detail = (ev as CustomEvent<ReportReply>).detail;
      if (!detail || String(detail.id ?? "") !== idRef.current) return;
      window.clearTimeout(timerRef.current);
      setBusy(false);
      console.info("[pm-chat] report reply", {
        ok: detail.ok,
        needLogin: detail.needLogin,
        url: detail.url || "",
        error: detail.error || "",
        uploadErrors: detail.uploadErrors?.length ?? 0,
      });
      if (detail.needLogin) {
        setNeedLogin(true);
        setError(detail.error || t("reportAiNeedLogin"));
        return;
      }
      if (!detail.ok || !detail.url) {
        setError(detail.error || t("reportAiFailed"));
        return;
      }
      const lines = [t("reportAiPosted", { url: detail.url })];
      if (detail.uploadErrors?.length) {
        lines.push(t("reportAiNotUploaded"));
        for (const item of detail.uploadErrors) lines.push(`- ${item}`);
      }
      appendText({ role: "system", text: lines.join("\n") });
      postHost({ kind: "openUrlDefault", url: detail.url });
      onCloseRef.current();
    };
    window.addEventListener("pm-ai-report", onReport);
    return () => {
      window.clearTimeout(timerRef.current);
      window.removeEventListener("pm-ai-report", onReport);
    };
  }, [appendText]);

  function send() {
    const payloadFiles = includeFiles ? files : [];
    console.info("[pm-chat] report send", {
      id: idRef.current,
      text: text.length,
      comment: comment.length,
      files: payloadFiles.length,
      listed: files.length,
    });
    setBusy(true);
    setError("");
    setNeedLogin(false);
    postHost({
      kind: "reportAiOutput",
      id: idRef.current,
      comment,
      text,
      files: payloadFiles,
    });
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setBusy((still) => {
        if (!still) return still;
        console.warn("[pm-chat] report timed out", { id: idRef.current });
        setError(t("reportAiFailed"));
        return false;
      });
    }, REPORT_TIMEOUT_MS);
  }

  return (
    <div className="pm-qa-modal fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-6" role="presentation">
      <button
        type="button"
        className="absolute inset-0 bg-slate-900/45 dark:bg-slate-950/70"
        aria-label={t("reportAiCancel")}
        onClick={() => { if (!busy) onClose(); }}
      />
      <div
        className="pm-qa-modal-panel relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xl dark:border-slate-500/60 dark:bg-slate-950"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pm-report-dialog-title"
      >
        <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-700">
          <h2 id="pm-report-dialog-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t("reportAiOutput")}
          </h2>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-4 py-3">
          <label className="flex flex-col gap-1 text-sm text-slate-700 dark:text-slate-200">
            {t("reportAiComment")}
            <textarea
              className="min-h-16 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
              maxLength={4000}
              value={comment}
              disabled={busy}
              placeholder={t("reportAiOptional")}
              onChange={(e) => setComment(e.target.value)}
            />
          </label>
          {text ? (
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-300">
              {text}
            </pre>
          ) : null}
          {files.length > 0 ? (
            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={includeFiles}
                disabled={busy}
                onChange={(e) => setIncludeFiles(e.target.checked)}
              />
              {t("reportAiIncludeFiles")}
            </label>
          ) : null}
          {error ? <p className="text-sm text-red-600 dark:text-red-400">{error}</p> : null}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-700">
          {needLogin ? (
            <button
              type="button"
              className="rounded-md px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              disabled={busy}
              onClick={() => postHost({ kind: "pixlwizLogin" })}
            >
              {t("reportAiSignIn")}
            </button>
          ) : null}
          <button
            type="button"
            className="rounded-md px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            disabled={busy}
            onClick={onClose}
          >
            {t("reportAiCancel")}
          </button>
          <button
            type="button"
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
            disabled={busy || (!text.trim() && !comment.trim() && !(includeFiles && files.length))}
            onClick={send}
          >
            {busy ? t("reportAiSending") : t("reportAiSend")}
          </button>
        </div>
      </div>
    </div>
  );
}
