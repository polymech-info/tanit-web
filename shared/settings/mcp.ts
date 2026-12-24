export type McpServerConfig = {
  enabled?: boolean;
  type?: string | null;
  command?: string;
  args?: string[];
  url?: string;
  headers?: Record<string, string>;
  env?: Record<string, string>;
  tool_timeout?: number;
  enabled_tools?: string[];
};

export type McpGetReply = {
  mcpJsonPath: string;
  mcpServers: Record<string, McpServerConfig>;
  /** Cached tools/list from mcp-tools-cache.json (same cache as `llm info`). */
  probe?: unknown;
  probe_note?: string;
};

export type McpPingReply = {
  probe: unknown;
  probe_note?: string;
};

export type McpPingTool = {
  name: string;
  description?: string;
  // JSON Schema object for the tool's parameters — used by the playground test form.
  inputSchema?: Record<string, unknown>;
};

export type McpPingResource = {
  uri: string;
  name?: string;
  title?: string;
  description?: string;
  mimeType?: string;
};

export type McpPingServerResult = {
  name: string;
  skipped?: boolean;
  skip_reason?: string;
  handshake_ok: boolean;
  tools_list_ok: boolean;
  tool_count: number;
  tools: McpPingTool[];
  resources?: McpPingResource[];
  resource_count?: number;
  transport?: string;
  error?: string;
};

export type McpPingData = {
  exists: boolean;
  servers: McpPingServerResult[];
};

export function parseMcpPingData(probe: unknown): McpPingData | null {
  if (!probe || typeof probe !== "object") return null;
  const p = probe as Record<string, unknown>;
  const servers = Array.isArray(p["servers"]) ? (p["servers"] as McpPingServerResult[]) : [];
  return { exists: Boolean(p["exists"]), servers };
}

export type McpServerForm = {
  id: string;
  enabled: boolean;
  name: string;
  type: string;
  command: string;
  args: string;
  url: string;
  headers: string;
  env: string;
  tool_timeout: string;
  enabled_tools: string;
};

export function makeMcpServerForm(partial?: Partial<McpServerForm>): McpServerForm {
  return {
    id: partial?.id || `mcp-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    enabled: partial?.enabled ?? true,
    name: partial?.name || "",
    type: partial?.type || "",
    command: partial?.command || "",
    args: partial?.args || "",
    url: partial?.url || "",
    headers: partial?.headers || "",
    env: partial?.env || "",
    tool_timeout: partial?.tool_timeout || "30",
    enabled_tools: partial?.enabled_tools || "*",
  };
}

export function mcpServerConfigToForm(name: string, cfg: McpServerConfig): McpServerForm {
  return makeMcpServerForm({
    enabled: cfg.enabled !== false,
    name,
    type: cfg.type || "",
    command: cfg.command || "",
    args: (cfg.args || []).join(", "),
    url: cfg.url || "",
    headers: cfg.headers && Object.keys(cfg.headers).length ? JSON.stringify(cfg.headers) : "",
    env: cfg.env && Object.keys(cfg.env).length ? JSON.stringify(cfg.env) : "",
    tool_timeout: String(cfg.tool_timeout ?? 30),
    enabled_tools: (cfg.enabled_tools && cfg.enabled_tools.length ? cfg.enabled_tools : ["*"]).join(", "),
  });
}

function parseJsonMap(raw: string): Record<string, string> {
  const t = raw.trim();
  if (!t) return {};
  try {
    const parsed = JSON.parse(t) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

export function mcpServerFormToConfig(form: McpServerForm): McpServerConfig {
  return {
    enabled: form.enabled,
    type: form.type.trim() || null,
    command: form.command.trim(),
    args: form.args
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    url: form.url.trim(),
    headers: parseJsonMap(form.headers),
    env: parseJsonMap(form.env),
    tool_timeout: Math.max(1, Number.parseInt(form.tool_timeout || "30", 10) || 30),
    enabled_tools: form.enabled_tools
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  };
}
