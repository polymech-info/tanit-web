/** Known public VFS mounts for settings download/list surfaces. */
export const VFS_MOUNT_MODELS = "models";
export const VFS_MOUNT_COMMANDS = "commands";
export const VFS_MOUNT_XBLOX = "xblox";
export const VFS_MOUNT_SKILLS = "skills";

export const DEFAULT_MODEL_VFS_MOUNT = VFS_MOUNT_MODELS;
export const DEFAULT_COMMAND_VFS_MOUNT = VFS_MOUNT_COMMANDS;

export type VfsMountId =
  | typeof VFS_MOUNT_MODELS
  | typeof VFS_MOUNT_COMMANDS
  | typeof VFS_MOUNT_XBLOX
  | typeof VFS_MOUNT_SKILLS;

export type VfsMountConfig = {
  id: VfsMountId;
  /** Default glob when listing the mount root. Empty = all entries. */
  defaultPattern: string;
  /** Primary manifest filename inside each pack folder. */
  manifestFilename?: string;
  /** Alternate manifest names tried in order (e.g. command.json vs commands.json). */
  manifestFilenames?: string[];
};

export const VFS_MOUNTS: Record<VfsMountId, VfsMountConfig> = {
  [VFS_MOUNT_MODELS]: { id: VFS_MOUNT_MODELS, defaultPattern: "*.*" },
  [VFS_MOUNT_COMMANDS]: {
    id: VFS_MOUNT_COMMANDS,
    defaultPattern: "",
    manifestFilename: "commands.json",
    manifestFilenames: ["commands.json", "command.json"],
  },
  [VFS_MOUNT_XBLOX]: { id: VFS_MOUNT_XBLOX, defaultPattern: "" },
  [VFS_MOUNT_SKILLS]: { id: VFS_MOUNT_SKILLS, defaultPattern: "" },
};

export function vfsMountConfig(mount: string): VfsMountConfig | undefined {
  return VFS_MOUNTS[mount as VfsMountId];
}

export function defaultPatternForMount(mount: string): string {
  return vfsMountConfig(mount)?.defaultPattern ?? "";
}

export function manifestFilenamesForMount(mount: string): string[] {
  const config = vfsMountConfig(mount);
  if (config?.manifestFilenames?.length) return [...config.manifestFilenames];
  if (config?.manifestFilename) return [config.manifestFilename];
  return ["commands.json"];
}
