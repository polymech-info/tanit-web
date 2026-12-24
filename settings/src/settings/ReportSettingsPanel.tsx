import { useEffect, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { formatT, useT } from "@/i18n/I18nContext";
import { SettingsRpcError } from "@pm/shared/settings/backupErrors";
import { settingsLog } from "@pm/shared/settings/hostRpc";

type ReportStatus =
  | { id: "draftFailed" | "signInStarted" | "signInFailed" | "needLogin" | "notCreated" | "opened" | "openedPlain" | "createFailed"; detail?: string }
  | null;

type ReportDraft = {
  text?: string;
  comment?: string;
  files?: string[];
};

type ReportResult = {
  url?: string;
  title?: string;
  uploadErrors?: string[];
};

type NativePathPickReply = {
  cancelled?: boolean;
  path?: string;
};

function reportNonce(): string {
  const hash = window.location.hash;
  const queryStart = hash.indexOf("?");
  if (queryStart < 0) return "";
  return new URLSearchParams(hash.slice(queryStart + 1)).get("r") || "";
}

function leafName(path: string): string {
  const parts = path.split(/[/\\]/);
  return parts[parts.length - 1] || path;
}

export function ReportSettingsPanel({
  rpc,
  hostPost,
}: {
  rpc: <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;
  hostPost: (msg: Record<string, unknown>) => void;
}) {
  const tr = useT();
  const [text, setText] = useState("");
  const [comment, setComment] = useState("");
  const [files, setFiles] = useState<string[]>([]);
  const [includeFiles, setIncludeFiles] = useState(false);
  const [busy, setBusy] = useState(false);
  const [needLogin, setNeedLogin] = useState(false);
  const [status, setStatus] = useState<ReportStatus>(null);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    const apply = () => {
      const nonce = reportNonce();
      settingsLog("info", "report:draft-load", { hash: window.location.hash, nonce });
      if (!nonce) {
        if (cancelled) return;
        settingsLog("info", "report:draft-clear", { hash: window.location.hash });
        setText("");
        setComment("");
        setFiles([]);
        setIncludeFiles(false);
        setNeedLogin(false);
        setStatus(null);
        setUploadErrors([]);
        return;
      }
      void rpc<ReportDraft>("settingsReportDraftGet").then((draft) => {
        if (cancelled || reportNonce() !== nonce) {
          settingsLog("warn", "report:draft-stale", {
            nonce,
            current: reportNonce(),
            cancelled,
          });
          return;
        }
        const nextFiles = Array.isArray(draft.files) ? draft.files.filter((file) => file.trim()) : [];
        settingsLog("info", "report:draft-applied", {
          nonce,
          text: (draft.text || "").length,
          comment: (draft.comment || "").length,
          files: nextFiles.length,
        });
        setText(draft.text || "");
        setComment(draft.comment || "");
        setFiles(nextFiles);
        setIncludeFiles(false);
        setNeedLogin(false);
        setStatus(null);
        setUploadErrors([]);
      }, (error: unknown) => {
        settingsLog("error", "report:draft-failed", {
          nonce,
          error: error instanceof Error ? error.message : String(error),
        });
        if (!cancelled) setStatus({ id: "draftFailed" });
      });
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => {
      cancelled = true;
      window.removeEventListener("hashchange", apply);
    };
  }, [rpc]);

  async function addFile() {
    const picked = await rpc<NativePathPickReply>("settingsNativePathPick", { pickKind: "file" });
    if (picked.cancelled || !picked.path) return;
    setFiles((prev) => (prev.includes(picked.path!) ? prev : [...prev, picked.path!]));
    setIncludeFiles(true);
  }

  async function signIn() {
    setBusy(true);
    setStatus(null);
    try {
      await rpc<{ started: boolean }>("settingsPixlwizLogin", {});
      setNeedLogin(false);
      setStatus({ id: "signInStarted" });
    } catch (e) {
      setStatus({ id: "signInFailed", detail: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    const payloadFiles = includeFiles ? files : [];
    settingsLog("info", "report:send", {
      hash: window.location.hash,
      text: text.length,
      comment: comment.length,
      files: payloadFiles.length,
      listed: files.length,
      includeFiles,
    });
    setBusy(true);
    setNeedLogin(false);
    setStatus(null);
    setUploadErrors([]);
    try {
      const result = await rpc<ReportResult>("settingsCreateReport", {
        text,
        comment,
        files: payloadFiles,
      });
      const url = result.url || "";
      settingsLog(url ? "info" : "warn", "report:send-result", {
        url,
        title: result.title || "",
        uploadErrors: Array.isArray(result.uploadErrors) ? result.uploadErrors.length : 0,
      });
      if (!url) {
        setStatus({ id: "notCreated" });
        return;
      }
      hostPost({ kind: "openUrlDefault", url });
      setUploadErrors(Array.isArray(result.uploadErrors) ? result.uploadErrors : []);
      setStatus(result.title ? { id: "opened", detail: result.title } : { id: "openedPlain" });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const code = e instanceof SettingsRpcError ? e.errorDetail?.code : undefined;
      settingsLog("error", "report:send-failed", { message, code: code || "" });
      if (e instanceof SettingsRpcError && e.errorDetail?.code === "need_login") {
        setNeedLogin(true);
        setStatus({ id: "needLogin" });
        return;
      }
      setStatus({ id: "createFailed", detail: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(false);
    }
  }

  const canSend = !busy && (text.trim().length > 0 || comment.trim().length > 0 || files.length > 0);
  const statusText = !status
    ? ""
    : status.id === "draftFailed" ? tr.reportDraftFailed
    : status.id === "signInStarted" ? tr.reportSignInStarted
    : status.id === "signInFailed" ? (status.detail || tr.reportSignInFailed)
    : status.id === "needLogin" ? tr.reportNeedLogin
    : status.id === "notCreated" ? tr.reportNotCreated
    : status.id === "opened" ? formatT(tr.reportOpenedTitle, status.detail || "")
    : status.id === "openedPlain" ? tr.reportOpened
    : (status.detail || tr.reportCreateFailed);

  return (
    <div className="pm-settings-wrap">
      <section className="pm-provider-card">
        <div className="pm-row">
          <label htmlFor="pm-report-comment">{tr.reportComment}</label>
          <textarea
            id="pm-report-comment"
            rows={3}
            maxLength={4000}
            value={comment}
            disabled={busy}
            placeholder={tr.reportOptional}
            onChange={(e) => setComment(e.target.value)}
          />
        </div>
        <div className="pm-row">
          <label htmlFor="pm-report-text">{tr.reportOutput}</label>
          <textarea
            id="pm-report-text"
            rows={12}
            value={text}
            disabled={busy}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        {files.length > 0 ? (
          <div className="mt-3 flex flex-col gap-1.5">
            <label htmlFor="pm-report-include-files" className="flex items-center gap-2">
              <Checkbox
                id="pm-report-include-files"
                checked={includeFiles}
                disabled={busy}
                onCheckedChange={(value) => setIncludeFiles(value === true)}
              />
              <span>{tr.reportIncludeFiles}</span>
            </label>
            <p className="pm-row-help">{tr.reportIncludeFilesHelp}</p>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {files.map((file) => (
                <li key={file} className="flex items-center gap-2">
                  <span className="min-w-0 truncate">{leafName(file)}</span>
                  <button
                    className="btn"
                    type="button"
                    disabled={busy}
                    onClick={() => setFiles((prev) => prev.filter((item) => item !== file))}
                  >
                    {tr.reportRemove}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button className="btn" type="button" disabled={busy} onClick={() => void addFile()}>
            {tr.reportAddFile}
          </button>
          <button className="btn pm-btn-primary" type="button" disabled={!canSend} onClick={() => void send()}>
            {busy ? tr.reportSending : tr.reportSend}
          </button>
          {needLogin ? (
            <button className="btn" type="button" disabled={busy} onClick={() => void signIn()}>
              {tr.reportSignIn}
            </button>
          ) : null}
        </div>
        <p className="pm-row-help mt-2">{tr.reportPrivacy}</p>
        {statusText ? <p className="pm-row-help">{statusText}</p> : null}
        {uploadErrors.length > 0 ? (
          <ul className="pm-row-help m-0 list-disc pl-4">
            {uploadErrors.map((err) => <li key={err}>{err}</li>)}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
