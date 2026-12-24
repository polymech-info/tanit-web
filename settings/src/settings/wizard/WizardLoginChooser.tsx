import { useState } from "react";

import type { BrowserInfo, BrowserProfileInfo } from "@pm/shared/web/hostBridge";
import { useT } from "@/i18n/I18nContext";

import { BrowserLogo } from "./BrowserLogo";
import type { WizardBrowserIdentity } from "./types";

export type WizardLoginBrowserRow = {
  key: string;
  browser: BrowserInfo;
  profile: BrowserProfileInfo;
};

export function WizardLoginChooser({
  rows,
  loading,
  busy,
  pending,
  label,
  onChoose,
}: {
  rows: WizardLoginBrowserRow[];
  loading: boolean;
  busy: boolean;
  pending: boolean;
  label: string;
  onChoose: (browser?: WizardBrowserIdentity) => void;
}) {
  const tr = useT();
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        className="btn pm-btn-primary"
        type="button"
        disabled={busy || pending}
        onClick={() => setOpen(true)}
      >
        {pending ? tr.providerLoggingIn : label}
      </button>
    );
  }

  return (
    <div className="pm-wizard-login-browsers" role="group" aria-label={tr.wizardBrowsersTitle}>
      <p className="pm-wizard-lead">{tr.wizardBrowsersHelp}</p>
      {loading ? (
        <p className="pm-wizard-scan">
          <span className="pm-wizard-spin" aria-hidden="true" />
          {tr.wizardBrowsersLoading}
        </p>
      ) : (
        <>
          {!rows.length ? <p className="pm-wizard-scan">{tr.wizardBrowsersEmpty}</p> : null}
          {rows.map((row) => {
            const hint = row.profile.accountHint?.trim();
            const detail = hint ? `${row.browser.name} · ${hint}` : row.browser.name;
            return (
              <button
                key={row.key}
                className="pm-wizard-login-browser"
                type="button"
                disabled={busy || pending}
                onClick={() => onChoose({ browserId: row.browser.id, profileId: row.profile.id })}
              >
                <BrowserLogo kind={row.browser.kind} />
                <span className="pm-wizard-login-copy">
                  <span className="pm-wizard-name">{row.profile.name}</span>
                  <span className="pm-wizard-path">{detail}</span>
                </span>
              </button>
            );
          })}
          <button
            className="pm-wizard-login-browser"
            type="button"
            disabled={busy || pending}
            onClick={() => onChoose(undefined)}
          >
            <BrowserLogo kind="default" />
            <span className="pm-wizard-name">{tr.wizardBrowsersNone}</span>
          </button>
        </>
      )}
    </div>
  );
}
