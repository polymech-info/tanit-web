import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ExternalLink, FilePen, FolderOpen, Loader2, RefreshCw, Save, Square, Trash2 } from "lucide-react";

import { useT } from "../../i18n/I18nContext";
import {
  formatMissingRequirement,
  missingRequirementList,
  normalizeSkillName,
  type SkillEntry,
  type SkillsSettings,
} from "../../settings/skills";
import { Checkbox } from "../ui/checkbox";
import { CatalogDetailHead, CatalogWorkbench, type CatalogGroup } from "./CatalogWorkbench";

export type SkillHubHit = {
  id: string;
  name: string;
  description?: string;
  category?: string;
  score?: string;
  relevance?: string;
  rating?: string;
  stars?: string;
};

type Props = {
  busy: boolean;
  settings: SkillsSettings;
  search?: string;
  onSearchChange?: (value: string) => void;
  onToggleEnabled: (value: boolean) => void;
  onToggleRoamingEnabled: (value: boolean) => void;
  onToggleWorkspaceEnabled: (value: boolean) => void;
  onPinnedInputChange?: (value: string) => void;
  onDisabledInputChange?: (value: string) => void;
  onSave: () => void;
  onRefresh: () => void;
  onToggleSkillPinned: (name: string, value: boolean) => void;
  onToggleSkillDisabled: (name: string, value: boolean) => void;
  onOpenSkill?: (path: string) => void;
  onEditSkill?: (path: string) => void;
  onExploreFolder?: (path: string) => void;
  onReadSkill?: (path: string) => Promise<string>;
  renderMarkdown?: (markdown: string) => ReactNode;
  onHubSearch?: (query: string, searchId: number) => Promise<SkillHubHit[]>;
  onHubCancel?: (searchId: number) => void;
  onHubDetail?: (skillId: string) => Promise<string>;
  onHubInstall?: (skillId: string, force?: boolean) => Promise<{ shadowed?: boolean } | void>;
  onRemoveRoaming?: (name: string) => Promise<void>;
};

function sourceLabel(source: string | undefined, unknown: string): string {
  if (!source) return "Other";
  if (source === "roaming") return "Roaming";
  if (source === "workspace") return "Workspace";
  return source.charAt(0).toUpperCase() + source.slice(1) || unknown;
}

function sourceKey(source: string | undefined): string {
  if (source === "roaming" || source === "workspace") return source;
  return source || "other";
}

function groupId(source: string | undefined) {
  return `g:${sourceKey(source)}`;
}

function skillId(skill: SkillEntry) {
  return `t:${sourceKey(skill.source)}:${skill.path || skill.name || ""}`;
}

const hubGroupId = "g:skillhub";

function hubItemId(id: string) {
  return `h:${id}`;
}

function hubCategoryGroupId(category: string) {
  return `g:skillhub:${category}`;
}

function categoryLabel(category: string) {
  return category.charAt(0).toUpperCase() + category.slice(1);
}

function hubFactRows(markdown: string): { label: string; value: string }[] {
  const facts: { label: string; value: string }[] = [];
  for (const line of markdown.split(/\r?\n/)) {
    const match = line.match(/^\*\*([^*]+):\*\*\s*(.+)\s*$/);
    if (!match) {
      if (facts.length && line.trim()) break;
      continue;
    }
    facts.push({ label: match[1].trim(), value: match[2].trim() });
  }
  return facts;
}

function hubBodyMarkdown(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  let index = 0;
  if (lines[0]?.startsWith("# ")) index = 1;
  while (index < lines.length && !lines[index].trim()) index += 1;
  while (index < lines.length && /^\*\*[^*]+:\*\*/.test(lines[index])) index += 1;
  return lines.slice(index).join("\n").trim();
}

