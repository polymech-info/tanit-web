import { useEffect, useMemo, useState } from "react";
import { Star } from "lucide-react";

import { useT } from "@pm/shared/i18n/I18nContext";
import { type WorkbenchCapabilities, type WorkbenchSlotId } from "@pm/shared/settings/featurePolicy";
import {
  type WorkbenchChromeSlot as WorkbenchChromeSlotSettings,
  type WorkbenchSettings as WorkbenchSettingsValue,
} from "@pm/shared/settings/workbench";
import { CatalogDetailHead, CatalogWorkbench, type CatalogGroup } from "@pm/shared/components/settings/CatalogWorkbench";
import { Checkbox } from "@/components/ui/checkbox";
import { Select } from "@pm/shared/components/Select";

export type WorkbenchSettingsPanelProps = {
  workbench: WorkbenchSettingsValue;
  activeWorkbench: WorkbenchSlotId;
  defaultWorkbench: WorkbenchSlotId;
  visibleSlots?: readonly WorkbenchSlotId[];
  capabilities: WorkbenchCapabilities;
  soundNotificationsEnabled: boolean;
  onSetActiveWorkbench: (v: WorkbenchSlotId) => void;
  onSetDefaultWorkbench: (v: WorkbenchSlotId) => void;
  onSetSlot: (slot: WorkbenchSlotId, patch: Partial<WorkbenchChromeSlotSettings>) => void;
  onSetSoundNotificationsEnabled: (enabled: boolean) => void;
};

const ALL_SLOTS: readonly WorkbenchSlotId[] = ["main", "chat", "viewer", "filemanager"];
type Slot = WorkbenchSlotId;
type SlotKey = keyof WorkbenchChromeSlotSettings;

const GID_GENERAL = "g:general";
function slotGroupId(slot: Slot) {
  return `g:${slot}`;
}

type SlotOption = {
  key: SlotKey;
  label: string;
  help?: string;
  group: "chrome" | "panels";
};

function WorkbenchToggleRow({
  label,
  checked,
  onChange,
  help,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  help?: string;
}) {
  return (
    <label className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 rounded-md py-1">
      <span>
        <span className="block text-[13px] font-medium leading-5 text-zinc-700 dark:text-zinc-200">{label}</span>
        {help ? <span className="mt-0.5 block text-[11px] leading-4 text-zinc-500 dark:text-zinc-400">{help}</span> : null}
      </span>
      <Checkbox
        className="mt-0.5"
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
      />
    </label>
  );
}

