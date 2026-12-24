import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import {
  TANIT_INSPECT_PROTOCOL_VERSION,
  type BridgeResponse,
  type StatusData,
} from "@pm/shared/inspect/protocol";
import { formatNativeHostReport, TANIT_EXPECTED_EXTENSION_ID } from "../nativeHostDebug";

import "./styles.css";

function Popup() {
  const [status, setStatus] = useState<StatusData | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function copyReport() {
    const text = formatNativeHostReport(status, error);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  useEffect(() => {
    const requestId = crypto.randomUUID();
    void chrome.runtime
      .sendMessage({
        protocolVersion: TANIT_INSPECT_PROTOCOL_VERSION,
        requestId,
        command: "getStatus",
      })
      .then((response: BridgeResponse<StatusData>) => {
        if (response.ok) {
          setStatus(response.data);
        } else {
          setError(`${response.error.code}: ${response.error.message}`);
        }
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : String(reason));
      });
  }, []);

  return (
    <main className="popup">
      <button type="button" className="popup-copy" onClick={() => void copyReport()}>
        {copied ? "Copied" : "Copy"}
      </button>
      <header className="mb-4 flex items-center gap-3 pr-16">
        <img
          src="icons/icon-48.png"
          alt=""
          width={40}
          height={40}
          className="shrink-0"
        />
        <div>
          <p className="popup-brand text-xs font-medium uppercase tracking-widest">
            PolyMech
          </p>
          <h1 className="text-lg font-semibold leading-tight">Tanit Chat</h1>
        </div>
      </header>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-sm">
        <dt className="popup-muted">Extension</dt>
        <dd>{status ? `v${status.extensionVersion}` : "Connecting…"}</dd>
        <dt className="popup-muted">Extension ID</dt>
        <dd className="break-all font-mono text-xs">
          {status?.nativeHostDiagnostics?.extensionId ?? "…"}
        </dd>
        <dt className="popup-muted">Bridge</dt>
        <dd>{status?.state ?? "unknown"}</dd>
        <dt className="popup-muted">Native host</dt>
        <dd>{status?.nativeHost ?? "unknown"}</dd>
        <dt className="popup-muted">Host name</dt>
        <dd className="break-all font-mono text-xs">
          {status?.nativeHostDiagnostics?.hostName ?? "…"}
        </dd>
      </dl>

      {status?.nativeHostDiagnostics?.lastError ? (
        <p className="popup-warn">
          <span className="font-medium">Native error:</span>{" "}
          {status.nativeHostDiagnostics.lastError}
        </p>
      ) : null}

      {status?.nativeHost === "disconnected" &&
      status.nativeHostDiagnostics?.installHint ? (
        <p className="popup-note">
          {status.nativeHostDiagnostics.installHint}
        </p>
      ) : null}

      {status?.nativeHostDiagnostics?.extensionId &&
      status.nativeHostDiagnostics.extensionId !== TANIT_EXPECTED_EXTENSION_ID ? (
        <p className="popup-warn">
          Expected ID {TANIT_EXPECTED_EXTENSION_ID}. Mismatch breaks allowed_origins
          in the host manifest — reload from dist/extension/tanit-chrome and re-run
          install:tanit-chrome.
        </p>
      ) : null}

      {error ? (
        <p className="popup-err">
          {error}
        </p>
      ) : null}

      <div className="mt-4 border-t pt-3" style={{ borderColor: "var(--popup-line)" }}>
        <button
          type="button"
          className="popup-open"
          onClick={() => {
            void chrome.windows.getCurrent().then((win) => {
              if (win.id == null) return;
              void chrome.sidePanel.open({ windowId: win.id }).catch((reason: unknown) => {
                setError(reason instanceof Error ? reason.message : String(reason));
              });
            });
          }}
        >
          Open chat
        </button>
        <button
          type="button"
          className="popup-secondary"
          onClick={() => {
            void chrome.runtime.openOptionsPage();
          }}
        >
          Extension location
        </button>
        <p className="popup-muted mt-2 text-xs">
          Side panel is the chat. This popup stays the bridge status.
        </p>
      </div>
    </main>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Popup root element is missing.");

createRoot(root).render(
  <StrictMode>
    <Popup />
  </StrictMode>,
);
