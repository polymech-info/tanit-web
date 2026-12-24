import { useCallback, useEffect, useState } from "react";
import { useT } from "@/i18n/I18nContext";
import { ExternalLink } from "@pm/shared/components/ExternalLink";
import { TANIT_CHROME_WEBSTORE_URL } from "@pm/shared/constants";
import { hasWebviewHost, postToHost } from "@pm/shared/web/hostBridge";

type SettingsRpc = <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;

type ChromeHostStatus = {
  present: boolean;
  registered: boolean;
  packageInstall: boolean;
  registryVirtualized?: boolean;
  extensionDir: string;
  hostExe: string;
  manifestPath: string;
  log?: string;
  error?: string;
};

export function WizardChromePage({ rpc, busy = false }: { rpc: SettingsRpc; busy?: boolean }) {
  const tr = useT();
  const [status, setStatus] = useState<ChromeHostStatus | null>(null);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);

  const apply = useCallback((data: ChromeHostStatus) => {
    setStatus(data);
    setError(data.error ?? "");
  }, []);

  const refresh = useCallback(async () => {
    apply(await rpc<ChromeHostStatus>("settingsChromeHostGet"));
  }, [apply, rpc]);

  useEffect(() => {
    let cancelled = false;
    refresh().catch((e: unknown) => {
      if (!cancelled)
        setError(e instanceof Error ? e.message : tr.wizardChromeFailed);
    });
    return () => {
      cancelled = true;
    };
  }, [refresh, tr.wizardChromeFailed]);

  const connect = async () => {
    setWorking(true);
    setError("");
    try {
      apply(await rpc<ChromeHostStatus>("settingsChromeHostRegister"));
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.wizardChromeFailed);
    } finally {
      setWorking(false);
    }
  };

  const openExtensions = async () => {
    setError("");
    try {
      await rpc<unknown>("settingsChromeHostOpenExtensions");
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.wizardChromeFailed);
    }
  };

  const showFolder = () => {
    const path = status?.extensionDir ?? "";
    if (!path || !hasWebviewHost()) return;
    postToHost({ kind: "openFolderInExplorer", path });
  };

  const locked = busy || working;

  return (
    <section className="pm-provider-card pm-wizard-card">
      <h2>{tr.tabWizardChrome}</h2>
      <p className="pm-wizard-lead">
        {status?.packageInstall ? tr.wizardChromeStoreHelp : tr.wizardChromeHelp}
      </p>
      {status?.packageInstall ? <p className="pm-wizard-lead">{tr.wizardChromeStoreNote}</p> : null}
      <p className="pm-wizard-lead">
        <ExternalLink href={TANIT_CHROME_WEBSTORE_URL} className="pm-custom-meta-link">
          {tr.companionChromeLink}
        </ExternalLink>
      </p>
      {status?.registered ? <p className="pm-wizard-lead">{tr.wizardChromeConnected}</p> : null}
      {status && !status.present ? <p className="pm-error">{tr.wizardChromeMissing}</p> : null}
      {error ? <p className="pm-error">{error}</p> : null}
      {status?.registered && status.manifestPath ? (
        <p className="pm-wizard-path">{status.manifestPath}</p>
      ) : null}
      {status?.extensionDir ? <p className="pm-wizard-path">{status.extensionDir}</p> : null}
      {status?.log ? <pre className="pm-wizard-debug">{status.log}</pre> : null}
      <div className="pm-wizard-pager">
        <button className="btn" type="button" disabled={locked || !status?.present} onClick={() => void connect()}>
          {working ? tr.wizardChromeWorking : tr.wizardChromeConnect}
        </button>
        <button className="btn" type="button" disabled={locked || !status?.extensionDir} onClick={showFolder}>
          {tr.wizardChromeOpenFolder}
        </button>
        <button className="btn" type="button" disabled={locked} onClick={() => void openExtensions()}>
          {tr.wizardChromeOpenPage}
        </button>
      </div>
    </section>
  );
}
