import {
  DEFAULT_SEARCH_DOMAINS,
  type SearchConfigDomains,
  type SearchOptionsValue,
} from "@pm/shared/search/searchOptionsModel";
import type { SearchHit } from "@pm/shared/search/SearchResults";

/** Synthetic workspace root used by the playground mock host. */
export const MOCK_WORKSPACE = "C:\\Users\\demo\\pixlwiz";

export const MOCK_ADAPTERS = [
  { id: "auto", label: "Auto" },
  { id: "ripgrep", label: "Ripgrep" },
  { id: "vector-local", label: "Vector (local)" },
];

export const MOCK_STORES = [
  { path: `${MOCK_WORKSPACE}\\.pm-search\\vector`, ok: true },
  { path: `${MOCK_WORKSPACE}\\.pm-search\\fingerprint`, ok: true },
];

export const MOCK_DOMAINS: SearchConfigDomains = {
  ...DEFAULT_SEARCH_DOMAINS,
};

export type MockSearchCatalogEntry = SearchHit & {
  /** Search modes that can surface this hit (name / grep / fingerprint). */
  modes: string[];
  /** Backends that can surface this hit (exact / vector / fingerprint). */
  backends: string[];
  /** Content filters that include this hit; use "any" for universal. */
  contents: string[];
  /** Filename / title terms for `name` mode. */
  nameTerms: string[];
  /** Body / snippet terms for `grep` mode. */
  textTerms: string[];
  /** Semantic-ish terms for `fingerprint` mode. */
  fingerprintTerms: string[];
};

function codeHit(
  partial: Omit<MockSearchCatalogEntry, "contentType" | "source" | "contents"> & {
    source?: string;
    contents?: string[];
  },
): MockSearchCatalogEntry {
  return {
    contentType: "code",
    source: partial.source ?? "grep",
    ...partial,
    contents: partial.contents ?? ["any", "code"],
  };
}

function docHit(
  partial: Omit<MockSearchCatalogEntry, "contentType" | "source" | "contents"> & {
    source?: string;
    contents?: string[];
  },
): MockSearchCatalogEntry {
  return {
    contentType: "document",
    source: partial.source ?? "grep",
    ...partial,
    contents: partial.contents ?? ["any", "document"],
  };
}

function imageHit(
  partial: Omit<MockSearchCatalogEntry, "contentType" | "source" | "contents"> & {
    source?: string;
    contents?: string[];
  },
): MockSearchCatalogEntry {
  return {
    contentType: "image",
    source: partial.source ?? "exact",
    ...partial,
    contents: partial.contents ?? ["any", "image"],
  };
}

function officeHit(
  partial: Omit<MockSearchCatalogEntry, "contentType" | "source" | "contents"> & {
    source?: string;
    contents?: string[];
  },
): MockSearchCatalogEntry {
  return {
    contentType: "office",
    source: partial.source ?? "vector",
    ...partial,
    contents: partial.contents ?? ["any", "office"],
  };
}

/**
 * Full catalog covering every search domain preset:
 * modes (name, grep, fingerprint), backends (exact, vector, fingerprint),
 * contents (any, code, document, image, office), plus filename + text hits.
 */
