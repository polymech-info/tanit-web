export type ApplicationSourceId =
  | "explicit-path"
  | "tanit-bundled"
  | "tanit-plugin"
  | "tanit-known-tool"
  | "path"
  | "app-execution-alias"
  | "windows-app-paths"
  | "windows-registered-app"
  | "windows-start-menu"
  | "windows-package"
  | "mac-application-bundle"
  | "mac-path"
  | "linux-desktop-entry"
  | "linux-path"
  | "existing-app-discovery"
  | "unknown";

export type LaunchKindId =
  | "native"
  | "cmd-script"
  | "powershell"
  | "app-alias"
  | "bundle"
  | "unknown";

export type MatchQualityId = "exact" | "registered" | "heuristic";

export type ResolveIntentId = "command" | "application" | "installRoot";

export type ResolvedApplication = {
  query: string;
  executable: string;
  installRoot?: string;
  applicationDir?: string;
  workingDir?: string;
  appPathsEnv?: string;
  physicalExecutable?: string;
  displayName: string;
  source: ApplicationSourceId | string;
  kind: LaunchKindId | string;
  match?: MatchQualityId | string;
  sourceOrder?: number;
  launchName?: string;
  exists: boolean;
  directlyExecutable: boolean;
  bundled: boolean;
  packaged: boolean;
  appExecutionAlias: boolean;
  pathIndex?: number;
  metadata?: Record<string, string>;
};

export type ResolveApplicationRequest = {
  query: string;
  intent?: ResolveIntentId;
  all?: boolean;
  extraPaths?: string[];
};

export type ResolveApplicationReply = {
  results: ResolvedApplication[];
};
