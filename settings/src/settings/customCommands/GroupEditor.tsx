import { useEffect, useMemo, useState } from "react";
import {
  collectRibbonTabIds,
  RIBBON_BUILTIN_TABS,
  RIBBON_TAB_CUSTOM_SELECT,
  ribbonTabPresetOptions,
} from "@pm/shared/customCommands/helpers";
import type { CommandVariableOption, CustomCommandGroup } from "./types";
import { CheckRow, EditorSection, FieldRow, SelectField } from "./FormControls";
import { VariableInputField, VariableTextField } from "@pm/shared/components/VariableFields";
import { useT, formatT } from "@/i18n/I18nContext";

function normalizeTabId(raw: string): string {
  const t = raw.replace(/\s+/g, " ").trim().slice(0, 15);
  return t || "home";
}

function tabIsPreset(tab: string, groups: CustomCommandGroup[], skipGroupIndex: number): boolean {
  const normalized = tab.replace(/\s+/g, " ").trim();
  if (!normalized) return false;
  if (RIBBON_BUILTIN_TABS.some((entry) => entry.id === normalized)) return true;
  return collectRibbonTabIds(groups.filter((_, index) => index !== skipGroupIndex)).includes(normalized);
}

export function GroupEditor({
  group,
  groupIndex,
  allGroups,
  variableOptions,
  onChange,
  onRemove,
  onAddItem,
}: {
  group: CustomCommandGroup;
  groupIndex: number;
  allGroups: CustomCommandGroup[];
  variableOptions?: CommandVariableOption[];
  onChange: (patch: Partial<CustomCommandGroup>) => void;
  onRemove: () => void;
  onAddItem: (kind: "button" | "dropdown" | "separator") => void;
}) {
  const tr = useT();
  const showInAllTabs = group.showInAllTabs ?? false;
  const savedTab = (group.tab ?? "").replace(/\s+/g, " ").trim();
  const [newTabMode, setNewTabMode] = useState(() => !tabIsPreset(savedTab, allGroups, groupIndex));
  const [draftTab, setDraftTab] = useState(savedTab);
  const presetOptions = useMemo(() => ribbonTabPresetOptions(allGroups), [allGroups]);
  const selectValue = newTabMode ? RIBBON_TAB_CUSTOM_SELECT : savedTab;
  const tabSelectOptions = useMemo(
    () => [
      ...presetOptions,
      { value: RIBBON_TAB_CUSTOM_SELECT, label: tr.grpLblTabCustom },
    ],
    [presetOptions, tr.grpLblTabCustom],
  );

  useEffect(() => {
    const tab = (group.tab ?? "").replace(/\s+/g, " ").trim();
    setNewTabMode(!tabIsPreset(tab, allGroups, groupIndex));
    setDraftTab(tab);
  }, [group.id, group.tab, groupIndex, allGroups]);

  function commitDraftTab() {
    const committed = normalizeTabId(draftTab);
    setDraftTab(committed);
    onChange({ tab: committed });
    setNewTabMode(!tabIsPreset(committed, allGroups, groupIndex));
  }

  return (
    <div className="pm-custom-command-editor flush">
      <div className="pm-mcp-head">
        <strong>{formatT(tr.grpHeading, groupIndex + 1, group.label || tr.grpUncategorized)}</strong>
        <button className="btn" type="button" onClick={onRemove}>{tr.grpBtnRemove}</button>
      </div>
      <EditorSection title={tr.cmdSecGeneral} description={tr.grpSecGeneralDesc}>
        <FieldRow label={tr.grpLblName}>
          <VariableInputField value={group.label || ""} variables={variableOptions} onChange={(label) => onChange({ label })} />
        </FieldRow>
        <FieldRow label={tr.grpLblId}>
          <VariableInputField value={group.id || ""} variables={variableOptions} onChange={(id) => onChange({ id })} />
        </FieldRow>
        <FieldRow label={tr.grpLblDescription} wide>
          <VariableTextField
            value={group.description || ""}
            variables={variableOptions}
            rows={2}
            onChange={(description) => onChange({ description })}
            placeholder={tr.grpPhDescription}
          />
        </FieldRow>
      </EditorSection>
      <EditorSection title={tr.grpSecRibbon}>
        <FieldRow label={tr.grpLblPresentation}>
            <SelectField
              value={group.presentation || "large"}
              options={[
                { value: "large", label: tr.grpOptPresentationLarge },
                { value: "mini", label: tr.grpOptPresentationMini },
              ]}
              onChange={(value) => onChange({
                presentation: value === "mini" ? "mini" : undefined,
              })}
            />
          </FieldRow>
          <FieldRow label={tr.grpLblTab} className="pm-custom-tab-field">
            <SelectField
              value={selectValue}
              options={tabSelectOptions}
              disabled={showInAllTabs}
              className="max-w-none"
              contentClassName="max-w-none"
              onChange={(val) => {
                if (val === RIBBON_TAB_CUSTOM_SELECT) {
                  setNewTabMode(true);
                  const nextDraft = savedTab && !tabIsPreset(savedTab, allGroups, groupIndex) ? savedTab : "";
                  setDraftTab(nextDraft);
                  if (!nextDraft) onChange({ tab: "" });
                } else {
                  setNewTabMode(false);
                  onChange({ tab: val });
                }
              }}
            />
          </FieldRow>
          <CheckRow
            label={tr.grpLblShowInAllTabs}
            checked={showInAllTabs}
            onChange={(checked) => onChange({ showInAllTabs: checked })}
          />
        {newTabMode ? (
          <FieldRow label={tr.grpLblTabCustomId}>
            <input
              className="pm-input"
              value={draftTab}
              maxLength={15}
              placeholder={tr.grpPhTabCustom}
              disabled={showInAllTabs}
              onChange={(e) => {
                setDraftTab(e.target.value.replace(/\s+/g, " ").trimStart().slice(0, 15));
              }}
              onBlur={commitDraftTab}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
          </FieldRow>
        ) : null}
      </EditorSection>
      <div className="pm-custom-actions">
        <button className="btn" type="button" onClick={() => onAddItem("button")}>{tr.grpBtnAddButton}</button>
        <button className="btn" type="button" onClick={() => onAddItem("dropdown")}>{tr.grpBtnAddDropdown}</button>
        <button className="btn" type="button" onClick={() => onAddItem("separator")}>{tr.grpBtnAddSeparator}</button>
      </div>
    </div>
  );
}
