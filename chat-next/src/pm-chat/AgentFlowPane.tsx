import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  type Node,
  type Edge,
  useNodesState,
  useEdgesState,
  type NodeMouseHandler,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Play, Square, Bot, Wrench, CheckCircle, XCircle, MessageSquare, X,
  ChevronDown, ChevronRight, Link, Zap, User, Brain,
  Sparkles, Database, ShieldCheck, ShieldAlert, AlertTriangle,
} from "lucide-react";
import { AssistantMarkdownBody } from "./AssistantMarkdownBody";
import { contextPathOpenTitle } from "./contextPathOpen";
import type { ChatEntry, TurnLlmUsageAggregate } from "./pmChatStore";
import { usePmChatStore } from "./pmChatStore";

function useIsDark(): boolean {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  useEffect(() => {
    const obs = new MutationObserver(() => setDark(document.documentElement.classList.contains("dark")));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return dark;
}

// ── Node data type ────────────────────────────────────────────────────────────

type NodeData = Record<string, unknown> & {
  label: string;
  subtitle?: string;
  details?: Record<string, string>;
  ok?: boolean;
};

// ── Node components ───────────────────────────────────────────────────────────

function StartNode({ data, selected }: { data: NodeData; selected?: boolean }) {
  return (
    <div className={`rounded-lg border-2 px-3 py-2 shadow-sm transition-all ${
      selected ? "border-emerald-600 bg-emerald-200 dark:border-emerald-400 dark:bg-emerald-900 ring-2 ring-emerald-500"
               : "border-emerald-500 bg-emerald-100 dark:border-emerald-500 dark:bg-emerald-950"
    } text-emerald-900 dark:text-emerald-100`}>
      <div className="flex items-center gap-2">
        <Play className="h-4 w-4 shrink-0" />
        <span className="text-sm font-semibold">{data.label}</span>
      </div>
      {data.subtitle && <div className="mt-1 truncate text-[10px] opacity-80">{data.subtitle}</div>}
    </div>
  );
}

function LLMNode({ data, selected }: { data: NodeData; selected?: boolean }) {
  return (
    <div className={`rounded-lg border-2 px-3 py-2 shadow-sm transition-all ${
      selected ? "border-blue-600 bg-blue-200 dark:border-blue-400 dark:bg-blue-900 ring-2 ring-blue-500"
               : "border-blue-500 bg-blue-100 dark:border-blue-500 dark:bg-blue-950"
    } text-blue-900 dark:text-blue-100`}>
      <div className="flex items-center gap-2">
        <Bot className="h-4 w-4 shrink-0" />
        <span className="text-sm font-semibold">{data.label}</span>
      </div>
      {data.subtitle && <div className="mt-1 truncate text-[10px] opacity-80">{data.subtitle}</div>}
    </div>
  );
}

function ToolCallNode({ data, selected }: { data: NodeData; selected?: boolean }) {
  return (
    <div className={`rounded-lg border-2 px-3 py-2 shadow-sm transition-all ${
      selected ? "border-amber-600 bg-amber-200 dark:border-amber-400 dark:bg-amber-900 ring-2 ring-amber-500"
               : "border-amber-500 bg-amber-100 dark:border-amber-500 dark:bg-amber-950"
    } text-amber-900 dark:text-amber-100`}>
      <div className="flex items-center gap-2">
        <Wrench className="h-4 w-4 shrink-0" />
        <span className="text-sm font-semibold">{data.label}</span>
      </div>
      {data.subtitle && <div className="mt-1 truncate text-[10px] opacity-80">{data.subtitle}</div>}
    </div>
  );
}

function ToolResultNode({ data, selected }: { data: NodeData; selected?: boolean }) {
  const isOk = data.ok;
  return (
    <div className={`rounded-lg border-2 px-3 py-2 shadow-sm transition-all ${
      selected
        ? isOk ? "border-green-600 bg-green-200 dark:border-green-400 dark:bg-green-900 ring-2 ring-green-500"
               : "border-red-600 bg-red-200 dark:border-red-400 dark:bg-red-900 ring-2 ring-red-500"
        : isOk ? "border-green-500 bg-green-100 dark:border-green-500 dark:bg-green-950"
               : "border-red-500 bg-red-100 dark:border-red-500 dark:bg-red-950"
    } ${isOk ? "text-green-900 dark:text-green-100" : "text-red-900 dark:text-red-100"}`}>
      <div className="flex items-center gap-2">
        {isOk ? <CheckCircle className="h-4 w-4 shrink-0" /> : <XCircle className="h-4 w-4 shrink-0" />}
        <span className="text-sm font-semibold">{data.label}</span>
      </div>
      {data.subtitle && <div className="mt-1 truncate text-[10px] opacity-80">{data.subtitle}</div>}
    </div>
  );
}

function AssistantNode({ data, selected }: { data: NodeData; selected?: boolean }) {
  return (
    <div className={`rounded-lg border-2 px-3 py-2 shadow-sm transition-all ${
      selected ? "border-purple-600 bg-purple-200 dark:border-purple-400 dark:bg-purple-900 ring-2 ring-purple-500"
               : "border-purple-500 bg-purple-100 dark:border-purple-500 dark:bg-purple-950"
    } text-purple-900 dark:text-purple-100`}>
      <div className="flex items-center gap-2">
        <MessageSquare className="h-4 w-4 shrink-0" />
        <span className="text-sm font-semibold">{data.label}</span>
      </div>
      {data.subtitle && <div className="mt-1 truncate text-[10px] opacity-80">{data.subtitle}</div>}
    </div>
  );
}

function EndNode({ data, selected }: { data: NodeData; selected?: boolean }) {
  return (
    <div className={`rounded-lg border-2 px-3 py-2 shadow-sm transition-all ${
      selected ? "border-gray-600 bg-gray-300 dark:border-gray-400 dark:bg-gray-800 ring-2 ring-gray-500"
               : "border-gray-500 bg-gray-200 dark:border-gray-500 dark:bg-gray-900"
    } text-gray-900 dark:text-gray-100`}>
      <div className="flex items-center gap-2">
        <Square className="h-4 w-4 shrink-0" />
        <span className="text-sm font-semibold">{data.label}</span>
      </div>
      {data.subtitle && <div className="mt-1 truncate text-[10px] opacity-80">{data.subtitle}</div>}
    </div>
  );
}

const nodeTypes = {
  start: StartNode,
  llm: LLMNode,
  toolCall: ToolCallNode,
  toolResult: ToolResultNode,
  assistant: AssistantNode,
  end: EndNode,
};

// ── Tool text parsing ─────────────────────────────────────────────────────────
// ToolCall entries: "⚡ image_compress · /path/to/file"  (no ✓/✗)
// ToolResult entries: "⚡ image_compress ✓ 2/2"          (has ✓ or ✗)

function parseToolEntry(text: string): { toolName: string; isResult: boolean; ok: boolean; status: string } {
  const stripped = text.replace(/^⚡\s*/, "").trim();
  // Detect result by ✓ or ✗ markers
  const okMatch = stripped.match(/^(\S+)\s+✓\s*(.*)$/u);
  if (okMatch) return { toolName: okMatch[1], isResult: true, ok: true,  status: okMatch[2].trim() || "ok" };
  const failMatch = stripped.match(/^(\S+)\s+✗\s*(.*)$/u) ?? stripped.match(/^(\S+)\s+\((\d+ failed.*)\)$/);
  if (failMatch) return { toolName: failMatch[1], isResult: true, ok: false, status: failMatch[2]?.trim() || "failed" };
  // It's a call entry — extract tool name (first word)
  const callMatch = stripped.match(/^(\S+)\s*(.*)/);
  const toolName = callMatch ? callMatch[1] : stripped;
  const args = callMatch ? callMatch[2].replace(/^·\s*/, "").trim() : "";
  return { toolName, isResult: false, ok: true, status: args };
}

// ── LLM round helpers ─────────────────────────────────────────────────────────

type LlmRound = {
  provider?: string;  // stamped by agent.cpp from ProviderSettings::router (e.g. "openrouter")
  model?: string;     // model id from the API response body (e.g. "anthropic/claude-4.6-sonnet-20260217")
  id?: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
};

/**
 * Resolved routing provider (e.g. "openrouter", "anthropic", "openai").
 * Only uses the explicitly stamped `provider` field — never infers from the model string,
 * because "anthropic/claude-..." is OpenRouter's model-slug convention, not the router name.
 */
function resolveProvider(r: LlmRound): string {
  return r.provider?.trim() ?? "";
}

/**
 * Model id as returned by the API. Shown as-is — it may include an org prefix
 * (e.g. "anthropic/claude-4.6-sonnet-20260217") which is the model slug, not the provider.
 */
function resolveModel(r: LlmRound): string {
  return r.model ?? "";
}

function roundDetails(r: LlmRound): Record<string, string> {
  const d: Record<string, string> = {};
  const provider = resolveProvider(r);
  const model    = resolveModel(r);
  if (provider) d.Provider = provider;
  if (model)    d.Model    = model;
  if (r.id) d["Round ID"] = r.id;
  if (r.usage?.prompt_tokens != null) d["Prompt tokens"] = r.usage.prompt_tokens.toLocaleString();
  if (r.usage?.completion_tokens != null) d["Completion tokens"] = r.usage.completion_tokens.toLocaleString();
  if (r.usage?.cost) d.Cost = `$${r.usage.cost.toFixed(4)}`;
  return d;
}

function roundSubtitle(r: LlmRound): string {
  const m   = resolveModel(r);
  const tok = r.usage?.completion_tokens;
  if (m && tok) return `${m} · ${tok} tok`;
  if (m)        return m;
  if (tok)      return `${tok} tok`;
  return "";
}

// ── Agent run log (from agentJsonText in the store) ───────────────────────────

type PlannerMeta = {
  intent?: string;
  action?: string;
  subject?: string;
  confidence?: number;
  selected_tools?: string[];
  effective_tools?: string[];
  strategy?: string;
  duration_ms?: number;
  fallback?: boolean;
  reason?: string;
  prompt_source?: string;
  prompt_path?: string | null;
  messages?: TranscriptMessage[];
};

type PromptMeta = {
  source?: string;
  path?: string | null;
  mode?: string;
};

type TranscriptMessage = {
  role?: string;
  content?: string | null;
};

type AgentTranscript = {
  planner?: PlannerMeta;
  prompts?: {
    system?: PromptMeta;
    mode_overlay?: PromptMeta;
  };
  messages?: TranscriptMessage[];
};

type AgentLogEvent = {
  kind: string;
  detail?: Record<string, unknown>;
  text?: string;
  tool?: string;
};

type AgentRunLog = {
  events: AgentLogEvent[];
  result?: {
    transcript?: AgentTranscript;
    iterations?: number;
    final_text?: string;
  };
  provider?: { planner_enabled?: boolean; model?: string; router?: string };
};

type JsonRecord = Record<string, unknown>;

function parseAgentRunLog(text: string | null): AgentRunLog | null {
  if (!text) return null;
  try {
    const p = JSON.parse(text);
    if (!p || !Array.isArray(p.events)) return null;
    return p as AgentRunLog;
  } catch {
    return null;
  }
}

function logForTurn(turn: Turn): AgentRunLog | null {
  return parseAgentRunLog(turn.user.agentJsonText ?? null);
}

function getLogPlanner(log: AgentRunLog): PlannerMeta | null {
  const p = log.result?.transcript?.planner;
  if (!p || typeof p !== "object") return null;
  if ((p as PlannerMeta).fallback) return null;
  return p as PlannerMeta;
}

function getLogMemoryEvent(log: AgentRunLog): AgentLogEvent | null {
  return log.events.find(e => e.kind === "memory_update") ?? null;
}

function getLogSelfCheck(log: AgentRunLog): AgentLogEvent | null {
  return log.events.find(e => e.kind === "self_check") ?? null;
}

function getLogClarification(log: AgentRunLog): AgentLogEvent | null {
  return log.events.find(e => e.kind === "clarification_needed") ?? null;
}

function asRecord(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : null;
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function numberValue(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

type PromptDisplay = {
  key: string;
  label: string;
  source?: string;
  path?: string | null;
  content?: string;
};

function firstMessageContent(messages: TranscriptMessage[] | undefined, role: string): string | undefined {
  const msg = messages?.find(m => m.role === role && typeof m.content === "string" && m.content.length > 0);
  return typeof msg?.content === "string" ? msg.content : undefined;
}

function getLogPrompts(log: AgentRunLog): PromptDisplay[] {
  const transcript = log.result?.transcript;
  if (!transcript) return [];

  const prompts: PromptDisplay[] = [];
  const systemContent = firstMessageContent(transcript.messages, "system");
  const systemMeta = transcript.prompts?.system;
  if (systemContent || systemMeta) {
    prompts.push({
      key: "system",
      label: "System prompt",
      source: systemMeta?.source,
      path: systemMeta?.path ?? null,
      content: systemContent,
    });
  }

  const planner = transcript.planner;
  const plannerContent = firstMessageContent(planner?.messages, "system");
  if (plannerContent || planner?.prompt_source || planner?.prompt_path) {
    prompts.push({
      key: "planner",
      label: "Planner prompt",
      source: planner?.prompt_source,
      path: planner?.prompt_path ?? null,
      content: plannerContent,
    });
  }

  return prompts;
}

// ── Turn grouping ─────────────────────────────────────────────────────────────

type Turn = { user: ChatEntry; tools: ChatEntry[]; assistant: ChatEntry | null };

function groupIntoTurns(entries: ChatEntry[]): Turn[] {
  const turns: Turn[] = [];
  let i = 0;
  while (i < entries.length) {
    const e = entries[i];
    if (e.role === "user") {
      const tools: ChatEntry[] = [];
      let j = i + 1;
      // Collect tool/file entries for this turn, skipping over mid-turn
      // entries like system (setRunFolder), shell (run tool), image, error
      // that can appear between the user prompt and the final assistant reply.
      while (j < entries.length) {
        const r = entries[j].role;
        if (r === "user" || r === "assistant") break;
        if (r === "tool" || r === "file") {
          const text = (entries[j].text || "").trim();
          if (!tools.some((t) => t.role === r && (t.text || "").trim() === text))
            tools.push(entries[j]);
        }
        j++;
      }
      const assistant =
        j < entries.length && entries[j].role === "assistant" ? entries[j] : null;
      turns.push({ user: e, tools, assistant });
      i = assistant ? j + 1 : j;
    } else {
      i++;
    }
  }
  return turns;
}

// ── Flow builder from entries ─────────────────────────────────────────────────

function buildFlowFromEntries(entries: ChatEntry[]): { nodes: Node<NodeData>[]; edges: Edge[] } {
  const turns = groupIntoTurns(entries);
  if (turns.length === 0) return { nodes: [], edges: [] };

  const nodes: Node<NodeData>[] = [];
  const edges: Edge[] = [];
  let nodeId = 0;
  const centerX = 180;
  let currentY = 20;
  const gapY = 24;

  function addNode(type: string, data: NodeData): string {
    const id = `node-${nodeId++}`;
    nodes.push({ id, type, position: { x: centerX, y: currentY }, data });
    currentY += 60 + gapY;
    return id;
  }

  function addEdge(source: string, target: string, opts?: Partial<Edge>) {
    edges.push({ id: `e-${source}-${target}`, source, target, type: "smoothstep", ...opts });
  }

  // Start node from first user prompt
  const firstUser = turns[0].user;
  let lastId = addNode("start", {
    label: "Start",
    subtitle: firstUser.text.slice(0, 50),
    details: { Prompt: firstUser.text },
  });

  for (let ti = 0; ti < turns.length; ti++) {
    const turn = turns[ti];

    // If this is not the first turn, show the user message as a continuation node
    if (ti > 0) {
      const contId = addNode("start", {
        label: `Turn ${ti + 1}`,
        subtitle: turn.user.text.slice(0, 50),
        details: { Prompt: turn.user.text },
      });
      addEdge(lastId, contId);
      lastId = contId;
    }

    // llm_rounds — prefer from user (set by setTurnLlmUsage), fall back to assistant
    const usage: TurnLlmUsageAggregate | undefined = turn.user.llmUsage ?? turn.assistant?.llmUsage;
    const rawRounds = Array.isArray(usage?.llm_rounds) ? (usage!.llm_rounds as LlmRound[]) : [];

    // Parse tool entries into call/result pairs
    type ToolPair = { call: ChatEntry | null; result: ChatEntry | null; toolName: string; ok: boolean; status: string; callArgs: string };
    const toolPairs: ToolPair[] = [];
    {
      let pending: ChatEntry | null = null;
      let pendingParsed: ReturnType<typeof parseToolEntry> | null = null;
      for (const te of turn.tools) {
        const parsed = parseToolEntry(te.text);
        if (!parsed.isResult) {
          // New call — flush any orphan pending call without a result
          if (pending) toolPairs.push({ call: pending, result: null, toolName: pendingParsed!.toolName, ok: true, status: "", callArgs: pendingParsed!.status });
          pending = te;
          pendingParsed = parsed;
        } else {
          // Result — pair with pending call (or standalone if none)
          toolPairs.push({ call: pending, result: te, toolName: parsed.toolName, ok: parsed.ok, status: parsed.status, callArgs: pendingParsed?.status ?? "" });
          pending = null;
          pendingParsed = null;
        }
      }
      if (pending) toolPairs.push({ call: pending, result: null, toolName: pendingParsed!.toolName, ok: true, status: "pending", callArgs: pendingParsed!.status });
    }

    // Build LLM + tool nodes
    // Strategy:
    //   - If 0 rounds info: single LLM → tools → Response
    //   - If N rounds: LLM_1 → all tools → LLM_2..N (final round) → Response
    //     (we don't know per-round tool split from entries, so all tools go after round 1)
    const numRounds = rawRounds.length;

    // Model that drove the tool calls (round 0, or empty if unknown)
    const triggerRound: LlmRound | null = numRounds > 0 ? rawRounds[0] : null;

    if (numRounds === 0) {
      // No round data — single LLM block with no details
      const llmId = addNode("llm", { label: "LLM" });
      addEdge(lastId, llmId, { animated: true });
      lastId = llmId;
    } else {
      // First round
      const r0 = rawRounds[0];
      const llmId = addNode("llm", {
        label: numRounds > 1 ? "LLM 1" : "LLM",
        subtitle: roundSubtitle(r0),
        details: roundDetails(r0),
      });
      addEdge(lastId, llmId, { animated: true });
      lastId = llmId;
    }

    // Base details for a tool call node (no provider — agent LLM is on the preceding LLM node).
    // For result nodes, we additionally show the tool's own execution provider/model when
    // available (stamped by tools like image_understand that invoke a vision LLM internally).
    function toolCallDetails(toolName: string): Record<string, string> {
      const d: Record<string, string> = { Tool: toolName };
      if (triggerRound?.id) d["Triggered by"] = triggerRound.id;
      return d;
    }
    function toolResultDetails(toolName: string, resultEntry: ChatEntry | null): Record<string, string> {
      const d: Record<string, string> = { Tool: toolName };
      if (resultEntry?.toolProvider) d.Provider = resultEntry.toolProvider;
      if (resultEntry?.toolModel)    d.Model    = resultEntry.toolModel;
      if (triggerRound?.id) d["Triggered by"] = triggerRound.id;
      return d;
    }

    // Tool call / result pairs
    for (const pair of toolPairs) {
      const callDetails = toolCallDetails(pair.toolName);
      if (pair.callArgs) callDetails.Args = pair.callArgs;
      const callId = addNode("toolCall", {
        label: "Tool Call",
        subtitle: pair.toolName,
        details: callDetails,
      });
      addEdge(lastId, callId, { animated: true });
      lastId = callId;

      if (pair.result !== null) {
        const resultDetails = toolResultDetails(pair.toolName, pair.result);
        resultDetails.Status = pair.ok ? "Success" : "Failed";
        if (pair.status) resultDetails.Summary = pair.status;
        const resultId = addNode("toolResult", {
          label: pair.ok ? "✓ Success" : "✗ Error",
          subtitle: pair.status,
          ok: pair.ok,
          details: resultDetails,
        });
        addEdge(lastId, resultId, { style: { stroke: pair.ok ? "#22c55e" : "#ef4444", strokeWidth: 2 } });
        lastId = resultId;
      }
    }

    // Remaining LLM rounds (rounds 2..N)
    for (let ri = 1; ri < numRounds; ri++) {
      const r = rawRounds[ri];
      const llmId = addNode("llm", {
        label: `LLM ${ri + 1}`,
        subtitle: roundSubtitle(r),
        details: roundDetails(r),
      });
      addEdge(lastId, llmId, { animated: true });
      lastId = llmId;
    }

    // Response (assistant text)
    if (turn.assistant) {
      const text = turn.assistant.text;
      const respId = addNode("assistant", {
        label: "Response",
        subtitle: `"${text.slice(0, 50)}${text.length > 50 ? "…" : ""}"`,
        details: { "Full response": text },
      });
      addEdge(lastId, respId, { animated: true });
      lastId = respId;
    }
  }

  // End node with aggregate usage
  const lastTurn = turns[turns.length - 1];
  const totalUsage = lastTurn.user.llmUsage ?? lastTurn.assistant?.llmUsage;
  const endDetails: Record<string, string> = {};
  if (totalUsage) {
    if (totalUsage.total_tokens) endDetails["Total tokens"] = totalUsage.total_tokens.toLocaleString();
    if (totalUsage.cost) endDetails["Total cost"] = `$${totalUsage.cost.toFixed(4)}`;
    const nRounds = Array.isArray(totalUsage.llm_rounds) ? totalUsage.llm_rounds.length : 0;
    if (nRounds) endDetails.Rounds = String(nRounds);
  }
  const totalTurns = turns.length;
  const endId = addNode("end", {
    label: "End",
    subtitle: [
      totalTurns > 1 ? `${totalTurns} turns` : "",
      totalUsage?.cost ? `$${totalUsage.cost.toFixed(3)}` : "",
    ].filter(Boolean).join(" · "),
    details: endDetails,
  });
  addEdge(lastId, endId);

  return { nodes, edges };
}

// ── Details panel ─────────────────────────────────────────────────────────────

function formatJsonValue(value: string): React.ReactNode {
  if (!value.trim().startsWith("{") && !value.trim().startsWith("[")) {
    return <span className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">{value}</span>;
  }
  try {
    const parsed = JSON.parse(value);
    const formatted = JSON.stringify(parsed, null, 2);
    const lines = formatted.split("\n");
    return (
      <div className="font-mono text-xs leading-relaxed">
        {lines.map((line, i) => {
          const keyMatch = line.match(/^(\s*)("[^"]+")(:)/);
          if (keyMatch) {
            const [, indent, key, colon] = keyMatch;
            const rest = line.slice(keyMatch[0].length);
            return (
              <div key={i} className="whitespace-pre">
                <span className="text-slate-400">{indent}</span>
                <span className="text-blue-600 dark:text-blue-400">{key}</span>
                <span className="text-slate-500">{colon}</span>
                <span className={rest.includes('"') ? "text-green-600 dark:text-green-400" : "text-amber-600 dark:text-amber-400"}>{rest}</span>
              </div>
            );
          }
          return <div key={i} className={`whitespace-pre ${line.includes('"') ? "text-green-600 dark:text-green-400" : "text-amber-600 dark:text-amber-400"}`}>{line}</div>;
        })}
      </div>
    );
  } catch {
    return <span className="text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">{value}</span>;
  }
}

function DetailsPanel({ node, onClose }: { node: Node<NodeData> | null; onClose: () => void }) {
  if (!node) return null;
  const details = node.data.details ?? {};
  const hasDetails = Object.keys(details).length > 0;
  return (
    <div className="absolute right-0 top-0 bottom-0 w-80 border-l border-slate-200 shadow-xl dark:border-slate-700 z-10 flex flex-col bg-white dark:bg-surface-dark">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-700">
        <span className="font-semibold text-slate-900 dark:text-slate-100">{node.data.label}</span>
        <button type="button" onClick={onClose} className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-700">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        {node.data.subtitle && (
          <div className="mb-4 rounded p-2 text-sm text-slate-700 dark:text-slate-300">{node.data.subtitle}</div>
        )}
        {hasDetails ? (
          <div className="space-y-4">
            {Object.entries(details).map(([key, value]) => (
              <div key={key} className="rounded border border-slate-100 dark:border-slate-800">
                <div className="border-b border-slate-100 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">{key}</div>
                <div className="p-3">{formatJsonValue(value)}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-sm text-slate-500 italic">No details available</div>
        )}
      </div>
    </div>
  );
}

// ── Sequence diagram ──────────────────────────────────────────────────────────

/** One LLM round, assembled from llm_rounds[] + tool pairs. */
type SeqRound = {
  index: number;
  model: string;
  responseId?: string;
  /** true for round 2+ — stateful chain via previous_response_id */
  stateful: boolean;
  tokens: { input?: number; output?: number; reasoning?: number; cost?: number };
  durationMs?: number;
  tools: Array<{ name: string; args?: string; result?: string; ok: boolean; summary?: string; durationMs?: number }>;
  thinking?: string;
};

type ToolTelemetry = {
  id?: string;
  name: string;
  roundIndex: number;
  args?: string;
  result?: string;
  ok?: boolean;
  summary?: string;
  durationMs?: number;
};

function fmtTok(n: number | undefined): string {
  if (n == null) return "—";
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

function fmtDuration(ms: number | undefined): string {
  if (ms == null || ms < 0) return "";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function prettyJson(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function eventDetail(event: AgentLogEvent): Record<string, unknown> {
  return event.detail && typeof event.detail === "object" ? event.detail : {};
}

function eventRoundIndex(event: AgentLogEvent, fallback: number): number {
  const d = eventDetail(event);
  const raw = typeof d.round === "number" ? d.round : fallback + 1;
  return Math.max(0, raw - 1);
}

function resultSummary(envelope: Record<string, unknown> | undefined): string | undefined {
  if (!envelope) return undefined;
  const summary = envelope.summary as Record<string, unknown> | undefined;
  if (summary && typeof summary === "object") {
    const total = typeof summary.total === "number" ? summary.total : undefined;
    const ok = typeof summary.succeeded === "number" ? summary.succeeded : undefined;
    const fail = typeof summary.failed === "number" ? summary.failed : undefined;
    if (total != null && ok != null) {
      return fail && fail > 0 ? `${ok}/${total} ok (${fail} failed)` : `${ok}/${total} ok`;
    }
  }
  const error = typeof envelope.error === "string" ? envelope.error : "";
  return error || undefined;
}

function telemetryFromAgentLog(log?: AgentRunLog | null): {
  tools: ToolTelemetry[];
  thinkingByRound: Map<number, string>;
} {
  const tools: ToolTelemetry[] = [];
  const byId = new Map<string, ToolTelemetry>();
  const thinkingByRound = new Map<number, string>();
  if (!log) return { tools, thinkingByRound };

  let currentRound = -1;
  for (const event of log.events) {
    if (event.kind === "llm_round") {
      currentRound = eventRoundIndex(event, currentRound);
      continue;
    }
    if (event.kind === "thinking" && event.text) {
      const idx = Math.max(0, currentRound);
      const prev = thinkingByRound.get(idx);
      thinkingByRound.set(idx, prev ? `${prev}\n\n${event.text}` : event.text);
      continue;
    }
    if (event.kind === "tool_call") {
      const d = eventDetail(event);
      const id = typeof d.id === "string" ? d.id : undefined;
      const item: ToolTelemetry = {
        id,
        name: event.tool || "tool",
        roundIndex: Math.max(0, currentRound),
        args: prettyJson(d.arguments),
      };
      tools.push(item);
      if (id) byId.set(id, item);
      continue;
    }
    if (event.kind === "tool_result") {
      const d = eventDetail(event);
      const id = typeof d.id === "string" ? d.id : undefined;
      const envelope = d.envelope && typeof d.envelope === "object"
        ? d.envelope as Record<string, unknown>
        : undefined;
      const existing = id ? byId.get(id) : undefined;
      const item = existing ?? {
        id,
        name: event.tool || "tool",
        roundIndex: Math.max(0, currentRound),
      };
      item.result = prettyJson(envelope ?? d);
      item.summary = resultSummary(envelope);
      item.ok = typeof envelope?.ok === "boolean" ? envelope.ok : item.ok;
      item.durationMs = typeof d.duration_ms === "number" ? d.duration_ms : item.durationMs;
      if (!existing) {
        tools.push(item);
        if (id) byId.set(id, item);
      }
    }
  }

  return { tools, thinkingByRound };
}

function buildSeqRounds(turn: Turn, agentLog?: AgentRunLog | null): SeqRound[] {
  const usage = turn.user.llmUsage ?? turn.assistant?.llmUsage;
  const rawRounds = (Array.isArray(usage?.llm_rounds) ? usage!.llm_rounds : []) as LlmRound[];
  const telemetry = telemetryFromAgentLog(agentLog);

  // Parse tool pairs from the turn.
  const pairs: Array<{ name: string; args?: string; ok: boolean; summary?: string; durationMs?: number }> = [];
  {
    let pending: { name: string; args?: string } | null = null;
    for (const te of turn.tools) {
      const p = parseToolEntry(te.text);
      if (!p.isResult) {
        pending = { name: p.toolName, args: p.status || undefined };
      } else {
        pairs.push({
          name: p.toolName,
          args: pending?.args,
          ok: p.ok,
          summary: p.status || undefined,
          durationMs: te.durationMs,
        });
        pending = null;
      }
    }
    if (pending) pairs.push({ name: pending.name, args: pending.args, ok: true });
  }

  const mergedPairs = pairs.length > 0 ? pairs.map((pair, idx) => {
    const logTool = telemetry.tools[idx];
    return {
      ...pair,
      args: logTool?.args ?? pair.args,
      result: logTool?.result,
      ok: logTool?.ok ?? pair.ok,
      summary: pair.summary || logTool?.summary,
      durationMs: pair.durationMs ?? logTool?.durationMs,
      roundIndex: logTool?.roundIndex,
    };
  }) : telemetry.tools.map((tool) => ({
    name: tool.name,
    args: tool.args,
    result: tool.result,
    ok: tool.ok ?? true,
    summary: tool.summary,
    durationMs: tool.durationMs,
    roundIndex: tool.roundIndex,
  }));

  if (rawRounds.length === 0 && mergedPairs.length === 0) return [];

  if (rawRounds.length === 0) {
    return [{
      index: 0,
      model: "",
      stateful: false,
      tokens: {},
      tools: mergedPairs,
      thinking: telemetry.thinkingByRound.get(0),
    }];
  }

  // Map: round i requests tool[i], round i+1 sees the result and requests tool[i+1], etc.
  return rawRounds.map((r, i) => {
    const u = r.usage ?? ({} as NonNullable<LlmRound["usage"]>);
    const anyU = u as Record<string, unknown>;
    const anyR = r as Record<string, unknown>;
    return {
      index: i,
      model: r.model ?? "",
      responseId: r.id,
      stateful: i > 0,
      durationMs: typeof anyR.duration_ms === "number" ? anyR.duration_ms : undefined,
      tokens: {
        input:     (anyU.input_tokens  as number | undefined) ?? (anyU.prompt_tokens as number | undefined),
        output:    (anyU.output_tokens as number | undefined) ?? u.completion_tokens,
        reasoning: (anyU.reasoning_tokens as number | undefined)
                   ?? ((anyU.output_tokens_details as Record<string, unknown> | undefined)?.reasoning_tokens as number | undefined),
        cost: u.cost,
      },
      tools: mergedPairs.filter((pair, idx) => (pair.roundIndex ?? idx) === i),
      thinking: telemetry.thinkingByRound.get(i),
    };
  });
}

// ── Sequence row components ───────────────────────────────────────────────────

function SeqUserRow({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-3 py-2">
      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-200 dark:bg-slate-700">
        <User className="h-3.5 w-3.5 text-slate-600 dark:text-slate-300" />
      </div>
      <div className="min-w-0 flex-1 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800/60">
        <span className="text-slate-700 dark:text-slate-200">{text}</span>
      </div>
    </div>
  );
}

function SeqRoundHeader({ round, prevInput }: { round: SeqRound; prevInput?: number }) {
  const [expanded, setExpanded] = useState(false);
  const inputSaved = prevInput != null && round.tokens.input != null && prevInput > round.tokens.input
    ? Math.round((1 - round.tokens.input / prevInput) * 100) : null;
  const shortModel = round.model.split("/").pop() ?? round.model;
  const dur = fmtDuration(round.durationMs);

  return (
    <div className={`my-2 rounded border-l-4 ${
      round.stateful
        ? "border-blue-400 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/40"
        : "border-slate-400 bg-slate-50/80 dark:border-slate-500 dark:bg-slate-800/60"
    }`}>
      <div className="flex items-center gap-2 px-3 py-1.5">
        {/* Round badge */}
        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
          R{round.index + 1}
        </span>

        {/* Stateful/stateless */}
        {round.stateful ? (
          <span className="flex items-center gap-1 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-900/60 dark:text-blue-300">
            <Link className="h-2.5 w-2.5" /> stateful
          </span>
        ) : (
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-700/60 dark:text-slate-400">
            stateless
          </span>
        )}

        {/* Model */}
        {shortModel && (
          <span className="truncate text-[11px] text-slate-500 dark:text-slate-400">{shortModel}</span>
        )}

        <div className="ml-auto flex items-center gap-3">
          {/* Duration + token counts */}
          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
            {dur && (
              <span className="mr-2 font-semibold text-slate-600 dark:text-slate-300">{dur}</span>
            )}
            in {fmtTok(round.tokens.input)}
            {inputSaved != null && (
              <span className="ml-1 text-emerald-600 dark:text-emerald-400">↓{inputSaved}%</span>
            )}
            {" · "}out {fmtTok(round.tokens.output)}
            {round.tokens.reasoning != null && round.tokens.reasoning > 0 && (
              <span className="ml-1 text-violet-600 dark:text-violet-400">
                · <Brain className="inline h-2.5 w-2.5" /> {fmtTok(round.tokens.reasoning)}
              </span>
            )}
            {round.tokens.cost != null && (
              <span className="ml-1 text-amber-600 dark:text-amber-400">
                · ${round.tokens.cost.toFixed(4)}
              </span>
            )}
          </span>

          {/* Expand for response_id */}
          {round.responseId && (
            <button
              type="button"
              onClick={() => setExpanded(v => !v)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
            </button>
          )}
        </div>
      </div>

      {/* Expanded: response_id */}
      {expanded && round.responseId && (
        <div className="border-t border-slate-200 px-3 py-1.5 dark:border-slate-700">
          <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
            resp_id: {round.responseId}
          </span>
        </div>
      )}

      {/* Thinking text (when available) */}
      {round.thinking && (
        <div className="border-t border-violet-200/60 px-3 py-1.5 dark:border-violet-900/40">
          <div className="flex items-start gap-1.5">
            <Brain className="mt-0.5 h-3 w-3 shrink-0 text-violet-500" />
            <span className="text-[11px] italic text-violet-700 dark:text-violet-300 line-clamp-3">
              {round.thinking}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

function SeqToolRow({ tool, roundIndex }: {
  tool: SeqRound["tools"][number];
  roundIndex: number;
}) {
  const [open, setOpen] = useState(false);
  const isMcp = tool.name.startsWith("mcp_");
  const dur = fmtDuration(tool.durationMs);
  return (
    <div className="ml-8 mb-1">
      {/* Call */}
      <div className="flex items-center gap-2 rounded px-2 py-1 hover:bg-slate-100/60 dark:hover:bg-slate-800/40">
        <Zap className="h-3 w-3 shrink-0 text-amber-500" />
        <span className={`text-[11px] font-medium ${isMcp ? "text-indigo-600 dark:text-indigo-400" : "text-amber-700 dark:text-amber-300"}`}>
          {tool.name}
        </span>
        {(tool.args || tool.result) && (
          <button type="button" onClick={() => setOpen(v => !v)} className="text-slate-400 hover:text-slate-600">
            {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        )}
        <div className="ml-auto flex items-center gap-2">
          {dur && (
            <span className="font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">{dur}</span>
          )}
          {tool.ok
            ? <CheckCircle className="h-3.5 w-3.5 text-green-500" />
            : <XCircle className="h-3.5 w-3.5 text-red-500" />}
          {tool.summary && (
            <span className="max-w-[160px] truncate text-[10px] text-slate-500 dark:text-slate-400">
              {tool.summary}
            </span>
          )}
        </div>
      </div>
      {/* Args/result expanded from agent.json telemetry when available. */}
      {open && (tool.args || tool.result) && (
        <div className="ml-5 my-0.5 space-y-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-700 dark:bg-slate-800/60">
          {tool.args && (
            <div>
              <div className="mb-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-400">Args</div>
              <pre className="max-h-52 overflow-y-auto whitespace-pre-wrap break-all text-[10px] text-slate-600 dark:text-slate-300">
                {tool.args}
              </pre>
            </div>
          )}
          {tool.result && (
            <div>
              <div className="mb-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-400">Result</div>
              <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap break-all text-[10px] text-slate-600 dark:text-slate-300">
                {tool.result}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SeqAssistantRow({ text, error }: { text?: string; error?: string }) {
  if (error) {
    return (
      <div className="flex items-start gap-3 py-2">
        <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-100 dark:bg-red-900/40">
          <XCircle className="h-3.5 w-3.5 text-red-500" />
        </div>
        <div className="min-w-0 flex-1 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm dark:border-red-900/60 dark:bg-red-950/30">
          <span className="font-medium text-red-700 dark:text-red-300">Error: </span>
          <span className="text-red-600 dark:text-red-400">{error}</span>
        </div>
      </div>
    );
  }
  if (!text) return null;
  return <SeqAssistantMarkdown text={text} />;
}

function SeqAssistantMarkdown({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-3 py-2">
      <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-purple-100 dark:bg-purple-900/40">
        <MessageSquare className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
      </div>
      <AssistantMarkdownBody
        text={text}
        className="pm-body pm-md min-w-0 flex-1 rounded border border-purple-200 bg-purple-50 px-3 py-2 dark:border-purple-900/40 dark:bg-purple-950/20"
      />
    </div>
  );
}

function SeqConnector() {
  return <div className="ml-3 my-0.5 h-3 w-px border-l-2 border-dashed border-slate-300 dark:border-slate-600" />;
}

// ── Prompt rows ────────────────────────────────────────────────────────────────

function promptPathLabel(path?: string | null): string {
  if (!path) return "";
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}

function PromptItem({ prompt }: { prompt: PromptDisplay }) {
  const [expanded, setExpanded] = useState(false);
  const hasBody = !!prompt.content;
  const pathLabel = promptPathLabel(prompt.path);

  return (
    <div className="rounded border border-sky-200 bg-sky-50/70 dark:border-sky-900/50 dark:bg-sky-950/30">
      <div className="flex items-center gap-2 px-3 py-1.5">
        <Brain className="h-3 w-3 shrink-0 text-sky-500" />
        <span className="text-[10px] font-bold uppercase tracking-wide text-sky-700 dark:text-sky-300">
          {prompt.label}
        </span>
        {prompt.source && (
          <span className="rounded bg-sky-100 px-1.5 py-0.5 font-mono text-[10px] text-sky-700 dark:bg-sky-900/60 dark:text-sky-300">
            {prompt.source}
          </span>
        )}
        {pathLabel && (
          <span className="min-w-0 max-w-[260px] truncate font-mono text-[10px] text-slate-500 dark:text-slate-400"
            title={prompt.path ?? undefined}>
            {pathLabel}
          </span>
        )}
        {hasBody && (
          <button type="button" onClick={() => setExpanded(v => !v)}
            className="ml-auto text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
            {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        )}
      </div>
      {expanded && prompt.content && (
        <div className="border-t border-sky-200/70 px-3 py-1.5 dark:border-sky-900/40">
          {prompt.path && (
            <div className="mb-1 break-all font-mono text-[10px] text-slate-500 dark:text-slate-400">
              path: {prompt.path}
            </div>
          )}
          <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[10px] text-slate-700 dark:text-slate-300">
            {prompt.content}
          </pre>
        </div>
      )}
    </div>
  );
}

function PromptRow({ prompts }: { prompts: PromptDisplay[] }) {
  if (prompts.length === 0) return null;
  return (
    <div className="my-2 space-y-1">
      {prompts.map(prompt => <PromptItem key={prompt.key} prompt={prompt} />)}
    </div>
  );
}

// ── Planner row ───────────────────────────────────────────────────────────────

function PlannerRow({ planner }: { planner: PlannerMeta }) {
  const [expanded, setExpanded] = useState(false);
  const conf = typeof planner.confidence === "number" ? planner.confidence : null;
  const confPct = conf != null ? `${Math.round(conf * 100)}%` : null;
  const isLowConf = conf != null && conf < 0.4;
  const tools = planner.selected_tools ?? [];
  const toolsLabel = tools.length === 0
    ? "no tools"
    : tools.slice(0, 3).join(", ") + (tools.length > 3 ? ` +${tools.length - 3}` : "");

  return (
    <div className={`my-2 rounded border-l-4 ${
      isLowConf
        ? "border-amber-400 bg-amber-50/60 dark:border-amber-500 dark:bg-amber-950/40"
        : "border-violet-400 bg-violet-50/60 dark:border-violet-500 dark:bg-violet-950/40"
    }`}>
      <div className="flex items-center gap-2 px-3 py-1.5">
        <Sparkles className="h-3 w-3 shrink-0 text-violet-500" />
        <span className="text-[10px] font-bold uppercase tracking-wide text-violet-600 dark:text-violet-400">
          Planner
        </span>
        {planner.intent && (
          <span className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:bg-violet-900/60 dark:text-violet-300">
            {planner.intent}
          </span>
        )}
        {planner.action && (
          <span className="text-[11px] text-slate-600 dark:text-slate-300">{planner.action}</span>
        )}
        {planner.subject && (
          <span className="max-w-[140px] truncate text-[11px] text-slate-500 dark:text-slate-400">
            {planner.subject}
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          {confPct && (
            <span className={`font-mono text-[10px] font-semibold ${
              isLowConf ? "text-amber-600 dark:text-amber-400" : "text-violet-600 dark:text-violet-400"
            }`}>
              conf {confPct}
            </span>
          )}
          {planner.duration_ms != null && (
            <span className="font-mono text-[10px] text-slate-400">{fmtDuration(planner.duration_ms)}</span>
          )}
          <button type="button" onClick={() => setExpanded(v => !v)}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
            {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        </div>
      </div>

      {/* Tools summary (compact) */}
      {!expanded && tools.length > 0 && (
        <div className="flex items-center gap-1.5 border-t border-violet-200/50 px-3 py-1 dark:border-violet-900/40">
          <Wrench className="h-2.5 w-2.5 shrink-0 text-violet-400" />
          <span className="text-[10px] text-violet-600 dark:text-violet-400">{toolsLabel}</span>
        </div>
      )}

      {/* Expanded detail */}
      {expanded && (
        <div className="border-t border-violet-200/50 px-3 py-1.5 dark:border-violet-900/40 space-y-1">
          {tools.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {tools.map(t => (
                <span key={t} className="rounded bg-violet-100 px-1.5 py-0.5 text-[10px] text-violet-700 dark:bg-violet-900/60 dark:text-violet-300">
                  {t}
                </span>
              ))}
            </div>
          )}
          {planner.strategy && (
            <div className="font-mono text-[10px] text-slate-500">
              strategy: <span className="text-slate-700 dark:text-slate-300">{planner.strategy}</span>
            </div>
          )}
          {planner.reason && (
            <div className="font-mono text-[10px] text-slate-500">
              reason: <span className="text-slate-600 dark:text-slate-400 italic">{planner.reason}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Clarification row ─────────────────────────────────────────────────────────

function ClarificationRow({ event }: { event: AgentLogEvent }) {
  const d = event.detail ?? {};
  const conf = typeof d.confidence === "number" ? `${Math.round((d.confidence as number) * 100)}%` : null;
  const reason = typeof d.reason === "string" ? d.reason : "";
  return (
    <div className="my-2 flex items-start gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 dark:border-amber-700/60 dark:bg-amber-950/40">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
      <div className="min-w-0">
        <span className="text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400">
          Low confidence
        </span>
        {conf && <span className="ml-2 font-mono text-[10px] text-amber-600 dark:text-amber-400">{conf}</span>}
        {reason && (
          <p className="mt-0.5 text-[11px] italic text-amber-700 dark:text-amber-300">{reason}</p>
        )}
      </div>
    </div>
  );
}

// ── Memory row ────────────────────────────────────────────────────────────────

function MemoryRow({ event }: { event: AgentLogEvent }) {
  const [expanded, setExpanded] = useState(false);
  const d = event.detail ?? {};
  const items = typeof d.item_count === "number" ? d.item_count : null;
  const rules = typeof d.instruction_count === "number" ? d.instruction_count : null;
  const arts = typeof d.artifact_count === "number" ? d.artifact_count : null;

  const parts: string[] = [];
  if (items != null) parts.push(`${items} item${items !== 1 ? "s" : ""}`);
  if (rules != null && rules > 0) parts.push(`${rules} rule${rules !== 1 ? "s" : ""}`);
  if (arts != null && arts > 0) parts.push(`${arts} artifact${arts !== 1 ? "s" : ""}`);

  const hasPatch = d.patch != null && typeof d.patch === "object";

  return (
    <div className="my-2 rounded border-l-4 border-teal-400 bg-teal-50/60 dark:border-teal-500 dark:bg-teal-950/40">
      <div className="flex items-center gap-2 px-3 py-1.5">
        <Database className="h-3 w-3 shrink-0 text-teal-500" />
        <span className="text-[10px] font-bold uppercase tracking-wide text-teal-600 dark:text-teal-400">
          Memory
        </span>
        {parts.length > 0 && (
          <span className="text-[11px] text-teal-700 dark:text-teal-300">{parts.join(" · ")}</span>
        )}
        {hasPatch && (
          <button type="button" onClick={() => setExpanded(v => !v)}
            className="ml-auto text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
            {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        )}
      </div>
      {expanded && hasPatch && (
        <div className="border-t border-teal-200/50 px-3 py-1.5 dark:border-teal-900/40">
          <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-all font-mono text-[10px] text-slate-600 dark:text-slate-300">
            {JSON.stringify(d.patch, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}

// ── Memory inspector tab ──────────────────────────────────────────────────────

function memoryPatchEntries(patch: JsonRecord | null, key: "items" | "artifacts" | "instructions"): Array<[string, unknown]> {
  const section = asRecord(patch?.[key]);
  return section ? Object.entries(section) : [];
}

function nestedString(row: JsonRecord, key: string, nestedKey: string): string {
  const nested = asRecord(row[key]);
  return nested ? stringValue(nested[nestedKey]) : "";
}

function memoryRowTitle(id: string, row: JsonRecord): string {
  return stringValue(row.id) || id;
}

function memoryRowPath(row: JsonRecord): string {
  return stringValue(row.path) || nestedString(row, "locator", "path");
}

function MemoryObjectCard({ id, value, kind }: {
  id: string;
  value: unknown;
  kind: "item" | "artifact" | "rule";
}) {
  const [expanded, setExpanded] = useState(false);
  const openContextPath = usePmChatStore((s) => s.openContextPath);
  if (value == null) {
    return (
      <div className="rounded border border-red-200 bg-red-50 px-3 py-2 dark:border-red-900/50 dark:bg-red-950/30">
        <div className="font-mono text-[11px] text-red-700 dark:text-red-300">{id}</div>
        <div className="mt-1 text-[11px] text-red-600 dark:text-red-400">deleted from memory</div>
      </div>
    );
  }

  const row = asRecord(value);
  if (!row) return null;

  const title = memoryRowTitle(id, row);
  const rowKind = stringValue(row.kind);
  const role = stringValue(row.role);
  const summary = stringValue(row.summary) || stringValue(row.text);
  const path = memoryRowPath(row);
  const tool = stringValue(row.created_by_tool) || nestedString(row, "origin", "tool_name");
  const priority = stringValue(row.priority);
  const active = typeof row.active === "boolean" ? row.active : null;
  const createdAt = stringValue(row.created_at);
  const bytes =
    numberValue(asRecord(row.metadata)?.bytes_written) ??
    numberValue(asRecord(row.metadata)?.size_bytes) ??
    numberValue(asRecord(row.metadata)?.content_chars);

  return (
    <div className="rounded border border-slate-200 bg-white/80 px-3 py-2 shadow-sm dark:border-slate-700 dark:bg-slate-900/50">
      <div className="flex items-start gap-2">
        <Database className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-500" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-100">{title}</span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {kind}
            </span>
            {rowKind && (
              <span className="rounded bg-teal-100 px-1.5 py-0.5 text-[10px] text-teal-700 dark:bg-teal-900/60 dark:text-teal-300">
                {rowKind}
              </span>
            )}
            {role && (
              <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] text-blue-700 dark:bg-blue-900/60 dark:text-blue-300">
                {role}
              </span>
            )}
            {priority && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-700 dark:bg-amber-900/60 dark:text-amber-300">
                {priority}
              </span>
            )}
            {active != null && (
              <span className={`rounded px-1.5 py-0.5 text-[10px] ${
                active
                  ? "bg-green-100 text-green-700 dark:bg-green-900/60 dark:text-green-300"
                  : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
              }`}>
                {active ? "active" : "inactive"}
              </span>
            )}
          </div>
          {summary && (
            <div className="mt-1 text-[11px] text-slate-700 dark:text-slate-300">{summary}</div>
          )}
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
            {path ? (
              <button
                type="button"
                className="max-w-full cursor-pointer break-all text-left text-violet-700 underline decoration-violet-400/50 underline-offset-2 hover:text-violet-900 dark:text-violet-300 dark:hover:text-violet-200"
                title={contextPathOpenTitle(path)}
                onClick={(e) => {
                  e.preventDefault();
                  openContextPath(path, e, { gallery: "transcript" });
                }}
              >
                path: {path}
              </button>
            ) : null}
            {tool && <span>tool: {tool}</span>}
            {bytes != null && <span>{bytes.toLocaleString()} bytes</span>}
            {createdAt && <span>{createdAt}</span>}
          </div>
        </div>
        <button type="button" onClick={() => setExpanded(v => !v)}
          className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
          {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        </button>
      </div>
      {expanded && (
        <pre className="mt-2 max-h-64 overflow-y-auto rounded bg-slate-50 p-2 whitespace-pre-wrap break-all font-mono text-[10px] text-slate-600 dark:bg-slate-950/60 dark:text-slate-300">
          {JSON.stringify(value, null, 2)}
        </pre>
      )}
    </div>
  );
}

function MemorySection({ title, entries, kind }: {
  title: string;
  entries: Array<[string, unknown]>;
  kind: "item" | "artifact" | "rule";
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{title}</h3>
        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
          {entries.length}
        </span>
      </div>
      {entries.length === 0 ? (
        <div className="rounded border border-dashed border-slate-300 px-3 py-2 text-[11px] text-slate-400 dark:border-slate-700">
          none
        </div>
      ) : (
        <div className="space-y-2">
          {entries.map(([id, value]) => <MemoryObjectCard key={id} id={id} value={value} kind={kind} />)}
        </div>
      )}
    </section>
  );
}

type MemoryRun = {
  label: string;
  log: AgentRunLog;
  event: AgentLogEvent | null;
  patch: JsonRecord | null;
};

function memoryRunsFromEntries(entries: ChatEntry[]): MemoryRun[] {
  const turns = groupIntoTurns(entries);
  const runs: MemoryRun[] = [];
  const seen = new Set<string>();

  turns.forEach((turn, index) => {
    const log = logForTurn(turn);
    if (!log) return;
    const event = getLogMemoryEvent(log);
    const patch = asRecord(event?.detail?.patch);
    const signature = turn.user.agentJsonText ?? `turn-${index}`;
    if (seen.has(signature)) return;
    seen.add(signature);
    runs.push({
      label: `Turn ${index + 1}`,
      log,
      event,
      patch,
    });
  });

  return runs;
}

function MemoryRunSection({ run }: { run: MemoryRun }) {
  const detail = run.event?.detail ?? {};
  const patchOmitted = detail.patch_omitted === true;
  const items = memoryPatchEntries(run.patch, "items");
  const artifacts = memoryPatchEntries(run.patch, "artifacts");
  const rules = memoryPatchEntries(run.patch, "instructions");

  return (
    <section className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/50 p-3 dark:border-slate-700 dark:bg-slate-900/30">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-200 pb-2 text-[10px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">{run.label}</span>
        <span>session <span className="font-mono font-semibold">{stringValue(detail.session_id) || "unknown"}</span></span>
        <span>items <span className="font-semibold">{numberValue(detail.item_count) ?? items.length}</span></span>
        <span>artifacts <span className="font-semibold">{numberValue(detail.artifact_count) ?? artifacts.length}</span></span>
        <span>rules <span className="font-semibold">{numberValue(detail.instruction_count) ?? rules.length}</span></span>
        {typeof detail.applied === "boolean" && (
          <span className={detail.applied ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}>
            {detail.applied ? "applied" : "not applied"}
          </span>
        )}
      </div>
      {patchOmitted ? (
        <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-300">
          Memory patch was omitted from the compact UI log.
        </div>
      ) : run.event ? (
        <>
          <MemorySection title="Session Items" entries={items} kind="item" />
          <MemorySection title="Artifacts" entries={artifacts} kind="artifact" />
          <MemorySection title="Rules" entries={rules} kind="rule" />
        </>
      ) : (
        <div className="rounded border border-dashed border-slate-300 px-3 py-2 text-[11px] text-slate-400 dark:border-slate-700">
          no memory update event
        </div>
      )}
    </section>
  );
}

function MemoryInspectorView({ entries }: { entries: ChatEntry[] }) {
  const runs = useMemo(() => memoryRunsFromEntries(entries), [entries]);

  if (runs.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        No per-turn agent run logs recorded for this session.
      </div>
    );
  }

  if (runs.length === 0 || !runs.some(run => run.event || run.patch)) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-500 dark:text-slate-400">
        No memory artifacts captured for this turn.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-slate-200 bg-slate-50/80 px-4 py-2 dark:border-slate-700 dark:bg-slate-800/60">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-500 dark:text-slate-400">
          <span><span className="font-semibold">{runs.length}</span> agent run{runs.length !== 1 ? "s" : ""}</span>
          <span><span className="font-semibold">{runs.reduce((n, run) => n + memoryPatchEntries(run.patch, "items").length, 0)}</span> item rows</span>
          <span><span className="font-semibold">{runs.reduce((n, run) => n + memoryPatchEntries(run.patch, "artifacts").length, 0)}</span> artifact rows</span>
          <span><span className="font-semibold">{runs.reduce((n, run) => n + memoryPatchEntries(run.patch, "instructions").length, 0)}</span> rule rows</span>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto space-y-5 px-4 py-3">
        {runs.map((run, idx) => <MemoryRunSection key={`${run.label}-${idx}`} run={run} />)}
      </div>
    </div>
  );
}

// ── Self-check row ────────────────────────────────────────────────────────────

function SelfCheckRow({ event }: { event: AgentLogEvent }) {
  const [expanded, setExpanded] = useState(false);
  const d = event.detail ?? {};
  const passed = typeof d.passed === "boolean" ? d.passed : true;
  const conf = typeof d.completion_confidence === "number" ? d.completion_confidence : null;
  const totalTools = typeof d.total_tools === "number" ? d.total_tools : 0;
  const failedTools = typeof d.failed_tools === "number" ? d.failed_tools : 0;
  const deflection = typeof d.deflection_detected === "boolean" ? d.deflection_detected : false;
  const issues = Array.isArray(d.issues) ? (d.issues as string[]) : [];
  const toolOkRate = typeof d.tool_ok_rate === "number" ? d.tool_ok_rate : null;

  return (
    <div className={`my-2 rounded border-l-4 ${
      passed
        ? "border-green-400 bg-green-50/60 dark:border-green-500 dark:bg-green-950/40"
        : "border-red-400 bg-red-50/60 dark:border-red-500 dark:bg-red-950/40"
    }`}>
      <div className="flex items-center gap-2 px-3 py-1.5">
        {passed
          ? <ShieldCheck className="h-3 w-3 shrink-0 text-green-500" />
          : <ShieldAlert className="h-3 w-3 shrink-0 text-red-500" />}
        <span className={`text-[10px] font-bold uppercase tracking-wide ${
          passed ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"
        }`}>
          Self-check
        </span>
        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
          passed
            ? "bg-green-100 text-green-700 dark:bg-green-900/60 dark:text-green-300"
            : "bg-red-100 text-red-700 dark:bg-red-900/60 dark:text-red-300"
        }`}>
          {passed ? "passed" : "failed"}
        </span>
        {conf != null && (
          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
            conf {Math.round(conf * 100)}%
          </span>
        )}
        {totalTools > 0 && (
          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
            tools {totalTools - failedTools}/{totalTools}
          </span>
        )}
        {deflection && (
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-700 dark:bg-amber-900/60 dark:text-amber-300">
            deflection
          </span>
        )}
        {toolOkRate != null && (
          <button type="button" onClick={() => setExpanded(v => !v)}
            className="ml-auto text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
            {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        )}
      </div>
      {expanded && (
        <div className="border-t border-green-200/50 px-3 py-1.5 dark:border-green-900/40 space-y-1 font-mono text-[10px]">
          {toolOkRate != null && (
            <div>tool_ok_rate: <span className="text-slate-700 dark:text-slate-300">{toolOkRate.toFixed(2)}</span></div>
          )}
          {issues.length > 0 && (
            <div>
              <span className="text-red-600 dark:text-red-400">issues:</span>
              {issues.map((iss, i) => (
                <div key={i} className="ml-2 italic text-red-600 dark:text-red-400">• {iss}</div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Turn sequence renderer ────────────────────────────────────────────────────

function TurnSequence({ turn, turnIndex, agentLog }: {
  turn: Turn;
  turnIndex: number;
  agentLog?: AgentRunLog | null;
}) {
  const rounds = buildSeqRounds(turn, agentLog);

  const prompts = agentLog ? getLogPrompts(agentLog) : [];
  const planner = agentLog ? getLogPlanner(agentLog) : null;
  const clarification = agentLog ? getLogClarification(agentLog) : null;
  const memoryEvent = agentLog ? getLogMemoryEvent(agentLog) : null;
  const selfCheck = agentLog ? getLogSelfCheck(agentLog) : null;

  return (
    <div className={turnIndex > 0 ? "mt-6 border-t border-slate-200 pt-4 dark:border-slate-700" : ""}>
      {turnIndex > 0 && (
        <div className="mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
          Turn {turnIndex + 1}
        </div>
      )}

      {/* User prompt */}
      <SeqUserRow text={turn.user.text} />
      <SeqConnector />

      {/* Final prompts sent to the planner/main agent */}
      {prompts.length > 0 && <PromptRow prompts={prompts} />}
      {prompts.length > 0 && <SeqConnector />}

      {/* Planner (runs before LLM rounds) */}
      {planner && <PlannerRow planner={planner} />}
      {clarification && <ClarificationRow event={clarification} />}
      {(planner || clarification) && <SeqConnector />}

      {rounds.length === 0 ? (
        <div className="my-2 rounded border border-dashed border-slate-300 px-3 py-2 text-[11px] text-slate-400 dark:border-slate-700">
          LLM (no telemetry)
        </div>
      ) : (
        rounds.map((round, ri) => (
          <React.Fragment key={ri}>
            <SeqRoundHeader
              round={round}
              prevInput={ri > 0 ? rounds[ri - 1].tokens.input : undefined}
            />
            {round.tools.map((tool, ti) => (
              <SeqToolRow key={ti} tool={tool} roundIndex={ri} />
            ))}
            {ri < rounds.length - 1 && <SeqConnector />}
          </React.Fragment>
        ))
      )}

      {/* Memory update (after all LLM rounds) */}
      {memoryEvent && (
        <>
          <SeqConnector />
          <MemoryRow event={memoryEvent} />
        </>
      )}

      <SeqConnector />

      {/* Final response or error */}
      {turn.assistant ? (
        <SeqAssistantRow text={turn.assistant.text} />
      ) : (
        <SeqAssistantRow error="No response (timeout or error)" />
      )}

      {/* Self-check (after response) */}
      {selfCheck && <SelfCheckRow event={selfCheck} />}
    </div>
  );
}

// ── Sequence view summary footer ──────────────────────────────────────────────

function SeqSummaryFooter({ entries }: { entries: ChatEntry[] }) {
  const turns = groupIntoTurns(entries);
  let totalIn = 0, totalOut = 0, totalReasoning = 0, totalCost = 0;
  let statefulRounds = 0, totalRounds = 0;
  let totalLlmMs = 0, totalToolMs = 0;
  for (const t of turns) {
    const usage = t.user.llmUsage ?? t.assistant?.llmUsage;
    const rounds = (Array.isArray(usage?.llm_rounds) ? usage!.llm_rounds : []) as LlmRound[];
    totalRounds += rounds.length;
    for (let i = 0; i < rounds.length; i++) {
      if (i > 0) statefulRounds++;
      const anyR = rounds[i] as Record<string, unknown>;
      if (typeof anyR.duration_ms === "number") totalLlmMs += anyR.duration_ms;
      const u = rounds[i].usage ?? ({} as Record<string, unknown>);
      const anyU = u as Record<string, unknown>;
      totalIn += (anyU.input_tokens as number ?? anyU.prompt_tokens as number ?? 0);
      totalOut += (anyU.output_tokens as number ?? anyU.completion_tokens as number ?? 0);
      totalReasoning += (anyU.reasoning_tokens as number ?? 0);
      totalCost += (u.cost as number ?? 0);
    }
    for (const te of t.tools) {
      if (te.durationMs != null && te.durationMs >= 0) totalToolMs += te.durationMs;
    }
  }
  if (totalRounds === 0) return null;
  return (
    <div className="shrink-0 border-t border-slate-200 bg-slate-50/80 px-4 py-2 dark:border-slate-700 dark:bg-slate-800/60">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-500 dark:text-slate-400">
        <span><span className="font-semibold">{totalRounds}</span> rounds</span>
        <span><Link className="inline h-2.5 w-2.5 text-blue-400" /> <span className="font-semibold">{statefulRounds}</span> stateful</span>
        {totalLlmMs > 0 && (
          <span>LLM <span className="font-semibold">{fmtDuration(totalLlmMs)}</span></span>
        )}
        {totalToolMs > 0 && (
          <span>tools <span className="font-semibold">{fmtDuration(totalToolMs)}</span></span>
        )}
        <span>in <span className="font-semibold">{fmtTok(totalIn)}</span> tok</span>
        <span>out <span className="font-semibold">{fmtTok(totalOut)}</span> tok</span>
        {totalReasoning > 0 && (
          <span><Brain className="inline h-2.5 w-2.5 text-violet-400" /> <span className="font-semibold">{fmtTok(totalReasoning)}</span> reasoning</span>
        )}
        {totalCost > 0 && (
          <span>cost <span className="font-semibold">${totalCost.toFixed(4)}</span></span>
        )}
      </div>
    </div>
  );
}

function SequenceView({ entries }: { entries: ChatEntry[] }) {
  const turns = groupIntoTurns(entries);
  if (turns.length === 0) return (
    <div className="flex h-full items-center justify-center text-sm text-slate-500">
      No turns yet.
    </div>
  );
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {turns.map((turn, ti) => (
          <TurnSequence
            key={ti}
            turn={turn}
            turnIndex={ti}
            agentLog={logForTurn(turn)}
          />
        ))}
      </div>
      <SeqSummaryFooter entries={entries} />
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function AgentFlowPane() {
  const entries = usePmChatStore((s) => s.entries);
  const hasEntries = entries.length > 0;
  const hasUserEntries = entries.some((e) => e.role === "user");
  const isDark = useIsDark();
  const [viewMode, setViewMode] = useState<"sequence" | "memory" | "flow">("sequence");

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<NodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNode, setSelectedNode] = useState<Node<NodeData> | null>(null);
  const [parseErr, setParseErr] = useState<string | null>(null);
  const isFlowMode = viewMode === "flow";

  useEffect(() => {
    if (!isFlowMode) return; // sequence/memory views rebuild on render; no node state needed
    if (!hasUserEntries) {
      setNodes([]);
      setEdges([]);
      setParseErr(null);
      return;
    }
    try {
      const { nodes: n, edges: e } = buildFlowFromEntries(entries);
      console.log("[pm-chat:agentFlow] built from entries", { turns: groupIntoTurns(entries).length, nodes: n.length, edges: e.length });
      setNodes(n);
      setEdges(e);
      setParseErr(null);
    } catch (err) {
      console.error("[pm-chat:agentFlow] build error", err);
      setParseErr(err instanceof Error ? err.message : "Flow build error");
    }
  }, [entries, hasUserEntries, isFlowMode, setNodes, setEdges]);

  const onNodeClick: NodeMouseHandler<Node<NodeData>> = (_, node) => setSelectedNode(node);

  const emptyMessage = !hasEntries
    ? "No agent log yet — run a prompt to see the flow."
    : !hasUserEntries
      ? "No agent log for this session."
      : null;

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
      {/* Tab bar */}
      <div className="flex shrink-0 items-center gap-1 border-b border-slate-200 px-3 py-1.5 dark:border-slate-700">
        {(["sequence", "memory", "flow"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => setViewMode(mode)}
            className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
              viewMode === mode
                ? "bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-slate-100"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            }`}
          >
            {mode === "sequence" ? "Sequence" : mode === "memory" ? "Memory" : "Flow"}
          </button>
        ))}
        <span className="ml-2 text-[10px] text-slate-400 dark:text-slate-500">
          {viewMode === "sequence"
            ? "/responses · LLM rounds"
            : viewMode === "memory"
              ? "Session artifacts"
              : "Node graph"}
        </span>
      </div>

      {emptyMessage ? (
        <div className="flex flex-1 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
          {emptyMessage}
        </div>
      ) : viewMode === "sequence" ? (
        <SequenceView entries={entries} />
      ) : viewMode === "memory" ? (
        <MemoryInspectorView entries={entries} />
      ) : (
        <>
          {parseErr ? (
            <div className="flex flex-1 items-center justify-center text-sm text-red-500">{parseErr}</div>
          ) : (
            <div className="relative min-h-0 flex-1">
              <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onNodeClick={onNodeClick}
                nodeTypes={nodeTypes}
                colorMode={isDark ? "dark" : "light"}
                fitView
                fitViewOptions={{ padding: 0.1, minZoom: 0.1 }}
                minZoom={0.05}
                maxZoom={2}
              >
                <Background gap={12} size={1} />
                <Controls />
                <MiniMap
                  style={{
                    background: isDark ? "#2d2d2d" : "#f1f5f9",
                    border: `1px solid ${isDark ? "#444" : "#cbd5e1"}`,
                  }}
                  maskColor={isDark ? "rgba(0,0,0,0.5)" : "rgba(240,244,248,0.6)"}
                />
              </ReactFlow>
              <DetailsPanel node={selectedNode} onClose={() => setSelectedNode(null)} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
