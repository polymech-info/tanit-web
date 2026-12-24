export type DefaultFolderMode = 0 | 1;

export type GeneralSettings = {
  display_language: string;
  theme: 0 | 1 | 2;
  font_size_extra_pt: number;
  /** Prefer SciTE/Scintilla when FEATURE_NATIVE_TEXT_EDITOR is on. Default true. */
  use_native_editor: boolean;
  /** Prefer libmpv HWND playback when FEATURE_MPV_PLAYER is on. Default true. */
  use_mpv_player: boolean;
  /** Prefer the CUI Voice window when FEATURE_APP_VOICE is on. Default true. */
  use_native_audio_player: boolean;
  /** Prefer the Coin/OCCT viewer when FEATURE_3D_NATIVE_VIEWER is on. Default true. */
  use_native_3d_viewer: boolean;
  /** Native editor base font size (settings.json scite.font_size_pt). Default 13. */
  scite_font_size_pt: number;
  filetree_show_shell_frames: boolean;
  register_in_explorer: boolean;
  default_folder_mode: DefaultFolderMode;
  default_folder_path: string;
  temp_directory_path: string;
  models_directory_path: string;
  /** HKCU registry override; empty = branded default. Not stored in settings.json. */
  config_directory_path: string;
};

export type ConfigDirSource = "cli" | "bundled" | "registry" | "default";

export type GeneralGetReply = {
  general: GeneralSettings;
  /** Non-empty when HKLM policy `Paths.DefaultFolder` overrides user settings. */
  policy_default_folder?: string;
  /** Non-empty when HKLM policy `Paths.TempDirectory` overrides user settings. */
  policy_temp_directory?: string;
  /** Effective resolved paths (read-only; for display). */
  effective_config_dir?: string;
  effective_temp_dir?: string;
  effective_models_dir?: string;
  /** Branded default: %APPDATA%\\<vendor>\\<app-id>. */
  default_config_dir?: string;
  config_dir_source?: ConfigDirSource;
  /** True when CLI --config-dir or bundled roaming bootstrap owns the path. */
  config_dir_read_only?: boolean;
  /** Absolute path to config_dir/.cloud_storage_key for pmbackup v1. */
  cloudStorageKeyPath?: string;
  /** True when the key file already exists on disk. */
  cloudStorageKeyExists?: boolean;
  /** Directory that contains the running executable. */
  exe_directory?: string;
};

export type GeneralActionReply = {
  cancelled?: boolean;
};

/** Stored `appearance.font_size_extra_pt` that means "use the system message font". */
export const FONT_SIZE_SYSTEM_EXTRA_PT = 2;

export function appliedFontExtraPt(storedExtraPt: number): number {
  const stored = Number.isFinite(storedExtraPt) ? storedExtraPt : FONT_SIZE_SYSTEM_EXTRA_PT;
  return stored - FONT_SIZE_SYSTEM_EXTRA_PT;
}

/** Settings / web chrome px. Baseline matches `global.css` `--pm-cweb-font-size` (14px). */
export function uiFontSizePx(storedExtraPt: number, systemPx = 14): number {
  return systemPx + appliedFontExtraPt(storedExtraPt);
}

export function applyUiFontSize(storedExtraPt: number): void {
  const px = uiFontSizePx(storedExtraPt);
  document.documentElement.style.setProperty("--pm-font-size", `${px}px`);
  document.documentElement.style.setProperty("--pm-font-extra-pt", String(appliedFontExtraPt(storedExtraPt)));
}

export const DEFAULT_GENERAL_SETTINGS: GeneralSettings = {
  display_language: "en",
  theme: 0,
  font_size_extra_pt: 2,
  use_native_editor: true,
  use_mpv_player: true,
  use_native_audio_player: true,
  use_native_3d_viewer: true,
  scite_font_size_pt: 13,
  filetree_show_shell_frames: false,
  register_in_explorer: false,
  default_folder_mode: 0,
  default_folder_path: "",
  temp_directory_path: "",
  models_directory_path: "",
  config_directory_path: "",
};

export function normalizeGeneralSettings(g?: Partial<GeneralSettings>): GeneralSettings {
  const merged = { ...DEFAULT_GENERAL_SETTINGS, ...(g || {}) };
  const scitePt = Number(merged.scite_font_size_pt);
  return {
    ...merged,
    use_native_editor: merged.use_native_editor !== false,
    use_mpv_player: merged.use_mpv_player !== false,
    use_native_audio_player: merged.use_native_audio_player !== false,
    use_native_3d_viewer: merged.use_native_3d_viewer !== false,
    scite_font_size_pt:
      Number.isFinite(scitePt) ? Math.min(36, Math.max(8, Math.round(scitePt))) : 13,
    default_folder_mode: merged.default_folder_mode === 1 ? 1 : 0,
    default_folder_path: merged.default_folder_path || "",
    temp_directory_path: merged.temp_directory_path || "",
    models_directory_path: merged.models_directory_path || "",
    config_directory_path: merged.config_directory_path || "",
  };
}
