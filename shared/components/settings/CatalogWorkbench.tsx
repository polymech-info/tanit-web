import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import { cn } from "../../lib/utils";
import { Checkbox } from "../ui/checkbox";
import { SplitPane } from "./SplitPane";

export type CatalogItem = {
  id: string;
  label: string;
  enabled?: boolean;
  muted?: boolean;
  badge?: string;
  searchText?: string;
};

export type CatalogGroup = {
  id: string;
  label: string;
  enabled?: boolean;
  indeterminate?: boolean;
  muted?: boolean;
  badge?: string;
  count?: number;
  loading?: boolean;
  items: CatalogItem[];
  searchText?: string;
};

type Props = {
  groups: CatalogGroup[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggleItem?: (id: string, enabled: boolean) => void;
  onToggleGroup?: (id: string, enabled: boolean) => void;
  searchPlaceholder: string;
  searchAria: string;
  emptySearch: string;
  emptyTree?: string;
  toolbar?: ReactNode;
  treeMeta?: ReactNode;
  treeToolbar?: ReactNode;
  defaultCollapsed?: boolean;
  onGroupOpen?: (id: string) => void;
  detail: ReactNode;
  splitId?: string;
  splitAria?: string;
  splitTip?: string;
};

function matchesQuery(query: string, ...parts: Array<string | undefined>) {
  if (!query) return true;
  return parts.some((part) => (part || "").toLowerCase().includes(query));
}

export function CatalogWorkbench({
  groups,
  selectedId,
  onSelect,
  onToggleItem,
  onToggleGroup,
  searchPlaceholder,
  searchAria,
  emptySearch,
  emptyTree,
  toolbar,
  treeMeta,
  treeToolbar,
  defaultCollapsed = false,
  onGroupOpen,
  detail,
  splitId = "pm.settings.split.catalog",
  splitAria,
  splitTip,
}: Props) {
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const normalized = query.trim().toLowerCase();

  const visible = useMemo(() => {
    return groups
      .map((group) => {
        const groupHit = matchesQuery(normalized, group.label, group.searchText, group.badge);
        const items = group.items.filter((item) =>
          groupHit || matchesQuery(normalized, item.label, item.searchText, item.badge),
        );
        if (normalized && !groupHit && items.length === 0) return null;
        return { group, items };
      })
      .filter((row): row is { group: CatalogGroup; items: CatalogItem[] } => Boolean(row));
  }, [groups, normalized]);

  function isExpanded(id: string) {
    if (normalized) return true;
    if (Object.prototype.hasOwnProperty.call(collapsed, id)) return !collapsed[id];
    return !defaultCollapsed;
  }

  function toggleExpanded(id: string) {
    setCollapsed((prev) => {
      const open = Object.prototype.hasOwnProperty.call(prev, id) ? !prev[id] : !defaultCollapsed;
      if (!open) onGroupOpen?.(id);
      return { ...prev, [id]: open };
    });
  }

  return (
    <div className="pm-catalog-panel">
      {toolbar}
      <SplitPane
        autoSaveId={splitId}
        className="pm-custom-workbench pm-catalog-workbench"
        defaultSize={272}
        minSize={180}
        maxSize={520}
        ariaLabel={splitAria}
        title={splitTip}
        start={
        <div className="pm-custom-tree">
          {treeMeta ? <div className="pm-custom-tree-head">{treeMeta}</div> : null}
          <input
            className="pm-custom-tree-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder={searchPlaceholder}
            aria-label={searchAria}
          />
          <div className="pm-custom-tree-scroll">
            {visible.length === 0 ? (
              <div className="px-1.5 py-2 text-sm text-muted-foreground">
                {groups.length === 0 ? (emptyTree || emptySearch) : emptySearch}
              </div>
            ) : (
              visible.map(({ group, items }) => {
                const open = isExpanded(group.id);
                const showGroupCheck = onToggleGroup && group.enabled !== undefined;
                return (
                  <div
                    key={group.id}
                    className={`pm-custom-tree-group ${open ? "expanded" : "collapsed"}`}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      className={cn(
                        "pm-custom-tree-row group",
                        selectedId === group.id && "active",
                        group.muted && "is-disabled",
                      )}
                      onClick={() => onSelect(group.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onSelect(group.id);
                        }
                      }}
                    >
                      <span className="pm-custom-tree-label">
                        <span
                          className="pm-catalog-tree-caret"
                          onClick={(event) => {
                            event.stopPropagation();
                            if (!normalized) toggleExpanded(group.id);
                          }}
                        >
                          {open
                            ? <ChevronDown className="pm-custom-tree-chevron" aria-hidden />
                            : <ChevronRight className="pm-custom-tree-chevron" aria-hidden />}
                        </span>
                        {showGroupCheck ? (
                          <span
                            className="pm-catalog-tree-check"
                            onClick={(event) => event.stopPropagation()}
                            onPointerDown={(event) => event.stopPropagation()}
                          >
                            <Checkbox
                              checked={group.indeterminate ? "indeterminate" : group.enabled}
                              onCheckedChange={(value) => onToggleGroup(group.id, value === true)}
                            />
                          </span>
                        ) : null}
                        <span className="pm-custom-tree-text">{group.label}</span>
                      </span>
                      <span className="pm-custom-node-meta pm-catalog-tree-meta">
                        {group.loading ? <Loader2 className="size-3 animate-spin text-muted-foreground" aria-hidden /> : null}
                        {group.badge ? <small className="pm-custom-badge">{group.badge}</small> : null}
                        <small>{group.count ?? items.length}</small>
                      </span>
                    </div>
                    {items.map((item) => {
                          const showItemCheck = onToggleItem && item.enabled !== undefined;
                          return (
                            <div
                              key={item.id}
                              role="button"
                              tabIndex={0}
                              className={cn(
                                "pm-custom-tree-row item",
                                !open && "hidden",
                                selectedId === item.id && "active",
                                item.muted && "is-disabled",
                              )}
                              onClick={() => onSelect(item.id)}
                              onKeyDown={(event) => {
                                if (event.key === "Enter" || event.key === " ") {
                                  event.preventDefault();
                                  onSelect(item.id);
                                }
                              }}
                            >
                              <span className="pm-custom-tree-label">
                                {showItemCheck ? (
                                  <span className="pm-catalog-tree-indent" aria-hidden />
                                ) : (
                                  <span className="pm-custom-tree-icon pm-custom-tree-icon--leaf" aria-hidden />
                                )}
                                {showItemCheck ? (
                                  <span
                                    className="pm-catalog-tree-check"
                                    onClick={(event) => event.stopPropagation()}
                                    onPointerDown={(event) => event.stopPropagation()}
                                  >
                                    <Checkbox
                                      checked={item.enabled}
                                      onCheckedChange={(value) => onToggleItem(item.id, value === true)}
                                    />
                                  </span>
                                ) : null}
                                <span className="pm-custom-tree-text">{item.label}</span>
                              </span>
                              {item.badge ? (
                                <span className="pm-custom-node-meta pm-catalog-tree-meta">
                                  <small className="pm-custom-badge">{item.badge}</small>
                                </span>
                              ) : null}
                            </div>
                          );
                        })}
                  </div>
                );
              })
            )}
          </div>
          {treeToolbar}
        </div>
        }
        end={
        <div className="pm-provider-card pm-custom-editor-pane pm-catalog-detail">
          {detail}
        </div>
        }
      />
    </div>
  );
}

export function CatalogDetailHead({
  parent,
  name,
  children,
}: {
  parent?: string;
  name: string;
  children?: ReactNode;
}) {
  return (
    <div className="pm-catalog-detail-head">
      <h2 className="pm-catalog-detail-title">
        {parent ? (
          <>
            <span className="pm-catalog-detail-parent">{parent}</span>
            <span className="pm-catalog-detail-sep">/</span>
            <span className="pm-catalog-detail-name">{name}</span>
          </>
        ) : (
          name
        )}
      </h2>
      {children ? <div className="pm-catalog-detail-actions">{children}</div> : null}
    </div>
  );
}
