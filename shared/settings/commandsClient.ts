import { devAppCommandOptions, devRibbonCommandOptions } from "../customCommands/helpers";
import type {
  AppCommandOption,
  CliCommandOption,
  CliHelpSchema,
  CommandVariableOption,
  CustomCommandsDocument,
  RibbonCommandOption,
  TablerIconOption,
} from "../customCommands/types";

export type SettingsCommandRpc = <T>(
  method: string,
  payload?: Record<string, unknown>,
) => Promise<T>;

export type CustomCommandsGetReply = {
  feature_disabled?: boolean;
  commandsPath: string;
  document: CustomCommandsDocument;
  variables?: CommandVariableOption[];
};

type TablerIconsGetReply = {
  icons: TablerIconOption[];
};

type CliCommandsGetReply = {
  commands: CliCommandOption[];
};

type AppCommandsGetReply = {
  commands: AppCommandOption[];
};

type RibbonCommandsGetReply = {
  commands: RibbonCommandOption[];
};

type CommandVariablesGetReply = {
  variables: CommandVariableOption[];
};

type CliCommandSchemaTreeGetReply = {
  paths: Array<{ path: string; schema: CliHelpSchema }>;
};

async function fetchSettingsAppCommands(
  rpc: (method: string, payload?: Record<string, unknown>) => Promise<unknown>,
): Promise<AppCommandOption[]> {
  try {
    const data = (await rpc("settingsAppCommandsGet")) as AppCommandsGetReply | undefined;
    const commands = Array.isArray(data?.commands) ? data.commands : [];
    if (commands.length) return commands;
  } catch {
    // Fall through to dev defaults when the host RPC is unavailable.
  }
  return devAppCommandOptions();
}

async function fetchSettingsRibbonCommands(
  rpc: (method: string, payload?: Record<string, unknown>) => Promise<unknown>,
): Promise<RibbonCommandOption[]> {
  try {
    const data = (await rpc("settingsRibbonCommandsGet")) as RibbonCommandsGetReply | undefined;
    const commands = Array.isArray(data?.commands) ? data.commands : [];
    if (commands.length) return commands;
  } catch {
    // Fall through to dev defaults when the host RPC is unavailable.
  }
  return devRibbonCommandOptions();
}

export type SettingsCommandsState = {
  commandsPath: string;
  document: CustomCommandsDocument;
  tablerIcons: TablerIconOption[];
  cliCommands: CliCommandOption[];
  appCommands: AppCommandOption[];
  ribbonCommands: RibbonCommandOption[];
  cliCommandSchemas: Record<string, CliHelpSchema>;
  commandVariableOptions: CommandVariableOption[];
};

export function createSettingsCommandsClient(rpc: SettingsCommandRpc) {
  const cliSchemaTreeInflight = new Map<string, Promise<Array<readonly [string, CliHelpSchema]>>>();

  async function loadCliSchemaTree(commandId: string): Promise<Array<readonly [string, CliHelpSchema]>> {
    const cached = cliSchemaTreeInflight.get(commandId);
    if (cached) return cached;
    const task = (async () => {
      const reply = await rpc<CliCommandSchemaTreeGetReply>(
        "settingsCliCommandSchemaTreeGet",
        { command: commandId },
      );
      return reply.paths.map((path) => [path.path, path.schema] as const) as Array<readonly [string, CliHelpSchema]>;
    })();
    cliSchemaTreeInflight.set(commandId, task);
    try {
      return await task;
    } finally {
      cliSchemaTreeInflight.delete(commandId);
    }
  }

  async function load(): Promise<SettingsCommandsState> {
    const [data, icons, variables, cliData, appData, ribbonData, schemaAll] = await Promise.all([
      rpc<CustomCommandsGetReply>("settingsCustomCommandsGet"),
      rpc<TablerIconsGetReply>("settingsTablerIconsGet").catch(() => ({ icons: [] as TablerIconOption[] })),
      rpc<CommandVariablesGetReply>("settingsCommandVariablesGet").catch(() => ({ variables: [] as CommandVariableOption[] })),
      rpc<CliCommandsGetReply>("settingsCliCommandsGet").catch(() => ({ commands: [] as CliCommandOption[] })),
      fetchSettingsAppCommands((method) => rpc<AppCommandsGetReply>(method)).catch(() => [] as AppCommandOption[]),
      fetchSettingsRibbonCommands((method) => rpc<RibbonCommandsGetReply>(method)).catch(() => [] as RibbonCommandOption[]),
      rpc<CliCommandSchemaTreeGetReply>("settingsCliCommandSchemaAllGet").catch(() => ({ paths: [] as CliCommandSchemaTreeGetReply["paths"] })),
    ]);
    const commands = Array.isArray(cliData.commands) ? cliData.commands : [];
    const schemaPaths = Array.isArray(schemaAll.paths) ? schemaAll.paths : [];
    return {
      commandsPath: data.commandsPath || "",
      document: data.document || { version: 1, ribbon: { groups: [] } },
      tablerIcons: Array.isArray(icons.icons) ? icons.icons : [],
      cliCommands: commands,
      appCommands: appData,
      ribbonCommands: ribbonData,
      cliCommandSchemas: Object.fromEntries(schemaPaths.map((p) => [p.path, p.schema])),
      commandVariableOptions: Array.isArray(data.variables) && data.variables.length
        ? data.variables
        : Array.isArray(variables.variables) && variables.variables.length
          ? variables.variables
          : [],
    };
  }

  return { load, loadCliSchemaTree };
}