export const MOCK_SEARCH_CATALOG: MockSearchCatalogEntry[] = [
  // --- filename / name mode ---
  {
    path: `${MOCK_WORKSPACE}\\src\\SearchApp.tsx`,
    title: "SearchApp.tsx",
    source: "exact",
    score: 1,
    modes: ["name"],
    backends: ["exact"],
    contents: ["any", "code"],
    nameTerms: ["searchapp", "search", "app"],
    textTerms: ["SearchWidget", "startSearch", "hostBridge"],
    fingerprintTerms: ["main search container", "host wiring"],
  },
  {
    path: `${MOCK_WORKSPACE}\\src\\router.tsx`,
    title: "router.tsx",
    source: "exact",
    score: 0.98,
    modes: ["name"],
    backends: ["exact"],
    contents: ["any", "code"],
    nameTerms: ["router", "route"],
    textTerms: ["createRouter", "createRoute", "playground"],
    fingerprintTerms: ["tanstack router setup"],
  },
  {
    path: `${MOCK_WORKSPACE}\\src\\mock_search_data.ts`,
    title: "mock_search_data.ts",
    source: "exact",
    score: 0.97,
    modes: ["name"],
    backends: ["exact"],
    contents: ["any", "code"],
    nameTerms: ["mock", "search", "data"],
    textTerms: ["MOCK_SEARCH_CATALOG", "filterMockHits"],
    fingerprintTerms: ["playground fixture data"],
  },
  {
    path: `${MOCK_WORKSPACE}\\assets\\logo.png`,
    title: "logo.png",
    source: "exact",
    score: 0.95,
    mtimeMs: Date.now() - 86_400_000,
    modes: ["name"],
    backends: ["exact", "fingerprint"],
    contents: ["any", "image"],
    nameTerms: ["logo", "png"],
    textTerms: [],
    fingerprintTerms: ["brand mark", "app icon"],
  },
  {
    path: `${MOCK_WORKSPACE}\\apps\\shared\\search`,
    title: "search",
    source: "exact",
    score: 0.94,
    contentType: "inode/directory",
    modes: ["name"],
    backends: ["exact"],
    contents: ["any"],
    nameTerms: ["search", "shared"],
    textTerms: [],
    fingerprintTerms: ["shared search module folder"],
  },

  // --- text / grep mode (code) ---
  codeHit({
    path: `${MOCK_WORKSPACE}\\src\\SearchApp.tsx`,
    title: "SearchApp.tsx",
    line: 719,
    column: 5,
    snippet: "const reply = await callSearchStart(pm.host.rpc, {",
    score: 0.92,
    modes: ["grep"],
    backends: ["exact"],
    nameTerms: ["searchapp"],
    textTerms: ["callsearchstart", "searchstart", "host.rpc"],
    fingerprintTerms: ["submit search to native host"],
  }),
  codeHit({
    path: `${MOCK_WORKSPACE}\\src\\SearchPlayground.tsx`,
    title: "SearchPlayground.tsx",
    line: 48,
    column: 14,
    snippet: 'preset="minimal"',
    score: 0.9,
    modes: ["grep", "name"],
    backends: ["exact"],
    nameTerms: ["searchplayground", "playground"],
    textTerms: ["minimal", "mock", "playground"],
    fingerprintTerms: ["dev-only search surface"],
  }),
  codeHit({
    path: `${MOCK_WORKSPACE}\\apps\\shared\\search\\SearchWidget.tsx`,
    title: "SearchWidget.tsx",
    line: 27,
    column: 7,
    snippet: "const SEARCH_WIDGET_PRESETS: Record<SearchWidgetPreset, SearchWidgetFeatures> = {",
    score: 0.88,
    modes: ["grep"],
    backends: ["exact", "vector"],
    nameTerms: ["searchwidget", "widget"],
    textTerms: ["preset", "full", "compact", "minimal"],
    fingerprintTerms: ["search UI presets"],
  }),

  // --- document content ---
  docHit({
    path: `${MOCK_WORKSPACE}\\docs\\README.md`,
    title: "README.md",
    line: 12,
    column: 1,
    snippet: "## Search presets: full, compact, minimal",
    score: 0.86,
    modes: ["grep", "name"],
    backends: ["exact", "vector"],
    nameTerms: ["readme", "md"],
    textTerms: ["search", "preset", "minimal", "full", "compact"],
    fingerprintTerms: ["search widget documentation"],
  }),
  docHit({
    path: `${MOCK_WORKSPACE}\\docs\\design-spec.pdf`,
    title: "design-spec.pdf",
    line: 4,
    column: 1,
    snippet: "Filename search should rank exact path matches first.",
    score: 0.74,
    modes: ["grep", "fingerprint"],
    backends: ["vector", "fingerprint"],
    contents: ["any", "document"],
    nameTerms: ["design", "spec", "pdf"],
    textTerms: ["filename", "search", "path"],
    fingerprintTerms: ["design requirements for search ranking"],
  }),

  // --- image content ---
  imageHit({
    path: `${MOCK_WORKSPACE}\\assets\\screenshot-ui.png`,
    title: "screenshot-ui.png",
    snippet: "UI screenshot with search results panel",
    score: 0.7,
    modes: ["fingerprint", "name"],
    backends: ["fingerprint", "vector"],
    nameTerms: ["screenshot", "ui", "png"],
    textTerms: ["search", "results"],
    fingerprintTerms: ["search results screenshot", "ui mock"],
  }),

  // --- office content ---
  officeHit({
    path: `${MOCK_WORKSPACE}\\data\\report.docx`,
    title: "report.docx",
    line: 2,
    column: 1,
    snippet: "Quarterly text search throughput increased after vector indexing.",
    score: 0.68,
    modes: ["grep", "fingerprint"],
    backends: ["vector", "fingerprint"],
    nameTerms: ["report", "docx"],
    textTerms: ["text search", "vector", "indexing"],
    fingerprintTerms: ["office document about search performance"],
  }),
  officeHit({
    path: `${MOCK_WORKSPACE}\\data\\budget.xlsx`,
    title: "budget.xlsx",
    line: 8,
    column: 3,
    snippet: "Line item: fingerprint adapter license",
    score: 0.62,
    modes: ["grep", "name"],
    backends: ["exact", "vector"],
    nameTerms: ["budget", "xlsx"],
    textTerms: ["fingerprint", "adapter"],
    fingerprintTerms: ["spreadsheet budget row"],
  }),

  // --- fingerprint / semantic mode ---
  {
    path: `${MOCK_WORKSPACE}\\src\\SearchApp.tsx`,
    title: "SearchApp.tsx",
    snippet: "Host bridge streams hit events while indexing runs in the background.",
    score: 0.81,
    contentType: "code",
    source: "fingerprint",
    modes: ["fingerprint"],
    backends: ["fingerprint", "vector"],
    contents: ["any", "code"],
    nameTerms: ["searchapp"],
    textTerms: ["host", "bridge", "stream"],
    fingerprintTerms: ["native host integration", "streaming search hits"],
  },
  {
    path: `${MOCK_WORKSPACE}\\docs\\README.md`,
    title: "README.md",
    snippet: "Use playground route to exercise filename and text search without native host.",
    score: 0.79,
    contentType: "document",
    source: "vector",
    modes: ["fingerprint"],
    backends: ["vector", "fingerprint"],
    contents: ["any", "document"],
    nameTerms: ["readme"],
    textTerms: ["playground", "filename", "text"],
    fingerprintTerms: ["offline dev workflow for search"],
  },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function termMatches(
  term: string,
  query: string,
  options: Pick<SearchOptionsValue, "regex" | "caseSensitive" | "wholeWord">,
): boolean {
  const hay = options.caseSensitive ? term : term.toLowerCase();
  const needle = options.caseSensitive ? query : query.toLowerCase();
  if (!needle) return true;
  if (options.regex) {
    try {
      const flags = options.caseSensitive ? "" : "i";
      const pattern = options.wholeWord ? `\\b${query}\\b` : query;
      return new RegExp(pattern, flags).test(hay);
    } catch {
      return hay.includes(needle);
    }
  }
  if (options.wholeWord) {
    const re = new RegExp(`\\b${escapeRegex(needle)}\\b`, options.caseSensitive ? "" : "i");
    return re.test(hay);
  }
  return hay.includes(needle);
}

function intersects(selected: string[], allowed: string[]): boolean {
  if (!selected.length) return true;
  return selected.some((value) => allowed.includes(value));
}

function contentMatches(selected: string[], hitContents: string[]): boolean {
  if (!selected.length) return true;
  if (selected.includes("any")) return true;
  return selected.some((value) => hitContents.includes(value));
}

function modeTerms(entry: MockSearchCatalogEntry, mode: string): string[] {
  if (mode === "name") return entry.nameTerms;
  if (mode === "grep") return entry.textTerms;
  if (mode === "fingerprint") return entry.fingerprintTerms;
  return [];
}

function entryMatchesQuery(
  entry: MockSearchCatalogEntry,
  query: string,
  options: Pick<SearchOptionsValue, "modes" | "backends" | "contents" | "regex" | "caseSensitive" | "wholeWord">,
): boolean {
  if (!intersects(options.modes, entry.modes)) return false;
  if (!intersects(options.backends, entry.backends)) return false;
  if (!contentMatches(options.contents, entry.contents)) return false;
  if (!query.trim()) return true;

  const activeModes = options.modes.length ? options.modes : entry.modes;
  return activeModes.some((mode) => {
    const terms = modeTerms(entry, mode);
    if (!terms.length) return false;
    return terms.some((term) => termMatches(term, query, options));
  });
}

export function filterMockHits(
  query: string,
  options: Pick<
    SearchOptionsValue,
    "modes" | "backends" | "contents" | "regex" | "caseSensitive" | "wholeWord" | "sort"
  >,
): SearchHit[] {
  const matches = MOCK_SEARCH_CATALOG.filter((entry) => entryMatchesQuery(entry, query, options));
  const hits = matches.map(({ modes: _m, backends: _b, contents: _c, nameTerms: _n, textTerms: _t, fingerprintTerms: _f, ...hit }) => hit);

  const sort = options.sort ?? "path";
  hits.sort((a, b) => {
    if (sort === "score") return (b.score ?? 0) - (a.score ?? 0);
    if (sort === "name") return String(a.title || a.path).localeCompare(String(b.title || b.path));
    if (sort === "mtime_desc") return (b.mtimeMs ?? 0) - (a.mtimeMs ?? 0);
    if (sort === "mtime_asc") return (a.mtimeMs ?? 0) - (b.mtimeMs ?? 0);
    if (sort === "none") return 0;
    return String(a.path).localeCompare(String(b.path));
  });

  return hits;
}

/** Quick-reference queries that exercise each search mode in the playground. */
export const MOCK_PLAYGROUND_HINTS = [
  { label: "Filename", query: "router", modes: ["name"] as string[] },
  { label: "Text / grep", query: "preset", modes: ["grep"] as string[] },
  { label: "Fingerprint", query: "host integration", modes: ["fingerprint"] as string[] },
  { label: "Image", query: "logo", contents: ["image"] as string[] },
  { label: "Office", query: "fingerprint", contents: ["office"] as string[] },
];
