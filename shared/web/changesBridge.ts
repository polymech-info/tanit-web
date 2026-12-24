import { attachHostMessageListener, hasWebviewHost, postToHost } from "./hostBridge";

export type PendingChangeSummary = {
  id: string;
  session_id: string;
  path?: string;
  uri?: string;
  tool?: string;
  state?: string;
  plus?: number;
  minus?: number;
  ts?: string;
  ts_ms?: number;
  pending_count?: number;
  meta?: Record<string, unknown>;
  hunks?: unknown[];
};

export type ChangesGetResult = {
  ok: boolean;
  empty?: boolean;
  change?: PendingChangeSummary;
  changes?: PendingChangeSummary[];
  pending_count?: number;
  before_text?: string;
  after_text?: string;
  text_skipped?: boolean;
  error?: string;
};

export type ChangesResolveResult = {
  ok: boolean;
  state?: string;
  applied_text?: string;
  remaining_pending?: number;
  error?: string;
};

export type ChangesUpdatedEvent = ChangesGetResult & {
  t: "vw_changes_updated";
  path?: string;
};

type HostReply = Record<string, unknown>;

function newBridgeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function waitHostReply(
  resultType: string,
  id: string,
  timeoutMs: number,
): Promise<HostReply> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const detach = attachHostMessageListener({
      onMessage: (message) => {
        if (message.t !== resultType || asString(message.id) !== id) return;
        cleanup();
        resolve(message);
      },
    });
    const cleanup = () => {
      detach();
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };
    timer = setTimeout(() => {
      cleanup();
      reject(new Error(`${resultType} timed out`));
    }, timeoutMs);
  });
}

function parseChange(raw: unknown): PendingChangeSummary | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const rec = raw as Record<string, unknown>;
  const id = asString(rec.id);
  const session_id = asString(rec.session_id);
  if (!id || !session_id) return undefined;
  return {
    id,
    session_id,
    path: asString(rec.path) || undefined,
    uri: asString(rec.uri) || undefined,
    tool: asString(rec.tool) || undefined,
    state: asString(rec.state) || undefined,
    plus: typeof rec.plus === "number" ? rec.plus : undefined,
    minus: typeof rec.minus === "number" ? rec.minus : undefined,
    ts: asString(rec.ts) || undefined,
    ts_ms: typeof rec.ts_ms === "number" ? rec.ts_ms : undefined,
    pending_count: typeof rec.pending_count === "number" ? rec.pending_count : undefined,
    meta: rec.meta && typeof rec.meta === "object" && !Array.isArray(rec.meta)
      ? (rec.meta as Record<string, unknown>)
      : undefined,
    hunks: Array.isArray(rec.hunks) ? rec.hunks : undefined,
  };
}

function parseChanges(raw: unknown): PendingChangeSummary[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(parseChange).filter((item): item is PendingChangeSummary => !!item);
}

function parseGetPayload(reply: HostReply): ChangesGetResult {
  if (reply.ok === false) {
    return { ok: false, error: asString(reply.error) || "vw_changes_get failed" };
  }
  return {
    ok: true,
    empty: reply.empty === true,
    change: parseChange(reply.change),
    changes: parseChanges(reply.changes),
    pending_count: typeof reply.pending_count === "number" ? reply.pending_count : undefined,
    before_text: asString(reply.before_text) || undefined,
    after_text: asString(reply.after_text) || undefined,
    text_skipped: reply.text_skipped === true,
    error: asString(reply.error) || undefined,
  };
}

/** Latest (or specific) pending ChangeStore record + snapshots for a path. */
export async function requestPendingChange(
  path: string,
  opts?: { change_id?: string; timeoutMs?: number },
): Promise<ChangesGetResult> {
  if (!hasWebviewHost())
    return { ok: false, error: "host bridge unavailable" };
  const id = newBridgeId("chg");
  const replyP = waitHostReply("vw_changes_get_result", id, opts?.timeoutMs ?? 8000);
  postToHost({ t: "vw_changes_get", id, path, ...(opts?.change_id ? { change_id: opts.change_id } : {}) });
  try {
    return parseGetPayload(await replyP);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "vw_changes_get failed" };
  }
}

/** Accept / reject one change, or every pending record for the file (`scope: "file"`). */
export async function resolvePendingChange(args: {
  session_id?: string;
  change_id?: string;
  path?: string;
  action: "accept" | "reject";
  scope?: "one" | "file";
  timeoutMs?: number;
}): Promise<ChangesResolveResult> {
  if (!hasWebviewHost())
    return { ok: false, error: "host bridge unavailable" };
  const id = newBridgeId("chgres");
  const replyP = waitHostReply("vw_changes_resolve_result", id, args.timeoutMs ?? 8000);
  postToHost({
    t: "vw_changes_resolve",
    id,
    action: args.action,
    scope: args.scope ?? "one",
    ...(args.session_id ? { session_id: args.session_id } : {}),
    ...(args.change_id ? { change_id: args.change_id } : {}),
    ...(args.path ? { path: args.path } : {}),
  });
  try {
    const reply = await replyP;
    if (reply.ok !== true) {
      return { ok: false, error: asString(reply.error) || "vw_changes_resolve failed" };
    }
    return {
      ok: true,
      state: asString(reply.state) || (args.action === "reject" ? "rejected" : "accepted"),
      applied_text: asString(reply.applied_text) || undefined,
      remaining_pending: typeof reply.remaining_pending === "number" ? reply.remaining_pending : undefined,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "vw_changes_resolve failed" };
  }
}

export function parseChangesUpdated(message: Record<string, unknown>): ChangesUpdatedEvent | null {
  if (message.t !== "vw_changes_updated") return null;
  return { t: "vw_changes_updated", path: asString(message.path) || undefined, ...parseGetPayload(message) };
}
