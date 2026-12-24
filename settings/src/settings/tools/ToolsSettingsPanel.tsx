import { useMemo } from "react";
import * as Checkbox from "@radix-ui/react-checkbox";
import * as Switch from "@radix-ui/react-switch";
import { Check } from "lucide-react";

type ToolsSettings = {
  disabled_path_tools: string[];
  mcp_tools_enabled: boolean;
  disabled_mcp_servers: string[];
};

type ToolEntry = { name: string; description?: string; group?: string };

type Props = {
  tools: ToolsSettings;
  allToolIds: readonly string[];
  allTools: readonly ToolEntry[];
  mcpAvailable: boolean;
  labels: {
    title: string;
    mcpMaster: string;
    disabledMcpServers: string;
    pathEnabled: string;
  };
  onToggleMcpToolsEnabled: (value: boolean) => void;
  onDisabledMcpServersChange: (value: string) => void;
  onTogglePathTool: (toolId: string, enabled: boolean) => void;
};

const groupsClassName = "flex flex-col gap-3";
const groupClassName = "rounded-lg border border-slate-200 px-3 py-2.5 dark:border-zinc-700";
const legendClassName = "px-1 text-[13px] font-semibold text-slate-600 dark:text-zinc-400";
const toolsGridClassName = "grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3";
const toolNameClassName = "overflow-hidden text-ellipsis whitespace-nowrap text-[12.5px] font-semibold";
const switchRowClassName = "mb-3 flex items-center justify-between gap-3 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800/60";

export function ToolsSettingsPanel({
  tools,
  allToolIds,
  allTools,
  mcpAvailable,
  labels,
  onToggleMcpToolsEnabled,
  onDisabledMcpServersChange,
  onTogglePathTool,
}: Props) {
  const grouped = useMemo(() => {
    const map = new Map<string, ToolEntry[]>();
    const entries = allTools.length ? allTools : allToolIds.map((id) => ({ name: id }));
    for (const entry of entries) {
      const group = entry.group || "Other";
      const list = map.get(group) || [];
      list.push(entry);
      map.set(group, list);
    }
    return map;
  }, [allTools, allToolIds]);

  return (
    <div className="pm-settings-wrap">
      <section className="pm-provider-card p-3">
        <h2>{labels.title}</h2>
        {mcpAvailable ? (
          <>
            <div className={switchRowClassName}>
              <span>{labels.mcpMaster}</span>
              <Switch.Root
                checked={tools.mcp_tools_enabled}
                className="pm-radix-switch-root"
                onCheckedChange={onToggleMcpToolsEnabled}
              >
                <Switch.Thumb className="pm-radix-switch-thumb" />
              </Switch.Root>
            </div>
            <div className="pm-row">
              <label>{labels.disabledMcpServers}</label>
              <input
                value={tools.disabled_mcp_servers.join(", ")}
                onChange={(e) => onDisabledMcpServersChange(e.target.value)}
              />
            </div>
          </>
        ) : null}
        <div className={groupsClassName}>
          {[...grouped.entries()].map(([group, entries]) => (
            <fieldset key={group} className={groupClassName}>
              <legend className={legendClassName}>{group}</legend>
              <div className={toolsGridClassName}>
                {entries.map((entry) => {
                  const enabled = !tools.disabled_path_tools.includes(entry.name);
                  return (
                    <label key={entry.name} className="pm-radix-check" title={entry.description || entry.name}>
                      <Checkbox.Root
                        checked={enabled}
                        className="pm-radix-check-root"
                        onCheckedChange={(next) => onTogglePathTool(entry.name, next === true)}
                      >
                        <Checkbox.Indicator className="pm-radix-check-indicator">
                          <Check size={13} />
                        </Checkbox.Indicator>
                      </Checkbox.Root>
                      <span className={toolNameClassName}>{entry.name}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
      </section>
    </div>
  );
}
