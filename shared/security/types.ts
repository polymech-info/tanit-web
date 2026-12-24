/**
 * Shared TypeScript types mirroring the C++ pm::security namespace.
 *
 * Wire format source of truth: src/security/types.hpp + SecurityPersistence.cpp.
 * IPC consent wire: src/win/ui_next/ChatWebPanel_Consent.cpp (consent_request_to_json /
 *   json_to_consent_result).
 * Settings RPC: src/win/ui_next/CSettingsWebView.cpp (settingsSecurityGet, …).
 *
 * Used by:
 *   - apps/chat-next  — ConsentCard inline in chat transcript
 *   - apps/settings   — Security/Permissions settings panel (GrantsPanel)
 */

// ── Enumerations (stable wire tokens) ────────────────────────────────────────

/** C++ Actor enum — who initiated the request. Not currently sent over the consent IPC wire
 *  but present in CapabilityGrant.subject and useful for display. */
export type SecurityActor =
  | "user"
  | "llm"
  | "plugin"
  | "mcp_server"
  | "background_agent";

/** C++ Action enum.  All values are stable wire tokens. */
export type SecurityAction =
  | "read"
  | "write"
  | "delete"
  | "execute"
  | "network"
  | "upload"
  | "download"
  | "git_push"
  | "publish";

/** C++ Risk enum. */
export type SecurityRisk = "low" | "medium" | "high" | "critical";

/** C++ Profile enum.  Intentionally upper-case to match C++ to_string(). */
export type SecurityProfile = "LIGHT" | "STRICT" | "DEVELOPER";

/**
 * C++ DecisionKind enum wire tokens.
 *
 * "sandbox" and "allow_redacted" are produced by PolicyEngine internally and are
 * not sent over the JS wire as user decisions.  They can appear in persisted grant
 * data in the future so are included for completeness.
 * "settings" is a JS-only extension: the consent card maps it to Deny + openSettings.
 */
export type SecurityDecision =
  | "allow"
  | "deny"
  | "ask"
  | "sandbox"
  | "allow_redacted"
  | "settings";

/**
 * C++ GrantLifetime enum wire tokens.
 *
 * "until_timestamp" grants carry an expiresAtMs field.  The consent card does not
 * offer this option (no date picker) but grants with this lifetime can be displayed
 * in the settings panel.
 */
export type GrantLifetime =
  | "once"
  | "session"
  | "task"
  | "until_timestamp"
  | "permanent";

// ── Nested types ──────────────────────────────────────────────────────────────

/**
 * C++ ToolIdentity — mirrors SecurityPersistence::to_json(ToolIdentity).
 *
 * toolId format: "builtin.<name>" | "mcp.<serverId>.<name>" | "plugin.<id>.<name>"
 */
export interface ToolIdentity {
  toolId: string;
  /** "builtin" | "plugin" | "mcp" */
  provider: string;
  /** MCP server id or empty string. */
  serverId: string;
  /** SHA-256 of the executable, hex-encoded.  Empty until Phase 3. */
  executableHash: string;
  /** SHA-256 of the manifest/config, hex-encoded.  Empty until Phase 3. */
  manifestHash: string;
  /** True only when a signed manifest was verified. */
  signedManifest: boolean;
}

// ── Consent wire payloads (chat IPC) ─────────────────────────────────────────

/**
 * Payload posted by C++ via `pm_host_event/security.consent.request`.
 *
 * Source: ChatWebPanel_Consent.cpp :: consent_request_to_json().
 * Only a flat subset of the C++ ConsentRequest is sent; the full ToolRequest
 * (actor, origin, workspaceId, …) is intentionally kept server-side.
 */
export interface ConsentRequestPayload {
  reqId: string;
  title: string;
  risk: SecurityRisk;
  /** Flattened ToolIdentity.toolId */
  tool: string;
  action: SecurityAction;
  /** URI or absolute path — present when the request has a ResourceTarget. */
  resource?: string;
  userGoal?: string;
  whyNeeded?: string;
  possibleRisk?: string;
  resourcePreview?: string[];
  choices?: string[];
  /** AppContainer backend names offered for this request (e.g. ["appcontainer"]). */
  sandboxBackends?: string[];
  /**
   * Pre-computed scope suggestion from the C++ gateway.
   * When present, the consent card pre-fills the scope input with this value
   * instead of the raw `resource` URI.  For example, cmd:// execute requests
   * arrive with suggestedScope="cmd://**" so a single grant covers the whole
   * session's run-tool commands rather than each individual command string.
   */
  suggestedScope?: string;
  /** Whether the UI may offer fully AI-delegated choices. */
  aiAutoAvailable?: boolean;
  /**
   * Optional AI security review. This is advisory: the UI displays what the
   * SecurityAgent inferred, and the human can apply the recommendation.
   */
  aiReview?: AiConsentReviewPayload;
  profile: SecurityProfile;
}

