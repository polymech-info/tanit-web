/**
 * Pure helpers for typed-agent assistant streaming (see docs/llm/llm-streaming.md).
 * Kept separate from pmChatStore so lifecycle rules can be unit-tested without Zustand.
 */

export type StreamChatEntry = {
  id: number;
  role: "user" | "assistant" | "tool" | "system" | "error" | "image" | "file" | "shell" | "thinking" | "consent" | "ask" | "ui";
  text: string;
  ts?: number;
  agentRunId?: string;
  streaming?: boolean;
};

/** Host → web payload for typed-agent streaming events. */
export type AgentStreamPayload = {
  runId?: string;
  chatSessionId?: string;
  agentSessionId?: string;
  seq?: number;
  delta?: string;
  text?: string;
  agentPrefix?: string;
  reason?: string;
};

export type AgentLiveRun = {
  entryId: number | null;
  lastSeq: number;
  prefix: string;
  text: string;
  streaming: boolean;
};

export type AgentStreamSlice = {
  activeSessionId: string;
  entries: StreamChatEntry[];
  nextId: number;
  agentLiveRunsBySession: Record<string, Record<string, AgentLiveRun>>;
};

export function pruneAgentLiveRun(
  sessions: Record<string, Record<string, AgentLiveRun>>,
  chatSessionId: string,
  runId: string,
): Record<string, Record<string, AgentLiveRun>> {
  const sid = chatSessionId.trim();
  const rid = runId.trim();
  if (!sid || !rid || !sessions[sid]?.[rid]) return sessions;
  const next = { ...sessions };
  const runs = { ...next[sid] };
  delete runs[rid];
  if (Object.keys(runs).length === 0) delete next[sid];
  else next[sid] = runs;
  return next;
}

/** Remove all live-run tracking rows for a finished agent run id. */
export function pruneLiveRunsForRunId(
  sessions: Record<string, Record<string, AgentLiveRun>>,
  runId: string,
): Record<string, Record<string, AgentLiveRun>> {
  const rid = runId.trim();
  if (!rid) return sessions;
  let changed = false;
  const next: Record<string, Record<string, AgentLiveRun>> = {};
  for (const [sid, runs] of Object.entries(sessions)) {
    if (!runs[rid]) {
      next[sid] = runs;
      continue;
    }
    changed = true;
    const pruned = { ...runs };
    delete pruned[rid];
    if (Object.keys(pruned).length > 0) next[sid] = pruned;
  }
  return changed ? next : sessions;
}

export function hydrateAgentStreamsIntoEntries(
  entries: StreamChatEntry[],
  nextId: number,
  runs: Record<string, AgentLiveRun> | undefined,
): { entries: StreamChatEntry[]; nextId: number; runs: Record<string, AgentLiveRun> } {
  if (!runs) return { entries, nextId, runs: {} };
  let out = entries;
  let nid = nextId;
  const updatedRuns = { ...runs };
  for (const [runId, run] of Object.entries(runs)) {
    if (!run.streaming || !run.text) continue;
    if (run.entryId != null && out.some((e) => e.id === run.entryId)) {
      out = out.map((e) =>
        e.id === run.entryId
          ? { ...e, text: run.text, streaming: true, agentRunId: runId }
          : e,
      );
      updatedRuns[runId] = { ...run, entryId: run.entryId };
    } else {
      const id = nid++;
      out = [
        ...out,
        {
          id,
          role: "assistant" as const,
          text: run.text,
          ts: Date.now(),
          agentRunId: runId,
          streaming: true,
        },
      ];
      updatedRuns[runId] = { ...run, entryId: id };
    }
  }
  return { entries: out, nextId: nid, runs: updatedRuns };
}

function sessionRuns(
  sessions: Record<string, Record<string, AgentLiveRun>>,
  chatSessionId: string,
): Record<string, AgentLiveRun> {
  return { ...(sessions[chatSessionId] || {}) };
}

