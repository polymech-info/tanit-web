/** @jsxImportSource preact */
import { useState } from "react";
import type { ReactElement, ReactNode } from "react";

import { TANIT_CHAT_OFFERS_URL } from "../../constants";
import { formatT, useT, type Translation } from "../../i18n/I18nContext";
import type { ProviderAuthMode, ProviderOAuthStatus, ProviderSettingsRow } from "../../providers/settings";
import { openUrlDefault } from "../../web/externalUrl";
import { pixlwizSessionState, type PixlwizAuthPayload } from "../../web/hostBridge";
import { CustomEndpointPresetSelect } from "./CustomEndpointPresetSelect";

export type PixlwizStatus = PixlwizAuthPayload & {
  budget_ok?: boolean;
  spend?: number;
  synced_spend?: number;
  max_budget?: number | null;
  remaining?: number | null;
  purchased_credits?: number;
  remaining_source?: "prepaid" | "budget_window" | string;
  budget_error?: string;
};

export type ProviderTestResult = { count: number } | { error: string };

export type ProviderSettingsPanelProps = {
  rows: ProviderSettingsRow[];
  showKey: Record<string, boolean>;
  oauth: Record<string, ProviderOAuthStatus>;
  pixlwiz?: PixlwizStatus | null;
  renderCopyIcon: () => ReactNode;
  renderEyeIcon: (visible: boolean) => ReactNode;
  renderLoginIcon: () => ReactNode;
  onField: (id: string, field: "apiKey" | "baseUrl" | "authMode", value: string) => void;
  onCopyApiKey: (apiKey: string) => void;
  onToggleKeyVisible: (id: string) => void;
  onLoginOAuth: (providerId: string) => void;
  onLogoutOAuth: (providerId: string) => void;
  /** Opens the provider's API-key page. Does not start OAuth or replace a saved key. */
  onOpenApiKeys?: (providerId: string) => void;
  onPixlwizLogin?: () => void;
  onPixlwizLogout?: () => void;
  onPixlwizRefresh?: () => void;
  /** Test connection for a provider — resolves with model count or rejects with an error. */
  onTestProvider?: (providerId: string) => Promise<ProviderTestResult>;
  /** Overlay label for trial-locked provider cards (default: Trial Ended). */
  trialOverlayLabel?: string;
};

type TestState = { status: "idle" } | { status: "loading" } | { status: "ok"; message: string } | { status: "error"; message: string };

const testWrapClassName = "flex items-center gap-1.5";
const testButtonBaseClassName = "flex size-6 shrink-0 items-center justify-center rounded border border-zinc-300 bg-transparent p-0 text-zinc-500 transition-colors hover:border-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-default dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-200";
const testPillBaseClassName = "max-w-[180px] overflow-hidden text-ellipsis whitespace-nowrap rounded-[10px] px-[7px] py-px text-[0.72rem] font-medium";
const testPillClassName: Record<"loading" | "ok" | "error", string> = {
  loading: `${testPillBaseClassName} bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400`,
  ok: `${testPillBaseClassName} bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400`,
  error: `${testPillBaseClassName} bg-red-100 text-red-600 dark:bg-red-950 dark:text-red-300`,
};
const authModeToggleClassName = "flex shrink-0 gap-0.5 overflow-hidden rounded-md border border-zinc-300 dark:border-zinc-700";
const authModeButtonBaseClassName = "cursor-pointer border-0 bg-transparent px-2 py-0.5 text-xs text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-200";
const authModeButtonActiveClassName = "bg-zinc-900 text-white hover:bg-zinc-900 hover:text-white dark:bg-zinc-200 dark:text-zinc-950 dark:hover:bg-zinc-200 dark:hover:text-zinc-950";
const oauthStatusRowClassName = "flex flex-1 items-center gap-2";
const oauthStatusTextClassName = "flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[0.82rem] text-zinc-500";
const oauthConnectedClassName = "text-emerald-600 dark:text-emerald-400";
const compactActionButtonClassName = "btn shrink-0 px-2 py-0.5 text-[0.78rem]";
const openAiKeyButtonClassName = "btn px-2.5 py-0.5 text-[0.78rem]";
const pixlwizCardClassName = "pm-provider-card border-indigo-500 dark:border-indigo-400";
const pixlwizBadgeBaseClassName = "shrink-0 rounded-[10px] px-2 py-0.5 text-[0.72rem] font-medium";
const pixlwizBadgeClassName = {
  off: `${pixlwizBadgeBaseClassName} bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400`,
  on: `${pixlwizBadgeBaseClassName} bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400`,
};
const pixlwizValueClassName = "min-w-0 truncate rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground";
const pixlwizMutedValueClassName = `${pixlwizValueClassName} text-muted-foreground`;
const pixlwizActionsClassName = "pm-row pm-pixlwiz-actions";
const pixlwizActionsSpacerClassName = "hidden sm:block";
const pixlwizActionsInnerClassName = "flex min-w-0 flex-wrap items-center gap-1.5";

