export type WorkbenchChromeSlot = {
  always_restore: boolean;
  show_ribbon: boolean;
  ribbon_small_icons: boolean;
  ribbon_show_labels: boolean;
  ribbon_show_groups: boolean;
  show_status_bar: boolean;
  show_main_menu: boolean;
  pv_filetree: boolean;
  pv_queue: boolean;
  pv_log: boolean;
  pv_chat: boolean;
  pv_centre_chat: boolean;
  /** Tabbed file viewer; last open tabs and pinned state are restored on launch. */
  tabs_enabled: boolean;
  /** Grow the window when opening panels instead of shrinking the centre view. */
  auto_grow: boolean;
};

export type WorkbenchSettings = {
  main: WorkbenchChromeSlot;
  chat: WorkbenchChromeSlot;
  viewer: WorkbenchChromeSlot;
  filemanager: WorkbenchChromeSlot;
};

export type WorkbenchGetReply = {
  main: WorkbenchChromeSlot;
  chat: WorkbenchChromeSlot;
  viewer: WorkbenchChromeSlot;
  filemanager: WorkbenchChromeSlot;
  /** The slot that will be used when launching without --ui-preset (persisted ui.workbench). */
  default_slot?: "main" | "chat" | "viewer" | "filemanager";
  /** Play finish/error/selected notification sounds (workbench.sound_notifications_enabled). */
  sound_notifications_enabled?: boolean;
};

export const DEFAULT_WORKBENCH_CHROME_SLOT: WorkbenchChromeSlot = {
  always_restore: false,
  show_ribbon: true,
  ribbon_small_icons: false,
  ribbon_show_labels: true,
  ribbon_show_groups: true,
  show_status_bar: true,
  show_main_menu: false,
  pv_filetree: true,
  pv_queue: true,
  pv_log: true,
  pv_chat: false,
  pv_centre_chat: false,
  tabs_enabled: false,
  auto_grow: true,
};

export const DEFAULT_WORKBENCH_SETTINGS: WorkbenchSettings = {
  main: { ...DEFAULT_WORKBENCH_CHROME_SLOT },
  chat: {
    ...DEFAULT_WORKBENCH_CHROME_SLOT,
    show_main_menu: false,
    show_status_bar: false,
    pv_queue: false,
    pv_log: false,
    pv_centre_chat: true,
  },
  viewer: {
    ...DEFAULT_WORKBENCH_CHROME_SLOT,
    pv_filetree: false,
    pv_queue: false,
    pv_log: false,
  },
  filemanager: {
    ...DEFAULT_WORKBENCH_CHROME_SLOT,
    show_main_menu: false,
    pv_filetree: true,
    pv_queue: false,
    pv_log: false,
    pv_chat: false,
  },
};

export function normalizeWorkbenchSlot(
  s?: Partial<WorkbenchChromeSlot>,
  defaults?: WorkbenchChromeSlot,
): WorkbenchChromeSlot {
  const base = defaults ?? DEFAULT_WORKBENCH_CHROME_SLOT;
  return {
    ...base,
    ...(s ?? {}),
  };
}

export function normalizeWorkbenchSettings(w?: Partial<WorkbenchGetReply>): WorkbenchSettings {
  return {
    main: normalizeWorkbenchSlot(w?.main, DEFAULT_WORKBENCH_SETTINGS.main),
    chat: normalizeWorkbenchSlot(w?.chat, DEFAULT_WORKBENCH_SETTINGS.chat),
    viewer: normalizeWorkbenchSlot(w?.viewer, DEFAULT_WORKBENCH_SETTINGS.viewer),
    filemanager: normalizeWorkbenchSlot(w?.filemanager, DEFAULT_WORKBENCH_SETTINGS.filemanager),
  };
}
