import type { TablerIconOption } from "../customCommands/types";

/** Tabler filled icons commonly used on the own-ribbon (matches C++ defaults / aliases). */
export const RIBBON_SUGGESTED_TABLER_ICONS = [
  "settings",
  "message-circle",
  "player-play",
  "player-pause",
  "player-track-next",
  "player-stop",
  "layout-navbar",
  "layout-sidebar",
  "layout-bottom",
  "layout-right",
  "layout",
  "home",
  "resize",
  "theme",
  "rotate-clockwise",
  "search",
  "photo",
  "sparkles",
  "folder",
  "folder-open",
  "file",
  "file-text",
  "files",
  "archive",
  "video",
  "microphone",
  "palette",
  "wand",
  "refresh",
  "download",
  "upload",
  "trash",
  "bookmark",
  "moon",
  "stack-2",
  "tags",
  "plus",
  "x",
  "external-link",
  "copy",
  "camera",
  "volume",
  "crop-1-1",
  "zoom-in",
  "zoom-out",
] as const;

export const ICON_PAGE_SIZE = 96;

const CATEGORY_LABELS: Record<string, string> = {
  layout: "Layout",
  player: "Playback",
  file: "Files",
  folder: "Folders",
  arrow: "Arrows",
  arrows: "Arrows",
  brand: "Brands",
  chart: "Charts",
  device: "Devices",
  photo: "Photos",
  video: "Video",
  camera: "Camera",
  message: "Messages",
  mail: "Mail",
  cloud: "Cloud",
  database: "Data",
  settings: "Settings",
  tool: "Tools",
  tools: "Tools",
  world: "Maps",
  map: "Maps",
  user: "Users",
  users: "Users",
  building: "Buildings",
  home: "Home",
  heart: "Symbols",
  star: "Symbols",
  tag: "Tags",
  tags: "Tags",
  bell: "Alerts",
  lock: "Security",
  key: "Security",
  credit: "Finance",
  coin: "Finance",
  shopping: "Commerce",
  truck: "Transport",
  plane: "Transport",
  medical: "Health",
  school: "Education",
  book: "Education",
};

export function sortTablerIconNames(names: string[]): string[] {
  return [...names].sort((a, b) => a.localeCompare(b));
}

export function filterTablerIconNames(names: string[], query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return sortTablerIconNames(names.filter((name) => name.includes(q))).sort((a, b) => {
    const aStarts = a.startsWith(q);
    const bStarts = b.startsWith(q);
    if (aStarts !== bStarts) return aStarts ? -1 : 1;
    return a.localeCompare(b);
  });
}

function iconCategoryKey(name: string): string {
  const dash = name.indexOf("-");
  return dash > 0 ? name.slice(0, dash) : name;
}

function iconCategoryLabel(key: string): string {
  return CATEGORY_LABELS[key] || key.charAt(0).toUpperCase() + key.slice(1);
}

export type IconPickerSection = {
  id: string;
  label: string;
  names: string[];
};

/** Group a page of icon names by their first name segment (layout-*, player-*, …). */
export function groupIconNamesByCategory(names: string[]): IconPickerSection[] {
  const buckets = new Map<string, string[]>();
  for (const name of names) {
    const key = iconCategoryKey(name);
    const list = buckets.get(key) ?? [];
    list.push(name);
    buckets.set(key, list);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, list]) => ({
      id: key,
      label: iconCategoryLabel(key),
      names: sortTablerIconNames(list),
    }));
}

export type IconPickerView = {
  sections: IconPickerSection[];
  pageIndex: number;
  pageCount: number;
  totalCount: number;
  isSearch: boolean;
};

export function buildIconPickerView(
  icons: TablerIconOption[],
  query: string,
  pageIndex: number,
): IconPickerView {
  const allNames = sortTablerIconNames(icons.map((icon) => icon.name));
  const totalCount = allNames.length;
  const normalizedQuery = query.trim().toLowerCase();
  const byName = new Set(allNames);

  if (normalizedQuery) {
    const matches = filterTablerIconNames(allNames, normalizedQuery);
    const pageCount = Math.max(1, Math.ceil(matches.length / ICON_PAGE_SIZE));
    const safePage = Math.min(Math.max(0, pageIndex), pageCount - 1);
    const start = safePage * ICON_PAGE_SIZE;
    const pageNames = matches.slice(start, start + ICON_PAGE_SIZE);
    return {
      sections: groupIconNamesByCategory(pageNames),
      pageIndex: safePage,
      pageCount,
      totalCount: matches.length,
      isSearch: true,
    };
  }

  const suggested = RIBBON_SUGGESTED_TABLER_ICONS.filter((name) => byName.has(name));
  const suggestedSet = new Set<string>(suggested);
  const browsePool = allNames.filter((name) => !suggestedSet.has(name));
  const browsePageCount = Math.max(1, Math.ceil(browsePool.length / ICON_PAGE_SIZE));
  const pageCount = 1 + browsePageCount;
  const safePage = Math.min(Math.max(0, pageIndex), pageCount - 1);

  if (safePage === 0) {
    return {
      sections: suggested.length ? [{ id: "ribbon", label: "", names: [...suggested] }] : [],
      pageIndex: 0,
      pageCount,
      totalCount,
      isSearch: false,
    };
  }

  const browsePage = safePage - 1;
  const start = browsePage * ICON_PAGE_SIZE;
  const pageNames = browsePool.slice(start, start + ICON_PAGE_SIZE);
  return {
    sections: groupIconNamesByCategory(pageNames),
    pageIndex: safePage,
    pageCount,
    totalCount,
    isSearch: false,
  };
}
