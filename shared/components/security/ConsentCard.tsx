import { useEffect, useState } from "react";
import type {
  ConsentRequestPayload,
  ConsentReplyPayload,
  GrantLifetime,
  SecurityRisk,
} from "@pm/shared/security/types";
import {
  riskTextColor,
  riskBgColor,
  riskBorderColor,
  RISK_EMOJI,
} from "@pm/shared/security/riskColors";
import { formatT, useT, type Translation } from "../../i18n/I18nContext";
import { ConfirmationDialog } from "../ConfirmationDialog";
import { Checkbox } from "../ui/checkbox";

export type ConsentCardDecision = "allow" | "deny" | "settings";

export interface ConsentCardProps {
  request: ConsentRequestPayload;
  answered?: boolean;
  answeredDecision?: ConsentCardDecision;
  /** Called when the user picks a decision. */
  onDecide: (reply: ConsentReplyPayload) => void;
  /** Called when the user asks the host to run an AI review. */
  onReview?: (request: ConsentRequestPayload) => void;
}

const ACTION_LABEL_KEYS: Record<string, keyof Translation> = {
  read:     "consentActionRead",
  write:    "consentActionWrite",
  delete:   "consentActionDelete",
  execute:  "consentActionExecute",
  network:  "consentActionNetwork",
  upload:   "consentActionUpload",
  download: "consentActionDownload",
  git_push: "consentActionGitPush",
  publish:  "consentActionPublish",
};

const LIFETIME_LABEL_KEYS: Record<GrantLifetime, keyof Translation> = {
  once:            "consentLifetimeOnce",
  session:         "consentLifetimeSession",
  task:            "consentLifetimeTask",
  permanent:       "consentLifetimePermanent",
  until_timestamp: "consentLifetimeUntilTimestamp",
};

const SANDBOX_LABEL_KEYS: Record<GrantLifetime, keyof Translation> = {
  once:            "consentSandboxOnce",
  session:         "consentSandboxSession",
  task:            "consentSandboxTask",
  permanent:       "consentSandboxPermanent",
  until_timestamp: "consentSandboxUntilTimestamp",
};

const RISK_LABEL_KEYS: Record<SecurityRisk, keyof Translation> = {
  low:      "consentRiskLow",
  medium:   "consentRiskMedium",
  high:     "consentRiskHigh",
  critical: "consentRiskCritical",
};

const DECISION_LABEL_KEYS: Record<"allow" | "deny" | "ask", keyof Translation> = {
  allow: "consentAllow",
  deny:  "consentDeny",
  ask:   "consentDecisionAsk",
};

const RISK_RANK: Record<SecurityRisk, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

function normalizeRisk(value: unknown): SecurityRisk | undefined {
  return value === "low" || value === "medium" || value === "high" || value === "critical"
    ? value
    : undefined;
}

/**
 * Human-readable preview rows, matching the native Win32 ConsentDlg. Prefers the
 * gateway-curated `resourcePreview` (raw command for cmd://, app for screen://,
 * or a compact `key: value` argument fallback for tools without a concrete
 * target) over the raw `resource` URI. Scheme prefixes are stripped and bare
 * `screen://` (whole-screen, no detail) rows are dropped.
 */
function previewLines(request: ConsentRequestPayload): string[] {
  const raw = request.resourcePreview && request.resourcePreview.length > 0
    ? request.resourcePreview
    : request.resource
      ? [request.resource]
      : [];
  const out: string[] = [];
  for (const rp of raw) {
    let line = rp;
    if (rp.startsWith("cmd://")) line = rp.slice(6);
    else if (rp.startsWith("screen://")) line = rp.slice(9);
    line = line.trim();
    if (line) out.push(line);
  }
  return out;
}

