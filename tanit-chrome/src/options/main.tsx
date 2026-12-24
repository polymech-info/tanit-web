import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import "../popup/styles.css";

const SOURCE = "tanit-chat";
const TANIT_CLI_DIR_KEY = "tanitCliDir";

type OptionsReply = {
  ok?: boolean;
  kind?: string;
  dir?: string;
  error?: string;
  warning?: string;
  probe?: string;
  feedback?: string;
  url?: string;
};

function ask(kind: string, extra?: Record<string, unknown>): Promise<OptionsReply> {
  return chrome.runtime.sendMessage({ source: SOURCE, kind, ...extra });
}

function ServerOptions() {
  const [existing, setExisting] = useState(false);
  const [url, setUrl] = useState("http://127.0.0.1:8090");
  const [savedUrl, setSavedUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const key = useRef<HTMLInputElement>(null);
  const initialRequest = useRef<Promise<OptionsReply> | null>(null);

  useEffect(() => {
    let active = true;
    initialRequest.current ??= ask("serverOptionsGet");
    void initialRequest.current.then((reply) => {
      if (!active) return;
      if (!reply?.ok || reply.kind !== "serverOptions" || typeof reply.url !== "string") {
        setError(reply?.error || "Update the Tanit native host to configure an agent server.");
        return;
      }
      setSavedUrl(reply.url);
      setExisting(Boolean(reply.url));
      if (reply.url) setUrl(reply.url);
    }).catch(() => {
      if (active) setError("Could not read settings from the Tanit native host.");
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);

  async function saveConnection() {
    if (existing && !key.current?.value) {
      setError("Enter the serve API key for this server.");
      return;
    }
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const reply = await ask("serverOptionsSet", existing
        ? { mode: "existing", url: url.trim(), key: key.current?.value ?? "" }
        : { mode: "automatic" });
      if (!reply?.ok || reply.kind !== "serverOptions" || typeof reply.url !== "string") {
        setError(reply?.error || "The native host did not confirm the change.");
        return;
      }
      setSavedUrl(reply.url);
      if (reply.url) setUrl(reply.url);
      setStatus(reply.url ? "Connection verified and saved. Open the side panel to connect." :
        "Automatic mode saved. The saved server key has been removed.");
    } catch {
      setError("Could not reach the Tanit native host. Check your Windows installation.");
    } finally {
      if (key.current) key.current.value = "";
      setBusy(false);
    }
  }

  return (
    <fieldset className="options-server" disabled={busy}>
      <legend>Agent connection</legend>
      {savedUrl ? <p className="popup-note">Saved server: {savedUrl}</p> : null}
      <label className="options-mode">
        <input type="radio" name="agent" checked={!existing}
          onChange={() => { setExisting(false); setStatus(""); setError(""); }} />
        Automatic
      </label>
      <p className="popup-muted">Start a private Tanit agent when the side panel needs one.</p>
      <label className="options-mode">
        <input type="radio" name="agent" checked={existing}
          onChange={() => { setExisting(true); setStatus(""); setError(""); }} />
        Existing server
      </label>
      <p className="popup-muted">Use a running Tanit CLI on this PC. Close the side panel before saving.</p>
      {existing ? (
        <>
          <label htmlFor="agent-url">Local server URL</label>
          <input id="agent-url" className="options-field" type="url" spellCheck={false}
            value={url} onChange={(event) => { setUrl(event.target.value); setStatus(""); }} />
          <label htmlFor="agent-key">Serve API key</label>
          <input id="agent-key" className="options-field" ref={key} type="password"
            autoComplete="off" spellCheck={false} onChange={() => { setStatus(""); setError(""); }}
            placeholder={savedUrl ? "Enter a key to replace the saved one" : "Server key, not a model provider key"} />
          <p className="popup-note">
            The host checks the running executable against the CLI folder below. Windows Credential
            Manager stores the key for this Windows user across Chrome profiles. The server stays running when you close the panel.
          </p>
        </>
      ) : null}
      <div className="options-row">
        <button type="button" className="popup-open" disabled={!existing && savedUrl === ""}
          onClick={() => void saveConnection()}>
          {busy ? "Checking…" : existing ? "Test and save" : "Use automatic and forget key"}
        </button>
      </div>
      {error ? <p className="popup-err" role="alert">{error}</p> : null}
      {status ? <p className="popup-note" role="status">{status}</p> : null}
    </fieldset>
  );
}

function Options() {
  const [dir, setDir] = useState("");
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [feedback, setFeedback] = useState("");
  const [probeOk, setProbeOk] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void chrome.storage.local.get(TANIT_CLI_DIR_KEY).then((stored) => {
      const next = typeof stored[TANIT_CLI_DIR_KEY] === "string" ? stored[TANIT_CLI_DIR_KEY] : "";
      setDir(next);
      setSaved(next);
    });
  }, []);

  async function browse() {
    setBusy(true);
    setError("");
    setWarning("");
    try {
      const reply = await ask("cliDirBrowse");
      if (reply?.kind !== "cliDir" || !reply.ok) {
        setError(reply?.error || "folder picker did not open");
        return;
      }
      if (typeof reply.dir !== "string" || reply.dir.length === 0) {
        setError("No folder selected.");
        return;
      }
      setDir(reply.dir);
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function save(next: string) {
    setBusy(true);
    setError("");
    setWarning("");
    setFeedback("");
    try {
      if (next) await chrome.storage.local.set({ [TANIT_CLI_DIR_KEY]: next });
      else await chrome.storage.local.remove(TANIT_CLI_DIR_KEY);
      setDir(next);
      setSaved(next);
      setProbeOk(true);
      setFeedback(next ? `Saved. ${next}` : "Cleared.");
      const reply = await ask("cliDirSet", { dir: next });
      if (reply?.kind !== "cliDir" || !reply.ok) {
        setProbeOk(false);
        setFeedback(reply?.error || "Saved. The host did not probe tanit-cli.exe.");
        return;
      }
      const text = typeof reply.feedback === "string" && reply.feedback
        ? reply.feedback
        : typeof reply.warning === "string" && reply.warning
          ? reply.warning
          : next
            ? `Saved. ${next}`
            : "Cleared.";
      setProbeOk(reply.probe === "ok" || (reply.probe == null && !reply.warning));
      setFeedback(text);
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="options">
      <header className="mb-4 flex items-center gap-3">
        <img src="icons/icon-48.png" alt="" width={40} height={40} className="shrink-0" />
        <div>
          <p className="popup-brand text-xs font-medium uppercase tracking-widest">PolyMech</p>
          <h1 className="text-lg font-semibold leading-tight">Tanit Chat settings</h1>
        </div>
      </header>
      <ServerOptions />
      <h2 className="text-base font-semibold">Tanit CLI folder</h2>
      <p className="popup-note">
        Folder that contains tanit-cli.exe. Save keeps it in this extension, then
        the host checks that tanit-cli.exe can start. The folder is tried first.
      </p>
      <input
        className="options-field"
        aria-label="Tanit CLI folder"
        spellCheck={false}
        value={dir}
        placeholder="C:\path\to\folder"
        onChange={(event) => setDir(event.target.value)}
      />
      <div className="options-row">
        <button type="button" className="popup-secondary" disabled={busy} onClick={() => void browse()}>
          Browse
        </button>
        <button type="button" className="popup-open" disabled={busy} onClick={() => void save(dir.trim())}>
          Save
        </button>
        <button
          type="button"
          className="popup-secondary"
          disabled={busy || saved.length === 0}
          onClick={() => void save("")}
        >
          Clear
        </button>
      </div>
      {feedback && probeOk ? <p className="popup-note">{feedback}</p> : null}
      {feedback && !probeOk ? <p className="popup-warn">{feedback}</p> : null}
      {!feedback && warning ? <p className="popup-warn">{warning}</p> : null}
      {error ? <p className="popup-err">{error}</p> : null}
    </main>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Options root element is missing.");

createRoot(root).render(
  <StrictMode>
    <Options />
  </StrictMode>,
);