export function SkillsSettingsPanel({
  busy,
  settings,
  onToggleEnabled,
  onToggleRoamingEnabled,
  onToggleWorkspaceEnabled,
  onSave,
  onRefresh,
  onToggleSkillPinned,
  onToggleSkillDisabled,
  onOpenSkill,
  onEditSkill,
  onExploreFolder,
  onReadSkill,
  renderMarkdown,
  onHubSearch,
  onHubCancel,
  onHubDetail,
  onHubInstall,
  onRemoveRoaming,
}: Props) {
  const tr = useT();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [skillBody, setSkillBody] = useState<string | null>(null);
  const [skillBodyError, setSkillBodyError] = useState<string | null>(null);
  const [skillBodyBusy, setSkillBodyBusy] = useState(false);
  const [hubQuery, setHubQuery] = useState("");
  const [hubHits, setHubHits] = useState<SkillHubHit[]>([]);
  const [hubBusy, setHubBusy] = useState(false);
  const [searchBusy, setSearchBusy] = useState(false);
  const searchGen = useRef(0);
  const [hubNote, setHubNote] = useState<string | null>(null);
  const [hubReplaceId, setHubReplaceId] = useState<string | null>(null);
  const [hubBody, setHubBody] = useState<string | null>(null);
  const [hubBodyError, setHubBodyError] = useState<string | null>(null);
  const [hubBodyBusy, setHubBodyBusy] = useState(false);

  const normalizedPinned = useMemo(
    () => (settings.pinned || []).map(normalizeSkillName),
    [settings.pinned],
  );
  const normalizedDisabled = useMemo(
    () => (settings.disabled || []).map(normalizeSkillName),
    [settings.disabled],
  );

  const allSkills = settings.skills || [];

  const localGroups: CatalogGroup[] = useMemo(() => {
    const map = new Map<string, SkillEntry[]>();
    const ordered = [...allSkills].sort((a, b) => {
      const ao = a.source === "roaming" ? 0 : a.source === "workspace" ? 1 : 2;
      const bo = b.source === "roaming" ? 0 : b.source === "workspace" ? 1 : 2;
      if (ao !== bo) return ao - bo;
      return (a.name || "").localeCompare(b.name || "");
    });
    for (const skill of ordered) {
      const key = sourceKey(skill.source);
      const list = map.get(key) || [];
      list.push(skill);
      map.set(key, list);
    }
    if (!map.has("roaming") && settings.roots?.roaming) map.set("roaming", []);
    if (!map.has("workspace") && settings.roots?.workspace) map.set("workspace", []);

    return [...map.entries()].map(([key, skills]) => {
      const sourceEnabled = key === "roaming"
        ? settings.roaming_enabled
        : key === "workspace"
          ? settings.workspace_enabled
          : true;
      return {
        id: groupId(key),
        label: sourceLabel(key, tr.skillsSourceUnknown),
        enabled: key === "roaming" || key === "workspace" ? sourceEnabled : undefined,
        muted: !settings.enabled || !sourceEnabled,
        count: skills.length,
        searchText: key,
        items: skills.map((skill) => {
          const nameKey = normalizeSkillName(skill.name || "");
          const disabled = normalizedDisabled.includes(nameKey);
          return {
            id: skillId(skill),
            label: skill.name || tr.skillsUnnamed,
            enabled: !disabled,
            muted: disabled || !skill.available || !sourceEnabled || !settings.enabled,
            badge: skill.always ? "always" : normalizedPinned.includes(nameKey) ? "pin" : undefined,
            searchText: `${skill.description || ""} ${skill.path || ""} ${skill.source || ""}`,
          };
        }),
      };
    });
  }, [
    allSkills,
    normalizedDisabled,
    normalizedPinned,
    settings.enabled,
    settings.roaming_enabled,
    settings.roots?.roaming,
    settings.roots?.workspace,
    settings.workspace_enabled,
    tr.skillsSourceUnknown,
    tr.skillsUnnamed,
  ]);

  const groups: CatalogGroup[] = useMemo(() => {
    if (!hubHits.length && !searchBusy) return localGroups;
    if (!hubHits.length) {
      return [{
        id: hubGroupId,
        label: tr.skillsHubGroup,
        count: 0,
        loading: true,
        searchText: "skillhub",
        items: [],
      }, ...localGroups];
    }
    const buckets = new Map<string, SkillHubHit[]>();
    for (const hit of hubHits) {
      const category = (hit.category || "").trim();
      const list = buckets.get(category) || [];
      list.push(hit);
      buckets.set(category, list);
    }
    const named = [...buckets.entries()].filter(([category]) => category);
    const uncategorized = buckets.get("") || [];
    const hubGroups: CatalogGroup[] = named.map(([category, hits]) => ({
      id: hubCategoryGroupId(category),
      label: categoryLabel(category),
      count: hits.length,
      searchText: `skillhub ${category}`,
      items: hits.map((hit) => ({
        id: hubItemId(hit.id),
        label: hit.id,
        badge: hit.score || hit.rating,
        searchText: `${hit.description || ""} ${category} ${hit.id} ${hit.score || ""}`,
      })),
    }));
    if (uncategorized.length) {
      hubGroups.push({
        id: hubGroupId,
        label: tr.skillsHubGroup,
        count: uncategorized.length,
        searchText: "skillhub",
        items: uncategorized.map((hit) => ({
          id: hubItemId(hit.id),
          label: hit.id,
          badge: hit.score || hit.rating,
          searchText: `${hit.description || ""} ${hit.id} ${hit.score || ""}`,
        })),
      });
    }
    return [...hubGroups, ...localGroups];
  }, [searchBusy, hubHits, localGroups, tr.skillsHubGroup]);

  useEffect(() => {
    if (selectedId) {
      const stillThere = groups.some((group) =>
        group.id === selectedId || group.items.some((item) => item.id === selectedId),
      );
      if (stillThere) return;
    }
    const first = groups[0]?.items[0]?.id || groups[0]?.id || null;
    if (first) setSelectedId(first);
  }, [groups, selectedId]);

  const selectedSkill = allSkills.find((skill) => skillId(skill) === selectedId) || null;
  const selectedHub = hubHits.find((hit) => hubItemId(hit.id) === selectedId) || null;
  const selectedMissing = missingRequirementList(selectedSkill?.missing_requirements);
  const hubGroupCategory = selectedId?.startsWith("g:skillhub:")
    ? selectedId.slice("g:skillhub:".length)
    : null;
  const selectedGroupKey = selectedId?.startsWith("g:")
    ? selectedId.slice(2)
    : selectedSkill
      ? sourceKey(selectedSkill.source)
      : null;

  useEffect(() => {
    const path = selectedSkill?.path;
    if (!path || !onReadSkill) {
      setSkillBody(null);
      setSkillBodyError(null);
      setSkillBodyBusy(false);
      return;
    }
    let cancelled = false;
    setSkillBody(null);
    setSkillBodyError(null);
    setSkillBodyBusy(true);
    onReadSkill(path)
      .then((text) => {
        if (!cancelled) setSkillBody(text);
      })
      .catch((error) => {
        if (!cancelled) {
          setSkillBodyError(error instanceof Error ? error.message : tr.skillsBodyFailed);
        }
      })
      .finally(() => {
        if (!cancelled) setSkillBodyBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [onReadSkill, selectedSkill?.path, tr.skillsBodyFailed]);

  useEffect(() => {
    const id = selectedHub?.id;
    if (!id || !onHubDetail) {
      setHubBody(null);
      setHubBodyError(null);
      setHubBodyBusy(false);
      return;
    }
    let cancelled = false;
    setHubBody(null);
    setHubBodyError(null);
    setHubBodyBusy(true);
    onHubDetail(id)
      .then((text) => {
        if (!cancelled) setHubBody(text);
      })
      .catch((error) => {
        if (!cancelled) setHubBodyError(error instanceof Error ? error.message : tr.skillsBodyFailed);
      })
      .finally(() => {
        if (!cancelled) setHubBodyBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [onHubDetail, selectedHub?.id, tr.skillsBodyFailed]);
  const selectedNameKey = normalizeSkillName(selectedSkill?.name || "");
  const selectedPinned = Boolean(selectedSkill?.always || normalizedPinned.includes(selectedNameKey));
  const selectedDisabled = normalizedDisabled.includes(selectedNameKey);
  const roamingRoot = settings.roots?.roaming || "";
  const workspaceRoot = settings.roots?.workspace || "";
  const selectedRoot = selectedGroupKey === "roaming"
    ? roamingRoot
    : selectedGroupKey === "workspace"
      ? workspaceRoot
      : "";

  function toggleGroup(id: string, enabled: boolean) {
    if (id === groupId("roaming")) onToggleRoamingEnabled(enabled);
    else if (id === groupId("workspace")) onToggleWorkspaceEnabled(enabled);
  }

  function toggleSkill(id: string, enabled: boolean) {
    const skill = allSkills.find((entry) => skillId(entry) === id);
    if (skill?.name) onToggleSkillDisabled(skill.name, !enabled);
  }

  async function runHubSearch(event: FormEvent) {
    event.preventDefault();
    const query = hubQuery.trim();
    if (!query || !onHubSearch || searchBusy) return;
    const gen = searchGen.current + 1;
    searchGen.current = gen;
    setSearchBusy(true);
    setHubNote(null);
    setHubReplaceId(null);
    setHubHits([]);
    try {
      const hits = await onHubSearch(query, gen);
      if (searchGen.current !== gen) return;
      setHubHits(hits);
      if (hits[0]) setSelectedId(hubItemId(hits[0].id));
      setHubNote(hits.length ? null : tr.skillsHubEmpty);
    } catch (error) {
      if (searchGen.current !== gen) return;
      setHubHits([]);
      setHubNote(error instanceof Error ? error.message : tr.skillsHubEmpty);
    } finally {
      if (searchGen.current === gen) setSearchBusy(false);
    }
  }

  function cancelHubSearch() {
    const id = searchGen.current;
    searchGen.current += 1;
    setSearchBusy(false);
    if (id) onHubCancel?.(id);
  }

  async function installHit(id: string, force = false) {
    if (!onHubInstall || hubBusy) return;
    setHubBusy(true);
    setHubNote(null);
    try {
      const result = await onHubInstall(id, force);
      setHubReplaceId(null);
      setHubNote(result?.shadowed ? tr.skillsHubShadow : null);
      onRefresh();
    } catch (error) {
      const message = error instanceof Error ? error.message : tr.skillsHubEmpty;
      setHubNote(message);
      if (/already exists/i.test(message)) setHubReplaceId(id);
    } finally {
      setHubBusy(false);
    }
  }

  async function removeRoaming(name: string) {
    if (!onRemoveRoaming || hubBusy || !name) return;
    setHubBusy(true);
    setHubNote(null);
    try {
      await onRemoveRoaming(name);
      onRefresh();
    } catch (error) {
      setHubNote(error instanceof Error ? error.message : tr.skillsHubEmpty);
    } finally {
      setHubBusy(false);
    }
  }

  return (
    <CatalogWorkbench
      groups={groups}
      selectedId={selectedId}
      onSelect={setSelectedId}
      onToggleItem={toggleSkill}
      onToggleGroup={toggleGroup}
      searchPlaceholder={tr.skillsSearch}
      searchAria={tr.skillsSearch}
      emptySearch={tr.skillsNoMatch}
      emptyTree={tr.skillsEmpty}
      splitAria={tr.splitTreeAria}
      splitTip={tr.splitTreeTip}
      toolbar={
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="pm-catalog-toolbar">
            <label className="pm-check-row shrink-0 whitespace-nowrap">
              <Checkbox
                checked={settings.enabled}
                onCheckedChange={(value) => onToggleEnabled(value === true)}
              />
              <span>{tr.skillsGlobalEnabled}</span>
            </label>
            {onHubSearch ? (
              <form className="flex min-w-0 flex-1 items-center gap-1" onSubmit={(event) => void runHubSearch(event)}>
                <input
                  className="pm-custom-tree-search min-w-0 flex-1"
                  type="search"
                  value={hubQuery}
                  placeholder={tr.skillsHubSearch}
                  aria-label={tr.skillsHubSearch}
                  disabled={searchBusy}
                  onChange={(event) => setHubQuery(event.target.value)}
                />
                {searchBusy ? (
                  <button type="button" disabled aria-label={tr.skillsHubWorking}>
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  </button>
                ) : (
                  <button type="submit" disabled={!hubQuery.trim()}>
                    {tr.skillsHubSearchButton}
                  </button>
                )}
                {searchBusy ? (
                  <button type="button" title={tr.cancel} aria-label={tr.cancel} onClick={cancelHubSearch}>
                    <Square className="size-3.5 fill-current" aria-hidden />
                  </button>
                ) : null}
              </form>
            ) : null}
          </div>
          {hubNote ? <p className="m-0 text-xs text-muted-foreground">{hubNote}</p> : null}
        </div>
      }
      treeMeta={
        <>
          <strong>{tr.skillsTitle}</strong>
          <span>{allSkills.length}</span>
        </>
      }
      treeToolbar={
        <div className="pm-custom-tree-toolbar" aria-label={tr.skillsTitle}>
          <button
            type="button"
            title={tr.skillsRefresh}
            aria-label={tr.skillsRefresh}
            disabled={busy}
            onClick={onRefresh}
          >
            <RefreshCw className={`size-3.5${busy ? " animate-spin" : ""}`} aria-hidden />
          </button>
          <button
            type="button"
            title={tr.skillsSave}
            aria-label={tr.skillsSave}
            disabled={busy}
            onClick={onSave}
          >
            <Save className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            title={selectedGroupKey === "workspace" ? tr.skillsWorkspaceRoot : tr.skillsRoamingRoot}
            aria-label={selectedGroupKey === "workspace" ? tr.skillsWorkspaceRoot : tr.skillsRoamingRoot}
            disabled={!selectedRoot || !onExploreFolder}
            onClick={() => selectedRoot && onExploreFolder?.(selectedRoot)}
          >
            <FolderOpen className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            title="Open with default app"
            aria-label="Open with default app"
            disabled={!selectedSkill?.path || !onOpenSkill}
            onClick={() => selectedSkill?.path && onOpenSkill?.(selectedSkill.path)}
          >
            <ExternalLink className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            title="Edit in built-in editor"
            aria-label="Edit in built-in editor"
            disabled={!selectedSkill?.path || !onEditSkill}
            onClick={() => selectedSkill?.path && onEditSkill?.(selectedSkill.path)}
          >
            <FilePen className="size-3.5" aria-hidden />
          </button>
        </div>
      }
      detail={
        selectedHub ? (
          <HubSkillDetail
            groupLabel={tr.skillsHubGroup}
            hit={selectedHub}
            body={hubBody}
            bodyError={hubBodyError}
            bodyBusy={hubBodyBusy}
            installLabel={hubReplaceId === selectedHub.id ? tr.skillsHubReplace : tr.skillsHubInstall}
            installBusy={hubBusy}
            onInstall={onHubInstall ? () => void installHit(selectedHub.id, hubReplaceId === selectedHub.id) : undefined}
            renderMarkdown={renderMarkdown}
            loadingLabel={tr.skillsBodyLoading}
            failedLabel={tr.skillsBodyFailed}
            emptyLabel={tr.skillsNoDescription}
          />
        ) : selectedSkill ? (
          <div className="flex min-h-0 flex-1 flex-col gap-2.5">
            <CatalogDetailHead
              parent={sourceLabel(selectedSkill.source, tr.skillsSourceUnknown)}
              name={selectedSkill.name || tr.skillsUnnamed}
            >
              <label
                className="pm-check-row"
                title={selectedSkill.always ? tr.skillsAlwaysActive : undefined}
              >
                <Checkbox
                  checked={selectedPinned}
                  disabled={Boolean(selectedSkill.always)}
                  onCheckedChange={(value) => onToggleSkillPinned(selectedSkill.name || "", value === true)}
                />
                <span>{selectedSkill.always ? tr.skillsAlwaysActive : tr.skillsPinnedPolicy}</span>
              </label>
              <label className="pm-check-row">
                <Checkbox
                  checked={selectedDisabled}
                  onCheckedChange={(value) => onToggleSkillDisabled(selectedSkill.name || "", value === true)}
                />
                <span>{tr.skillsDisabledPolicy}</span>
              </label>
            </CatalogDetailHead>
            {selectedSkill.active ? (
              <p className="m-0 text-xs text-emerald-700 dark:text-emerald-300">{tr.skillsActive}</p>
            ) : null}
            {!selectedSkill.available ? (
              <p className="m-0 text-xs text-red-600 dark:text-red-400">{tr.skillsUnavailable}</p>
            ) : null}
            {selectedMissing.length > 0 ? (
              <p className="m-0 text-xs text-red-600 dark:text-red-400">
                {tr.skillsMissingRequirements}:{" "}
                {selectedMissing.map(formatMissingRequirement).join(", ")}
              </p>
            ) : null}
            {selectedSkill.path ? (
              <p className="m-0 flex items-center gap-2 text-[11px] text-muted-foreground">
                <span className="min-w-0">
                  {tr.skillsPath}:{" "}
                  <code className="break-all">{selectedSkill.path}</code>
                </span>
                {selectedSkill.source === "roaming" && onRemoveRoaming && selectedSkill.name ? (
                  <button
                    type="button"
                    className="shrink-0"
                    title={tr.skillsHubRemove}
                    aria-label={tr.skillsHubRemove}
                    disabled={hubBusy}
                    onClick={() => void removeRoaming(selectedSkill.name || "")}
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </button>
                ) : null}
              </p>
            ) : null}
            {skillBodyBusy ? (
              <p className="m-0 text-sm text-muted-foreground">{tr.skillsBodyLoading}</p>
            ) : skillBodyError ? (
              <p className="m-0 text-xs text-red-600 dark:text-red-400">
                {skillBodyError || tr.skillsBodyFailed}
              </p>
            ) : skillBody != null ? (
              renderMarkdown ? renderMarkdown(skillBody) : (
                <pre className="pm-settings-md-fallback">{skillBody}</pre>
              )
            ) : selectedSkill.description ? (
              <p className="pm-catalog-detail-desc">{selectedSkill.description}</p>
            ) : (
              <p className="m-0 text-sm text-muted-foreground">{tr.skillsNoDescription}</p>
            )}
          </div>
        ) : selectedGroupKey ? (
          <div className="flex min-h-0 flex-1 flex-col gap-2.5">
            <CatalogDetailHead
              parent={hubGroupCategory ? tr.skillsHubGroup : undefined}
              name={hubGroupCategory
                ? categoryLabel(hubGroupCategory)
                : selectedGroupKey === "skillhub"
                  ? tr.skillsHubGroup
                  : sourceLabel(selectedGroupKey, tr.skillsSourceUnknown)}
            >
              {selectedGroupKey === "roaming" || selectedGroupKey === "workspace" ? (
                <label className="pm-check-row">
                  <Checkbox
                    checked={selectedGroupKey === "roaming" ? settings.roaming_enabled : settings.workspace_enabled}
                    onCheckedChange={(value) => {
                      if (selectedGroupKey === "roaming") onToggleRoamingEnabled(value === true);
                      else onToggleWorkspaceEnabled(value === true);
                    }}
                  />
                  <span>
                    {selectedGroupKey === "roaming" ? tr.skillsRoamingEnabled : tr.skillsWorkspaceEnabled}
                  </span>
                </label>
              ) : null}
            </CatalogDetailHead>
            {selectedRoot ? (
              <code className="break-all text-[11px] text-muted-foreground">{selectedRoot}</code>
            ) : (
              <p className="m-0 text-sm text-muted-foreground">{tr.skillsSelectHint}</p>
            )}
          </div>
        ) : (
          <p className="m-0 text-sm text-muted-foreground">{tr.skillsSelectHint}</p>
        )
      }
    />
  );
}

function HubSkillDetail({
  groupLabel,
  hit,
  body,
  bodyError,
  bodyBusy,
  installLabel,
  installBusy,
  onInstall,
  renderMarkdown,
  loadingLabel,
  failedLabel,
  emptyLabel,
}: {
  groupLabel: string;
  hit: SkillHubHit;
  body: string | null;
  bodyError: string | null;
  bodyBusy: boolean;
  installLabel: string;
  installBusy: boolean;
  onInstall?: () => void;
  renderMarkdown?: (markdown: string) => ReactNode;
  loadingLabel: string;
  failedLabel: string;
  emptyLabel: string;
}) {
  const facts = body ? hubFactRows(body) : [];
  const prose = body ? hubBodyMarkdown(body) : "";
  const shown = facts.length
    ? facts
    : [
        hit.rating ? { label: "Rating", value: hit.rating } : null,
        hit.score ? { label: "Score", value: hit.score } : null,
        hit.stars ? { label: "Stars", value: hit.stars } : null,
        hit.category ? { label: "Category", value: hit.category } : null,
        hit.relevance ? { label: "Relevance", value: hit.relevance } : null,
      ].filter((row): row is { label: string; value: string } => Boolean(row));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <CatalogDetailHead parent={groupLabel} name={hit.name}>
        {onInstall ? (
          <button type="button" disabled={installBusy} onClick={onInstall}>
            {installLabel}
          </button>
        ) : null}
      </CatalogDetailHead>
      <p className="m-0 text-[11px] text-muted-foreground">
        <code className="break-all">{hit.id}</code>
      </p>
      {shown.length ? (
        <div className="pm-catalog-form">
          {shown.map((fact) => (
            <div className="pm-row" key={fact.label}>
              <label>{fact.label}</label>
              <span className="min-w-0 break-all text-sm">
                {/^https?:\/\//.test(fact.value) ? (
                  <a className="text-sky-700 underline dark:text-sky-300" href={fact.value} target="_blank" rel="noreferrer">
                    {fact.value}
                  </a>
                ) : (
                  fact.value
                )}
              </span>
            </div>
          ))}
        </div>
      ) : null}
      {bodyBusy ? (
        <p className="m-0 text-sm text-muted-foreground">{loadingLabel}</p>
      ) : bodyError ? (
        <p className="m-0 text-xs text-red-600 dark:text-red-400">{bodyError || failedLabel}</p>
      ) : prose ? (
        <div className="pm-catalog-detail-md">
          {renderMarkdown ? renderMarkdown(prose) : <pre className="pm-settings-md-fallback">{prose}</pre>}
        </div>
      ) : hit.description ? (
        <p className="pm-catalog-detail-desc">{hit.description}</p>
      ) : (
        <p className="m-0 text-sm text-muted-foreground">{emptyLabel}</p>
      )}
    </div>
  );
}
