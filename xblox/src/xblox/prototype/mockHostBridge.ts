import { flattenCommandDocument } from "@pm/shared/customCommands/helpers";
import type { CustomCommandItem } from "@pm/shared/customCommands/types";
import { createMemoryXbloxRuntime } from "@pm/shared/xblox/runtime";
import type { BlocksFile } from "@/schema/blocks-file";
import { downloadPngBase64, downloadTextFile } from "@/xblox/diagram/diagram-export";
import { blockShouldFail, buildExecutionPlan } from "./execution";
import { createDefaultBlock } from "../react/BlockModel";
import { sampleBlocks, sampleCommandsDoc } from "./sample-data";

type MockListener = (event: MessageEvent) => void;

const MOCK_STORAGE_KEY = "pm.xblox.mockHost.document.v3";
const MOCK_PATH = "mock://pm-image/xblox-demo.xblox";

function objectRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function shouldInstallMockHost() {
  if (typeof window === "undefined") return false;
  // A signed embedded bundle must never silently become the playground if the
  // WebView bridge is late or unavailable. Surface the host error instead.
  if (window.location.hostname === "pm-xblox.localhost"
    || window.location.hostname === "pm-xblox.invalid") return false;
  const hasNativeHost = typeof (window as Window & { chrome?: { webview?: { postMessage?: unknown } } }).chrome?.webview?.postMessage === "function";
  if (hasNativeHost) return false;
  const params = new URLSearchParams(window.location.search);
  return import.meta.env.DEV || params.get("mockHost") === "1";
}

function readMockDocument(): BlocksFile {
  try {
    const raw = window.localStorage.getItem(MOCK_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BlocksFile;
      if (parsed && Array.isArray(parsed.roots)) return parsed;
    }
  } catch {
    /* fall through to seeded document */
  }
  return {
    version: 1,
    context: {
      source: "mock-xblox-host",
      selection: { files: ["C:/Users/demo/Pictures/input.png"] },
      selectionCount: 1,
      mode: "capture",
    },
    roots: sampleBlocks,
  };
}

function writeMockDocument(document: BlocksFile) {
  try {
    window.localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(document));
  } catch {
    /* localStorage can be unavailable in browser privacy modes. */
  }
}

function mockCoreParams(kind: string) {
  const text = (name: string, group = "input", extra: Record<string, unknown> = {}) => ({ name, kind: "string", group, default: "", ...extra });
  const expr = (name: string, extra: Record<string, unknown> = {}) => ({ name, kind: "expression", group: "input", default: "", ...extra });
  if (kind === "wait") return [{ name: "ms", kind: "duration_ms", group: "input", default: 500, min: 0, max: 3600000 }];
  if (kind === "log") return [
    { name: "level", kind: "enum", group: "input", default: "info", enum_values: ["trace", "debug", "info", "warn", "error"] },
    text("message", "input", { default: "PREVIOUS", uses_previous: true, ui: { control: "variable_text" } }),
  ];
  if (kind === "setVariable") return [
    text("name", "input", { required: true, description: "Variable name to write." }),
    { name: "value", kind: "json_value", group: "input", description: "Literal value (JSON). Leave empty to use expression." },
    expr("expression", { description: "Expression evaluated to the stored value. Overrides value when set." }),
  ];
  if (kind === "getVariable") return [
    { name: "name", kind: "variable_ref", group: "input", required: true, description: "Variable name to read." },
    text("target", "input", { default: "PREVIOUS", description: "Variable to copy the value into. PREVIOUS updates the pipeline value only." }),
  ];
  if (kind === "if" || kind === "elseIf" || kind === "while") return [
    expr("condition", { required: true, default: kind === "while" ? "false" : "true" }),
    ...(kind === "while" ? [{ name: "loopLimit", kind: "integer", group: "advanced", default: 10, min: 1, max: 1000000 }] : []),
  ];
  if (kind === "for") return [
    expr("initial", { required: true, default: "0" }),
    { name: "comparator", kind: "enum", group: "input", required: true, default: "<", enum_values: ["<", "<=", ">", ">=", "!=", "=="] },
    expr("final", { required: true, default: "3" }),
    expr("modifier", { required: true, default: "+1" }),
  ];
  if (kind === "switch") return [{ name: "variable", kind: "variable_ref", group: "input", required: true, default: "mode" }];
  if (kind === "case") return [
    text("comparator", "input", { default: "===" }),
    expr("expression"),
  ];
  if (kind === "command") return [
    {
      name: "commandId",
      kind: "string",
      group: "input",
      label: "Saved command",
      ui: { control: "select", options_path: "commands.custom", empty_label: "(inline call)" },
    },
    { name: "command", kind: "json_value", group: "input", label: "Call", ui: { control: "command_payload", wide: true } },
    { name: "storeAs", kind: "string", group: "output", default: "" },
  ];
  if (kind === "runScript") return [
    { name: "method", kind: "string", group: "input", label: "Legacy method", ui: { control: "textarea", rows: 5 } },
  ];
  return [];
}