export function applyAssistantDelta(
  slice: AgentStreamSlice,
  o: AgentStreamPayload,
): Partial<AgentStreamSlice> | null {
  const runId = String(o.runId || "").trim();
  const chatSessionId = String(o.chatSessionId || "").trim();
  const delta = String(o.delta || "");
  const seq = typeof o.seq === "number" && Number.isFinite(o.seq) ? o.seq : -1;
  if (!runId || !chatSessionId || !delta) return null;

  const sessions = { ...slice.agentLiveRunsBySession };
  const runs = sessionRuns(sessions, chatSessionId);
  let run = runs[runId];
  if (!run) {
    run = {
      entryId: null,
      lastSeq: -1,
      prefix: String(o.agentPrefix || ""),
      text: "",
      streaming: true,
    };
  }
  if (seq <= run.lastSeq) return null;

  const prefix = run.prefix || String(o.agentPrefix || "");
  const base = run.text || prefix;
  const nextText = base + delta;
  const updatedRun: AgentLiveRun = {
    ...run,
    prefix,
    lastSeq: seq,
    text: nextText,
    streaming: true,
  };

  if (chatSessionId !== slice.activeSessionId) {
    sessions[chatSessionId] = { ...runs, [runId]: updatedRun };
    return { agentLiveRunsBySession: sessions };
  }

  let entries = slice.entries;
  let nextId = slice.nextId;
  if (run.entryId != null) {
    entries = entries.map((e) =>
      e.id === run.entryId
        ? { ...e, text: nextText, streaming: true, agentRunId: runId }
        : e,
    );
    updatedRun.entryId = run.entryId;
  } else {
    const id = nextId++;
    entries = [
      ...entries,
      {
        id,
        role: "assistant" as const,
        text: nextText,
        ts: Date.now(),
        agentRunId: runId,
        streaming: true,
      },
    ];
    updatedRun.entryId = id;
  }

  sessions[chatSessionId] = { ...runs, [runId]: updatedRun };
  return { entries, nextId, agentLiveRunsBySession: sessions };
}

function resolveCompleteText(run: AgentLiveRun | undefined, incoming: string): string {
  const streamed = run?.text || "";
  const prefix = run?.prefix || "";
  if (!incoming) return streamed;
  if (!streamed) {
    return prefix && !incoming.startsWith(prefix) ? prefix + incoming : incoming;
  }
  if (incoming === streamed) return streamed;
  if (prefix && streamed.startsWith(prefix)) {
    const body = streamed.slice(prefix.length);
    if (incoming === body) return streamed;
    if (incoming.startsWith(prefix)) return incoming;
    return prefix + incoming;
  }
  return incoming;
}

export function applyCompleteAssistantText(
  slice: AgentStreamSlice,
  o: AgentStreamPayload,
): Partial<AgentStreamSlice> | null {
  const runId = String(o.runId || "").trim();
  const chatSessionId = String(o.chatSessionId || "").trim();
  const incoming = String(o.text || "");
  if (!runId || !chatSessionId) return null;

  const sessions = { ...slice.agentLiveRunsBySession };
  const runs = sessionRuns(sessions, chatSessionId);
  const run = runs[runId];
  const text = resolveCompleteText(run, incoming);
  const isActive = chatSessionId === slice.activeSessionId;
  const newSessions = pruneAgentLiveRun(sessions, chatSessionId, runId);

  if (run?.entryId != null && isActive) {
    const entries = slice.entries.map((e) =>
      e.id === run.entryId
        ? { ...e, text, streaming: false, agentRunId: runId }
        : e,
    );
    return { entries, agentLiveRunsBySession: newSessions };
  }

  if (isActive && text) {
    return {
      entries: [
        ...slice.entries,
        {
          id: slice.nextId,
          role: "assistant" as const,
          text,
          ts: Date.now(),
        },
      ],
      nextId: slice.nextId + 1,
      agentLiveRunsBySession: newSessions,
    };
  }

  if (newSessions !== sessions) return { agentLiveRunsBySession: newSessions };
  return null;
}

export function applyResetAssistantStream(
  slice: AgentStreamSlice,
  o: AgentStreamPayload,
): Partial<AgentStreamSlice> | null {
  const runId = String(o.runId || "").trim();
  const chatSessionId = String(o.chatSessionId || "").trim();
  if (!runId || !chatSessionId) return null;

  const sessions = { ...slice.agentLiveRunsBySession };
  const runs = sessionRuns(sessions, chatSessionId);
  const run = runs[runId];
  const newSessions = pruneAgentLiveRun(sessions, chatSessionId, runId);

  if (chatSessionId !== slice.activeSessionId) {
    if (newSessions === sessions) return null;
    return { agentLiveRunsBySession: newSessions };
  }

  if (run?.entryId != null) {
    const entries = slice.entries.filter((e) => e.id !== run.entryId);
    return { entries, agentLiveRunsBySession: newSessions };
  }

  if (newSessions !== sessions) return { agentLiveRunsBySession: newSessions };
  return null;
}
