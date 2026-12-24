/** Compact report fields ChatWebPanel persists on chat sessions and agent run logs. */

export type SessionTurnInsight = {
  index: number;
  userText: string;
  assistantText: string;
  tokensIn: number;
  tokensOut: number;
  cost: number;
  durationMs: number;
  tools: string[];
  provider?: string;
  model?: string;
};

export type SessionInsight = {
  id: string;
  title: string;
  createdAt?: number;
  updatedAt?: number;
  entryCount: number;
  turnCount: number;
  tokensIn: number;
  tokensOut: number;
  cost: number;
  durationMs: number;
  toolCount: number;
  tools: string[];
  provider?: string;
  model?: string;
  agentTaskId?: string;
  agentLogPaths: string[];
  turns: SessionTurnInsight[];
};

type UsageBits = {
  tokensIn: number;
  tokensOut: number;
  cost: number;
  durationMs: number;
  provider?: string;
  model?: string;
  tools: string[];
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function asFinite(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value.trim());
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function addUnique(list: string[], value: string | undefined) {
  if (!value) return;
  if (!list.includes(value)) list.push(value);
}

function parseAgentLog(raw: unknown): Record<string, unknown> | null {
  if (typeof raw === "string") {
    try {
      return asRecord(JSON.parse(raw));
    } catch {
      return null;
    }
  }
  return asRecord(raw);
}

function usageFromRecord(raw: unknown): UsageBits {
  const out: UsageBits = { tokensIn: 0, tokensOut: 0, cost: 0, durationMs: 0, tools: [] };
  const rec = asRecord(raw);
  if (!rec) return out;
  const usage = asRecord(rec.usage) ?? rec;
  out.tokensIn = asFinite(usage.prompt_tokens) ?? asFinite(usage.input_tokens) ?? 0;
  out.tokensOut = asFinite(usage.completion_tokens) ?? asFinite(usage.output_tokens) ?? 0;
  out.cost = asFinite(usage.cost) ?? asFinite(usage.cost_usd) ?? asFinite(rec.cost) ?? 0;
  out.durationMs = asFinite(rec.duration_ms) ?? asFinite(rec.durationMs) ?? 0;
  out.provider = asString(rec.provider) ?? asString(asRecord(rec.provider_meta)?.provider);
  out.model = asString(rec.model) ?? asString(asRecord(rec.provider_meta)?.model);
  const tokens = asRecord(rec.tokens);
  if (tokens) {
    out.tokensIn ||= asFinite(tokens.input) ?? asFinite(tokens.prompt_tokens) ?? 0;
    out.tokensOut ||= asFinite(tokens.output) ?? asFinite(tokens.completion_tokens) ?? 0;
    out.cost ||= asFinite(tokens.cost) ?? 0;
  }
  return out;
}

function mergeUsage(target: UsageBits, extra: UsageBits) {
  target.tokensIn += extra.tokensIn;
  target.tokensOut += extra.tokensOut;
  target.cost += extra.cost;
  target.durationMs += extra.durationMs;
  target.provider ||= extra.provider;
  target.model ||= extra.model;
  for (const tool of extra.tools) addUnique(target.tools, tool);
}

function usageFromLlmUsage(raw: unknown): UsageBits {
  const bits = usageFromRecord(raw);
  const rec = asRecord(raw);
  const rounds = rec && Array.isArray(rec.llm_rounds) ? rec.llm_rounds : [];
  if (rounds.length) {
    const fromRounds: UsageBits = { tokensIn: 0, tokensOut: 0, cost: 0, durationMs: 0, tools: [] };
    for (const round of rounds) mergeUsage(fromRounds, usageFromRecord(round));
    if (bits.tokensIn === 0 && bits.tokensOut === 0) {
      bits.tokensIn = fromRounds.tokensIn;
      bits.tokensOut = fromRounds.tokensOut;
    }
    if (bits.cost === 0) bits.cost = fromRounds.cost;
    if (bits.durationMs === 0) bits.durationMs = fromRounds.durationMs;
    bits.provider ||= fromRounds.provider;
    bits.model ||= fromRounds.model;
  }
  return bits;
}

function collectFromAgentLog(log: Record<string, unknown> | null): UsageBits {
  const bits: UsageBits = { tokensIn: 0, tokensOut: 0, cost: 0, durationMs: 0, tools: [] };
  if (!log) return bits;
  const result = asRecord(log.result);
  mergeUsage(bits, usageFromLlmUsage(result?.llm_usage));
  const provider = asRecord(log.provider);
  bits.provider ||= asString(provider?.router) ?? asString(provider?.provider) ?? asString(log.provider);
  bits.model ||= asString(provider?.model) ?? asString(log.model);
  const events = Array.isArray(log.events) ? log.events : [];
  for (const event of events) {
    const rec = asRecord(event);
    if (!rec) continue;
    const kind = asString(rec.kind) ?? asString(rec.type);
    const payload = asRecord(rec.payload) ?? rec;
    if (kind === "llm_round" || kind === "LlmRound") {
      mergeUsage(bits, usageFromRecord(payload));
    }
    if (kind === "tool_call" || kind === "ToolCall" || kind === "tool") {
      addUnique(bits.tools, asString(rec.tool_name) ?? asString(payload.tool) ?? asString(payload.name));
      bits.durationMs += asFinite(payload.duration_ms) ?? asFinite(rec.duration_ms) ?? 0;
    }
  }
  return bits;
}

function previewText(value: string, max = 140): string {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) addUnique(out, asString(item));
  return out;
}

