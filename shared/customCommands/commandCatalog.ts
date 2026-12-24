import type {
  AppCommandOption,
  CliCommandOption,
  CommandVariableOption,
  CustomCommandOption,
  CustomCommandsDocument,
  RibbonCommandOption,
  TablerIconOption,
} from "./types";

type HostRpcResult<T> = {
  ok?: boolean;
  data?: T;
  error?: string;
};

type HostRpc = <T = unknown>(request: { method: string; [key: string]: unknown }) => Promise<HostRpcResult<T>>;

type CustomCommandsGetReply = {
  commandsPath?: string;
  document?: CustomCommandsDocument;
  variables?: CommandVariableOption[];
};

type TablerIconsGetReply = {
  icons?: TablerIconOption[];
};

type CommandsGetReply<T> = {
  commands?: T[];
};

type CommandVariablesGetReply = {
  variables?: CommandVariableOption[];
};

export type CommandPickerKind = "app" | "cli" | "ribbon" | "custom" | "user" | "xblox";

export type CommandPickerOption = {
  id: string;
  label: string;
  kind: CommandPickerKind;
  available?: boolean;
  description?: string;
  icon?: string;
  tint?: string;
};

export type CommandPickerCatalog = {
  commandsPath: string;
  document: CustomCommandsDocument;
  tablerIcons: TablerIconOption[];
  appCommands: AppCommandOption[];
  cliCommands: CliCommandOption[];
  ribbonCommands: RibbonCommandOption[];
  customCommands: CustomCommandOption[];
  variableOptions: CommandVariableOption[];
  options: CommandPickerOption[];
};

const emptyDocument: CustomCommandsDocument = { version: 1, ribbon: { groups: [] } };

function getHostRpc(): HostRpc | null {
  if (typeof window === "undefined") return null;
  const maybeWindow = window as Window & {
    pm?: {
      host?: {
        rpc?: HostRpc;
      };
    };
  };
  return typeof maybeWindow.pm?.host?.rpc === "function" ? maybeWindow.pm.host.rpc : null;
}

async function rpcData<T>(rpc: HostRpc | null, method: string, payload?: Record<string, unknown>): Promise<T | null> {
  if (!rpc) {
    if (method === "settingsCustomCommandsGet") {
      return { commandsPath: "", document: emptyDocument, variables: [] } as T;
    }
    return null;
  }
  try {
    const result = await rpc<T>({ ...(payload || {}), method });
    return result.ok === false ? null : result.data ?? null;
  } catch {
    return null;
  }
}

function logCommandCatalog(message: string, detail?: unknown): void {
  const logger = console.info || console.log;
  if (detail === undefined)
    logger("[command-catalog]", message);
  else
    logger("[command-catalog]", message, detail);
}

function documentCommandOptions(document: CustomCommandsDocument): CommandPickerOption[] {
  const groups = Array.isArray(document.ribbon?.groups) ? document.ribbon.groups : [];
  return groups.flatMap((group) =>
    (group.items || []).flatMap((item): CommandPickerOption[] => {
      if (item.type === "separator") return [];
      const self = item.id
        ? [{
            id: item.id,
            label: item.label || item.id,
            kind: "user" as const,
            available: item.enabled !== false && item.visible !== false,
            description: item.description || item.tooltip,
            icon: item.icon,
            tint: item.tint,
          }]
        : [];
      const children = item.type === "dropdown"
        ? (item.items || []).filter((child) => child.id).map((child) => ({
            id: child.id!,
            label: child.label || child.id!,
            kind: "user" as const,
            available: child.enabled !== false && child.visible !== false,
            description: child.description || child.tooltip,
            icon: child.icon,
            tint: child.tint,
          }))
        : [];
      return [...self, ...children];
    }),
  );
}

function nativeCustomCommandOptions(commands: CustomCommandOption[]): CommandPickerOption[] {
  return commands
    .filter((command) => command.id)
    .map((command) => ({
      id: command.id,
      label: command.label || command.id,
      kind: "custom" as const,
      available: command.available !== false,
      description: [command.group, command.action].filter(Boolean).join(" - "),
    }));
}

export async function loadCommandPickerCatalog(): Promise<CommandPickerCatalog> {
  const rpc = getHostRpc();
  logCommandCatalog("load begin", { hasRpc: !!rpc });
  const [data, icons, variables, cliData, appData, ribbonData, customData] = await Promise.all([
    rpcData<CustomCommandsGetReply>(rpc, "settingsCustomCommandsGet"),
    rpcData<TablerIconsGetReply>(rpc, "settingsTablerIconsGet"),
    rpcData<CommandVariablesGetReply>(rpc, "settingsCommandVariablesGet"),
    rpcData<CommandsGetReply<CliCommandOption>>(rpc, "settingsCliCommandsGet"),
    rpcData<CommandsGetReply<AppCommandOption>>(rpc, "settingsAppCommandsGet"),
    rpcData<CommandsGetReply<RibbonCommandOption>>(rpc, "settingsRibbonCommandsGet"),
    rpcData<CommandsGetReply<CustomCommandOption>>(rpc, "settingsVisibleCustomCommandsGet"),
  ]);
  const document = data?.document || emptyDocument;
  const tablerIcons = Array.isArray(icons?.icons) ? icons.icons : [];
  const appCommands = Array.isArray(appData?.commands) ? appData.commands : [];
  const cliCommands = Array.isArray(cliData?.commands) ? cliData.commands : [];
  const ribbonCommands = Array.isArray(ribbonData?.commands) ? ribbonData.commands : [];
  const customCommands = Array.isArray(customData?.commands) ? customData.commands : [];
  const variableOptions = Array.isArray(data?.variables) && data.variables.length
    ? data.variables
    : Array.isArray(variables?.variables)
      ? variables.variables
      : [];

  const options: CommandPickerOption[] = [
    ...nativeCustomCommandOptions(customCommands),
    ...documentCommandOptions(document),
    ...appCommands.map((command) => ({ ...command, kind: "app" as const })),
    ...cliCommands.map((command) => ({ ...command, kind: "cli" as const })),
    ...ribbonCommands.map((command) => ({ ...command, kind: "ribbon" as const })),
  ];
  logCommandCatalog("load done", {
    custom: customCommands.length,
    user: documentCommandOptions(document).length,
    app: appCommands.length,
    cli: cliCommands.length,
    ribbon: ribbonCommands.length,
    icons: tablerIcons.length,
    variables: variableOptions.length,
    options: options.length,
  });

  return {
    commandsPath: data?.commandsPath || "",
    document,
    tablerIcons,
    appCommands,
    cliCommands,
    ribbonCommands,
    customCommands,
    variableOptions,
    options,
  };
}
