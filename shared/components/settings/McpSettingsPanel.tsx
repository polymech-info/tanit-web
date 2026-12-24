import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Plus, Radio, Trash2 } from "lucide-react";
import type { McpPingData, McpPingServerResult, McpServerForm } from "../../settings/mcp";
import { cn } from "../../lib/utils";
import { Checkbox } from "../ui/checkbox";
import { CatalogDetailHead, CatalogWorkbench, type CatalogGroup } from "./CatalogWorkbench";
import { McpToolPlayground } from "./McpToolPlayground";

type Props = {
  busy: boolean;
  mcpJsonPath: string;
  mcpServers: McpServerForm[];
  mcpPingData: McpPingData | null;
  pingingServerName: string | null;
  mcpToolsEnabled: boolean;
  disabledMcpServers: string[];
  disabledMcpTools: string[];
  labels: {
    addServer: string;
    ping: string;
    removeServer: string;
    path: string;
    enabled: string;
    serverName: string;
    type: string;
    typeAuto: string;
    typeStdio: string;
    typeSse: string;
    typeStreamableHttp: string;
    command: string;
    args: string;
    url: string;
    headers: string;
    env: string;
    toolTimeout: string;
    enabledTools: string;
    mcpMaster: string;
    useInPreset: string;
    searchPlaceholder: string;
    searchAria: string;
    selectHint: string;
    noMatch: string;
    noToolsYet: string;
  };
  onAddServer: () => void;
  onRemoveServer: (id: string) => void;
  onPingServer: (name: string) => void;
  onServerEnabled: (id: string, enabled: boolean) => void;
  onServerField: (id: string, key: keyof McpServerForm, value: string) => void;
  onToolToggle: (serverId: string, toolName: string, enabled: boolean, allTools: string[]) => void;
  onToggleMcpToolsEnabled: (value: boolean) => void;
  onToggleMcpServerPreset: (serverName: string, enabled: boolean) => void;
  onToggleMcpTool: (openAiFnName: string, enabled: boolean) => void;
  onCallTool: (serverName: string, toolName: string, args: Record<string, unknown>) => Promise<unknown>;
  onEditMcpJson?: (path: string) => void;
};

const pingMetaClass = "text-zinc-600 dark:text-zinc-400";

function mcpFn(serverName: string, toolName: string) {
  return `mcp_${serverName}__${toolName}`;
}

function serverNodeId(id: string) {
  return `s:${id}`;
}

function toolNodeId(serverId: string, toolName: string) {
  return `t:${serverId}:${toolName}`;
}

function resourceNodeId(serverId: string, uri: string) {
  return `r:${serverId}:${uri}`;
}

function parseEnabledTools(enabledTools: string) {
  return enabledTools.split(",").map((item) => item.trim()).filter(Boolean);
}

function isToolAllowed(enabledTools: string, name: string) {
  const parsed = parseEnabledTools(enabledTools);
  return parsed.length === 0 || parsed.includes("*") || parsed.includes(name);
}

function PingStatus({ result }: { result: McpPingServerResult }) {
  if (result.skipped) {
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        <span className="inline-flex items-center rounded-md border border-zinc-300 bg-zinc-100 px-2 py-0.5 font-medium text-zinc-600 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
          Skipped
        </span>
        <span className="text-zinc-500 italic dark:text-zinc-400">{result.skip_reason || "disabled"}</span>
      </div>
    );
  }

  const ok = result.handshake_ok && result.tools_list_ok;
  const resources = result.resources || [];
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-sm">
      <span
        className={cn(
          "inline-flex items-center rounded-md border px-2 py-0.5 font-medium",
          ok
            ? "border-emerald-300/80 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
            : "border-red-300/80 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300",
        )}
      >
        {ok ? "Connected" : "Failed"}
      </span>
      {result.transport ? <span className={pingMetaClass}>{result.transport}</span> : null}
      {result.tools_list_ok ? (
        <span className={pingMetaClass}>
          {result.tool_count} tool{result.tool_count !== 1 ? "s" : ""}
        </span>
      ) : null}
      {resources.length > 0 ? (
        <span className={pingMetaClass}>
          {resources.length} resource{resources.length !== 1 ? "s" : ""}
        </span>
      ) : null}
      {result.error ? <span className="text-red-600 dark:text-red-400">{result.error}</span> : null}
    </div>
  );
}