export interface AiConsentReviewPayload {
  /** Preset/model that produced the review. */
  presetName?: string;
  router?: string;
  model?: string;
  /** Risk entering the review and risk assessed by the reviewer. */
  inputRisk?: SecurityRisk;
  assessedRisk?: SecurityRisk;
  /** True when the reviewer raised the risk above the gateway/input risk. */
  riskRaised?: boolean;
  /** Human-readable explanation from the reviewer. */
  reason?: string;
  /** Optional extra notes to show below the primary reason. */
  notes?: string[];
  recommendation?: {
    decision?: "allow" | "deny" | "ask";
    lifetime?: GrantLifetime;
    scope?: string;
    sandboxBackend?: string;
  };
}

// ── Sandbox user-path allowlist ───────────────────────────────────────────────

export type SandboxPathMode = "read" | "write" | "read-write" | "forbidden";

export interface SandboxUserPath {
  path: string;
  mode: SandboxPathMode;
}

/**
 * Reply posted from the ConsentCard to the host IPC bridge.
 *
 * C++ reads this in ChatWebPanel_Consent.cpp :: json_to_consent_result().
 * Fields not sent are backfilled by C++ from the original ConsentRequest.
 *
 * Lifetime "until_timestamp" is not offered by the card UI (no date picker)
 * but is valid if the host ever pre-fills the reply.
 */
export interface ConsentReplyPayload {
  kind: "consentReply";
  reqId: string;
  /** "settings" is a JS extension → C++ maps it to Deny + openSettings. */
  decision: "allow" | "deny" | "settings";
  /** Only sent when decision === "allow". */
  lifetime?: GrantLifetime;
  /** Mirrors ConsentRequestPayload.tool — C++ backfills if absent. */
  tool?: string;
  /** C++ auto-generates when absent. */
  grantId?: string;
  /** Chosen sandbox backend; must be one of ConsentRequestPayload.sandboxBackends. */
  sandboxBackend?: string;
  /** True when the user selected an AI-delegated consent choice. */
  aiDelegated?: boolean;
  /** True when the user applied an advisory AI review before deciding. */
  aiReviewApplied?: boolean;
  /**
   * Scope glob or URI pattern narrowing the grant beyond the exact request target.
   * Supports `*` (any segment), `?` (single char), `**` (any depth).
   * Examples: "C:/workspace/**"  "*.png"  "https://api.example.com/**"
   *
   * C++ also accepts "scopes" (string[]) for multi-scope grants; the card sends
   * only one scope via this field. C++ backfills from the request target when
   * both "scope" and "scopes" are absent.
   */
  scope?: string;
}

// ── Capability grant (settings IPC + persistence) ─────────────────────────────

/**
 * A persisted capability grant.
 *
 * Mirrors SecurityPersistence.cpp :: to_json(CapabilityGrant) exactly.
 * Returned by the `settingsSecurityGet` RPC in the `grants` array once the
 * backend is wired (currently always [] — Phase 1 stub in CSettingsWebView.cpp).
 *
 * Timestamps use the `*Ms` suffix to match the C++ JSON key names.
 */
export interface CapabilityGrant {
  id: string;
  profile: SecurityProfile;
  /** Who performed the action: "llm" | "user" | "plugin" | … (SecurityActor wire token). */
  subject: string;
  tool: ToolIdentity;
  action: SecurityAction;
  /** Zero or more resource scope patterns (URI globs or absolute paths). */
  resourceScopes: string[];
  /** True if the grant only allows reads, never writes (even if action = write). */
  readOnly: boolean;
  /** Whether the grant permits reading files matching secret-basename patterns. */
  allowSecrets: boolean;
  /** Whether the grant permits network operations. */
  allowNetwork: boolean;
  /** Maximum number of files the grant covers in one call. */
  maxFiles: number;
  /** Maximum total bytes the grant covers in one call. */
  maxBytes: number;
  lifetime: GrantLifetime;
  /** Session id that created this grant. Empty for permanent grants. */
  sessionId: string;
  /** Task / agent-turn id. Empty when not in a task context. */
  taskId: string;
  /** Absolute workspace root path (or logical workspace id) at grant time. */
  workspaceId: string;
  /** Policy version string, e.g. "builtin-1". */
  policyVersion: string;
  /** Human-readable reason shown in audit log. */
  reason: string;
  /** True when this grant was approved by the AI consent delegate. */
  aiDelegated?: boolean;
  /** Provenance label, e.g. "human" or "ai:<preset>". */
  approvedBy?: string;
  /** Sandbox backend name ("appcontainer" | ""), empty = no containment. */
  sandboxBackend: string;
  /** Unix epoch ms — present on all persisted grants; absent on in-memory session grants. */
  createdAtMs?: number;
  /** Unix epoch ms — only present when lifetime = "until_timestamp". */
  expiresAtMs?: number;
}

// ── Settings RPC reply ────────────────────────────────────────────────────────

/** Returned by the `settingsSecurityGet` RPC (settingsSecurityGet → data field). */
export interface SecuritySettingsGetReply {
  profile: SecurityProfile;
  grants: CapabilityGrant[];
  /** Non-empty if loading the profile from disk produced an error. */
  error?: string;
}