export function WorkbenchSettingsPanel({
  workbench,
  activeWorkbench,
  defaultWorkbench,
  visibleSlots = ALL_SLOTS,
  capabilities,
  soundNotificationsEnabled,
  onSetActiveWorkbench,
  onSetDefaultWorkbench,
  onSetSlot,
  onSetSoundNotificationsEnabled,
}: WorkbenchSettingsPanelProps) {
  const tr = useT();
  const slots = visibleSlots.length ? visibleSlots : ALL_SLOTS;
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const slotTitles: Record<Slot, string> = {
    main: tr.wbSecMain,
    chat: tr.wbSecChat,
    viewer: tr.wbSecViewer,
    filemanager: tr.wbSecFileManager,
  };
  const slotDescs: Record<Slot, string> = {
    main: tr.wbSecMainDesc,
    chat: tr.wbSecChatDesc,
    viewer: tr.wbSecViewerDesc,
    filemanager: tr.wbSecFileManagerDesc,
  };
  const activeOptions = [
    { value: "main", label: tr.wbActiveMain },
    { value: "chat", label: tr.wbActiveChat },
    { value: "viewer", label: tr.wbActiveViewer },
    { value: "filemanager", label: tr.wbActiveFileManager },
  ].filter((option) => slots.includes(option.value as Slot));

  const optionsFor = (slot: Slot): SlotOption[] => {
    const chrome: SlotOption[] = [
      { key: "always_restore", label: tr.wbLblAlwaysRestore, help: tr.wbHelpAlwaysRestore, group: "chrome" },
      { key: "auto_grow", label: tr.wbLblAutoGrow, help: tr.wbHelpAutoGrow, group: "chrome" },
    ];
    if (capabilities.showRibbon)
      chrome.push({ key: "show_ribbon", label: tr.wbLblShowRibbon, group: "chrome" });
    if (capabilities.ribbonSmallIcons)
      chrome.push({ key: "ribbon_small_icons", label: tr.wbLblRibbonSmallIcons, group: "chrome" });
    if (capabilities.showRibbon) {
      chrome.push({ key: "ribbon_show_labels", label: tr.wbLblRibbonShowLabels, group: "chrome" });
      chrome.push({ key: "ribbon_show_groups", label: tr.wbLblRibbonShowGroups, group: "chrome" });
    }
    if (capabilities.showStatusBar)
      chrome.push({ key: "show_status_bar", label: tr.wbLblShowStatusBar, group: "chrome" });

    const panels: SlotOption[] = [];
    // File Manager always opens two explorers and uses the centre for the second one.
    if (capabilities.fileExplorer && slot !== "filemanager")
      panels.push({ key: "pv_filetree", label: tr.wbLblPvFiletree, group: "panels" });
    if (slot === "main" && capabilities.jobQueue)
      panels.push({ key: "pv_queue", label: tr.wbLblPvQueue, group: "panels" });
    if (slot === "main" && capabilities.log)
      panels.push({ key: "pv_log", label: tr.wbLblPvLog, group: "panels" });
    if (slot === "main" && capabilities.chatPanel)
      panels.push({ key: "pv_chat", label: tr.wbLblPvChat, group: "panels" });
    if (slot !== "chat" && slot !== "filemanager" && capabilities.centreChat)
      panels.push({ key: "pv_centre_chat", label: tr.wbLblPvCentreChat, help: tr.wbHelpPvCentreChat, group: "panels" });
    if (slot !== "chat" && slot !== "filemanager" && capabilities.tabs)
      panels.push({ key: "tabs_enabled", label: tr.wbLblTabs, help: tr.wbHelpTabs, group: "panels" });

    return [...chrome, ...panels];
  };

  const groups: CatalogGroup[] = useMemo(() => {
    return [
      {
        id: "g:workbenches",
        label: tr.titleWorkbench,
        count: slots.length + 1,
        searchText: `${tr.wbSecGeneral} ${tr.wbLblActiveWorkbench} ${tr.wbSecSoundNotifications}`,
        items: [
          {
            id: GID_GENERAL,
            label: tr.wbSecGeneral,
            searchText: `${tr.wbLblActiveWorkbench} ${tr.wbHelpActiveWorkbench} ${tr.wbSecSoundNotifications} ${tr.wbHelpSoundNotifications}`,
          },
          ...slots.map((slot) => {
            const opts = optionsFor(slot);
            const isDefault = slot === defaultWorkbench;
            const isActive = slot === activeWorkbench;
            return {
              id: slotGroupId(slot),
              label: slotTitles[slot],
              badge: isDefault ? tr.wbLblDefault : isActive ? tr.wbLblActiveWorkbench : undefined,
              searchText: `${slotDescs[slot]} ${opts.map((opt) => `${opt.label} ${opt.help || ""}`).join(" ")}`,
            };
          }),
        ],
      },
    ];
  }, [
    activeWorkbench,
    capabilities,
    defaultWorkbench,
    slots,
    tr,
  ]);

  useEffect(() => {
    const ids = new Set<string>();
    for (const group of groups) {
      ids.add(group.id);
      for (const item of group.items) ids.add(item.id);
    }
    if (selectedId && ids.has(selectedId)) return;
    const activeId = slots.includes(activeWorkbench) ? slotGroupId(activeWorkbench) : null;
    const mainId = slots.includes("main") ? slotGroupId("main") : GID_GENERAL;
    setSelectedId(activeId ?? mainId);
  }, [activeWorkbench, groups, selectedId, slots]);

  const selectedSlot = selectedId?.startsWith("g:") && selectedId !== GID_GENERAL
    ? (selectedId.slice(2) as Slot)
    : null;

  function detail() {
    if (selectedId === GID_GENERAL) {
      return (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5">
          <CatalogDetailHead name={tr.wbSecGeneral} />
          <div className="grid max-w-[520px] gap-1.5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 rounded-md py-1">
              <span>
                <span className="block text-[13px] font-medium leading-5 text-zinc-700 dark:text-zinc-200">
                  {tr.wbLblActiveWorkbench}
                </span>
                <span className="mt-0.5 block text-[11px] leading-4 text-zinc-500 dark:text-zinc-400">
                  {tr.wbHelpActiveWorkbench}
                </span>
              </span>
              <Select
                value={slots.includes(activeWorkbench) ? activeWorkbench : slots[0]}
                onChange={(value) => {
                  if (value === "main" || value === "chat" || value === "viewer" || value === "filemanager")
                    onSetActiveWorkbench(value);
                }}
                className="w-[200px]"
                options={activeOptions}
              />
            </div>
            <WorkbenchToggleRow
              label={tr.wbLblSoundNotifications}
              help={tr.wbHelpSoundNotifications}
              checked={soundNotificationsEnabled}
              onChange={onSetSoundNotificationsEnabled}
            />
          </div>
        </div>
      );
    }

    if (selectedSlot && slots.includes(selectedSlot)) {
      const s = workbench[selectedSlot];
      const set = (patch: Partial<WorkbenchChromeSlotSettings>) => onSetSlot(selectedSlot, patch);
      const opts = optionsFor(selectedSlot);
      const chrome = opts.filter((opt) => opt.group === "chrome");
      const panels = opts.filter((opt) => opt.group === "panels");
      const isDefault = selectedSlot === defaultWorkbench;
      return (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5">
          <CatalogDetailHead name={slotTitles[selectedSlot]}>
            {isDefault ? (
              <span className="text-xs font-semibold text-muted-foreground">{tr.wbLblDefault}</span>
            ) : (
              <button
                className="cursor-pointer border-0 bg-transparent p-0 text-xs text-primary underline-offset-2 hover:underline"
                type="button"
                title={tr.wbHelpDefault}
                onClick={() => onSetDefaultWorkbench(selectedSlot)}
              >
                {tr.wbSetDefault}
              </button>
            )}
          </CatalogDetailHead>
          <p className="pm-catalog-detail-desc">{slotDescs[selectedSlot]}</p>
          <div className="grid max-w-[520px] gap-1.5">
            {chrome.map((opt) => (
              <WorkbenchToggleRow
                key={opt.key}
                label={opt.label}
                help={opt.help}
                checked={s[opt.key] === true}
                onChange={(value) => set({ [opt.key]: value })}
              />
            ))}
          </div>
          <p className="m-0 text-xs text-muted-foreground">{tr.wbHelpApplyRestart}</p>
          {panels.length ? (
            <>
              <h3 className="mb-0 mt-2 text-[0.8rem] font-semibold uppercase tracking-[0.04em] text-zinc-500 dark:text-zinc-400">
                {tr.wbSecPanelDefaults}
              </h3>
              <p className="m-0 text-[11px] text-zinc-500 dark:text-zinc-400">{tr.wbSecPanelDefaultsDesc}</p>
              <div className="grid max-w-[520px] gap-1.5">
                {panels.map((opt) => (
                  <WorkbenchToggleRow
                    key={opt.key}
                    label={opt.label}
                    help={opt.help}
                    checked={s[opt.key] === true}
                    onChange={(value) => set({ [opt.key]: value })}
                  />
                ))}
              </div>
            </>
          ) : null}
        </div>
      );
    }

    return (
      <div className="flex min-h-0 flex-1 flex-col gap-2.5">
        <CatalogDetailHead name={tr.titleWorkbench} />
        <p className="m-0 text-sm text-muted-foreground">{tr.wbSelectHint}</p>
      </div>
    );
  }

  return (
    <div className="pm-settings-wrap pm-custom-panel">
      <CatalogWorkbench
        groups={groups}
        selectedId={selectedId}
        onSelect={setSelectedId}
        searchPlaceholder={tr.wbSearch}
        searchAria={tr.wbSearchAria}
        emptySearch={tr.wbNoMatch}
        splitAria={tr.splitTreeAria}
        splitTip={tr.splitTreeTip}
        treeMeta={
          <>
            <strong>{tr.titleWorkbench}</strong>
            <span>{slots.length}</span>
          </>
        }
        treeToolbar={
          selectedSlot && slots.includes(selectedSlot) && selectedSlot !== defaultWorkbench ? (
            <div className="pm-custom-tree-toolbar" aria-label={tr.titleWorkbench}>
              <button
                type="button"
                title={tr.wbSetDefault}
                aria-label={tr.wbSetDefault}
                onClick={() => onSetDefaultWorkbench(selectedSlot)}
              >
                <Star className="size-3.5" aria-hidden />
              </button>
            </div>
          ) : undefined
        }
        detail={detail()}
      />
    </div>
  );
}
