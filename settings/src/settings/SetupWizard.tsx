import { useT } from "@/i18n/I18nContext";

import type { SettingsRpcClient } from "@pm/shared/settings/hostRpc";

import { WizardAiPage } from "./wizard/WizardAiPage";
import { WizardAudioPage } from "./wizard/WizardAudioPage";
import { WizardChromePage } from "./wizard/WizardChromePage";
import { WizardGeneralPage } from "./wizard/WizardGeneralPage";
import { WizardLocalPage } from "./wizard/WizardLocalPage";
import { WIZARD_PAGES, type WizardAiStatus, type WizardBrowserIdentity, type WizardDraft, type WizardPageId } from "./wizard/types";

export { WIZARD_PAGES, defaultWizardPresets, defaultWizardVoice, wizardVoiceBasename } from "./wizard/types";
export type { WizardAppScan, WizardDraft, WizardPageId, WizardPresetId } from "./wizard/types";

type SettingsRpc = <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;

type SetupWizardProps = {
  draft: WizardDraft | null;
  pageIndex: number;
  busy?: boolean;
  ai: WizardAiStatus;
  rpc: SettingsRpc;
  host: SettingsRpcClient;
  onPageIndex: (index: number) => void;
  onDraft: (draft: WizardDraft) => void;
  onLoginTanit?: (browser?: WizardBrowserIdentity) => void | Promise<void>;
  onLoginOpenRouter?: (browser?: WizardBrowserIdentity) => void | Promise<void>;
  onLoginOpenAi?: (browser?: WizardBrowserIdentity) => void | Promise<void>;
  onSaveApiKey?: (id: "openai" | "openrouter", apiKey: string) => void | Promise<void>;
  onGetOpenAiKey?: () => void | Promise<void>;
};

export function SetupWizard({
  draft,
  pageIndex,
  busy = false,
  ai,
  rpc,
  host,
  onPageIndex,
  onDraft,
  onLoginTanit,
  onLoginOpenRouter,
  onLoginOpenAi,
  onSaveApiKey,
  onGetOpenAiKey,
}: SetupWizardProps) {
  const tr = useT();
  const page = WIZARD_PAGES[pageIndex] ?? WIZARD_PAGES[0];
  const pageLabel = (id: WizardPageId) => {
    if (id === "general") return tr.tabGeneral;
    if (id === "ai") return tr.tabWizardAi;
    if (id === "audio") return tr.tabWizardAudio;
    if (id === "local") return tr.tabWizardLocal;
    return tr.tabWizardChrome;
  };
  const hasPrev = pageIndex > 0;
  const hasNext = pageIndex < WIZARD_PAGES.length - 1;

  return (
    <div className="pm-wizard">
      <div className="pm-wizard-tabs" role="tablist" aria-label={tr.titleWizard}>
        {WIZARD_PAGES.map((entry, index) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            className="pm-wizard-tab"
            aria-selected={index === pageIndex}
            onClick={() => onPageIndex(index)}
          >
            {pageLabel(entry.id)}
          </button>
        ))}
      </div>
      <div className="pm-wizard-body" role="tabpanel">
        {!draft ? (
          <p className="muted">...</p>
        ) : (
          <div className="pm-wizard-stage">
            {page.id === "general" ? (
              <WizardGeneralPage draft={draft} onDraft={onDraft} />
            ) : page.id === "ai" ? (
              <WizardAiPage
                draft={draft}
                busy={busy}
                ai={ai}
                rpc={rpc}
                onDraft={onDraft}
                onLoginTanit={onLoginTanit}
                onLoginOpenRouter={onLoginOpenRouter}
                onLoginOpenAi={onLoginOpenAi}
                onSaveApiKey={onSaveApiKey}
                onGetOpenAiKey={onGetOpenAiKey}
              />
            ) : page.id === "audio" ? (
              <WizardAudioPage draft={draft} busy={busy} rpc={rpc} onDraft={onDraft} />
            ) : page.id === "local" ? (
              <WizardLocalPage
                draft={draft}
                busy={busy}
                rpc={rpc}
                host={host}
                existingNames={ai.existingNames}
                onDraft={onDraft}
              />
            ) : (
              <WizardChromePage rpc={rpc} busy={busy} />
            )}
            {hasPrev || hasNext ? (
              <div className="pm-wizard-pager">
                {hasPrev ? (
                  <button
                    className="btn"
                    type="button"
                    disabled={busy}
                    onClick={() => onPageIndex(pageIndex - 1)}
                  >
                    {tr.wizardPrev}
                  </button>
                ) : null}
                {hasNext ? (
                  <button
                    className="btn pm-wizard-pager-next"
                    type="button"
                    disabled={busy}
                    onClick={() => onPageIndex(pageIndex + 1)}
                  >
                    {tr.wizardNext}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