export function formatSessionTokens(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  return Math.round(value).toLocaleString();
}

export function formatSessionCost(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  if (value < 0.0001) return value.toExponential(2);
  if (value < 1) return value.toFixed(4).replace(/\.?0+$/u, "") || "0";
  return value.toLocaleString(undefined, { maximumFractionDigits: 4 });
}

export function formatSessionDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  return seconds ? `${minutes}m ${seconds}s` : `${minutes}m`;
}

export function buildSessionInsight(raw: unknown): SessionInsight | null {
  const session = asRecord(raw);
  if (!session) return null;
  const id = asString(session.id);
  if (!id) return null;
  const entries = Array.isArray(session.entries) ? session.entries : [];
  const turns: SessionTurnInsight[] = [];
  let current: SessionTurnInsight | null = null;
  let absorbedUsage = false;
  let absorbedLog = false;

  const startTurn = (userText: string) => {
    current = {
      index: turns.length + 1,
      userText,
      assistantText: "",
      tokensIn: 0,
      tokensOut: 0,
      cost: 0,
      durationMs: 0,
      tools: [],
    };
    absorbedUsage = false;
    absorbedLog = false;
    turns.push(current);
    return current;
  };

  for (const entry of entries) {
    const rec = asRecord(entry);
    if (!rec) continue;
    const role = asString(rec.role) ?? "assistant";
    const text = typeof rec.text === "string" ? rec.text : "";
    if (role === "user" || !current) current = startTurn(role === "user" ? text : "");
    if (role === "assistant" && text && !current.assistantText) current.assistantText = text;
    if (role === "tool") {
      const match = /⚡\s*(\S+)/u.exec(text) ?? /\[(?:[^\]]+)\]\s*⚡\s*(\S+)/u.exec(text);
      addUnique(current.tools, match?.[1] ?? previewText(text, 32));
    }
    if (rec.llmUsage && !absorbedUsage) {
      const usage = usageFromLlmUsage(rec.llmUsage);
      current.tokensIn += usage.tokensIn;
      current.tokensOut += usage.tokensOut;
      current.cost += usage.cost;
      current.durationMs += usage.durationMs;
      current.provider ||= usage.provider;
      current.model ||= usage.model;
      absorbedUsage = true;
    }
    if (role !== "user") current.durationMs += asFinite(rec.durationMs) ?? 0;
    if (rec.agentJsonText && !absorbedLog) {
      const logBits = collectFromAgentLog(parseAgentLog(rec.agentJsonText));
      if (current.tokensIn === 0 && current.tokensOut === 0) {
        current.tokensIn = logBits.tokensIn;
        current.tokensOut = logBits.tokensOut;
      }
      if (current.cost === 0) current.cost = logBits.cost;
      if (!current.durationMs) current.durationMs = logBits.durationMs;
      current.provider ||= logBits.provider;
      current.model ||= logBits.model;
      for (const tool of logBits.tools) addUnique(current.tools, tool);
      absorbedLog = true;
    }
  }

  const fallbackLog = collectFromAgentLog(parseAgentLog(session.agentJsonText));
  if (turns.length === 0 && (entries.length > 0 || fallbackLog.tokensIn || fallbackLog.tools.length)) {
    startTurn("");
    if (current) mergeUsage(current, fallbackLog);
  }

  const tools: string[] = [];
  let tokensIn = 0;
  let tokensOut = 0;
  let cost = 0;
  let durationMs = 0;
  let provider: string | undefined;
  let model: string | undefined;
  for (const turn of turns) {
    tokensIn += turn.tokensIn;
    tokensOut += turn.tokensOut;
    cost += turn.cost;
    durationMs += turn.durationMs;
    provider ||= turn.provider;
    model ||= turn.model;
    for (const tool of turn.tools) addUnique(tools, tool);
  }
  if (tokensIn === 0 && tokensOut === 0) {
    tokensIn = fallbackLog.tokensIn;
    tokensOut = fallbackLog.tokensOut;
  }
  if (cost === 0) cost = fallbackLog.cost;
  if (durationMs === 0) durationMs = fallbackLog.durationMs;
  provider ||= fallbackLog.provider;
  model ||= fallbackLog.model;
  for (const tool of fallbackLog.tools) addUnique(tools, tool);

  return {
    id,
    title: asString(session.title) ?? "",
    createdAt: asFinite(session.createdAt),
    updatedAt: asFinite(session.updatedAt),
    entryCount: entries.length,
    turnCount: turns.length,
    tokensIn,
    tokensOut,
    cost,
    durationMs,
    toolCount: tools.length,
    tools,
    provider,
    model,
    agentTaskId: asString(session.agent_task_id),
    agentLogPaths: stringList(session.agent_log_paths),
    turns,
  };
}
