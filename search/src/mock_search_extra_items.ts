import { FileCode, FileText, FolderOpen, Sparkles, Terminal } from "lucide-react";

import type { SearchExtraItemsConfig } from "@pm/shared/search/searchExtraItems";

/** Pre-sorted playground rows for `#` trigger demos in the inline collector. */
export const PLAYGROUND_EXTRA_ITEMS: SearchExtraItemsConfig[] = [
  {
    trigger: "#",
    minQueryLength: 0,
    items: [
      {
        id: "cmd-rebuild",
        kind: "command",
        label: "Rebuild search index",
        description: "apps/shared/search",
        icon: Terminal,
        iconColor: "#a78bfa",
        payload: { action: "rebuild-index" },
      },
      {
        id: "cmd-summarize",
        kind: "command",
        label: "Summarize selection",
        description: "AI · workspace context",
        icon: Sparkles,
        iconColor: "#f472b6",
        payload: { action: "summarize" },
      },
      {
        id: "folder-src",
        kind: "folder",
        label: "src",
        description: "apps/search/src",
        icon: FolderOpen,
        iconColor: "#60a5fa",
        payload: { path: "apps/search/src" },
      },
    ],
  },
];

/** Pinned `@` references for the chat composer example (show before/atop streamed search hits). */
export const CHAT_AT_EXTRA_ITEMS: SearchExtraItemsConfig[] = [
  {
    trigger: "@",
    minQueryLength: 0,
    items: [
      {
        id: "at-search-widget",
        kind: "file",
        label: "SearchWidget.tsx",
        description: "apps/shared/search",
        icon: FileCode,
        iconColor: "#3b82f6",
        payload: { path: "apps/shared/search/SearchWidget.tsx" },
      },
      {
        id: "at-search-readme",
        kind: "file",
        label: "README.md",
        description: "apps/shared/search",
        icon: FileText,
        iconColor: "#f59e0b",
        payload: { path: "apps/shared/search/README.md" },
      },
      {
        id: "at-search-shared",
        kind: "folder",
        label: "search",
        description: "apps/shared/search",
        icon: FolderOpen,
        iconColor: "#60a5fa",
        payload: { path: "apps/shared/search" },
      },
      {
        id: "at-playground",
        kind: "file",
        label: "SearchPlayground.tsx",
        description: "apps/search/src",
        icon: FileCode,
        iconColor: "#3b82f6",
        payload: { path: "apps/search/src/SearchPlayground.tsx" },
      },
    ],
  },
];
