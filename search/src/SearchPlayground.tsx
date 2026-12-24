import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";

import { SearchPlaygroundChatCase } from "@/SearchPlaygroundChatCase";
import { SearchPlaygroundInlineCase } from "@/SearchPlaygroundInlineCase";
import type { TypeaheadDebugEntry } from "@/usePlaygroundSearch";

import "@/search.css";

type PlaygroundCaseId = "inline" | "chat";

const PLAYGROUND_CASES: Array<{ id: PlaygroundCaseId; label: string }> = [
  { id: "inline", label: "Inline Collector" },
  { id: "chat", label: "Chat Composer Example" },
];

function readThemeFromUrl(): "light" | "dark" | null {
  if (typeof window === "undefined") return null;
  const param = new URLSearchParams(window.location.search).get("theme");
  if (param === "dark" || param === "light") return param;
  return null;
}

function readCaseFromUrl(): PlaygroundCaseId | null {
  if (typeof window === "undefined") return null;
  const param = new URLSearchParams(window.location.search).get("case");
  if (param === "inline" || param === "chat") return param;
  return null;
}

function readInitialTheme(): "light" | "dark" {
  const fromUrl = readThemeFromUrl();
  if (fromUrl) return fromUrl;
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

function readInitialCase(): PlaygroundCaseId {
  return readCaseFromUrl() ?? "inline";
}

export function SearchPlayground() {
  const [theme] = useState<"light" | "dark">(readInitialTheme);
  const [activeCase, setActiveCase] = useState<PlaygroundCaseId>(readInitialCase);
  const [typeaheadDebugLog, setTypeaheadDebugLog] = useState<TypeaheadDebugEntry[]>([]);

  useEffect(() => {
    const cls = `xblox-theme-${theme}` as const;
    document.documentElement.classList.add(cls);
    return () => document.documentElement.classList.remove(cls);
  }, [theme]);

  const appendDebugEntry = useCallback((entry: TypeaheadDebugEntry) => {
    setTypeaheadDebugLog((previous) => [entry, ...previous].slice(0, 16));
  }, []);

  return (
    <main
      id="search-playground-root"
      className={`xblox-app xblox-theme-${theme} pm-search-app xblox-app--standalone search-app--standalone search-app--playground`}
    >
      <div className="pm-search-shell">
        <header className="search-playground-banner">
          <div>
            <strong>Search playground</strong>
            <span className="search-playground-badge">mock host</span>
            <p className="search-playground-copy">
              Dev-only surface with mocked RPC + streamed search events. Switch cases to test inline collect vs
              external chat-composer embedding.
            </p>
          </div>
          <Link to="/" className="search-playground-link">
            Production search
          </Link>
        </header>

        <div className="search-playground-cases" role="tablist" aria-label="Playground cases">
          {PLAYGROUND_CASES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={activeCase === item.id}
              className={`search-playground-case-tab ${activeCase === item.id ? "search-playground-case-tab--active" : ""}`}
              onClick={() => setActiveCase(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {activeCase === "inline" ? (
          <SearchPlaygroundInlineCase theme={theme} onDebugEntry={appendDebugEntry} />
        ) : (
          <SearchPlaygroundChatCase theme={theme} onDebugEntry={appendDebugEntry} />
        )}

        <aside className="search-playground-debug" aria-label="Typeahead debug">
          <div className="search-playground-debug-head">
            <strong>Typeahead debug</strong>
            <span className="search-playground-debug-copy">Enter selections (newest first)</span>
            {typeaheadDebugLog.length ? (
              <button
                type="button"
                className="search-playground-debug-clear"
                onClick={() => setTypeaheadDebugLog([])}
              >
                Clear
              </button>
            ) : null}
          </div>
          {typeaheadDebugLog.length === 0 ? (
            <p className="search-playground-debug-empty">Press Enter on a result to collect it as an inline pill.</p>
          ) : (
            <ul className="search-playground-debug-list">
              {typeaheadDebugLog.map((entry, logIndex) => (
                <li key={`${entry.at}-${entry.index}-${logIndex}`} className="search-playground-debug-item">
                  <div className="search-playground-debug-item-head">
                    <span className="search-playground-debug-time">{entry.at}</span>
                    <span className="search-playground-debug-index">#{entry.index}</span>
                    <span className="search-playground-debug-title">
                      {entry.hit.title || entry.hit.path || "(untitled)"}
                    </span>
                  </div>
                  <dl className="search-playground-debug-meta">
                    {entry.hit.path ? (
                      <>
                        <dt>path</dt>
                        <dd>{entry.hit.path}</dd>
                      </>
                    ) : null}
                    {entry.hit.source ? (
                      <>
                        <dt>source</dt>
                        <dd>{entry.hit.source}</dd>
                      </>
                    ) : null}
                    {entry.hit.snippet ? (
                      <>
                        <dt>snippet</dt>
                        <dd>{entry.hit.snippet}</dd>
                      </>
                    ) : null}
                    {typeof entry.hit.line === "number" ? (
                      <>
                        <dt>line</dt>
                        <dd>{entry.hit.line}{typeof entry.hit.column === "number" ? `:${entry.hit.column}` : ""}</dd>
                      </>
                    ) : null}
                  </dl>
                  <pre className="search-playground-debug-json">{JSON.stringify(entry.hit, null, 2)}</pre>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </main>
  );
}
