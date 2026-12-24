import { memo, useEffect, useMemo, useRef, useState } from "react";
import { JsonRawDialog } from "@pm/shared/components/JsonRawDialog";
import {
  applyCommandImport,
  commandExportFilename,
  copyTextToClipboard,
  downloadJsonFile,
  exportCommandNode,
  exportCommandSelection,
  normalizeCommandGroups,
  serializeCommandJson,
} from "@pm/shared/customCommands/commandTransfer";
import type { Translation } from "@/i18n/I18nContext";
import { CommandEditor } from "./CommandEditor";
import { SettingsMarkdown } from "../SettingsMarkdown";
import {
  CommandTree,
  commandTreeSelectionsEqual,
  findSelectionByCommandId,
  resolveCommandSelection,
  type CommandTreeDropZone,
  type CommandTreeExpansion,
  type CommandTreeSelection,
  type ResolvedCommandSelection,
} from "./CommandTree";
import { CommandEditorSearchRow, EditorSectionOpenProvider, type EditorSectionOpenMap } from "./FormControls";
import { GroupEditor } from "./GroupEditor";
import { SplitPane } from "@pm/shared/components/settings/SplitPane";
import { useT } from "@/i18n/I18nContext";
import { uiContentLocale, stripLocalizedSiblings } from "@pm/shared/customCommands/localizedStrings";
import {
  cloneGroups,
  ensureDoc,
  extractAgentVariables,
  makeButton,
  makeDropdown,
  makeGroup,
  moveEntry,
  newId,
} from "./helpers";
import type { LlmRpc } from "@pm/shared/components/provider";
import type {
  AppCommandOption,
  CliCommandOption,
  CliHelpSchema,
  CommandVariableOption,
  CustomCommandGroup,
  CustomCommandItem,
  CustomCommandOption,
  CustomCommandProviderDefaults,
  CustomCommandProviderScope,
  CustomCommandsDocument,
  TablerIconOption,
} from "./types";
import type { CliCommandDocNode } from "@pm/shared/customCommands/types";
export type {
  AppCommandOption,
  CliCommandOption,
  CliHelpSchema,
  CommandVariableOption,
  CustomCommandOption,
  CustomCommandProviderDefaults,
  CustomCommandProviderScope,
  CustomCommandsDocument,
  TablerIconOption,
} from "./types";

type Props = {
  busy: boolean;
  initialCommandId?: string;
  commandsPath: string;
  document: CustomCommandsDocument;
  tablerIcons: TablerIconOption[];
  cliCommands: CliCommandOption[];
  appCommands: AppCommandOption[];
  cliCommandSchemas?: Record<string, CliHelpSchema>;
  /** Built-in CLI documentation tree (from `settingsCommandTreeGet`). */
  cliTree?: CliCommandDocNode[];
  providerOptions?: CustomCommandOption[];
  modelOptionsByProvider?: Record<string, CustomCommandOption[]>;
  scopedModelOptionsByProvider?: Partial<Record<CustomCommandProviderScope, Record<string, CustomCommandOption[]>>>;
  routerOptions?: CustomCommandOption[];
  routerModelOptionsByProvider?: Record<string, CustomCommandOption[]>;
  providerDefaults?: CustomCommandProviderDefaults;
  variableOptions?: CommandVariableOption[];
  llmRpc?: LlmRpc;
  featureConsole?: boolean;
  featureQueueView?: boolean;
  onPickPath?: (kind: "file" | "folder") => Promise<string | undefined>;
  onEditScript?: (path: string) => void;
  onLoadXbloxScriptInfo?: (path: string) => Promise<{ path: string; variables: Array<{ name: string; type?: string; text?: string; value?: unknown }>; error?: string }>;
  onChange: (doc: CustomCommandsDocument) => void;
  onReload: () => void;
  treeExpansion?: CommandTreeExpansion;
  onTreeExpansionChange?: (next: CommandTreeExpansion) => void;
  editorSectionOpen?: EditorSectionOpenMap;
  onEditorSectionOpenChange?: (id: string, open: boolean) => void;
};

const COMMAND_EDITOR_SECTION_SCOPE = "command-editor";