export function McpSettingsPanel({
  busy,
  mcpJsonPath,
  mcpServers,
  mcpPingData,
  pingingServerName,
  mcpToolsEnabled,
  disabledMcpServers,
  disabledMcpTools,
  labels,
  onAddServer,
  onRemoveServer,
  onPingServer,
  onServerEnabled,
  onServerField,
  onToolToggle,
  onToggleMcpToolsEnabled,
  onToggleMcpServerPreset,
  onToggleMcpTool,
  onCallTool,
  onEditMcpJson,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const prevCount = useRef(mcpServers.length);

  const pingByName = useMemo(() => {
    const map = new Map<string, McpPingServerResult>();
    for (const server of mcpPingData?.servers || []) map.set(server.name, server);
    return map;
  }, [mcpPingData]);

  const groups: CatalogGroup[] = useMemo(
    () =>
      mcpServers.map((server) => {
        const name = server.name.trim();
        const ping = pingByName.get(name);
        const presetOn = !disabledMcpServers.includes(name);
        const tools = ping && !ping.skipped ? ping.tools : [];
        const resources = ping && !ping.skipped ? ping.resources || [] : [];
        return {
          id: serverNodeId(server.id),
          label: name || "MCP Server",
          enabled: presetOn,
          muted: !mcpToolsEnabled || !server.enabled || !presetOn,
          badge: server.enabled ? "ON" : "OFF",
          count: tools.length,
          searchText: [server.command, server.url, server.type, ...(tools.map((tool) => `${tool.name} ${tool.description || ""}`))].join(" "),
          items: [
            ...tools.map((tool) => {
              const fn = mcpFn(name, tool.name);
              const presetToolOn = !disabledMcpTools.includes(fn);
              const allowed = isToolAllowed(server.enabled_tools, tool.name);
              return {
                id: toolNodeId(server.id, tool.name),
                label: tool.name,
                enabled: presetToolOn,
                muted: !presetToolOn || !allowed,
                searchText: tool.description || "",
              };
            }),
            ...resources.map((resource) => ({
              id: resourceNodeId(server.id, resource.uri),
              label: resource.title || resource.name || resource.uri,
              searchText: `${resource.description || ""} ${resource.uri}`,
              badge: "res",
            })),
          ],
        };
      }),
    [disabledMcpServers, disabledMcpTools, mcpServers, mcpToolsEnabled, pingByName],
  );

  useEffect(() => {
    if (mcpServers.length > prevCount.current) {
      const added = mcpServers[mcpServers.length - 1];
      if (added) setSelectedId(serverNodeId(added.id));
    }
    prevCount.current = mcpServers.length;
    if (selectedId) {
      const stillThere = groups.some((group) =>
        group.id === selectedId || group.items.some((item) => item.id === selectedId),
      );
      if (stillThere) return;
    }
    const first = groups[0]?.id || null;
    if (first) setSelectedId(first);
  }, [groups, mcpServers, selectedId]);

  const selectedServer = useMemo(() => {
    if (selectedId?.startsWith("s:")) {
      return mcpServers.find((server) => serverNodeId(server.id) === selectedId) || null;
    }
    if (selectedId?.startsWith("t:") || selectedId?.startsWith("r:")) {
      return mcpServers.find((server) =>
        selectedId.startsWith(`t:${server.id}:`) || selectedId.startsWith(`r:${server.id}:`),
      ) || null;
    }
    return null;
  }, [mcpServers, selectedId]);

  const selectedPing = selectedServer
    ? pingByName.get(selectedServer.name.trim())
    : undefined;

  const selectedTool = useMemo(() => {
    if (!selectedId?.startsWith("t:") || !selectedServer || !selectedPing) return null;
    const toolName = selectedId.slice(`t:${selectedServer.id}:`.length);
    return selectedPing.tools.find((tool) => tool.name === toolName) || null;
  }, [selectedId, selectedPing, selectedServer]);

  const selectedResource = useMemo(() => {
    if (!selectedId?.startsWith("r:") || !selectedServer || !selectedPing) return null;
    const uri = selectedId.slice(`r:${selectedServer.id}:`.length);
    return (selectedPing.resources || []).find((resource) => resource.uri === uri) || null;
  }, [selectedId, selectedPing, selectedServer]);

  function toggleServerPreset(id: string, enabled: boolean) {
    const server = mcpServers.find((item) => serverNodeId(item.id) === id);
    if (!server?.name.trim()) return;
    onToggleMcpServerPreset(server.name.trim(), enabled);
  }

  function toggleTreeTool(id: string, enabled: boolean) {
    const server = mcpServers.find((item) => id.startsWith(`t:${item.id}:`));
    if (!server) return;
    const toolName = id.slice(`t:${server.id}:`.length);
    if (!toolName) return;
    onToggleMcpTool(mcpFn(server.name.trim(), toolName), enabled);
  }

  const serverName = selectedServer?.name.trim() || "";
  const presetServerOn = serverName ? !disabledMcpServers.includes(serverName) : true;
  const allToolNames = selectedPing && !selectedPing.skipped
    ? selectedPing.tools.map((tool) => tool.name)
    : [];

  return (
    <CatalogWorkbench
      groups={groups}
      selectedId={selectedId}
      onSelect={setSelectedId}
      onToggleItem={toggleTreeTool}
      onToggleGroup={toggleServerPreset}
      searchPlaceholder={labels.searchPlaceholder}
      searchAria={labels.searchAria}
      emptySearch={labels.noMatch}
      emptyTree={labels.selectHint}
      toolbar={
        <div className="pm-catalog-toolbar">
          <label className="pm-check-row shrink-0 whitespace-nowrap">
            <Checkbox
              checked={mcpToolsEnabled}
              onCheckedChange={(value) => onToggleMcpToolsEnabled(value === true)}
            />
            <span>{labels.mcpMaster}</span>
          </label>
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <span
              className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap rounded-md border border-border bg-muted px-2 py-1 font-mono text-[13px]"
              title={mcpJsonPath}
            >
              {mcpJsonPath}
            </span>
            {onEditMcpJson && mcpJsonPath ? (
              <button
                className="btn h-8 shrink-0 px-2.5 text-sm"
                type="button"
                title="Edit mcp.json in built-in editor"
                onClick={() => onEditMcpJson(mcpJsonPath)}
              >
                Edit
              </button>
            ) : null}
          </div>
        </div>
      }
      treeMeta={
        <>
          <strong>Servers</strong>
          <span>{mcpServers.length}</span>
        </>
      }
      treeToolbar={
        <div className="pm-custom-tree-toolbar" aria-label="Server actions">
          <button type="button" title={labels.addServer} aria-label={labels.addServer} onClick={onAddServer}>
            <Plus className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            title={labels.removeServer}
            aria-label={labels.removeServer}
            disabled={!selectedServer}
            onClick={() => selectedServer && onRemoveServer(selectedServer.id)}
          >
            <Trash2 className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            title={labels.ping}
            aria-label={labels.ping}
            disabled={busy || !serverName || pingingServerName === serverName}
            onClick={() => onPingServer(serverName)}
          >
            {pingingServerName === serverName
              ? <Loader2 className="size-3.5 animate-spin" aria-hidden />
              : <Radio className="size-3.5" aria-hidden />}
          </button>
        </div>
      }
      detail={
        selectedTool && selectedServer ? (
          <McpToolDetail
            server={selectedServer}
            tool={selectedTool}
            labels={labels}
            presetOn={!disabledMcpTools.includes(mcpFn(serverName, selectedTool.name))}
            allowed={isToolAllowed(selectedServer.enabled_tools, selectedTool.name)}
            onTogglePreset={(enabled) => onToggleMcpTool(mcpFn(serverName, selectedTool.name), enabled)}
            onToggleAllowed={(enabled) => onToolToggle(selectedServer.id, selectedTool.name, enabled, allToolNames)}
            onCallTool={onCallTool}
          />
        ) : selectedResource ? (
          <div className="flex min-h-0 flex-1 flex-col gap-2">
            <h2 className="pm-catalog-detail-title">{selectedResource.title || selectedResource.name || selectedResource.uri}</h2>
            {selectedResource.mimeType ? (
              <p className="m-0 text-xs text-muted-foreground">{selectedResource.mimeType}</p>
            ) : null}
            {selectedResource.description ? (
              <p className="pm-catalog-detail-desc">{selectedResource.description}</p>
            ) : null}
            <code className="break-all text-[11px] text-muted-foreground">{selectedResource.uri}</code>
          </div>
        ) : selectedServer ? (
          <McpServerDetail
            server={selectedServer}
            ping={selectedPing}
            presetOn={presetServerOn}
            labels={labels}
            onTogglePreset={(enabled) => {
              if (serverName) onToggleMcpServerPreset(serverName, enabled);
            }}
            onServerEnabled={onServerEnabled}
            onServerField={onServerField}
            onToggleAllTools={(enable) => {
              for (const toolName of allToolNames) {
                onToggleMcpTool(mcpFn(serverName, toolName), enable);
              }
            }}
            allToolNames={allToolNames}
          />
        ) : (
          <p className="m-0 text-sm text-muted-foreground">{labels.selectHint}</p>
        )
      }
    />
  );
}

function McpToolDetail({
  server,
  tool,
  labels,
  presetOn,
  allowed,
  onTogglePreset,
  onToggleAllowed,
  onCallTool,
}: {
  server: McpServerForm;
  tool: { name: string; description?: string; inputSchema?: Record<string, unknown> };
  labels: Props["labels"];
  presetOn: boolean;
  allowed: boolean;
  onTogglePreset: (enabled: boolean) => void;
  onToggleAllowed: (enabled: boolean) => void;
  onCallTool: Props["onCallTool"];
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <CatalogDetailHead parent={server.name.trim() || "MCP Server"} name={tool.name}>
        <label className="pm-check-row">
          <Checkbox checked={presetOn} onCheckedChange={(value) => onTogglePreset(value === true)} />
          <span>{labels.useInPreset}</span>
        </label>
        <label className="pm-check-row">
          <Checkbox checked={allowed} onCheckedChange={(value) => onToggleAllowed(value === true)} />
          <span>{labels.enabledTools}</span>
        </label>
      </CatalogDetailHead>
      {tool.description ? <p className="pm-catalog-detail-desc">{tool.description}</p> : null}
      <McpToolPlayground
        serverName={server.name.trim()}
        tool={tool}
        hideDescription
        hideHeader
        hideClose
        onClose={() => undefined}
        onCall={onCallTool}
      />
    </div>
  );
}

function McpServerDetail({
  server,
  ping,
  presetOn,
  labels,
  onTogglePreset,
  onServerEnabled,
  onServerField,
  onToggleAllTools,
  allToolNames,
}: {
  server: McpServerForm;
  ping: McpPingServerResult | undefined;
  presetOn: boolean;
  labels: Props["labels"];
  onTogglePreset: (enabled: boolean) => void;
  onServerEnabled: Props["onServerEnabled"];
  onServerField: Props["onServerField"];
  onToggleAllTools: (enabled: boolean) => void;
  allToolNames: string[];
}) {
  const name = server.name.trim();
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <CatalogDetailHead name={name || "MCP Server"}>
        <label className="pm-check-row">
          <Checkbox
            checked={presetOn}
            disabled={!name}
            onCheckedChange={(value) => onTogglePreset(value === true)}
          />
          <span>{labels.useInPreset}</span>
        </label>
        <label className="pm-check-row">
          <Checkbox
            checked={server.enabled}
            onCheckedChange={(value) => onServerEnabled(server.id, value === true)}
          />
          <span>{labels.enabled}</span>
        </label>
        {allToolNames.length > 0 ? (
          <span className="flex items-center gap-1">
            <button
              className="btn h-8 px-2 text-sm"
              type="button"
              onClick={() => onToggleAllTools(true)}
            >
              All on
            </button>
            <button
              className="btn h-8 px-2 text-sm"
              type="button"
              onClick={() => onToggleAllTools(false)}
            >
              All off
            </button>
          </span>
        ) : null}
      </CatalogDetailHead>
      {ping ? <PingStatus result={ping} /> : (
        <p className="m-0 text-xs text-muted-foreground">{labels.noToolsYet}</p>
      )}
      <div className="pm-catalog-form">
        <div className="pm-row">
          <label>{labels.serverName}</label>
          <input value={server.name} onChange={(event) => onServerField(server.id, "name", event.target.value)} />
        </div>
        <div className="pm-row">
          <label>{labels.type}</label>
          <select className="pm-select" value={server.type} onChange={(event) => onServerField(server.id, "type", event.target.value)}>
            <option value="">{labels.typeAuto}</option>
            <option value="stdio">{labels.typeStdio}</option>
            <option value="sse">{labels.typeSse}</option>
            <option value="streamableHttp">{labels.typeStreamableHttp}</option>
          </select>
        </div>
        <div className="pm-row">
          <label>{labels.command}</label>
          <input value={server.command} onChange={(event) => onServerField(server.id, "command", event.target.value)} />
        </div>
        <div className="pm-row">
          <label>{labels.args}</label>
          <input value={server.args} onChange={(event) => onServerField(server.id, "args", event.target.value)} />
        </div>
        <div className="pm-row">
          <label>{labels.url}</label>
          <input value={server.url} onChange={(event) => onServerField(server.id, "url", event.target.value)} />
        </div>
        <div className="pm-row">
          <label>{labels.headers}</label>
          <input value={server.headers} onChange={(event) => onServerField(server.id, "headers", event.target.value)} />
        </div>
        <div className="pm-row">
          <label>{labels.env}</label>
          <input value={server.env} onChange={(event) => onServerField(server.id, "env", event.target.value)} />
        </div>
        <div className="pm-row">
          <label>{labels.toolTimeout}</label>
          <input value={server.tool_timeout} onChange={(event) => onServerField(server.id, "tool_timeout", event.target.value)} />
        </div>
      </div>
    </div>
  );
}
