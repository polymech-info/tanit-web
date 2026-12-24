import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import type { CapabilityGrant, SecurityProfile } from "@pm/shared/security/types";
import { RISK_BORDER_COLORS, RISK_TEXT_COLORS } from "@pm/shared/security/riskColors";
import { formatT, useT, type Translation } from "../../i18n/I18nContext";
import {
  CatalogDetailHead,
  CatalogWorkbench,
  type CatalogGroup,
} from "../settings/CatalogWorkbench";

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

const LIFETIME_LABEL_KEYS: Record<string, keyof Translation> = {
  once:            "grantsLifetimeOnce",
  session:         "grantsLifetimeSession",
  task:            "grantsLifetimeTask",
  until_timestamp: "grantsLifetimeUntil",
  permanent:       "grantsLifetimePermanent",
};

const PROFILE_LABEL_KEYS: Record<SecurityProfile, keyof Translation> = {
  LIGHT:     "grantsProfileLight",
  STRICT:    "grantsProfileStrict",
  DEVELOPER: "grantsProfileDeveloper",
};

const PROFILE_HINT_KEYS: Record<SecurityProfile, keyof Translation> = {
  LIGHT:     "grantsProfileHintLight",
  STRICT:    "grantsProfileHintStrict",
  DEVELOPER: "grantsProfileHintDeveloper",
};

type GrantBucket = "high" | "network" | "files" | "other";

function grantBuckets(tr: Translation): Array<{ id: GrantBucket; label: string; hint: string }> {
  return [
    { id: "high",    label: tr.grantsBucketHigh,    hint: tr.grantsBucketHighHint },
    { id: "network", label: tr.grantsBucketNetwork, hint: tr.grantsBucketNetworkHint },
    { id: "files",   label: tr.grantsBucketFiles,   hint: tr.grantsBucketFilesHint },
    { id: "other",   label: tr.grantsBucketOther,   hint: tr.grantsBucketOtherHint },
  ];
}

function actionLabel(tr: Translation, action: string): string {
  const key = ACTION_LABEL_KEYS[action];
  return key ? tr[key] : action;
}

function lifetimeLabel(tr: Translation, lifetime: string): string {
  const key = LIFETIME_LABEL_KEYS[lifetime];
  return key ? tr[key] : lifetime;
}

function profileLabel(tr: Translation, profile: SecurityProfile): string {
  return tr[PROFILE_LABEL_KEYS[profile]] ?? profile;
}

const HIGH_ACTIONS = new Set(["execute", "delete", "git_push", "publish", "upload"]);

// ── Props ─────────────────────────────────────────────────────────────────────

