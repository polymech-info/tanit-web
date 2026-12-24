export type SearchSort =
  | "none"
  | "path"
  | "name"
  | "score"
  | "mtime_desc"
  | "mtime_asc"
  | "relevance";

export type SearchOptionsValue = {
  query: string;
  inputsText: string;
  indexDirsText: string;
  adapter: string;
  fingerprint: string;
  contents: string[];
  modes: string[];
  backends: string[];
  sort: SearchSort;
  headLimit: number;
  offset: number;
  includeDetail: "none" | "line" | "page";
  regex: boolean;
  caseSensitive: boolean;
  wholeWord: boolean;
};

export type SearchConfigDomains = {
  contents: string[];
  modes: string[];
  backends: string[];
  sorts: SearchSort[];
};

export const DEFAULT_SEARCH_DOMAINS: SearchConfigDomains = {
  contents: ["any", "code", "document", "image", "office"],
  modes: ["name", "grep", "fingerprint"],
  backends: ["exact", "vector", "fingerprint"],
  sorts: ["path", "name", "score", "mtime_desc", "mtime_asc", "none"],
};

export const DEFAULT_SEARCH_OPTIONS: SearchOptionsValue = {
  query: "",
  inputsText: "",
  indexDirsText: "",
  adapter: "",
  fingerprint: "cheap",
  contents: ["any"],
  modes: ["name", "grep"],
  backends: ["exact"],
  sort: "path",
  headLimit: 200,
  offset: 0,
  includeDetail: "none",
  regex: false,
  caseSensitive: false,
  wholeWord: false,
};

/** Filename / path match only — used by chat `@` typeahead and the search overlay popup. */
export const FILE_NAME_SEARCH_OPTIONS: SearchOptionsValue = {
  ...DEFAULT_SEARCH_OPTIONS,
  modes: ["name"],
  backends: ["exact"],
  contents: ["any"],
};

export function parseMultilineList(text: string): string[] {
  return text
    .split(/\r?\n|,/g)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export function toggleListValue(
  current: string[],
  value: string,
  enabled: boolean,
): string[] {
  if (enabled) {
    return current.includes(value) ? current : [...current, value];
  }
  return current.filter((item) => item !== value);
}
