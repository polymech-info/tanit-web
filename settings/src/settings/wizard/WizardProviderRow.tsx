import { useEffect, useRef, useState } from "react";
import { Check, Settings } from "lucide-react";

import { formatT } from "@pm/shared/i18n";
import { Checkbox } from "@/components/ui/checkbox";
import { useT } from "@/i18n/I18nContext";

import { WizardLoginChooser, type WizardLoginBrowserRow } from "./WizardLoginChooser";
import { WizardMark } from "./WizardMark";
import { presetName, presetReady, type WizardAiStatus, type WizardBrowserIdentity, type WizardDraft, type WizardPresetId } from "./types";

export function WizardProviderRow({
  id,
  draft,
  busy,
  ai,
  onDraft,
  loginBrowsers,
  loginBrowsersLoading,
  onLoginTanit,
  onLoginOpenRouter,
  onLoginOpenAi,
  onSaveApiKey,
  onGetOpenAiKey,
  open,
  onToggleSettings,
}: {
  id: WizardPresetId;
  draft: WizardDraft;
  busy: boolean;
  ai: WizardAiStatus;
  onDraft: (draft: WizardDraft) => void;
  loginBrowsers: WizardLoginBrowserRow[];
  loginBrowsersLoading: boolean;
  onLoginTanit?: (browser?: WizardBrowserIdentity) => void | Promise<void>;
  onLoginOpenRouter?: (browser?: WizardBrowserIdentity) => void | Promise<void>;
  onLoginOpenAi?: (browser?: WizardBrowserIdentity) => void | Promise<void>;
  onSaveApiKey?: (id: "openai" | "openrouter", apiKey: string) => void | Promise<void>;
  onGetOpenAiKey?: () => void | Promise<void>;
  open: boolean;
  onToggleSettings: () => void;
}) {
  const tr = useT();
  const [apiKey, setApiKey] = useState("");
  const [openRouterMode, setOpenRouterMode] = useState<"oauth" | "key">("oauth");
  const [pending, setPending] = useState(false);
  const ready = presetReady(id, ai);
  const draftRef = useRef(draft);
  const openRef = useRef(open);
  const onDraftRef = useRef(onDraft);
  const onToggleRef = useRef(onToggleSettings);
  draftRef.current = draft;
  openRef.current = open;
  onDraftRef.current = onDraft;
  onToggleRef.current = onToggleSettings;
  const wasReady = useRef(ready);
  useEffect(() => {
    const becameReady = ready && !wasReady.current;
    wasReady.current = ready;
    if (!becameReady || (id !== "tanit" && id !== "openrouter" && id !== "openai")) return;
    const current = draftRef.current;
    if (!current.presets[id]) {
      onDraftRef.current({ ...current, presets: { ...current.presets, [id]: true } });
    }
    if (openRef.current) onToggleRef.current();
  }, [id, ready]);
  const name = presetName(id);
  const exists = ai.existingNames.some((entry) => entry.trim().toLowerCase() === name.toLowerCase());
  const checked = exists || (ready && !!draft.presets[id]);
  const showSettings = id === "tanit" || id === "openrouter" || id === "openai";
  const scan = id === "claude" ? ai.claude : id === "codex" ? ai.codex : null;
  const detail = exists
    ? tr.wizardPresetExists
    : scan
      ? scan.status === "found"
        ? scan.path
        : scan.status === "missing"
          ? tr.wizardAppMissing
          : formatT(tr.wizardSearchingFor, name)
      : pending
        ? tr.providerLoggingIn
        : open || ready
        ? ""
        : id === "tanit"
          ? (ai.credsLoaded ? tr.wizardPresetNeedsLogin : "")
          : id === "openrouter"
            ? (ai.credsLoaded ? tr.wizardPresetNeedsAuth : "")
            : id === "openai"
              ? (ai.credsLoaded ? tr.wizardPresetNeedsKey : "")
              : "";

  const keyField = (providerId: "openai" | "openrouter") => (
    <div className="pm-wizard-keyline">
      <label className="pm-wizard-field-label" htmlFor={`pm-wizard-key-${providerId}`}>{tr.lblApiKey}</label>
      <div className="pm-wizard-keyline-controls">
        <input
          id={`pm-wizard-key-${providerId}`}
          type="password"
          value={apiKey}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setApiKey(event.currentTarget.value)}
        />
        <button
          className="btn pm-btn-primary"
          type="button"
          disabled={busy || !apiKey.trim()}
          onClick={() => void onSaveApiKey?.(providerId, apiKey.trim())}
        >
          {tr.skillsSave}
        </button>
      </div>
    </div>
  );

  return (
    <div className={`pm-wizard-row${open ? " is-open" : ""}`}>
      <Checkbox
        checked={checked}
        disabled={busy || !ready || exists}
        onCheckedChange={(value) => onDraft({ ...draft, presets: { ...draft.presets, [id]: value === true } })}
      />
      <WizardMark kind={id} />
      <span className="pm-wizard-copy">
        <span className="pm-wizard-name">{name}</span>
        {detail ? (
          <span className={scan?.status === "found" ? "pm-wizard-path" : "pm-wizard-lead"}>{detail}</span>
        ) : null}
      </span>
      <span className="pm-wizard-aside">
        {scan && (scan.status === "searching" || scan.status === "idle") ? (
          <span className="pm-wizard-spin" aria-hidden="true" />
        ) : null}
        {pending ? <span className="pm-wizard-spin" aria-hidden="true" /> : null}
        {scan?.status === "found" || (showSettings && ready) ? <Check size={16} aria-hidden="true" /> : null}
        {showSettings ? (
          <button
            className="pm-wizard-setup"
            type="button"
            aria-expanded={open}
            aria-label={tr.navGroupSettings}
            title={tr.navGroupSettings}
            onClick={onToggleSettings}
          >
            <Settings size={15} />
          </button>
        ) : null}
      </span>
      {showSettings && open ? (
        <div className="pm-wizard-setup-panel">
          {id === "tanit" ? (
            <WizardLoginChooser
              rows={loginBrowsers}
              loading={loginBrowsersLoading}
              busy={busy}
              pending={pending}
              label={tr.pixlwizLogin}
              onChoose={(browser) => {
                setPending(true);
                void Promise.resolve(onLoginTanit?.(browser)).finally(() => setPending(false));
              }}
            />
          ) : id === "openrouter" ? (
            <>
              <div className="pm-wizard-auth" role="group" aria-label={`${tr.lblOAuth} / ${tr.lblApiKey}`}>
                <button
                  type="button"
                  aria-pressed={openRouterMode === "oauth"}
                  onClick={() => setOpenRouterMode("oauth")}
                >
                  {tr.lblOAuth}
                </button>
                <button
                  type="button"
                  aria-pressed={openRouterMode === "key"}
                  onClick={() => setOpenRouterMode("key")}
                >
                  {tr.lblApiKey}
                </button>
              </div>
              {openRouterMode === "oauth" ? (
                <WizardLoginChooser
                  rows={loginBrowsers}
                  loading={loginBrowsersLoading}
                  busy={busy}
                  pending={pending}
                  label={tr.providerOAuthLogin}
                  onChoose={(browser) => {
                    setPending(true);
                    void Promise.resolve(onLoginOpenRouter?.(browser)).finally(() => setPending(false));
                  }}
                />
              ) : keyField("openrouter")}
            </>
          ) : (
            <>
              <WizardLoginChooser
                rows={loginBrowsers}
                loading={loginBrowsersLoading}
                busy={busy}
                pending={pending}
                label={tr.wizardContinueChatGpt}
                onChoose={(browser) => {
                  setPending(true);
                  void Promise.resolve(onLoginOpenAi?.(browser)).finally(() => setPending(false));
                }}
              />
              {keyField("openai")}
              <button className="pm-wizard-keylink" type="button" disabled={busy} onClick={() => void onGetOpenAiKey?.()}>
                {tr.wizardGetApiKey} ↗
              </button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