export interface GrantsPanelProps {
  profile: SecurityProfile;
  grants: CapabilityGrant[];
  busy?: boolean;
  onProfileChange: (profile: SecurityProfile) => void;
  onRevoke: (grantId: string) => void | Promise<void>;
  onRevokeAll: () => void;
  /** Returns the export JSON string; component handles the file download. */
  onExport?: () => Promise<string>;
  /** Receives raw file JSON; replace=true replaces the whole store. */
  onImport?: (json: string, replace: boolean) => Promise<void>;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtMs(ms?: number): string {
  if (!ms) return "—";
  try { return new Date(ms).toLocaleString(); } catch { return "—"; }
}

function fmtBytes(n: number): string {
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${n} B`;
}

function pathLeaf(s: string): string {
  const trimmed = s.replace(/[/\\]+$/, "");
  const i = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  return i >= 0 ? trimmed.slice(i + 1) : trimmed;
}

function isBroadScope(s: string): boolean {
  return s === "cmd://**" || s.includes("**") || s === "*" || s === "any:";
}

function scopeLeaf(s: string): string {
  if (s.startsWith("cmd://") || s.startsWith("mcp://") || s.startsWith("https://") || s.startsWith("http://")) {
    return isBroadScope(s) ? s : pathLeaf(s.replace(/^https?:\/\//, ""));
  }
  const stripped = s.replace(/^(file|folder):\/\//i, "");
  return pathLeaf(stripped || s);
}

function shortTool(id: string): string {
  const noPrefix = id.replace(/^(builtin|plugin|web)\./, "");
  const mcp = noPrefix.match(/^(?:mcp\.)?(?:mcp_[^_]+|.+?)__(.+)$/);
  if (mcp) return mcp[1];
  return noPrefix.split(".").pop() || noPrefix;
}

function grantWhere(g: CapabilityGrant): string {
  const scopes = g.resourceScopes ?? [];
  const specific = scopes.find((s) => !isBroadScope(s));
  if (specific) return scopeLeaf(specific);
  if (g.workspaceId) return pathLeaf(g.workspaceId);
  if (scopes[0]) return scopes[0];
  return "";
}

function grantTitle(g: CapabilityGrant): string {
  const tool = shortTool(g.tool?.toolId ?? "unknown");
  const where = grantWhere(g);
  return where ? `${tool} · ${where}` : tool;
}

function grantBucket(g: CapabilityGrant): GrantBucket {
  if (g.allowSecrets) return "high";
  if (HIGH_ACTIONS.has(g.action)) return "high";
  if ((g.resourceScopes ?? []).some(isBroadScope) && g.lifetime === "permanent") return "high";
  if (g.action === "network" || g.allowNetwork || g.action === "download") return "network";
  if (g.action === "read" || g.action === "write") return "files";
  return "other";
}

function grantRank(g: CapabilityGrant): number {
  let n = 0;
  if (g.lifetime === "permanent") n += 100;
  if (g.action === "execute") n += 40;
  if (g.allowSecrets) n += 30;
  if ((g.resourceScopes ?? []).some(isBroadScope)) n += 20;
  if (!g.workspaceId) n += 10;
  return n;
}

function grantSearchText(g: CapabilityGrant, tr: Translation): string {
  return [
    g.tool?.toolId,
    g.tool?.provider,
    g.tool?.serverId,
    g.action,
    actionLabel(tr, g.action),
    g.lifetime,
    lifetimeLabel(tr, g.lifetime),
    g.subject,
    g.workspaceId,
    g.sessionId,
    g.taskId,
    g.reason,
    g.approvedBy,
    g.profile,
    profileLabel(tr, g.profile),
    ...(g.resourceScopes ?? []),
    grantTitle(g),
  ].filter(Boolean).join(" ");
}

type SeverityFlag = { id: string; label: string; tone: "high" | "medium" | "low" };

function severityFlags(g: CapabilityGrant, tr: Translation): SeverityFlag[] {
  const flags: SeverityFlag[] = [];
  if (g.lifetime === "permanent" && g.action === "execute") {
    flags.push({ id: "perm-exec", label: tr.grantsFlagPermExec, tone: "high" });
  } else if (g.lifetime === "permanent") {
    flags.push({ id: "perm", label: tr.grantsFlagAlways, tone: "high" });
  }
  if (g.allowSecrets) flags.push({ id: "secrets", label: tr.grantsFlagSecrets, tone: "high" });
  if ((g.resourceScopes ?? []).some(isBroadScope)) {
    flags.push({ id: "wild", label: tr.grantsFlagWildcard, tone: "high" });
  }
  if (!g.workspaceId) flags.push({ id: "nows", label: tr.grantsFlagNoWorkspace, tone: "medium" });
  if (g.allowNetwork || g.action === "network") {
    flags.push({ id: "net", label: tr.grantsFlagNetwork, tone: "medium" });
  }
  if (g.aiDelegated) flags.push({ id: "ai", label: tr.grantsFlagAiDelegated, tone: "medium" });
  return flags;
}

function toneColor(tone: SeverityFlag["tone"]): string {
  if (tone === "high") return RISK_TEXT_COLORS.high;
  if (tone === "medium") return RISK_TEXT_COLORS.medium;
  return RISK_TEXT_COLORS.low;
}

// ── Property row ──────────────────────────────────────────────────────────────

function PropRow({ label, value, yes, no }: {
  label: string;
  value: ReactNode;
  yes: string;
  no: string;
}) {
  if (value === null || value === undefined || value === "" || value === false) return null;
  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-2 border-b border-border/70 py-1.5 text-[12px]">
      <div className="font-medium text-muted-foreground">{label}</div>
      <div className="min-w-0 break-all">
        {typeof value === "boolean" ? (value ? yes : no) : value}
      </div>
    </div>
  );
}

function FlagChip({ flag }: { flag: SeverityFlag }) {
  const color = toneColor(flag.tone);
  return (
    <span
      className="rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
      style={{ color, borderColor: color }}
    >
      {flag.label}
    </span>
  );
}

// ── Grant properties panel ────────────────────────────────────────────────────

function GrantPropsPanel({ grant, bucketLabel, busy, onRevoke }: {
  grant: CapabilityGrant;
  bucketLabel: string;
  busy?: boolean;
  onRevoke: (id: string) => void;
}) {
  const tr = useT();
  const toolId = grant.tool?.toolId ?? "—";
  const provider = grant.tool?.provider ?? "";
  const scopes = grant.resourceScopes ?? [];
  const flags = severityFlags(grant, tr);
  const unbound = !grant.workspaceId && scopes.some(isBroadScope);
  const row = (label: string, value: ReactNode) => (
    <PropRow label={label} value={value} yes={tr.grantsYes} no={tr.grantsNo} />
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <CatalogDetailHead parent={bucketLabel} name={grantTitle(grant)}>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => onRevoke(grant.id)}
          title={tr.grantsRevokeTitle}
        >
          {tr.grantsRevoke}
        </button>
      </CatalogDetailHead>

      {flags.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {flags.map((flag) => <FlagChip key={flag.id} flag={flag} />)}
        </div>
      ) : null}

      <div
        className="rounded-md border bg-background px-2.5 py-2"
        style={unbound ? { borderColor: RISK_BORDER_COLORS.high } : undefined}
      >
        <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {unbound ? tr.grantsUnscopedTitle : tr.grantsWhereTitle}
        </div>
        {unbound ? (
          <p className="m-0 text-[12px] text-muted-foreground">
            {tr.grantsUnscopedBody}
          </p>
        ) : null}
        {grant.workspaceId ? (
          <div className="mt-1 font-mono text-[12px] break-all">{grant.workspaceId}</div>
        ) : null}
        {scopes.map((scope, i) => (
          <div key={`${scope}-${i}`} className="mt-0.5 font-mono text-[12px] break-all">{scope}</div>
        ))}
        {!grant.workspaceId && scopes.length === 0 ? (
          <p className="m-0 text-[12px] text-muted-foreground">{tr.grantsNoScope}</p>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {row(tr.grantsPropTool, toolId)}
        {row(tr.grantsPropProvider, provider)}
        {row(tr.grantsPropServerId, grant.tool?.serverId || null)}
        {row(tr.grantsPropSubject, grant.subject)}
        {row(tr.grantsPropAction, actionLabel(tr, grant.action))}
        {row(tr.grantsPropProfile, profileLabel(tr, grant.profile))}
        {row(tr.grantsPropLifetime, lifetimeLabel(tr, grant.lifetime))}
        {row(tr.grantsPropReadOnly, grant.readOnly ? tr.grantsYes : null)}
        {row(tr.grantsPropAllowSecrets, grant.allowSecrets ? tr.grantsYes : null)}
        {row(tr.grantsPropAllowNetwork, grant.allowNetwork ? tr.grantsYes : null)}
        {row(tr.grantsPropMaxFiles, grant.maxFiles > 0 && grant.maxFiles < 1e15 ? String(grant.maxFiles) : null)}
        {row(tr.grantsPropMaxBytes, grant.maxBytes > 0 && grant.maxBytes < 1e15 ? fmtBytes(grant.maxBytes) : null)}
        {row(tr.grantsPropSandbox, grant.sandboxBackend || null)}
        {row(tr.grantsPropSessionId, grant.sessionId || null)}
        {row(tr.grantsPropTaskId, grant.taskId || null)}
        {row(tr.grantsPropPolicyVer, grant.policyVersion || null)}
        {row(tr.grantsPropReason, grant.reason || null)}
        {row(tr.grantsPropApprovedBy, grant.approvedBy || null)}
        {row(tr.grantsPropAiDelegated, grant.aiDelegated ? tr.grantsYes : null)}
        {row(tr.grantsPropCreated, fmtMs(grant.createdAtMs))}
        {row(tr.grantsPropExpires, grant.expiresAtMs ? fmtMs(grant.expiresAtMs) : null)}
        {grant.tool?.executableHash ? (
          <>
            {row(tr.grantsPropExeHash, <code className="text-[10px]">{grant.tool.executableHash.slice(0, 16)}…</code>)}
            {row(
              tr.grantsPropManifestHash,
              grant.tool.manifestHash
                ? <code className="text-[10px]">{grant.tool.manifestHash.slice(0, 16)}…</code>
                : null,
            )}
            {row(tr.grantsPropSigned, grant.tool.signedManifest ? tr.grantsYes : null)}
          </>
        ) : null}
        {row(tr.grantsPropGrantId, <code className="text-[10px]">{grant.id}</code>)}
      </div>
    </div>
  );
}

function GroupPropsPanel({
  label,
  hint,
  grants,
  busy,
  onRevokeGroup,
}: {
  label: string;
  hint: string;
  grants: CapabilityGrant[];
  busy?: boolean;
  onRevokeGroup: (ids: string[]) => void | Promise<void>;
}) {
  const tr = useT();
  const always = grants.filter((g) => g.lifetime === "permanent").length;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <CatalogDetailHead parent={tr.grantsParent} name={`${label} · ${grants.length}`}>
        {grants.length > 0 ? (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => {
              const confirmMsg = grants.length === 1
                ? formatT(tr.grantsRevokeGroupConfirmOne, label)
                : formatT(tr.grantsRevokeGroupConfirmMany, grants.length, label);
              if (!window.confirm(confirmMsg)) return;
              void onRevokeGroup(grants.map((g) => g.id));
            }}
            title={grants.length === 1
              ? tr.grantsRevokeGroupTitleOne
              : formatT(tr.grantsRevokeGroupTitleMany, grants.length)}
          >
            {tr.grantsRevokeThese}
          </button>
        ) : null}
      </CatalogDetailHead>
      <p className="pm-catalog-detail-desc">{hint}</p>
      {always > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          <FlagChip flag={{ id: "always", label: formatT(tr.grantsAlwaysCount, always), tone: "high" }} />
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {grants.map((g) => (
          <div key={g.id} className="border-b border-border/70 py-1.5 text-[12px]">
            <div className="font-medium">{grantTitle(g)}</div>
            <div className="text-muted-foreground">
              {actionLabel(tr, g.action)}
              {" · "}
              {lifetimeLabel(tr, g.lifetime)}
              {g.workspaceId ? ` · ${pathLeaf(g.workspaceId)}` : ""}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Main panel ────────────────────────────────────────────────────────────────

export function GrantsPanel({
  profile,
  grants,
  busy,
  onProfileChange,
  onRevoke,
  onRevokeAll,
  onExport,
  onImport,
}: GrantsPanelProps) {
  const tr = useT();
  const buckets = useMemo(() => grantBuckets(tr), [tr]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState("");
  const importRef = useRef<HTMLInputElement>(null);

  const grouped = useMemo(() => {
    const map = new Map<GrantBucket, CapabilityGrant[]>();
    for (const bucket of buckets) map.set(bucket.id, []);
    for (const grant of grants) {
      map.get(grantBucket(grant))!.push(grant);
    }
    for (const list of map.values()) {
      list.sort((a, b) => grantRank(b) - grantRank(a) || (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
    }
    return map;
  }, [buckets, grants]);

  const groups: CatalogGroup[] = useMemo(
    () =>
      buckets.flatMap((bucket) => {
        const items = grouped.get(bucket.id) ?? [];
        if (items.length === 0) return [];
        const always = items.filter((g) => g.lifetime === "permanent").length;
        return [{
          id: `g:${bucket.id}`,
          label: bucket.label,
          badge: always > 0 ? formatT(tr.grantsAlwaysCount, always) : undefined,
          searchText: `${bucket.hint} ${items.map((g) => grantSearchText(g, tr)).join(" ")}`,
          items: items.map((g) => ({
            id: g.id,
            label: grantTitle(g),
            badge: lifetimeLabel(tr, g.lifetime),
            searchText: grantSearchText(g, tr),
          })),
        }];
      }),
    [buckets, grouped, tr],
  );

  useEffect(() => {
    const ids = new Set<string>();
    for (const group of groups) {
      ids.add(group.id);
      for (const item of group.items) ids.add(item.id);
    }
    if (selectedId && ids.has(selectedId)) return;
    setSelectedId(groups[0]?.items[0]?.id || groups[0]?.id || null);
  }, [groups, selectedId]);

  const selectedGrant = grants.find((g) => g.id === selectedId) ?? null;
  const selectedBucket = buckets.find((b) => `g:${b.id}` === selectedId);
  const selectedBucketGrants = selectedBucket ? (grouped.get(selectedBucket.id) ?? []) : [];

  async function handleExport() {
    if (!onExport) return;
    try {
      const json = await onExport();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "pm-grants.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert(formatT(tr.grantsExportFailed, String(e)));
    }
  }

  function handleImportClick() {
    importRef.current?.click();
  }

  async function handleImportFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !onImport) return;
    e.target.value = "";
    setImportError("");
    setImportBusy(true);
    try {
      const text = await file.text();
      await onImport(text, false);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    } finally {
      setImportBusy(false);
    }
  }

  const highCount = grouped.get("high")?.length ?? 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="pm-catalog-toolbar pm-grants-toolbar shrink-0">
        <div className="pm-grants-toolbar-row">
          <strong className="text-[12px]">{tr.grantsProfileTitle}</strong>
          <div className="flex flex-wrap gap-1.5">
            {(["LIGHT", "STRICT", "DEVELOPER"] as SecurityProfile[]).map((p) => (
              <button
                key={p}
                type="button"
                className={`btn${profile === p ? " pm-btn-primary" : ""}`}
                disabled={busy}
                onClick={() => onProfileChange(p)}
              >
                {profileLabel(tr, p)}
              </button>
            ))}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {onImport ? (
              <>
                <input
                  ref={importRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => void handleImportFile(e)}
                />
                <button
                  type="button"
                  className="btn"
                  disabled={busy || importBusy}
                  onClick={handleImportClick}
                  title={tr.grantsImportTitle}
                >
                  {importBusy ? tr.grantsImporting : tr.grantsImport}
                </button>
              </>
            ) : null}
            {onExport ? (
              <button
                type="button"
                className="btn"
                disabled={busy || grants.length === 0}
                onClick={() => void handleExport()}
                title={tr.grantsExportTitle}
              >
                {tr.grantsExport}
              </button>
            ) : null}
            {grants.length > 0 ? (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={onRevokeAll}
                title={tr.grantsRevokeAllTitle}
              >
                {tr.grantsRevokeAll}
              </button>
            ) : null}
          </div>
        </div>
        <p className="pm-grants-toolbar-hint">{tr[PROFILE_HINT_KEYS[profile]]}</p>
      </div>

      {importError ? (
        <p className="m-0 text-[12px] text-red-600 dark:text-red-400">
          {formatT(tr.grantsImportError, importError)}
        </p>
      ) : null}

      <CatalogWorkbench
        splitId="pm.settings.split.grants"
        splitAria={tr.grantsSplitAria}
        groups={groups}
        selectedId={selectedId}
        onSelect={setSelectedId}
        searchPlaceholder={tr.grantsSearchPh}
        searchAria={tr.grantsSearchAria}
        emptySearch={tr.grantsEmptySearch}
        emptyTree={tr.grantsEmptyTree}
        treeMeta={
          <>
            <strong>{tr.grantsActiveTitle}</strong>
            <span className="pm-custom-tree-head-meta">
              <span>{grants.length}</span>
              {highCount > 0 ? (
                <small className="pm-custom-badge off">
                  {formatT(tr.grantsHighImpact, highCount)}
                </small>
              ) : null}
            </span>
          </>
        }
        detail={
          selectedGrant ? (
            <GrantPropsPanel
              grant={selectedGrant}
              bucketLabel={buckets.find((b) => b.id === grantBucket(selectedGrant))?.label ?? tr.grantsParent}
              busy={busy}
              onRevoke={onRevoke}
            />
          ) : selectedBucket ? (
            <GroupPropsPanel
              label={selectedBucket.label}
              hint={selectedBucket.hint}
              grants={selectedBucketGrants}
              busy={busy}
              onRevokeGroup={async (ids) => {
                for (const id of ids) await onRevoke(id);
              }}
            />
          ) : (
            <p className="m-0 text-sm text-muted-foreground">
              {grants.length === 0 ? tr.grantsEmptyDetail : tr.grantsSelectHint}
            </p>
          )
        }
      />
    </div>
  );
}