// Dev-only manifest fixture mirroring the shape the native host emits via
// `BlockDescriptor::to_manifest()`. It lets the standalone PrototypeApp exercise
// the manifest-driven palette, the kind-based property editor, and container
// child lists without a running C++ host. Keep in sync with src/xblox/blocks.
const mockNativeBlocks = [
  {
    kind: "llmAgent",
    label: "LLM Agent",
    description: "Run an LLM agent turn in-process (tool loop included) and store the answer in PREVIOUS.",
    group: "AI",
    color: "#7c5cff",
    paletteVisible: true,
    block: { kind: "llmAgent", prompt: "", tools: true, storeAs: "answer" },
    execFlags: {
      supports_background: true,
      supports_cancel: true,
      is_blocking: true,
      has_side_effects: true,
      min_duration_hint_ms: 1500,
    },
    params: [
      { name: "prompt", kind: "prompt", group: "input", label: "Prompt", required: true, uses_previous: true, description: "Instruction / question for the agent. Uses PREVIOUS when unset." },
      { name: "system", kind: "string", group: "input", default: "", description: "Optional extra system-prompt text." },
      { name: "preset", kind: "string", group: "options", default: "", description: "Chat provider preset. Empty = default preset from App Settings." },
      { name: "model", kind: "string", group: "options", default: "", description: "Model id. Empty = from App Settings." },
      { name: "tools", kind: "boolean", group: "options", default: true, description: "Allow the agent to call tools (filesystem, run, MCP, …)." },
      { name: "maxSteps", kind: "integer", group: "advanced", default: 0, min: 0, max: 100, description: "Tool-loop iteration cap. 0 = resolved default." },
      { name: "timeoutMs", kind: "duration_ms", group: "advanced", default: 0, min: 0, max: 3600000, description: "Per-LLM-call timeout in ms. 0 = resolved default." },
      { name: "cwd", kind: "dir_path", group: "input", default: "", resolve: ["variables"], description: "Working folder the agent treats as context. Empty = run's cwd." },
      { name: "godmode", kind: "boolean", group: "advanced", default: false, description: "Bypass filesystem safety guards." },
      { name: "streamLog", kind: "boolean", group: "advanced", default: false, description: "Mirror streaming assistant text to the trace log." },
      { name: "usage", kind: "json_value", group: "output", description: "Aggregated token usage / cost for the turn." },
      { name: "storeAs", kind: "string", group: "options", default: "answer" },
    ],
  },
  {
    kind: "group",
    label: "Group",
    description: "Container that runs its child blocks in order, in their own scope.",
    group: "Logic",
    color: "#5c8cff",
    paletteVisible: true,
    block: { kind: "group", items: [] },
    execFlags: { is_container: true, is_blocking: true },
    childLists: [{ key: "items", role: "body", label: "Items" }],
    params: [{ name: "storeAs", kind: "string", group: "options", default: "" }],
  },
  // Core JS-handled kinds re-declared as manifest entries so the standalone dev
  // palette stays complete. The real host sends these from the C++ registry.
  ...([
    { kind: "if", group: "Logic", childLists: [{ key: "consequent", role: "consequent" }] },
    { kind: "elseIf", group: "Logic", childLists: [{ key: "items", role: "body" }] },
    { kind: "else", group: "Logic", childLists: [{ key: "items", role: "body" }] },
    { kind: "for", group: "Logic", childLists: [{ key: "items", role: "body" }] },
    { kind: "while", group: "Logic", childLists: [{ key: "items", role: "body" }] },
    { kind: "switch", group: "Logic", childLists: [{ key: "items", role: "body" }] },
    { kind: "case", group: "Logic", childLists: [{ key: "consequent", role: "body" }] },
    { kind: "switchDefault", group: "Logic", childLists: [{ key: "consequent", role: "body" }] },
    { kind: "break", group: "Logic" },
    { kind: "setVariable", group: "Context" },
    { kind: "getVariable", group: "Context" },
    { kind: "log", group: "Context" },
    { kind: "wait", group: "Context" },
    { kind: "command", group: "Commands" },
    { kind: "runScript", group: "Commands", paletteVisible: false, childLists: [{ key: "items", role: "body" }] },
  ] as const).map((entry) => ({
    kind: entry.kind,
    label: entry.kind,
    group: entry.group,
    paletteVisible: "paletteVisible" in entry ? entry.paletteVisible : true,
    block: createDefaultBlock(entry.kind),
    childLists: "childLists" in entry ? entry.childLists : undefined,
    execFlags: entry.kind === "command"
      ? { supports_background: true, supports_cancel: true, is_blocking: true }
      : "childLists" in entry
        ? { is_container: true }
        : {},
    params: mockCoreParams(entry.kind),
  })),
];

