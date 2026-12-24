import { useEffect, useMemo, useState } from "react";
import { Checkbox } from "../ui/checkbox";
import { CatalogDetailHead, CatalogWorkbench, type CatalogGroup } from "./CatalogWorkbench";

export type ToolsSettings = {
  disabled_path_tools: string[];
  mcp_tools_enabled: boolean;
  mcp_available?: boolean;
  disabled_mcp_servers: string[];
  /** Per-preset MCP tool disable list — OpenAI fn names like "mcp_server__tool_name". */
  disabled_mcp_tools: string[];
  tools?: Array<{ name?: string; description?: string; group?: string }>;
  catalog_error?: string;
};

export type ToolEntry = { name: string; description?: string; group?: string };

type Props = {
  tools: ToolsSettings;
  allToolIds: readonly string[];
  allTools: readonly ToolEntry[];
  labels: {
    pathEnabled: string;
    searchPlaceholder: string;
    searchAria: string;
    selectHint: string;
    noMatch: string;
  };
  onTogglePathTool: (toolId: string, enabled: boolean) => void;
};

function toolId(name: string) {
  return `t:${name}`;
}

function groupId(group: string) {
  return `g:${group}`;
}

export function ToolsSettingsPanel({
  tools,
  allToolIds,
  allTools,
  labels,
  onTogglePathTool,
}: Props) {
  const entries: ToolEntry[] = useMemo(
    () => (allTools.length ? [...allTools] : allToolIds.map((id) => ({ name: id }))),
    [allTools, allToolIds],
  );

  const grouped = useMemo(() => {
    const map = new Map<string, ToolEntry[]>();
    for (const entry of entries) {
      const group = entry.group || "Other";
      const list = map.get(group) || [];
      list.push(entry);
      map.set(group, list);
    }
    return [...map.entries()];
  }, [entries]);

  const groups: CatalogGroup[] = useMemo(
    () =>
      grouped.map(([group, list]) => {
        const allEnabled = list.every((entry) => !tools.disabled_path_tools.includes(entry.name));
        const anyEnabled = list.some((entry) => !tools.disabled_path_tools.includes(entry.name));
        return {
          id: groupId(group),
          label: group,
          enabled: allEnabled,
          indeterminate: anyEnabled && !allEnabled,
          muted: !anyEnabled,
          items: list.map((entry) => {
            const enabled = !tools.disabled_path_tools.includes(entry.name);
            return {
              id: toolId(entry.name),
              label: entry.name,
              enabled,
              muted: !enabled,
              searchText: `${entry.description || ""} ${group}`,
            };
          }),
        };
      }),
    [grouped, tools.disabled_path_tools],
  );

  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (selectedId) return;
    const first = groups[0]?.items[0]?.id || groups[0]?.id || null;
    if (first) setSelectedId(first);
  }, [groups, selectedId]);

  function toggleGroupAll(id: string, enable: boolean) {
    const group = grouped.find(([name]) => groupId(name) === id);
    if (!group) return;
    for (const entry of group[1]) onTogglePathTool(entry.name, enable);
  }

  const selectedGroup = grouped.find(([name]) => groupId(name) === selectedId);
  const selectedTool = entries.find((entry) => toolId(entry.name) === selectedId);
  const selectedEnabled = selectedTool
    ? !tools.disabled_path_tools.includes(selectedTool.name)
    : false;

  return (
    <CatalogWorkbench
      groups={groups}
      selectedId={selectedId}
      onSelect={setSelectedId}
      onToggleItem={(id, enabled) => {
        const entry = entries.find((item) => toolId(item.name) === id);
        if (entry) onTogglePathTool(entry.name, enabled);
      }}
      onToggleGroup={toggleGroupAll}
      searchPlaceholder={labels.searchPlaceholder}
      searchAria={labels.searchAria}
      emptySearch={labels.noMatch}
      treeMeta={
        <>
          <strong>{labels.pathEnabled}</strong>
          <span>{entries.length}</span>
        </>
      }
      detail={
        selectedTool ? (
          <div className="flex min-h-0 flex-1 flex-col gap-2.5">
            <CatalogDetailHead parent={selectedTool.group} name={selectedTool.name}>
              <label className="pm-check-row">
                <Checkbox
                  checked={selectedEnabled}
                  onCheckedChange={(value) => onTogglePathTool(selectedTool.name, value === true)}
                />
                <span>{selectedEnabled ? "On" : "Off"}</span>
              </label>
            </CatalogDetailHead>
            {selectedTool.description ? (
              <p className="pm-catalog-detail-desc">{selectedTool.description}</p>
            ) : (
              <p className="m-0 text-sm text-muted-foreground">{labels.selectHint}</p>
            )}
          </div>
        ) : selectedGroup ? (
          <div className="flex min-h-0 flex-1 flex-col gap-2.5">
            <CatalogDetailHead parent={selectedGroup[0]} name={`${selectedGroup[1].length} tools`}>
              <label className="pm-check-row">
                <Checkbox
                  checked={
                    selectedGroup[1].every((entry) => !tools.disabled_path_tools.includes(entry.name))
                      ? true
                      : selectedGroup[1].some((entry) => !tools.disabled_path_tools.includes(entry.name))
                        ? "indeterminate"
                        : false
                  }
                  onCheckedChange={(value) => toggleGroupAll(groupId(selectedGroup[0]), value === true)}
                />
                <span>All</span>
              </label>
            </CatalogDetailHead>
            <p className="m-0 text-sm text-muted-foreground">{labels.selectHint}</p>
          </div>
        ) : (
          <p className="m-0 text-sm text-muted-foreground">
            {tools.catalog_error || labels.selectHint}
          </p>
        )
      }
    />
  );
}
