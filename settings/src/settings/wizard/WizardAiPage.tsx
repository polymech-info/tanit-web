import { Fragment, useEffect, useState } from "react";

import type { BrowserInfo, BrowserProfilesReply } from "@pm/shared/web/hostBridge";
import { useT } from "@/i18n/I18nContext";

import { WizardProviderRow } from "./WizardProviderRow";
import type { WizardLoginBrowserRow } from "./WizardLoginChooser";
import { PRESET_IDS, type WizardAiStatus, type WizardBrowserIdentity, type WizardDraft, type WizardPresetId } from "./types";

type SettingsRpc = <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;

function browserRows(browsers: BrowserInfo[]): WizardLoginBrowserRow[] {
  return browsers.flatMap((browser) =>
    browser.profiles.map((profile) => ({
      key: `${browser.id}:${profile.id}`,
      browser,
      profile,
    })),
  );
}

export function WizardAiPage({
  draft,
  busy,
  ai,
  rpc,
  onDraft,
  onLoginTanit,
  onLoginOpenRouter,
  onLoginOpenAi,
  onSaveApiKey,
  onGetOpenAiKey,
}: {
  draft: WizardDraft;
  busy: boolean;
  ai: WizardAiStatus;
  rpc: SettingsRpc;
  onDraft: (draft: WizardDraft) => void;
  onLoginTanit?: (browser?: WizardBrowserIdentity) => void | Promise<void>;
  onLoginOpenRouter?: (browser?: WizardBrowserIdentity) => void | Promise<void>;
  onLoginOpenAi?: (browser?: WizardBrowserIdentity) => void | Promise<void>;
  onSaveApiKey?: (id: "openai" | "openrouter", apiKey: string) => void | Promise<void>;
  onGetOpenAiKey?: () => void | Promise<void>;
}) {
  const tr = useT();
  const [openSettings, setOpenSettings] = useState<WizardPresetId | null>(null);
  const [rows, setRows] = useState<WizardLoginBrowserRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancel = false;
    void (async () => {
      try {
        const found = await rpc<BrowserProfilesReply>("browserProfilesGet").catch(() => ({ browsers: [] }));
        if (!cancel) setRows(browserRows(found.browsers ?? []));
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => {
      cancel = true;
    };
  }, [rpc]);

  return (
    <section className="pm-provider-card pm-wizard-card">
      <h2>{tr.tabWizardAi}</h2>
      <div className="pm-wizard-list">
        {PRESET_IDS.map((id, index) => (
          <Fragment key={id}>
            {index > 0 ? <hr className="pm-wizard-rule" /> : null}
            <WizardProviderRow
              id={id}
              draft={draft}
              busy={busy}
              ai={ai}
              onDraft={onDraft}
              loginBrowsers={rows}
              loginBrowsersLoading={loading}
              onLoginTanit={onLoginTanit}
              onLoginOpenRouter={onLoginOpenRouter}
              onLoginOpenAi={onLoginOpenAi}
              onSaveApiKey={onSaveApiKey}
              onGetOpenAiKey={onGetOpenAiKey}
              open={openSettings === id}
              onToggleSettings={() => setOpenSettings((current) => (current === id ? null : id))}
            />
          </Fragment>
        ))}
      </div>
    </section>
  );
}