function commandsPayload() {
  const customCommands = flattenCommandDocument(sampleCommandsDoc);
  return {
    commandsPath: "mock://pm-image/commands.json",
    document: sampleCommandsDoc,
    nativeBlocks: mockNativeBlocks,
    registeredCommands: [
      { id: "resize", label: "Resize", available: true },
      { id: "transform", label: "Transform", available: true },
      { id: "llm agent", label: "LLM Agent", available: true },
    ],
    appCommands: [
      { id: "chat", label: "Chat", available: true },
      { id: "takescreenshot", label: "Take screenshot", available: true },
      { id: "browse", label: "Browse", available: true },
    ],
    customCommands: customCommands.map((command: CustomCommandItem) => ({
      group: "Dev Commands",
      id: command.id,
      label: command.label,
      type: command.type,
      action: command.cliCommand ? "cli" : command.appCommand ? "app" : command.path ? "path" : "metadata",
      ...command,
    })),
  };
}

function runMockDocument(document: BlocksFile) {
  const runtime = createMemoryXbloxRuntime({ context: document.context || {} });
  const plan = buildExecutionPlan(document.roots || [], document.context || {});
  const events = [];
  let failed = false;
  for (const step of plan) {
    if (failed) {
      events.push({ path: step.path, kind: step.block.kind, status: "skipped", message: "Skipped after previous failure." });
      continue;
    }
    if (blockShouldFail(step.block)) {
      failed = true;
      events.push({ path: step.path, kind: step.block.kind, status: "error", message: "Mock host stopped this chain because the block failed.", exitCode: 1 });
    } else {
      if (step.block.kind === "log") {
        const record = objectRecord(step.block) ?? {};
        const rawMessage = typeof record.message === "string" ? record.message : "";
        const rawLevel = typeof record.level === "string" ? record.level : undefined;
        const evaluated = runtime.evalExpression(rawMessage);
        const message = evaluated == null ? rawMessage : String(evaluated);
        events.push(runtime.log(rawLevel, message, step.path));
      } else {
        events.push({ path: step.path, kind: step.block.kind, status: "ok", message: "Mock host executed block." });
      }
    }
  }
  return { ok: !failed, exitCode: failed ? 1 : 0, events };
}