export function CustomCommandsPanel({
  busy,
  initialCommandId,
  document,
  tablerIcons,
  cliCommands,
  appCommands,
  cliCommandSchemas,
  cliTree,
  providerOptions,
  modelOptionsByProvider,
  scopedModelOptionsByProvider,
  routerOptions,
  routerModelOptionsByProvider,
  providerDefaults,
  variableOptions,
  llmRpc,
  featureConsole,
  featureQueueView,
  onPickPath,
  onEditScript,
  onLoadXbloxScriptInfo,
  onChange,
  onReload,
  treeExpansion,
  onTreeExpansionChange,
  editorSectionOpen,
  onEditorSectionOpenChange,
}: Props) {
  const tr = useT();
  const contentLocale = uiContentLocale();
  const doc = ensureDoc(document);
  const groups = doc.ribbon?.groups || [];

  useEffect(() => {
    const nextGroups = normalizeCommandGroups(groups);
    if (nextGroups === groups) return;
    onChange({ ...doc, ribbon: { ...(doc.ribbon || {}), groups: nextGroups } });
  }, [doc, groups, onChange]);
  // Merge built-in variable options with agent variables defined in this document.
  const mergedVariableOptions = useMemo(() => {
    const agentVars = extractAgentVariables(doc);
    if (!agentVars.length) return variableOptions;
    return [...(variableOptions || []), ...agentVars];
  }, [variableOptions, doc]);

  const [selection, setSelection] = useState<CommandTreeSelection>({ kind: "group", groupIndex: 0 });
  const [editorQuery, setEditorQuery] = useState("");
  const [showSetArgsOnly, setShowSetArgsOnly] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState("");
  const [importError, setImportError] = useState("");
  const [transferNote, setTransferNote] = useState("");
  const transferNoteTimerRef = useRef(0);
  const lastInitialCommandIdRef = useRef("");
  const appliedInitialCommandRef = useRef(false);

  useEffect(() => {
    setEditorQuery("");
    setShowSetArgsOnly(false);
  }, [selection]);

  useEffect(() => {
    const targetId = initialCommandId?.trim() || "";
    if (targetId !== lastInitialCommandIdRef.current) {
      lastInitialCommandIdRef.current = targetId;
      appliedInitialCommandRef.current = false;
    }
    if (!targetId || appliedInitialCommandRef.current) return;
    const target = findSelectionByCommandId(groups, targetId);
    if (!target) return;
    appliedInitialCommandRef.current = true;
    setSelection(target.selection);
  }, [initialCommandId, groups]);

  function commitGroups(nextGroups: CustomCommandGroup[]) {
    onChange({ ...doc, ribbon: { ...(doc.ribbon || {}), groups: nextGroups } });
  }

  function updateGroup(groupIndex: number, patch: Partial<CustomCommandGroup>) {
    const next = cloneGroups(doc);
    next[groupIndex] = { ...next[groupIndex], ...patch };
    commitGroups(next);
  }

  function addGroup() {
    const next = [...cloneGroups(doc), makeGroup()];
    commitGroups(next);
    setSelection({ kind: "group", groupIndex: next.length - 1 });
  }

  function removeGroup(groupIndex: number) {
    const next = cloneGroups(doc).filter((_, i) => i !== groupIndex);
    commitGroups(next.length ? next : [makeGroup()]);
    setSelection({ kind: "group", groupIndex: Math.max(0, groupIndex - 1) });
  }

  function addItem(groupIndex: number, kind: "button" | "dropdown" | "separator") {
    const next = cloneGroups(doc);
    const items = next[groupIndex].items || [];
    const item = kind === "separator" ? { type: "separator" as const } : kind === "dropdown" ? makeDropdown() : makeButton();
    next[groupIndex].items = [...items, item];
    commitGroups(next);
    setSelection({ kind: "item", groupIndex, itemIndex: next[groupIndex].items.length - 1 });
  }

  function updateItem(groupIndex: number, itemIndex: number, patch: Partial<CustomCommandItem>) {
    const next = cloneGroups(doc);
    const items = next[groupIndex].items || [];
    items[itemIndex] = { ...items[itemIndex], ...patch };
    next[groupIndex].items = items;
    commitGroups(next);
  }

  function replaceItem(groupIndex: number, itemIndex: number, item: CustomCommandItem) {
    const next = cloneGroups(doc);
    const items = next[groupIndex].items || [];
    items[itemIndex] = item;
    next[groupIndex].items = items;
    commitGroups(next);
  }

  function removeItem(groupIndex: number, itemIndex: number) {
    const next = cloneGroups(doc);
    next[groupIndex].items = (next[groupIndex].items || []).filter((_, i) => i !== itemIndex);
    commitGroups(next);
    setSelection({ kind: "group", groupIndex });
  }

  function addChild(groupIndex: number, itemIndex: number) {
    const next = cloneGroups(doc);
    const item = next[groupIndex].items?.[itemIndex];
    if (!item) return;
    item.type = "dropdown";
    item.items = [...(item.items || []), makeButton({ label: "Child command" })];
    commitGroups(next);
    setSelection({ kind: "child", groupIndex, itemIndex, childIndex: item.items.length - 1 });
  }

  function updateChild(groupIndex: number, itemIndex: number, childIndex: number, patch: Partial<CustomCommandItem>) {
    const next = cloneGroups(doc);
    const item = next[groupIndex].items?.[itemIndex];
    if (!item) return;
    const children = item.items || [];
    children[childIndex] = { ...children[childIndex], ...patch };
    item.items = children;
    commitGroups(next);
  }

  function replaceChild(groupIndex: number, itemIndex: number, childIndex: number, child: CustomCommandItem) {
    const next = cloneGroups(doc);
    const item = next[groupIndex].items?.[itemIndex];
    if (!item) return;
    const children = item.items || [];
    children[childIndex] = child;
    item.items = children;
    commitGroups(next);
  }

  function removeChild(groupIndex: number, itemIndex: number, childIndex: number) {
    const next = cloneGroups(doc);
    const item = next[groupIndex].items?.[itemIndex];
    if (!item) return;
    item.items = (item.items || []).filter((_, i) => i !== childIndex);
    commitGroups(next);
    setSelection({ kind: "item", groupIndex, itemIndex });
  }

  function duplicateItem(groupIndex: number, itemIndex: number) {
    const next = cloneGroups(doc);
    const items = next[groupIndex].items || [];
    const src = items[itemIndex];
    if (!src) return;
    const clone = stripLocalizedSiblings(JSON.parse(JSON.stringify(src)) as CustomCommandItem);
    clone.id = newId("custom.command");
    if (clone.label) clone.label += " (copy)";
    items.splice(itemIndex + 1, 0, clone);
    next[groupIndex].items = items;
    commitGroups(next);
    setSelection({ kind: "item", groupIndex, itemIndex: itemIndex + 1 });
  }

  function duplicateChild(groupIndex: number, itemIndex: number, childIndex: number) {
    const next = cloneGroups(doc);
    const item = next[groupIndex].items?.[itemIndex];
    if (!item?.items) return;
    const src = item.items[childIndex];
    if (!src) return;
    const clone = stripLocalizedSiblings(JSON.parse(JSON.stringify(src)) as CustomCommandItem);
    clone.id = newId("custom.command");
    if (clone.label) clone.label += " (copy)";
    item.items.splice(childIndex + 1, 0, clone);
    commitGroups(next);
    setSelection({ kind: "child", groupIndex, itemIndex, childIndex: childIndex + 1 });
  }

  function moveDraggedNode(src: CommandTreeSelection, dst: CommandTreeSelection) {
    const next = cloneGroups(doc);
    if (src.kind === "group" && dst.kind === "group" && src.groupIndex !== dst.groupIndex) {
      commitGroups(moveEntry(next, src.groupIndex, dst.groupIndex));
      setSelection({ kind: "group", groupIndex: dst.groupIndex });
      return;
    }

    if (src.kind === "item" && dst.kind === "group") {
      const sourceItems = next[src.groupIndex]?.items || [];
      const [moved] = sourceItems.splice(src.itemIndex, 1);
      if (!moved) return;
      next[src.groupIndex].items = sourceItems;
      const targetItems = next[dst.groupIndex]?.items || [];
      targetItems.push(moved);
      next[dst.groupIndex].items = targetItems;
      commitGroups(next);
      setSelection({ kind: "item", groupIndex: dst.groupIndex, itemIndex: targetItems.length - 1 });
      return;
    }

    if (src.kind === "child" && dst.kind === "group") {
      const parent = next[src.groupIndex]?.items?.[src.itemIndex];
      if (!parent?.items) return;
      const [moved] = parent.items.splice(src.childIndex, 1);
      if (!moved) return;
      const targetItems = next[dst.groupIndex]?.items || [];
      targetItems.push(moved);
      next[dst.groupIndex].items = targetItems;
      commitGroups(next);
      setSelection({ kind: "item", groupIndex: dst.groupIndex, itemIndex: targetItems.length - 1 });
      return;
    }

    if (src.kind === "item" && dst.kind === "item") {
      const dstItem = next[dst.groupIndex]?.items?.[dst.itemIndex];
      // Dropping onto a dropdown item (that is not itself the source) → nest inside.
      if (
        dstItem?.type === "dropdown" &&
        !(src.groupIndex === dst.groupIndex && src.itemIndex === dst.itemIndex)
      ) {
        const sourceItems = next[src.groupIndex]?.items || [];
        const [moved] = sourceItems.splice(src.itemIndex, 1);
        if (!moved) return;
        next[src.groupIndex].items = sourceItems;
        const dstItemIdx = src.groupIndex === dst.groupIndex && src.itemIndex < dst.itemIndex ? dst.itemIndex - 1 : dst.itemIndex;
        const target = next[dst.groupIndex]?.items?.[dstItemIdx];
        if (!target) return;
        target.items = target.items || [];
        target.items.push(moved);
        commitGroups(next);
        setSelection({ kind: "child", groupIndex: dst.groupIndex, itemIndex: dstItemIdx, childIndex: target.items.length - 1 });
        return;
      }
      const sourceItems = next[src.groupIndex]?.items || [];
      const [moved] = sourceItems.splice(src.itemIndex, 1);
      if (!moved) return;
      next[src.groupIndex].items = sourceItems;
      const targetItems = next[dst.groupIndex]?.items || [];
      const insertAt = src.groupIndex === dst.groupIndex && src.itemIndex < dst.itemIndex ? dst.itemIndex - 1 : dst.itemIndex;
      targetItems.splice(Math.max(0, Math.min(insertAt, targetItems.length)), 0, moved);
      next[dst.groupIndex].items = targetItems;
      commitGroups(next);
      setSelection({ kind: "item", groupIndex: dst.groupIndex, itemIndex: Math.max(0, Math.min(insertAt, targetItems.length - 1)) });
      return;
    }

    if (src.kind === "child" && dst.kind === "child") {
      if (src.groupIndex === dst.groupIndex && src.itemIndex === dst.itemIndex) {
        const parent = next[src.groupIndex]?.items?.[src.itemIndex];
        if (!parent?.items) return;
        parent.items = moveEntry(parent.items, src.childIndex, dst.childIndex);
        commitGroups(next);
        setSelection({ kind: "child", groupIndex: dst.groupIndex, itemIndex: dst.itemIndex, childIndex: dst.childIndex });
        return;
      }
      // Cross-parent: move child between different dropdowns.
      const srcParent = next[src.groupIndex]?.items?.[src.itemIndex];
      if (!srcParent?.items) return;
      const [moved] = srcParent.items.splice(src.childIndex, 1);
      if (!moved) return;
      const dstParent = next[dst.groupIndex]?.items?.[dst.itemIndex];
      if (!dstParent) return;
      dstParent.type = "dropdown";
      dstParent.items = dstParent.items || [];
      dstParent.items.splice(dst.childIndex, 0, moved);
      commitGroups(next);
      setSelection({ kind: "child", groupIndex: dst.groupIndex, itemIndex: dst.itemIndex, childIndex: dst.childIndex });
      return;
    }

    // Item dropped onto a child position → nest into that dropdown.
    if (src.kind === "item" && dst.kind === "child") {
      const sourceItems = next[src.groupIndex]?.items || [];
      const [moved] = sourceItems.splice(src.itemIndex, 1);
      if (!moved) return;
      next[src.groupIndex].items = sourceItems;
      // Recalculate dst indices if source removal shifted them.
      const dstItemIdx = src.groupIndex === dst.groupIndex && src.itemIndex < dst.itemIndex ? dst.itemIndex - 1 : dst.itemIndex;
      const dstParent = next[dst.groupIndex]?.items?.[dstItemIdx];
      if (!dstParent) return;
      dstParent.type = "dropdown";
      dstParent.items = dstParent.items || [];
      dstParent.items.splice(dst.childIndex, 0, moved);
      commitGroups(next);
      setSelection({ kind: "child", groupIndex: dst.groupIndex, itemIndex: dstItemIdx, childIndex: dst.childIndex });
      return;
    }

    // Child dropped onto an item → nest into dropdown or promote to item position.
    if (src.kind === "child" && dst.kind === "item") {
      const srcParent = next[src.groupIndex]?.items?.[src.itemIndex];
      if (!srcParent?.items) return;
      const [moved] = srcParent.items.splice(src.childIndex, 1);
      if (!moved) return;
      const dstItem = next[dst.groupIndex]?.items?.[dst.itemIndex];
      if (dstItem && dstItem.type === "dropdown") {
        // Target is a dropdown: append as child.
        dstItem.items = dstItem.items || [];
        dstItem.items.push(moved);
        commitGroups(next);
        setSelection({ kind: "child", groupIndex: dst.groupIndex, itemIndex: dst.itemIndex, childIndex: dstItem.items.length - 1 });
      } else {
        // Target is not a dropdown: promote child to an item at that position.
        const targetItems = next[dst.groupIndex]?.items || [];
        targetItems.splice(dst.itemIndex, 0, moved);
        next[dst.groupIndex].items = targetItems;
        commitGroups(next);
        setSelection({ kind: "item", groupIndex: dst.groupIndex, itemIndex: dst.itemIndex });
      }
      return;
    }
  }

  function moveDraggedNodeWithZone(src: CommandTreeSelection, dst: CommandTreeSelection, zone: CommandTreeDropZone) {
    if (zone === "onto") {
      moveDraggedNode(src, dst);
      return;
    }
    // "before"/"after" → positional insert (bypass nesting logic).
    const next = cloneGroups(doc);

    if (dst.kind === "group") {
      if (src.kind === "group") {
        const targetIdx = zone === "after" ? Math.min(dst.groupIndex + 1, next.length - 1) : dst.groupIndex;
        if (src.groupIndex !== targetIdx) {
          commitGroups(moveEntry(next, src.groupIndex, targetIdx));
          setSelection({ kind: "group", groupIndex: targetIdx });
        }
        return;
      }
      // item/child → group before/after means move to that group's items list.
      moveDraggedNode(src, dst);
      return;
    }

    if (dst.kind === "item") {
      if (src.kind === "item") {
        const sourceItems = next[src.groupIndex]?.items || [];
        const [moved] = sourceItems.splice(src.itemIndex, 1);
        if (!moved) return;
        next[src.groupIndex].items = sourceItems;
        const targetItems = next[dst.groupIndex]?.items || [];
        let insertAt = dst.itemIndex;
        if (src.groupIndex === dst.groupIndex && src.itemIndex < dst.itemIndex) insertAt--;
        if (zone === "after") insertAt++;
        insertAt = Math.max(0, Math.min(insertAt, targetItems.length));
        targetItems.splice(insertAt, 0, moved);
        next[dst.groupIndex].items = targetItems;
        commitGroups(next);
        setSelection({ kind: "item", groupIndex: dst.groupIndex, itemIndex: insertAt });
        return;
      }
      if (src.kind === "child") {
        const srcParent = next[src.groupIndex]?.items?.[src.itemIndex];
        if (!srcParent?.items) return;
        const [moved] = srcParent.items.splice(src.childIndex, 1);
        if (!moved) return;
        const targetItems = next[dst.groupIndex]?.items || [];
        let insertAt = dst.itemIndex;
        if (zone === "after") insertAt++;
        insertAt = Math.max(0, Math.min(insertAt, targetItems.length));
        targetItems.splice(insertAt, 0, moved);
        next[dst.groupIndex].items = targetItems;
        commitGroups(next);
        setSelection({ kind: "item", groupIndex: dst.groupIndex, itemIndex: insertAt });
        return;
      }
      return;
    }

    if (dst.kind === "child") {
      if (src.kind === "child") {
        if (src.groupIndex === dst.groupIndex && src.itemIndex === dst.itemIndex) {
          const parent = next[src.groupIndex]?.items?.[src.itemIndex];
          if (!parent?.items) return;
          let targetIdx = dst.childIndex;
          if (zone === "after") targetIdx++;
          if (src.childIndex < targetIdx) targetIdx--;
          targetIdx = Math.max(0, Math.min(targetIdx, parent.items.length - 1));
          parent.items = moveEntry(parent.items, src.childIndex, targetIdx);
          commitGroups(next);
          setSelection({ kind: "child", groupIndex: dst.groupIndex, itemIndex: dst.itemIndex, childIndex: targetIdx });
          return;
        }
        // Cross-parent.
        const srcParent = next[src.groupIndex]?.items?.[src.itemIndex];
        if (!srcParent?.items) return;
        const [moved] = srcParent.items.splice(src.childIndex, 1);
        if (!moved) return;
        const dstParent = next[dst.groupIndex]?.items?.[dst.itemIndex];
        if (!dstParent) return;
        dstParent.type = "dropdown";
        dstParent.items = dstParent.items || [];
        let insertAt = dst.childIndex;
        if (zone === "after") insertAt++;
        insertAt = Math.max(0, Math.min(insertAt, dstParent.items.length));
        dstParent.items.splice(insertAt, 0, moved);
        commitGroups(next);
        setSelection({ kind: "child", groupIndex: dst.groupIndex, itemIndex: dst.itemIndex, childIndex: insertAt });
        return;
      }
      if (src.kind === "item") {
        const sourceItems = next[src.groupIndex]?.items || [];
        const [moved] = sourceItems.splice(src.itemIndex, 1);
        if (!moved) return;
        next[src.groupIndex].items = sourceItems;
        const dstItemIdx = src.groupIndex === dst.groupIndex && src.itemIndex < dst.itemIndex ? dst.itemIndex - 1 : dst.itemIndex;
        const dstParent = next[dst.groupIndex]?.items?.[dstItemIdx];
        if (!dstParent) return;
        dstParent.type = "dropdown";
        dstParent.items = dstParent.items || [];
        let insertAt = dst.childIndex;
        if (zone === "after") insertAt++;
        insertAt = Math.max(0, Math.min(insertAt, dstParent.items.length));
        dstParent.items.splice(insertAt, 0, moved);
        commitGroups(next);
        setSelection({ kind: "child", groupIndex: dst.groupIndex, itemIndex: dstItemIdx, childIndex: insertAt });
        return;
      }
    }
  }

  const active = useMemo(
    () => resolveCommandSelection(groups, selection),
    [groups, selection],
  );
  function flashTransferNote(message: string) {
    setTransferNote(message);
    window.clearTimeout(transferNoteTimerRef.current);
    transferNoteTimerRef.current = window.setTimeout(() => setTransferNote(""), 2400);
  }

  useEffect(() => () => window.clearTimeout(transferNoteTimerRef.current), []);

  async function copySelectionJson() {
    try {
      const payload = exportCommandSelection(groups, selection);
      await copyTextToClipboard(serializeCommandJson(payload));
      flashTransferNote(tr.panelCopyJsonDone);
    } catch (error) {
      flashTransferNote(error instanceof Error ? error.message : String(error));
    }
  }

  async function copyNodeJson(node: CommandTreeSelection) {
    try {
      const payload = exportCommandNode(groups, node);
      await copyTextToClipboard(serializeCommandJson(payload));
      flashTransferNote(tr.panelCopyJsonDone);
    } catch (error) {
      flashTransferNote(error instanceof Error ? error.message : String(error));
    }
  }

  function exportSelectionJson() {
    try {
      const payload = exportCommandSelection(groups, selection);
      const json = serializeCommandJson(payload);
      downloadJsonFile(commandExportFilename(selection, payload), json);
      flashTransferNote(tr.panelExportJsonDone);
    } catch (error) {
      flashTransferNote(error instanceof Error ? error.message : String(error));
    }
  }

  function openImportDialog() {
    setImportError("");
    setImportJson("");
    setImportOpen(true);
  }

  function handleImportConfirm() {
    setImportError("");
    try {
      const result = applyCommandImport(groups, selection, importJson);
      commitGroups(result.groups);
      setSelection(result.selection);
      setImportOpen(false);
      setImportJson("");
      flashTransferNote(tr.panelImportJsonDone);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : String(error));
    }
  }

  function commitRename(node: CommandTreeSelection, label: string) {
    if (node.kind === "group") updateGroup(node.groupIndex, { label });
    else if (node.kind === "item") updateItem(node.groupIndex, node.itemIndex, { label });
    else if (node.kind === "child") updateChild(node.groupIndex, node.itemIndex, node.childIndex, { label });
  }

  return (
    <div className="pm-settings-wrap pm-custom-panel">
      <SplitPane
        autoSaveId="pm.settings.split.commands"
        className="pm-custom-workbench"
        defaultSize={320}
        minSize={230}
        maxSize={560}
        ariaLabel={tr.splitTreeAria}
        title={tr.splitTreeTip}
        start={
        <CommandTree
          groups={groups}
          selection={selection}
          onSelect={(next) => {
            setSelection((prev) => (commandTreeSelectionsEqual(prev, next) ? prev : next));
          }}
          enableSearch
          enableDrag
          enableActions
          selectable="all"
          busy={busy}
          transferNote={transferNote}
          contentLocale={contentLocale}
          revealCommandId={initialCommandId}
          expansion={treeExpansion}
          onExpansionChange={onTreeExpansionChange}
          onAddGroup={addGroup}
          onAddItem={addItem}
          onAddChild={addChild}
          onRemoveGroup={removeGroup}
          onRemoveItem={removeItem}
          onRemoveChild={removeChild}
          onDuplicateItem={duplicateItem}
          onDuplicateChild={duplicateChild}
          onRename={commitRename}
          onMove={moveDraggedNodeWithZone}
          onCopyNode={(node) => { void copyNodeJson(node); }}
          onCopySelection={() => { void copySelectionJson(); }}
          onExportSelection={exportSelectionJson}
          onImport={openImportDialog}
          onReload={onReload}
          cliTree={cliTree}
          cliSectionLabel={tr.panelLblCliCommands}
        />
        }
        end={
        <EditorSectionOpenProvider
          scope={COMMAND_EDITOR_SECTION_SCOPE}
          values={editorSectionOpen || {}}
          onChange={onEditorSectionOpenChange || noopEditorSectionOpenChange}
        >
        <CustomCommandsEditorPane
          active={active}
          selection={selection}
          cliTree={cliTree}
          tr={tr}
          editorQuery={editorQuery}
          onEditorQueryChange={setEditorQuery}
          showSetArgsOnly={showSetArgsOnly}
          onShowSetArgsOnlyChange={setShowSetArgsOnly}
          groups={groups}
          tablerIcons={tablerIcons}
          cliCommands={cliCommands}
          appCommands={appCommands}
          cliCommandSchemas={cliCommandSchemas}
          providerOptions={providerOptions}
          modelOptionsByProvider={modelOptionsByProvider}
          scopedModelOptionsByProvider={scopedModelOptionsByProvider}
          routerOptions={routerOptions}
          routerModelOptionsByProvider={routerModelOptionsByProvider}
          providerDefaults={providerDefaults}
          variableOptions={mergedVariableOptions}
          llmRpc={llmRpc}
          featureConsole={featureConsole}
          featureQueueView={featureQueueView}
          onPickPath={onPickPath}
          onEditScript={onEditScript}
          onLoadXbloxScriptInfo={onLoadXbloxScriptInfo}
          onUpdateGroup={updateGroup}
          onRemoveGroup={removeGroup}
          onAddItem={addItem}
          onUpdateItem={updateItem}
          onReplaceItem={replaceItem}
          onRemoveItem={removeItem}
          onAddChild={addChild}
          onUpdateChild={updateChild}
          onReplaceChild={replaceChild}
          onRemoveChild={removeChild}
        />
        </EditorSectionOpenProvider>
        }
      />
      <JsonRawDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        title={tr.panelImportJsonTitle}
        description={tr.panelImportJsonDesc}
        value={importJson}
        onChange={setImportJson}
        onConfirm={handleImportConfirm}
        confirmLabel={tr.panelImportJsonConfirm}
        cancelLabel={tr.cancel}
        placeholder={tr.panelImportJsonPlaceholder}
        error={importError}
      />
    </div>
  );
}