/** Providers that have a real interactive OAuth flow (not just "open keys page"). */
function hasRealOAuth(providerId: string): boolean {
  return providerId === "openrouter" || providerId === "openai";
}

/** Providers that have any OAuth UI at all (real or shortcut-to-keys-page). */
function oauthEnabled(providerId: string): boolean {
  return providerId === "openrouter" || providerId === "openai" || providerId === "huggingface";
}

function officialCloudProviderBase(providerId: string, baseUrl: string): boolean {
  const b = baseUrl.trim().replace(/\/+$/, "").toLowerCase();
  if (!b) return true;
  if (providerId === "openrouter") return b.includes("openrouter.ai");
  if (providerId === "openai") return b.includes("api.openai.com");
  return true;
}

function hubUrlLocked(providerId: string): boolean {
  return providerId === "huggingface";
}

function TestButton({
  providerId,
  onTest,
}: {
  providerId: string;
  onTest?: (providerId: string) => Promise<ProviderTestResult>;
}) {
  const [state, setState] = useState<TestState>({ status: "idle" });

  async function run() {
    if (!onTest || state.status === "loading") return;
    setState({ status: "loading" });
    try {
      const result = await onTest(providerId);
      if ("error" in result) {
        setState({ status: "error", message: result.error });
      } else if (result.count < 0) {
        // count === -1 signals "configured but no model listing for this provider"
        setState({ status: "ok", message: "Configured" });
      } else {
        setState({ status: "ok", message: `${result.count} model${result.count !== 1 ? "s" : ""}` });
      }
    } catch (e) {
      setState({ status: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }

  return (
    <div className={testWrapClassName}>
      <button
        type="button"
        className={`${testButtonBaseClassName}${state.status === "loading" ? " opacity-60" : ""}`}
        title="Test connection"
        disabled={state.status === "loading" || !onTest}
        onClick={() => void run()}
      >
        {state.status === "loading" ? (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="animate-spin"><circle cx="12" cy="12" r="10" strokeOpacity="0.25" /><path d="M12 2a10 10 0 0 1 10 10" /></svg>
        ) : (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 3H5a2 2 0 0 0-2 2v4m6-6h10a2 2 0 0 1 2 2v4M9 3v18m0 0h10a2 2 0 0 0 2-2V9M9 21H5a2 2 0 0 1-2-2V9m0 0h18" /></svg>
        )}
      </button>
      {state.status !== "idle" && (
        <span className={testPillClassName[state.status]}>
          {state.status === "ok" && "✓ "}
          {state.status === "error" && "✕ "}
          {state.status === "loading" ? "Testing…" : state.message}
        </span>
      )}
    </div>
  );
}

function PurchaseCreditsButton() {
  const tr = useT();
  return (
    <button className="btn" type="button" onClick={() => openUrlDefault(TANIT_CHAT_OFFERS_URL)}>
      {tr.pixlwizPurchaseCredits}
    </button>
  );
}

function AuthModeToggle({
  value,
  onChange,
}: {
  value: ProviderAuthMode;
  onChange: (mode: ProviderAuthMode) => void;
}) {
  const modes: { id: ProviderAuthMode; label: string }[] = [
    { id: "auto", label: "Auto" },
    { id: "api_key", label: "API Key" },
    { id: "oauth", label: "OAuth" },
  ];
  return (
    <div className={authModeToggleClassName}>
      {modes.map((m) => (
        <button
          key={m.id}
          type="button"
          className={`${authModeButtonBaseClassName} ${value === m.id ? authModeButtonActiveClassName : ""}`}
          onClick={() => onChange(m.id)}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}

function oauthHasToken(
  row: ProviderSettingsRow,
  oauth: Record<string, ProviderOAuthStatus>,
): boolean {
  const st = oauth[row.id];
  if (st && typeof st.hasToken === "boolean") return st.hasToken;
  return !!row.hasOAuthToken;
}

function OAuthStatusRow({
  row,
  oauth,
  renderLoginIcon,
  onLoginOAuth,
  onLogoutOAuth,
}: {
  row: ProviderSettingsRow;
  oauth: Record<string, ProviderOAuthStatus>;
  renderLoginIcon: () => ReactNode;
  onLoginOAuth: (id: string) => void;
  onLogoutOAuth: (id: string) => void;
}) {
  const tr = useT();
  const st = oauth[row.id];
  const hasToken = oauthHasToken(row, oauth);
  const statusText = st?.loginInProgress
    ? tr.providerLoggingIn
    : hasToken
      ? tr.providerTokenAvailable
      : st?.lastError || st?.info || tr.providerNotLoggedIn;
  const isConnected = hasToken && !st?.loginInProgress;

  if (!hasRealOAuth(row.id)) {
    return (
      <div className="pm-row">
        <button
          className={`${openAiKeyButtonClassName} col-start-2`}
          type="button"
          onClick={() => onLoginOAuth(row.id)}
        >
          Get API key ↗
        </button>
      </div>
    );
  }

  return (
    <div className="pm-row">
      <label>{tr.lblOAuth}</label>
      <div className={oauthStatusRowClassName}>
        <span className={`${oauthStatusTextClassName}${isConnected ? ` ${oauthConnectedClassName}` : ""}`}>
          {statusText}
        </span>
        {isConnected ? (
          <button
            className={compactActionButtonClassName}
            type="button"
            title={`${tr.providerOAuthLogout} (${row.id})`}
            onClick={() => onLogoutOAuth(row.id)}
          >
            Disconnect
          </button>
        ) : (
          <button
            className={compactActionButtonClassName}
            type="button"
            disabled={st?.loginInProgress}
            title={`${tr.providerOAuthLogin} (${row.id})`}
            onClick={() => onLoginOAuth(row.id)}
          >
            {st?.loginInProgress ? "…" : renderLoginIcon()}
            {" "}Connect
          </button>
        )}
      </div>
    </div>
  );
}

function isPixlwizAuthExpired(error: string): boolean {
  const text = error.toLowerCase();
  return (
    text.includes("401") ||
    text.includes("token expired") ||
    text.includes("auth_error") ||
    text.includes("unauthorized")
  );
}

function pixlwizStatusView(auth: PixlwizStatus | null | undefined, tr: Translation) {
  const state = pixlwizSessionState(auth);
  const expired = state === "reauth_required" || isPixlwizAuthExpired(auth?.read_error || auth?.budget_error || "");
  const isSignedIn = state === "active" && !expired;
  const statusText = auth?.read_ok === false ? tr.pixlwizStatusFailed
    : state === "refreshing" ? tr.pixlwizSessionRefreshing
    : state === "offline" ? tr.pixlwizSessionOffline
    : expired ? tr.pixlwizSessionExpired
    : isSignedIn ? tr.pixlwizSignedIn : tr.pixlwizSignedOut;
  return { isSignedIn, statusText };
}

function fmtUsd(value: number | undefined | null): string {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 0;
  if (n === 0) return "$0.00";
  if (Math.abs(n) < 0.01) return `$${n.toFixed(4)}`;
  if (Math.abs(n) < 10) return `$${n.toFixed(3)}`;
  return `$${n.toFixed(2)}`;
}

/** Live LiteLLM window spend. Ignore empty prepaid overlays (remaining: 0, no credits). */
function pixlwizBudgetText(
  pixlwiz: PixlwizStatus | null | undefined,
  signedIn: boolean,
  tr: Translation,
): string {
  if (!signedIn || !pixlwiz) return tr.pixlwizNotAvailable;
  if (!pixlwiz.budget_ok) return tr.pixlwizBudgetUnavailable;
  const spent = fmtUsd(pixlwiz.spend);
  const max = pixlwiz.max_budget;
  if (max != null && max > 0) return formatT(tr.pixlwizBudgetSpendOf, spent, fmtUsd(max));
  const purchased = pixlwiz.purchased_credits ?? 0;
  if (purchased > 0 && pixlwiz.remaining != null && pixlwiz.remaining_source !== "budget_window") {
    return formatT(tr.pixlwizBudgetPrepaid, spent, fmtUsd(pixlwiz.remaining));
  }
  return formatT(tr.pixlwizBudgetUnlimited, spent);
}

function ProviderCard({
  row,
  showKey,
  oauth,
  renderCopyIcon,
  renderEyeIcon,
  renderLoginIcon,
  onField,
  onCopyApiKey,
  onToggleKeyVisible,
  onLoginOAuth,
  onLogoutOAuth,
  onOpenApiKeys,
  onTestProvider,
  trialOverlayLabel,
}: {
  row: ProviderSettingsRow;
  showKey: Record<string, boolean>;
  oauth: Record<string, ProviderOAuthStatus>;
  renderCopyIcon: () => ReactNode;
  renderEyeIcon: (visible: boolean) => ReactNode;
  renderLoginIcon: () => ReactNode;
  onField: (id: string, field: "apiKey" | "baseUrl" | "authMode", value: string) => void;
  onCopyApiKey: (apiKey: string) => void;
  onToggleKeyVisible: (id: string) => void;
  onLoginOAuth: (id: string) => void;
  onLogoutOAuth: (id: string) => void;
  onOpenApiKeys?: (id: string) => void;
  onTestProvider?: (providerId: string) => Promise<ProviderTestResult>;
  trialOverlayLabel?: string;
}) {
  const tr = useT();
  const mode: ProviderAuthMode = (row.authMode as ProviderAuthMode) || "auto";
  const officialBase = officialCloudProviderBase(row.id, row.baseUrl);
  const showApiKey = mode !== "oauth" || !officialBase;
  const showOAuth = oauthEnabled(row.id) && mode !== "api_key" && officialBase;

  const locked = !!row.trialLocked;
  const overlayLabel = trialOverlayLabel || "Trial Ended";

  return (
    <section className={`pm-provider-card${locked ? " pm-provider-card--trial-locked" : ""}`}>
      {locked && (
        <div className="pm-provider-card-trial-overlay" aria-hidden="true">
          {overlayLabel}
        </div>
      )}
      <div className="pm-provider-card-head">
        <h2>{row.displayName}</h2>
        <div className="pm-provider-card-head-actions">
          {hasRealOAuth(row.id) && (
            <AuthModeToggle
              value={mode}
              onChange={(m) => { if (!locked) onField(row.id, "authMode", m); }}
            />
          )}
          <TestButton providerId={row.id} onTest={locked ? undefined : onTestProvider} />
        </div>
      </div>

      {showApiKey && (
        <div className="pm-row">
          <label>{tr.lblApiKey}</label>
          <div className="pm-input-row">
            <input
              type={showKey[row.id] ? "text" : "password"}
              value={row.apiKey}
              disabled={locked}
              placeholder={mode === "auto" && oauthHasToken(row, oauth) ? tr.providerTokenAvailable : undefined}
              onChange={(event) => onField(row.id, "apiKey", event.currentTarget.value)}
            />
            <button
              className="btn pm-refresh-btn"
              type="button"
              title={tr.providerCopyApiKey}
              onClick={() => onCopyApiKey(row.apiKey)}
            >
              {renderCopyIcon()}
            </button>
            <button
              className="btn pm-refresh-btn"
              type="button"
              title={showKey[row.id] ? tr.providerHideApiKey : tr.providerShowApiKey}
              onClick={() => onToggleKeyVisible(row.id)}
            >
              {renderEyeIcon(!!showKey[row.id])}
            </button>
            {row.id === "openai" && onOpenApiKeys ? (
              <button
                className={compactActionButtonClassName}
                type="button"
                disabled={locked}
                onClick={() => onOpenApiKeys(row.id)}
              >
                {tr.wizardGetApiKey} ↗
              </button>
            ) : null}
          </div>
        </div>
      )}

      {showOAuth && (
        <OAuthStatusRow
          row={row}
          oauth={oauth}
          renderLoginIcon={renderLoginIcon}
          onLoginOAuth={onLoginOAuth}
          onLogoutOAuth={onLogoutOAuth}
        />
      )}

      {row.id === "custom" && !locked ? (
        <CustomEndpointPresetSelect
          baseUrl={row.baseUrl}
          labels={tr}
          onSelectUrl={(url) => onField(row.id, "baseUrl", url)}
        />
      ) : null}
      <div className="pm-row">
        <label>{tr.lblBaseUrl}</label>
        <input
          value={row.baseUrl}
          disabled={locked || hubUrlLocked(row.id)}
          title={hubUrlLocked(row.id) ? "Hugging Face Hub (fixed)" : undefined}
          onChange={(event) => {
            if (locked || hubUrlLocked(row.id)) return;
            onField(row.id, "baseUrl", event.currentTarget.value);
          }}
        />
      </div>
    </section>
  );
}

function TanitProviderCard({
  row,
  pixlwiz,
  showKey,
  oauth,
  renderCopyIcon,
  renderEyeIcon,
  onField,
  onCopyApiKey,
  onToggleKeyVisible,
  onTestProvider,
  onPixlwizLogin,
  onPixlwizLogout,
  onPixlwizRefresh,
  trialOverlayLabel,
}: {
  row: ProviderSettingsRow;
  pixlwiz: PixlwizStatus | null | undefined;
  showKey: Record<string, boolean>;
  oauth: Record<string, ProviderOAuthStatus>;
  renderCopyIcon: () => ReactNode;
  renderEyeIcon: (visible: boolean) => ReactNode;
  onField: (id: string, field: "apiKey" | "baseUrl" | "authMode", value: string) => void;
  onCopyApiKey: (apiKey: string) => void;
  onToggleKeyVisible: (id: string) => void;
  onTestProvider?: (providerId: string) => Promise<ProviderTestResult>;
  onPixlwizLogin?: () => void;
  onPixlwizLogout?: () => void;
  onPixlwizRefresh?: () => void;
  trialOverlayLabel?: string;
}) {
  const tr = useT();
  const mode: ProviderAuthMode = (row.authMode as ProviderAuthMode) || "auto";
  const showApiKey = mode !== "oauth";
  const locked = !!row.trialLocked;
  const overlayLabel = trialOverlayLabel || "Trial Ended";
  const showTanitAuth = !!(onPixlwizLogin || onPixlwizLogout || onPixlwizRefresh);

  const { isSignedIn, statusText } = pixlwizStatusView(pixlwiz, tr);

  const budgetText = pixlwizBudgetText(pixlwiz, isSignedIn, tr);

  return (
    <section className={`${pixlwizCardClassName}${locked ? " pm-provider-card--trial-locked" : ""}`}>
      {locked && (
        <div className="pm-provider-card-trial-overlay" aria-hidden="true">
          {overlayLabel}
        </div>
      )}
      <div className="pm-provider-card-head">
        <h2>{row.displayName || tr.tabPixlwiz}</h2>
        <div className="pm-provider-card-head-actions">
          {showTanitAuth && (
            <span className={isSignedIn ? pixlwizBadgeClassName.on : pixlwizBadgeClassName.off}>
              {isSignedIn ? tr.pixlwizConnected : tr.pixlwizNotConnected}
            </span>
          )}
          <TestButton providerId="tanit" onTest={locked ? undefined : onTestProvider} />
        </div>
      </div>

      {showTanitAuth ? (
        <>
          <div className="pm-row">
            <label>{tr.pixlwizAuthStatus}</label>
            <div className={isSignedIn ? pixlwizValueClassName : pixlwizMutedValueClassName} title={statusText}>
              {statusText}
            </div>
          </div>
          <div className="pm-row">
            <label>{tr.pixlwizBudget}</label>
            <div className={isSignedIn && pixlwiz?.budget_ok ? pixlwizValueClassName : pixlwizMutedValueClassName} title={budgetText}>
              {budgetText}
            </div>
          </div>
          <div className={pixlwizActionsClassName}>
            <span className={pixlwizActionsSpacerClassName} aria-hidden="true" />
            <div className={pixlwizActionsInnerClassName}>
              {onPixlwizLogin ? (
                <button className="btn" type="button" onClick={onPixlwizLogin}>
                  {tr.pixlwizLogin}
                </button>
              ) : null}
              {onPixlwizLogout ? (
                <button className="btn" type="button" onClick={onPixlwizLogout}>
                  {tr.pixlwizLogout}
                </button>
              ) : null}
              {onPixlwizRefresh ? (
                <button className="btn" type="button" onClick={onPixlwizRefresh}>
                  {tr.pixlwizRefresh}
                </button>
              ) : null}
              <PurchaseCreditsButton />
            </div>
          </div>
        </>
      ) : null}

      {showApiKey && (
        <div className="pm-row">
          <label>{tr.lblApiKey}</label>
          <div className="pm-input-row">
            <input
              type={showKey[row.id] ? "text" : "password"}
              value={row.apiKey}
              disabled={locked}
              placeholder={mode === "auto" && oauthHasToken(row, oauth) ? tr.providerTokenAvailable : undefined}
              onChange={(event) => onField(row.id, "apiKey", event.currentTarget.value)}
            />
            <button
              className="btn pm-refresh-btn"
              type="button"
              title={tr.providerCopyApiKey}
              onClick={() => onCopyApiKey(row.apiKey)}
            >
              {renderCopyIcon()}
            </button>
            <button
              className="btn pm-refresh-btn"
              type="button"
              title={showKey[row.id] ? tr.providerHideApiKey : tr.providerShowApiKey}
              onClick={() => onToggleKeyVisible(row.id)}
            >
              {renderEyeIcon(!!showKey[row.id])}
            </button>
          </div>
        </div>
      )}

      <div className="pm-row">
        <label>{tr.lblBaseUrl}</label>
        <input
          value={row.baseUrl}
          disabled={locked}
          onChange={(event) => {
            if (locked) return;
            onField(row.id, "baseUrl", event.currentTarget.value);
          }}
        />
      </div>
    </section>
  );
}

function PixlwizCard({
  pixlwiz,
  onLogin,
  onLogout,
  onRefresh,
  onTestProvider,
}: {
  pixlwiz: PixlwizStatus | null | undefined;
  onLogin?: () => void;
  onLogout?: () => void;
  onRefresh?: () => void;
  onTestProvider?: (providerId: string) => Promise<ProviderTestResult>;
}) {
  const tr = useT();
  const { isSignedIn, statusText } = pixlwizStatusView(pixlwiz, tr);

  const budgetText = pixlwizBudgetText(pixlwiz, isSignedIn, tr);

  return (
    <section className={pixlwizCardClassName}>
      <div className="pm-provider-card-head">
        <h2>{tr.tabPixlwiz}</h2>
        <div className="pm-provider-card-head-actions">
          <span className={isSignedIn ? pixlwizBadgeClassName.on : pixlwizBadgeClassName.off}>
            {isSignedIn ? tr.pixlwizConnected : tr.pixlwizNotConnected}
          </span>
          <TestButton providerId="tanit" onTest={onTestProvider} />
        </div>
      </div>
      <div className="pm-row">
        <label>{tr.pixlwizAuthStatus}</label>
        <div className={isSignedIn ? pixlwizValueClassName : pixlwizMutedValueClassName} title={statusText}>
          {statusText}
        </div>
      </div>
      <div className="pm-row">
        <label>{tr.pixlwizBudget}</label>
        <div className={isSignedIn && pixlwiz?.budget_ok ? pixlwizValueClassName : pixlwizMutedValueClassName} title={budgetText}>
          {budgetText}
        </div>
      </div>
      <div className={pixlwizActionsClassName}>
        <span className={pixlwizActionsSpacerClassName} aria-hidden="true" />
        <div className={pixlwizActionsInnerClassName}>
        {onLogin && (
          <button className="btn" type="button" onClick={onLogin}>
            {tr.pixlwizLogin}
          </button>
        )}
        {onLogout && (
          <button className="btn" type="button" onClick={onLogout}>
            {tr.pixlwizLogout}
          </button>
        )}
        {onRefresh && (
          <button className="btn" type="button" onClick={onRefresh}>
            {tr.pixlwizRefresh}
          </button>
        )}
        <PurchaseCreditsButton />
        </div>
      </div>
    </section>
  );
}

function ProviderSettingsPanelImpl({
  rows,
  showKey,
  oauth,
  pixlwiz,
  renderCopyIcon,
  renderEyeIcon,
  renderLoginIcon,
  onField,
  onCopyApiKey,
  onToggleKeyVisible,
  onLoginOAuth,
  onLogoutOAuth,
  onOpenApiKeys,
  onPixlwizLogin,
  onPixlwizLogout,
  onPixlwizRefresh,
  onTestProvider,
  trialOverlayLabel,
}: ProviderSettingsPanelProps): ReactElement {
  const tanitRow = rows.find((row) => row.id === "tanit");
  const otherRows = tanitRow ? rows.filter((row) => row.id !== "tanit") : rows;

  return (
    <div className="pm-provider-list">
      {tanitRow ? (
        <TanitProviderCard
          row={tanitRow}
          pixlwiz={pixlwiz}
          showKey={showKey}
          oauth={oauth}
          renderCopyIcon={renderCopyIcon}
          renderEyeIcon={renderEyeIcon}
          onField={onField}
          onCopyApiKey={onCopyApiKey}
          onToggleKeyVisible={onToggleKeyVisible}
          onTestProvider={onTestProvider}
          onPixlwizLogin={onPixlwizLogin}
          onPixlwizLogout={onPixlwizLogout}
          onPixlwizRefresh={onPixlwizRefresh}
          trialOverlayLabel={trialOverlayLabel}
        />
      ) : (
        <PixlwizCard
          pixlwiz={pixlwiz}
          onLogin={onPixlwizLogin}
          onLogout={onPixlwizLogout}
          onRefresh={onPixlwizRefresh}
          onTestProvider={onTestProvider}
        />
      )}

      {otherRows.map((row) => (
        <ProviderCard
          key={row.id}
          row={row}
          showKey={showKey}
          oauth={oauth}
          renderCopyIcon={renderCopyIcon}
          renderEyeIcon={renderEyeIcon}
          renderLoginIcon={renderLoginIcon}
          onField={onField}
          onCopyApiKey={onCopyApiKey}
          onToggleKeyVisible={onToggleKeyVisible}
          onLoginOAuth={onLoginOAuth}
          onLogoutOAuth={onLogoutOAuth}
          onOpenApiKeys={onOpenApiKeys}
          onTestProvider={onTestProvider}
          trialOverlayLabel={trialOverlayLabel}
        />
      ))}
    </div>
  ) as unknown as ReactElement;
}

export const ProviderSettingsPanel = ProviderSettingsPanelImpl as unknown as (
  props: ProviderSettingsPanelProps,
) => ReactElement;
