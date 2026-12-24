import { useMemo, useState } from "react";

import { RemoteCommandsPanel } from "@pm/shared/components/settings/RemoteCommandsPanel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@pm/shared/components/ui/tabs";
import { applyAppCommandDeviceChoices, applyAudioDeviceCliChoices, applySpeechCliEnums, type AudioDeviceChoiceLists } from "@pm/shared/customCommands/cliArgs";
import { mergeRemoteCommandPack } from "@pm/shared/customCommands/remoteCommandCatalog";
// Localized siblings (label_de / …) are filled by build-post-commands-i18n, not
// edited here. Tree preview uses pickLocalizedString; ribbon reads the same keys
// from appearance.display_language in OwnRibbonTab_Commands.cpp.
import type { SettingsRpcClient } from "@pm/shared/settings/hostRpc";
import { useT } from "@/i18n/I18nContext";
import { CustomCommandsPanel } from "./CustomCommandsPanel";
import type { CommandTreeExpansion } from "./CommandTree";
import type { EditorSectionOpenMap } from "./FormControls";
import { cloneGroups, ensureDoc, sortAppCommandOptions } from "./helpers";
import type {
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
import type { CliCommandDocNode } from "@pm/shared/customCommands/types";

type Props = {
  host: SettingsRpcClient;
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
  audioDevices?: AudioDeviceChoiceLists | null;
  providerOptions?: CustomCommandOption[];
  modelOptionsByProvider?: Record<string, CustomCommandOption[]>;
  scopedModelOptionsByProvider?: Partial<Record<CustomCommandProviderScope, Record<string, CustomCommandOption[]>>>;
  routerOptions?: CustomCommandOption[];
  routerModelOptionsByProvider?: Record<string, CustomCommandOption[]>;
  providerDefaults?: CustomCommandProviderDefaults;
  variableOptions?: CommandVariableOption[];
  featureConsole?: boolean;
  featureQueueView?: boolean;
  remoteCommandsAvailable?: boolean;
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

function settingsLlmRpc(host: SettingsRpcClient) {
  return (method: string, payload?: Record<string, unknown>) => host.rpc(method, payload);
}

type CommandsTab = "local" | "remote";

export function CustomCommandsSettingsPanel({
  host,
  document,
  onChange,
  remoteCommandsAvailable = true,
  appCommands,
  cliCommandSchemas,
  audioDevices,
  treeExpansion,
  onTreeExpansionChange,
  editorSectionOpen,
  onEditorSectionOpenChange,
  ...localProps
}: Props) {
  const tr = useT();
  const [tab, setTab] = useState<CommandsTab>("local");
  const doc = ensureDoc(document);
  const showRemoteTab = remoteCommandsAvailable;
  const sortedAppCommands = useMemo(
    () => applyAppCommandDeviceChoices(sortAppCommandOptions(appCommands), audioDevices) as AppCommandOption[],
    [appCommands, audioDevices],
  );
  const commandSchemas = useMemo(
    () => applyAudioDeviceCliChoices(applySpeechCliEnums(cliCommandSchemas), audioDevices),
    [audioDevices, cliCommandSchemas],
  );

  function handleRemoteInstalled(pack: Parameters<typeof mergeRemoteCommandPack>[1]) {
    const nextGroups = mergeRemoteCommandPack(cloneGroups(doc), pack);
    onChange({
      ...doc,
      ribbon: { ...(doc.ribbon || {}), groups: nextGroups },
    });
    setTab("local");
  }

  return (
    <div className="pm-custom-settings-panel flex h-full min-h-0 flex-col">
      {showRemoteTab ? (
      <Tabs value={tab} onValueChange={(value: string) => setTab(value as CommandsTab)} className="flex min-h-0 flex-1 flex-col">
        <TabsList className="mx-2.5 mb-0 mt-2.5 grid w-auto shrink-0 grid-cols-2 self-start">
          <TabsTrigger value="local">{tr.cmdTabLocal}</TabsTrigger>
          <TabsTrigger value="remote">{tr.cmdTabRemote}</TabsTrigger>
        </TabsList>

        <TabsContent value="local" forceMount className="mt-0 min-h-0 flex-1 data-[state=inactive]:hidden">
          <CustomCommandsPanel
            {...localProps}
            cliCommandSchemas={commandSchemas}
            llmRpc={settingsLlmRpc(host)}
            appCommands={sortedAppCommands}
            document={document}
            onChange={onChange}
            treeExpansion={treeExpansion}
            onTreeExpansionChange={onTreeExpansionChange}
            editorSectionOpen={editorSectionOpen}
            onEditorSectionOpenChange={onEditorSectionOpenChange}
          />
        </TabsContent>

        <TabsContent value="remote" className="mt-0 min-h-0 flex-1 overflow-auto data-[state=inactive]:hidden">
          <RemoteCommandsPanel host={host} onInstalled={handleRemoteInstalled} />
        </TabsContent>
      </Tabs>
      ) : (
        <CustomCommandsPanel
          {...localProps}
          cliCommandSchemas={commandSchemas}
          llmRpc={settingsLlmRpc(host)}
          appCommands={sortedAppCommands}
          document={document}
          onChange={onChange}
          treeExpansion={treeExpansion}
          onTreeExpansionChange={onTreeExpansionChange}
          editorSectionOpen={editorSectionOpen}
          onEditorSectionOpenChange={onEditorSectionOpenChange}
        />
      )}
    </div>
  );
}