function noopEditorSectionOpenChange(_id: string, _open: boolean) {}

function findCliNodeById(nodes: CliCommandDocNode[] | undefined, id: string): CliCommandDocNode | undefined {
  if (!nodes) return undefined;
  for (const node of nodes) {
    if (node.id === id) return node;
    const child = findCliNodeById(node.children, id);
    if (child) return child;
  }
  return undefined;
}

type EditorPaneProps = {
  active: ResolvedCommandSelection | null;
  selection: CommandTreeSelection;
  cliTree?: CliCommandDocNode[];
  tr: Translation;
  editorQuery: string;
  onEditorQueryChange: (value: string) => void;
  showSetArgsOnly: boolean;
  onShowSetArgsOnlyChange: (value: boolean) => void;
  groups: CustomCommandGroup[];
  tablerIcons: TablerIconOption[];
  cliCommands: CliCommandOption[];
  appCommands: AppCommandOption[];
  cliCommandSchemas?: Record<string, CliHelpSchema>;
  providerOptions?: CustomCommandOption[];
  modelOptionsByProvider?: Record<string, CustomCommandOption[]>;
  scopedModelOptionsByProvider?: Partial<Record<CustomCommandProviderScope, Record<string, CustomCommandOption[]>>>;
  routerOptions?: CustomCommandOption[];
  routerModelOptionsByProvider?: Record<string, CustomCommandOption[]>;
  providerDefaults?: CustomCommandProviderDefaults;
  variableOptions?: CommandVariableOption[];
  llmRpc?: LlmRpc;
  featureConsole?: boolean;
  featureQueueView?: boolean;
  onPickPath?: (kind: "file" | "folder") => Promise<string | undefined>;
  onEditScript?: (path: string) => void;
  onLoadXbloxScriptInfo?: (path: string) => Promise<{ path: string; variables: Array<{ name: string; type?: string; text?: string; value?: unknown }>; error?: string }>;
  onUpdateGroup: (groupIndex: number, patch: Partial<CustomCommandGroup>) => void;
  onRemoveGroup: (groupIndex: number) => void;
  onAddItem: (groupIndex: number, kind: "button" | "dropdown" | "separator") => void;
  onUpdateItem: (groupIndex: number, itemIndex: number, patch: Partial<CustomCommandItem>) => void;
  onReplaceItem: (groupIndex: number, itemIndex: number, item: CustomCommandItem) => void;
  onRemoveItem: (groupIndex: number, itemIndex: number) => void;
  onAddChild: (groupIndex: number, itemIndex: number) => void;
  onUpdateChild: (groupIndex: number, itemIndex: number, childIndex: number, patch: Partial<CustomCommandItem>) => void;
  onReplaceChild: (groupIndex: number, itemIndex: number, childIndex: number, child: CustomCommandItem) => void;
  onRemoveChild: (groupIndex: number, itemIndex: number, childIndex: number) => void;
};