export function installXbloxMockHostBridge() {
  if (!shouldInstallMockHost()) return false;

  const listeners = new Set<MockListener>();
  let currentDocument = readMockDocument();

  const emit = (message: Record<string, unknown>) => {
    const event = { data: JSON.stringify(message) } as MessageEvent;
    listeners.forEach((listener) => listener(event));
  };

  const mockMarkdown = (document: BlocksFile, type: string) => {
    const roots = Array.isArray(document.roots) ? document.roots : [];
    if (type === "sequence") {
      return [
        "# mock.xblox",
        "",
        "## Context",
        "",
        "_(mock preview)_",
        "",
        "## Script",
        "",
        "```mermaid",
        "sequenceDiagram",
        "  participant Script",
        `  Note over Script: ${roots.length} root block${roots.length === 1 ? "" : "s"}`,
        "```",
        "",
      ].join("\n");
    }
    return [
      "# mock.xblox",
      "",
      "## Context",
      "",
      "_(mock preview)_",
      "",
      "## Script",
      "",
      "```mermaid",
      "graph TD",
      '  A["XBlox mock document"]',
      `  B["${roots.length} root block${roots.length === 1 ? "" : "s"}"]`,
      "  A --> B",
      "```",
      "",
    ].join("\n");
  };

  const reply = (id: unknown, ok: boolean, data?: unknown, error?: string) => {
    window.setTimeout(() => emit({ kind: "hostProviderRpc", id: String(id ?? ""), ok, data, error }), 40);
  };

  const webview = {
    postMessage(raw: string) {
      let message: Record<string, unknown>;
      try {
        message = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return;
      }
      const rpcId = message.rpcId;
      const method = String(message.method || "");
      if (message.kind !== "providerRpc" || !rpcId) return;

      if (method === "xbloxDocumentGet") {
        reply(rpcId, true, { path: MOCK_PATH, document: currentDocument, commands: commandsPayload() });
      } else if (method === "xbloxDocumentSave") {
        currentDocument = (message.document && typeof message.document === "object" ? message.document : currentDocument) as BlocksFile;
        writeMockDocument(currentDocument);
        reply(rpcId, true, { path: typeof message.path === "string" && message.path ? message.path : MOCK_PATH });
      } else if (method === "xbloxDocumentMarkdown") {
        const document = (message.document && typeof message.document === "object" ? message.document : currentDocument) as BlocksFile;
        reply(rpcId, true, { markdown: mockMarkdown(document, String(message.mermaidType || "flow")) });
      } else if (method === "xbloxDocumentDiagram") {
        const options = (message.options && typeof message.options === "object" ? message.options : {}) as Record<string, unknown>;
        const diagramType = String(options.diagramType || "flow");
        const theme = String(options.theme || "light");
        const canvas = theme === "dark" ? "#121212" : "#ffffff";
        const text = theme === "dark" ? "#d0d0d4" : "#333333";
        const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="320" height="120"><rect width="100%" height="100%" fill="${canvas}"/><text x="24" y="64" fill="${text}" font-family="sans-serif" font-size="16">Mock ${diagramType} diagram</text></svg>`;
        reply(rpcId, true, message.includePng ? { svg, pngBase64: "" } : { svg });
      } else if (method === "xbloxSaveFileAs") {
        const text = typeof message.text === "string" ? message.text : "";
        const base64 = typeof message.base64 === "string" ? message.base64 : "";
        const suggestedPath = typeof message.suggestedPath === "string" ? message.suggestedPath : "diagram.svg";
        if (text) downloadTextFile(text, suggestedPath.replace(/^.*[/\\]/, "") || "diagram.svg");
        else if (base64) downloadPngBase64(base64, suggestedPath.replace(/^.*[/\\]/, "") || "diagram.png");
        reply(rpcId, true, { cancelled: false, path: suggestedPath });
      } else if (method === "xbloxDocumentRun") {
        const document = (message.document && typeof message.document === "object" ? message.document : currentDocument) as BlocksFile;
        reply(rpcId, true, runMockDocument(document));
      } else if (method === "xbloxCommandsGet" || method === "settingsCustomCommandsGet") {
        reply(rpcId, true, commandsPayload());
      } else if (method === "settingsAppCommandsGet") {
        reply(rpcId, true, {
          commands: [
            { id: "chat", label: "Chat", available: true },
            { id: "takescreenshot", label: "Take screenshot", available: true },
            { id: "browse", label: "Browse", available: true },
          ],
        });
      } else if (method === "settingsRibbonCommandsGet") {
        reply(rpcId, true, {
          commands: [
            { id: "filetree", label: "Explorer", available: true },
            { id: "theme", label: "Theme", available: true },
            { id: "resetLayout", label: "Reset layout", available: true },
            { id: "settings", label: "Settings", available: true },
          ],
        });
      } else if (method === "xbloxCommandRun") {
        reply(rpcId, true, { ok: true, exitCode: 0, events: [{ status: "ok", kind: "command", message: "Mock command executed." }] });
      } else {
        reply(rpcId, false, undefined, `Mock xblox host: unknown method ${method}`);
      }
    },
    addEventListener(type: string, listener: EventListener) {
      if (type === "message") listeners.add(listener as MockListener);
    },
    removeEventListener(type: string, listener: EventListener) {
      if (type === "message") listeners.delete(listener as MockListener);
    },
  };

  const w = window as Window & { chrome?: { webview?: typeof webview } };
  w.chrome = { ...(w.chrome || {}), webview };
  window.setTimeout(() => emit({ kind: "hostXblox", path: MOCK_PATH }), 80);
  return true;
}
