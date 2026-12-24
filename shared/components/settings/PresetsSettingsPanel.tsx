import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";

import { useT } from "../../i18n/I18nContext";
import { Checkbox } from "../ui/checkbox";
import { CatalogDetailHead, CatalogWorkbench, type CatalogGroup } from "./CatalogWorkbench";

export type PresetListItem = {
  id: string;
  name: string;
  isDefault?: boolean;
  is_default?: boolean;
};

type Props = {
  presets: PresetListItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onSetDefault: (id: string, enabled: boolean) => void;
  onAdd: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onUpdate?: (id: string) => void;
  /** True when the selected preset has unsaved editor changes. */
  dirty?: boolean;
  children?: ReactNode;
};

const GROUP_ID = "g:presets";

export function uniquePresetName(presets: Array<{ name: string }>, base: string) {
  const stem = base.trim() || "New preset";
  const taken = new Set(presets.map((preset) => preset.name.trim().toLowerCase()));
  if (!taken.has(stem.toLowerCase())) return stem;
  for (let index = 2; ; index += 1) {
    const next = `${stem} ${index}`;
    if (!taken.has(next.toLowerCase())) return next;
  }
}

export function PresetsSettingsPanel({
  presets,
  selectedId,
  onSelect,
  onRename,
  onSetDefault,
  onAdd,
  onDuplicate,
  onDelete,
  onUpdate,
  dirty = false,
  children,
}: Props) {
  const tr = useT();
  const selected = presets.find((preset) => preset.id === selectedId) || null;
  const [nameDraft, setNameDraft] = useState(selected?.name || "");

  useEffect(() => {
    setNameDraft(selected?.name || "");
  }, [selected?.id, selected?.name]);

  const groups: CatalogGroup[] = useMemo(
    () => [
      {
        id: GROUP_ID,
        label: tr.presetTitle,
        count: presets.length,
        items: presets.map((preset) => ({
          id: preset.id,
          label: preset.name || tr.presetUntitled,
          enabled: preset.isDefault === true || preset.is_default === true,
          badge: preset.isDefault === true || preset.is_default === true ? tr.presetDefaultBadge : undefined,
          searchText: preset.name,
        })),
      },
    ],
    [presets, tr.presetDefaultBadge, tr.presetTitle, tr.presetUntitled],
  );

  function commitRename() {
    if (!selected) return;
    const next = nameDraft.trim();
    if (!next || next === selected.name) return;
    onRename(selected.id, next);
  }

  return (
    <CatalogWorkbench
      groups={groups}
      selectedId={selectedId}
      onSelect={(id) => {
        if (id === GROUP_ID) return;
        onSelect(id);
      }}
      onToggleItem={(id, enabled) => onSetDefault(id, enabled)}
      searchPlaceholder={tr.presetSearch}
      searchAria={tr.presetSearch}
      emptySearch={tr.presetNoMatch}
      emptyTree={tr.presetEmpty}
      splitAria={tr.splitTreeAria}
      splitTip={tr.splitTreeTip}
      treeMeta={
        <>
          <strong>{tr.presetTitle}</strong>
          <span>{presets.length}</span>
        </>
      }
      treeToolbar={
        <div className="pm-custom-tree-toolbar" aria-label={tr.presetTitle}>
          <button type="button" title={tr.presetAdd} aria-label={tr.presetAdd} onClick={onAdd}>
            <Plus className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            title={tr.presetDuplicate}
            aria-label={tr.presetDuplicate}
            disabled={!selected}
            onClick={() => selected && onDuplicate(selected.id)}
          >
            <Copy className="size-3.5" aria-hidden />
          </button>
          <button
            type="button"
            title={tr.presetDelete}
            aria-label={tr.presetDelete}
            disabled={!selected}
            onClick={() => selected && onDelete(selected.id)}
          >
            <Trash2 className="size-3.5" aria-hidden />
          </button>
        </div>
      }
      detail={
        selected ? (
          <div className="flex min-h-0 flex-1 flex-col gap-2.5">
            <CatalogDetailHead name={selected.name || tr.presetUntitled}>
              <label className="pm-check-row" title={tr.presetDefaultHint}>
                <Checkbox
                  checked={selected.isDefault === true || selected.is_default === true}
                  onCheckedChange={(value) => onSetDefault(selected.id, value === true)}
                />
                <span>{tr.presetDefault}</span>
              </label>
              {onUpdate ? (
                <button
                  className={`btn h-8 px-2.5 text-sm${dirty ? " pm-btn-primary is-dirty" : ""}`}
                  type="button"
                  data-dirty={dirty ? "1" : undefined}
                  title={dirty ? tr.presetUpdateHint : tr.presetUpdate}
                  onClick={() => onUpdate(selected.id)}
                >
                  {dirty ? <span className="pm-dirty-dot" aria-hidden /> : null}
                  {tr.presetUpdate}
                </button>
              ) : null}
            </CatalogDetailHead>
            <div className="pm-catalog-form">
              <div className="pm-row">
                <label>{tr.presetName}</label>
                <input
                  value={nameDraft}
                  onChange={(event) => setNameDraft(event.currentTarget.value)}
                  onBlur={commitRename}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      commitRename();
                    }
                  }}
                />
              </div>
            </div>
            {children}
          </div>
        ) : (
          <p className="m-0 text-sm text-muted-foreground">{tr.presetSelectHint}</p>
        )
      }
    />
  );
}

export function PresetSwitchBar({
  presets,
  selectedId,
  onSelect,
  onSetDefault,
  dirty = false,
}: {
  presets: PresetListItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onSetDefault: (id: string, enabled: boolean) => void;
  dirty?: boolean;
}) {
  const tr = useT();
  const selected = presets.find((preset) => preset.id === selectedId) || null;
  return (
    <div className="pm-catalog-toolbar">
      <strong className="shrink-0 text-sm">{tr.presetTitle}</strong>
      <select
        className="pm-select min-w-0 flex-1"
        value={selectedId || ""}
        onChange={(event) => onSelect(event.currentTarget.value)}
        aria-label={tr.presetSelect}
      >
        {presets.length === 0 ? <option value="">{tr.presetSelect}</option> : null}
        {presets.map((preset) => (
          <option key={preset.id} value={preset.id}>
            {preset.isDefault === true || preset.is_default === true ? `${preset.name} (${tr.presetDefaultBadge})` : preset.name}
          </option>
        ))}
      </select>
      <label className="pm-check-row shrink-0" title={tr.presetDefaultHint}>
        <Checkbox
          checked={selected?.isDefault === true || selected?.is_default === true}
          disabled={!selected}
          onCheckedChange={(value) => selected && onSetDefault(selected.id, value === true)}
        />
        <span>{tr.presetDefault}</span>
      </label>
      {dirty ? (
        <span className="pm-preset-unsaved" title={tr.presetUpdateHint}>
          <span className="pm-dirty-dot" aria-hidden />
          {tr.presetUnsaved}
        </span>
      ) : null}
    </div>
  );
}