function editorPanePropsEqual(prev: EditorPaneProps, next: EditorPaneProps): boolean {
  return prev.active === next.active
    && prev.selection === next.selection
    && prev.cliTree === next.cliTree
    && prev.editorQuery === next.editorQuery
    && prev.showSetArgsOnly === next.showSetArgsOnly
    && prev.groups === next.groups
    && prev.tr === next.tr
    && prev.tablerIcons === next.tablerIcons
    && prev.cliCommands === next.cliCommands
    && prev.appCommands === next.appCommands
    && prev.cliCommandSchemas === next.cliCommandSchemas
    && prev.providerOptions === next.providerOptions
    && prev.modelOptionsByProvider === next.modelOptionsByProvider
    && prev.scopedModelOptionsByProvider === next.scopedModelOptionsByProvider
    && prev.routerOptions === next.routerOptions
    && prev.routerModelOptionsByProvider === next.routerModelOptionsByProvider
    && prev.providerDefaults === next.providerDefaults
    && prev.variableOptions === next.variableOptions
    && prev.llmRpc === next.llmRpc
    && prev.featureConsole === next.featureConsole
    && prev.featureQueueView === next.featureQueueView
    && prev.onPickPath === next.onPickPath
    && prev.onEditScript === next.onEditScript
    && prev.onLoadXbloxScriptInfo === next.onLoadXbloxScriptInfo;
}