function promotedReviewRisk(requestRisk: SecurityRisk, aiReview: ConsentRequestPayload["aiReview"]): {
  risk: SecurityRisk;
  reviewRisk?: SecurityRisk;
  raised: boolean;
} {
  const reviewRisk = normalizeRisk(aiReview?.assessedRisk);
  const risk = reviewRisk && RISK_RANK[reviewRisk] > RISK_RANK[requestRisk]
    ? reviewRisk
    : requestRisk;
  return {
    risk,
    reviewRisk,
    raised: Boolean(reviewRisk && RISK_RANK[reviewRisk] > RISK_RANK[requestRisk]) || aiReview?.riskRaised === true,
  };
}


function RiskBadge({ risk, label, template }: {
  risk: ConsentRequestPayload["risk"];
  label: string;
  template: string;
}) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "2px 8px",
        borderRadius: 4,
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: "0.04em",
        color: riskTextColor(risk),
        background: riskBgColor(risk),
        border: `1px solid ${riskBorderColor(risk)}`,
      }}
    >
      <span aria-hidden>{RISK_EMOJI[risk]}</span>
      {formatT(template, label).toUpperCase()}
    </span>
  );
}

export function ConsentCard({ request, answered, answeredDecision, onDecide, onReview }: ConsentCardProps) {
  useEffect(() => {
    console.log("[consent-bridge] ConsentCard render", {
      reqId: request.reqId,
      tool: request.tool,
      action: request.action,
      risk: request.risk,
      answered,
      answeredDecision,
      hasAiReview: Boolean(request.aiReview),
    });
  }, [answered, answeredDecision, request.action, request.aiReview, request.reqId, request.risk, request.tool]);
  const t = useT();
  const [lifetime, setLifetime] = useState<GrantLifetime>("session");
  const [runInSandbox, setRunInSandbox] = useState(false);
  const [aiReviewApplied, setAiReviewApplied] = useState(false);
  const [aiReviewRequested, setAiReviewRequested] = useState(false);
  const [aiReviewError, setAiReviewError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingAiDelegated, setPendingAiDelegated] = useState(false);
  // Scope input: prefer suggestedScope (e.g. "cmd://**" for run-tool calls so
  // one grant covers the full session) over the raw resource URI.
  const [scope, setScope] = useState(request.suggestedScope ?? request.resource ?? "");
  const sandboxBackend = request.sandboxBackends?.[0];
  const aiReview = request.aiReview;
  const resourceLines = previewLines(request);
  const showAiReview = request.aiAutoAvailable || Boolean(aiReview);
  const aiRisk = promotedReviewRisk(request.risk, aiReview);
  const effectiveRisk = aiRisk.risk;
  const needsAllowConfirmation =
    Boolean(aiReview) && (aiRisk.raised || RISK_RANK[effectiveRisk] >= RISK_RANK.high);

  useEffect(() => {
    if (!aiReview) return;
    setAiReviewRequested(false);
    setAiReviewError(null);
  }, [aiReview]);

  useEffect(() => {
    if (!aiReviewRequested || aiReview) return;
    const timer = window.setTimeout(() => {
      setAiReviewRequested(false);
      setAiReviewError(t.consentAiReviewTimeout);
    }, 120_000);
    return () => window.clearTimeout(timer);
  }, [aiReviewRequested, aiReview, t.consentAiReviewTimeout]);

  const emit = (decision: ConsentCardDecision, aiDelegated = false) => {
    const reply: ConsentReplyPayload = {
      kind: "consentReply",
      reqId: request.reqId,
      decision,
      ...(decision === "allow" ? {
        lifetime,
        tool: request.tool,
        ...(aiDelegated ? { aiDelegated: true } : {}),
        ...(aiReviewApplied ? { aiReviewApplied: true } : {}),
        // Send the (possibly narrowed) scope; C++ backfills from target when absent.
        ...(scope.trim() ? { scope: scope.trim() } : {}),
        ...(runInSandbox && sandboxBackend ? { sandboxBackend } : {}),
      } : {}),
    };
    console.log("[consent-bridge] ConsentCard.emit", {
      reqId: reply.reqId,
      decision: reply.decision,
      lifetime: reply.lifetime,
      scope: reply.scope,
      sandboxBackend: reply.sandboxBackend,
    });
    onDecide(reply);
  };

  const requestAllow = (aiDelegated = false) => {
    if (needsAllowConfirmation) {
      setPendingAiDelegated(aiDelegated);
      setConfirmOpen(true);
      return;
    }
    emit("allow", aiDelegated);
  };

  const applyAiReview = () => {
    const rec = aiReview?.recommendation;
    if (!rec) return;
    if (rec.lifetime) setLifetime(rec.lifetime);
    if (rec.scope) setScope(rec.scope);
    if (rec.sandboxBackend && rec.sandboxBackend === sandboxBackend) {
      setRunInSandbox(true);
    }
    setAiReviewApplied(true);
    if (rec.decision === "deny") emit("deny");
  };

  const requestAiReview = () => {
    setAiReviewError(null);
    setAiReviewRequested(true);
    onReview?.(request);
  };

  const riskName = (risk: SecurityRisk) => t[RISK_LABEL_KEYS[risk]] ?? risk;
  const lifetimeLabel = (lt: GrantLifetime) => t[LIFETIME_LABEL_KEYS[lt]] ?? lt;
  const sandboxLabel = (lt: GrantLifetime) => t[SANDBOX_LABEL_KEYS[lt]] ?? lt;
  const decisionLabel = (decision: string | undefined) => {
    const key = decision && decision in DECISION_LABEL_KEYS
      ? DECISION_LABEL_KEYS[decision as keyof typeof DECISION_LABEL_KEYS]
      : DECISION_LABEL_KEYS.ask;
    return t[key];
  };
  const actionLabel = ACTION_LABEL_KEYS[request.action]
    ? t[ACTION_LABEL_KEYS[request.action]]
    : request.action;
  const dangerTitle = formatT(t.consentDangerTitle, riskName(effectiveRisk));
  const answeredLabel = answeredDecision === "allow"
    ? t.consentApproved
    : answeredDecision === "settings"
      ? t.consentOpenedSettings
      : t.consentDenied;

  return (
    <div
      className="pm-consent-card"
      style={{
        border: `1px solid ${riskBorderColor(effectiveRisk)}`,
        borderRadius: 8,
        background: riskBgColor(effectiveRisk),
        padding: "12px 14px",
        maxWidth: 520,
        fontFamily: "inherit",
        fontSize: 13,
        colorScheme: "dark light",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <span style={{ fontSize: 16 }}>🔐</span>
        <span style={{ fontWeight: 600, flex: 1 }}>{request.title || t.consentDefaultTitle}</span>
        <RiskBadge risk={effectiveRisk} label={riskName(effectiveRisk)} template={t.consentRiskBadge} />
      </div>
      {aiRisk.raised ? (
        <div
          style={{
            marginBottom: 8,
            padding: "6px 8px",
            borderRadius: 6,
            color: riskTextColor(effectiveRisk),
            border: `1px solid ${riskBorderColor(effectiveRisk)}`,
            background: "rgba(255,255,255,0.22)",
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          {formatT(t.consentAiRaisedRisk, riskName(request.risk), riskName(effectiveRisk))}
        </div>
      ) : null}

      {/* Tool + action */}
      <div style={{ marginBottom: resourceLines.length ? 4 : 8, opacity: 0.9 }}>
        <span style={{ fontWeight: 500 }}>{request.tool}</span>
        {" → "}
        <span>{actionLabel}</span>
      </div>
      {resourceLines.length ? (
        <div style={{ marginBottom: 8, display: "flex", flexDirection: "column", gap: 2 }}>
          {resourceLines.map((line, i) => (
            <code
              key={i}
              style={{
                fontSize: 11,
                background: "rgba(128,128,128,0.18)",
                padding: "1px 4px",
                borderRadius: 3,
                wordBreak: "break-all",
              }}
            >
              {line}
            </code>
          ))}
        </div>
      ) : null}

      {/* Intent fields */}
      {request.userGoal ? (
        <div style={{ marginBottom: 4, opacity: 0.8 }}>
          <span style={{ fontWeight: 500 }}>{t.consentGoal} </span>{request.userGoal}
        </div>
      ) : null}
      {request.whyNeeded ? (
        <div style={{ marginBottom: 4, opacity: 0.8 }}>
          <span style={{ fontWeight: 500 }}>{t.consentWhy} </span>{request.whyNeeded}
        </div>
      ) : null}
      {request.possibleRisk ? (
        <div style={{ marginBottom: 8, opacity: 0.75, fontSize: 12 }}>
          ⚠ {request.possibleRisk}
        </div>
      ) : null}

      {showAiReview && !answered ? (
        <div
          className="pm-consent-ai-review"
          style={{
            marginBottom: 10,
            padding: "8px 10px",
            borderRadius: 6,
            border: `1px solid ${riskBorderColor(aiRisk.reviewRisk ?? effectiveRisk)}`,
            background: riskBgColor(aiRisk.reviewRisk ?? effectiveRisk),
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
            <span style={{ fontWeight: 600 }}>{t.consentAiReviewTitle}</span>
            {aiRisk.reviewRisk ? (
              <RiskBadge risk={aiRisk.reviewRisk} label={riskName(aiRisk.reviewRisk)} template={t.consentRiskBadge} />
            ) : null}
            {aiRisk.raised ? (
              <span style={{ fontSize: 11, color: riskTextColor(effectiveRisk), fontWeight: 700 }}>
                {t.consentAiReviewRaised}
              </span>
            ) : aiReview && !aiRisk.reviewRisk ? (
              <span style={{ fontSize: 11, opacity: 0.7 }}>
                {t.consentAiReviewInferred}
              </span>
            ) : null}
          </div>
          {aiReview?.reason ? (
            <div style={{ fontSize: 12, opacity: 0.86, marginBottom: 6 }}>
              {aiReview.reason}
            </div>
          ) : aiReviewError ? (
            <div style={{ fontSize: 12, opacity: 0.86, marginBottom: 6 }}>
              {aiReviewError}
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
              <span style={{ fontSize: 12, opacity: 0.76 }}>
                {t.consentAiReviewMissing}
              </span>
              <button
                type="button"
                className="btn pm-consent-ai-review-request"
                style={{ fontSize: 12 }}
                disabled={aiReviewRequested}
                onClick={requestAiReview}
              >
                {aiReviewRequested ? t.consentReviewRequested : t.consentReview}
              </button>
            </div>
          )}
          {aiReview?.notes?.length ? (
            <ul style={{ margin: "0 0 6px 18px", padding: 0, fontSize: 12, opacity: 0.76 }}>
              {aiReview.notes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          ) : null}
          {aiReview?.recommendation ? (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
              <span>
                {t.consentRecommendation} <strong>{decisionLabel(aiReview.recommendation.decision)}</strong>
                {aiReview.recommendation.lifetime ? ` - ${lifetimeLabel(aiReview.recommendation.lifetime)}` : ""}
              </span>
              <button
                type="button"
                className="btn pm-consent-ai-apply"
                style={{ fontSize: 12 }}
                onClick={applyAiReview}
              >
                {t.consentApplyRecommendation}
              </button>
              {aiReviewApplied ? <span style={{ opacity: 0.7 }}>{t.consentApplied}</span> : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {answered ? (
        // Read-only answered state — use CSS vars so colours adapt to dark/light.
        <div
          style={{
            marginTop: 8,
            padding: "6px 10px",
            borderRadius: 5,
            background: answeredDecision === "allow"
              ? "rgba(34,197,94,0.18)"
              : answeredDecision === "settings"
                ? "rgba(128,128,128,0.16)"
                : "rgba(239,68,68,0.15)",
            color: answeredDecision === "allow"
              ? "var(--risk-low, #22c55e)"
              : answeredDecision === "settings"
                ? "inherit"
                : "var(--risk-high, #ef4444)",
            fontWeight: 500,
            fontSize: 12,
          }}
        >
          {answeredDecision === "allow" ? `✓ ${answeredLabel}` : answeredDecision === "settings" ? `⚙ ${answeredLabel}` : `✗ ${answeredLabel}`}
        </div>
      ) : (
        // Interactive controls
        <>
          {/* Scope narrowing — mirrors Win32 ConsentDlg editable scope field */}
          <div style={{ marginBottom: 10 }}>
            <label
              htmlFor={`consent-scope-${request.reqId}`}
              style={{ display: "block", fontSize: 11, opacity: 0.7, marginBottom: 3 }}
            >
              {t.consentScopeLabel}
            </label>
            <input
              id={`consent-scope-${request.reqId}`}
              className="pm-consent-scope"
              type="text"
              value={scope}
              onChange={(e) => setScope(e.currentTarget.value)}
              placeholder={t.consentScopePlaceholder}
              title={t.consentScopeTitle}
            />
          </div>

          {/* Lifetime picker */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10, fontSize: 12 }}>
            <label htmlFor={`consent-lt-${request.reqId}`} style={{ opacity: 0.8 }}>
              {t.consentAllowFor}
            </label>
            <select
              id={`consent-lt-${request.reqId}`}
              className="pm-consent-lifetime"
              value={lifetime}
              onChange={(e) => setLifetime(e.target.value as GrantLifetime)}
            >
              {(Object.keys(LIFETIME_LABEL_KEYS) as GrantLifetime[]).map((k) => (
                <option key={k} value={k}>{lifetimeLabel(k)}</option>
              ))}
            </select>
          </div>

          {sandboxBackend ? (
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                marginBottom: 10,
                fontSize: 12,
                opacity: 0.88,
              }}
            >
              <Checkbox
                checked={runInSandbox}
                onCheckedChange={(value: boolean | "indeterminate") => setRunInSandbox(value === true)}
              />
              <span>{sandboxLabel(lifetime)} ({sandboxBackend})</span>
            </label>
          ) : null}

          {/* Action buttons */}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn pm-btn-primary pm-consent-allow"
              style={{ minWidth: 90 }}
              onClick={() => requestAllow(false)}
            >
              {t.consentAllow}
            </button>
            {request.aiAutoAvailable && aiReview ? (
              <button
                type="button"
                className="btn pm-consent-ai-auto"
                style={{ minWidth: 90 }}
                title={t.consentAiAutoTitle}
                onClick={() => requestAllow(true)}
              >
                {t.consentAiAuto}
              </button>
            ) : null}
            <button
              type="button"
              className="btn pm-consent-deny"
              style={{ minWidth: 90 }}
              onClick={() => emit("deny")}
            >
              {t.consentDeny}
            </button>
            <button
              type="button"
              className="btn pm-consent-settings"
              style={{ opacity: 0.7, fontSize: 12 }}
              onClick={() => emit("settings")}
            >
              {t.consentOpenSettings}
            </button>
          </div>
        </>
      )}
      <ConfirmationDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        variant="danger"
        icon={<span aria-hidden>⚠</span>}
        title={dangerTitle}
        cancelLabel={t.cancel}
        confirmLabel={pendingAiDelegated ? t.consentApproveWithAiAuto : t.consentApproveAnyway}
        onConfirm={() => {
          setConfirmOpen(false);
          emit("allow", pendingAiDelegated);
        }}
        description={(
          <div style={{ display: "grid", gap: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>
              {formatT(t.consentDangerBody, riskName(effectiveRisk).toLowerCase())}
            </div>
            {aiReview?.reason ? (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 8,
                  border: `1px solid ${riskBorderColor(effectiveRisk)}`,
                  background: "rgba(239,68,68,0.12)",
                }}
              >
                {aiReview.reason}
              </div>
            ) : null}
            <div>
              {formatT(t.consentDangerToolAction, request.tool, actionLabel)}
            </div>
            <div>
              {t.consentDangerScope} <code>{scope.trim() || request.resource || "*"}</code>
            </div>
          </div>
        )}
      />
    </div>
  );
}