const CustomCommandsEditorPane = memo(function CustomCommandsEditorPane({
  active,
  selection,
  cliTree,
  tr,
  editorQuery,
  onEditorQueryChange,
  showSetArgsOnly,
  onShowSetArgsOnlyChange,
  groups,
  tablerIcons,
  cliCommands,
  appCommands,
  cliCommandSchemas,
  providerOptions,
  modelOptionsByProvider,
  scopedModelOptionsByProvider,
  routerOptions,
  routerModelOptionsByProvider,
  providerDefaults,
  variableOptions,
  llmRpc,
  featureConsole,
  featureQueueView,
  onPickPath,
  onEditScript,
  onLoadXbloxScriptInfo,
  onUpdateGroup,
  onRemoveGroup,
  onAddItem,
  onUpdateItem,
  onReplaceItem,
  onRemoveItem,
  onAddChild,
  onUpdateChild,
  onReplaceChild,
  onRemoveChild,
}: EditorPaneProps) {
  return (
    <section className="pm-provider-card pm-custom-editor-pane">
      {selection.kind === "cli" ? (
        <CliCommandDocView
          node={findCliNodeById(cliTree, selection.id)}
          emptyLabel={tr.panelEmpty}
        />
      ) : !active ? (
        <p className="muted">{tr.panelEmpty}</p>
      ) : active.kind === "group" ? (
        <GroupEditor
          group={active.group}
          groupIndex={active.groupIndex}
          allGroups={groups}
          variableOptions={variableOptions}
          onChange={(patch) => onUpdateGroup(active.groupIndex, patch)}
          onRemove={() => onRemoveGroup(active.groupIndex)}
          onAddItem={(kind) => onAddItem(active.groupIndex, kind)}
        />
      ) : (
        <>
          <CommandEditorSearchRow
            query={editorQuery}
            onQueryChange={onEditorQueryChange}
            showSetArgsOnly={showSetArgsOnly}
            onShowSetArgsOnlyChange={onShowSetArgsOnlyChange}
          />
          <CommandEditor
            key={
              active.kind === "item"
                ? `item:${active.groupIndex}:${active.itemIndex}`
                : `child:${active.groupIndex}:${active.itemIndex}:${active.childIndex}`
            }
            item={active.item}
            prefix={
              active.kind === "item"
                ? `${tr.cmdLblItemPrefix} ${active.itemIndex + 1}`
                : `${tr.cmdLblChildPrefix} ${active.childIndex + 1}`
            }
            tablerIcons={tablerIcons}
            cliCommands={cliCommands}
            appCommands={appCommands}
            cliCommandSchemas={cliCommandSchemas}
            providerOptions={providerOptions}
            modelOptionsByProvider={modelOptionsByProvider}
            scopedModelOptionsByProvider={scopedModelOptionsByProvider}
            routerOptions={routerOptions}
            routerModelOptionsByProvider={routerModelOptionsByProvider}
            providerDefaults={providerDefaults}
            variableOptions={variableOptions}
            llmRpc={llmRpc}
            featureConsole={featureConsole}
            featureQueueView={featureQueueView}
            settingsQuery={editorQuery}
            showSetArgsOnly={showSetArgsOnly}
            onPickPath={onPickPath}
            onEditScript={onEditScript}
            onLoadXbloxScriptInfo={onLoadXbloxScriptInfo}
            compact={active.kind === "child"}
            onChange={(patch) => {
              if (active.kind === "item") onUpdateItem(active.groupIndex, active.itemIndex, patch);
              else onUpdateChild(active.groupIndex, active.itemIndex, active.childIndex, patch);
            }}
            onReplace={(nextItem) => {
              if (active.kind === "item") onReplaceItem(active.groupIndex, active.itemIndex, nextItem);
              else onReplaceChild(active.groupIndex, active.itemIndex, active.childIndex, nextItem);
            }}
            onRemove={() => {
              if (active.kind === "item") onRemoveItem(active.groupIndex, active.itemIndex);
              else onRemoveChild(active.groupIndex, active.itemIndex, active.childIndex);
            }}
            onAddChild={
              active.kind === "item"
                ? () => onAddChild(active.groupIndex, active.itemIndex)
                : undefined
            }
          />
        </>
      )}
    </section>
  );
}, editorPanePropsEqual);

function CliCommandDocView({ node, emptyLabel }: { node: CliCommandDocNode | undefined; emptyLabel: string }) {
  if (!node) return <p className="muted">{emptyLabel}</p>;
  const markdown = node.markdown || node.description || node.label || node.id;
  return (
    <div className="pm-custom-cli-doc">
      {node.usage ? <pre className="pm-custom-cli-doc-usage">{node.usage}</pre> : null}
      <SettingsMarkdown markdown={markdown} />
    </div>
  );
}
