import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { formatT } from "@/i18n/I18nContext";
import type { Translation } from "@pm/shared/i18n/types";
import { parseActivity, type ActivityEvent } from "./serviceController";

function matches(event: ActivityEvent, filter: "all" | "warn" | "error", query: string): boolean {
  if (filter === "warn" && event.severity === "info") return false;
  if (filter === "error" && event.severity !== "error") return false;
  if (!query) return true;
  return event.message.toLowerCase().includes(query.toLowerCase());
}

export function ServiceActivity({
  tr,
  output,
}: {
  tr: Translation;
  output: string;
}) {
  const [filter, setFilter] = useState<"all" | "warn" | "error">("all");
  const [query, setQuery] = useState("");
  const [paused, setPaused] = useState(false);
  const [frozen, setFrozen] = useState(output);
  const [older, setOlder] = useState(false);
  const source = paused ? frozen : output;
  const events = useMemo(() => parseActivity(source), [source]);
  const visible = events.filter((event) => matches(event, filter, query) && (older || event.session === "current"));
  const hasOlder = events.some((event) => event.session === "previous");

  function togglePause() {
    setPaused((prev) => {
      if (!prev) setFrozen(output);
      return !prev;
    });
  }

  async function copyVisible() {
    const text = visible.map((event) => `${event.time} ${event.message}${event.count > 1 ? ` ×${event.count}` : ""}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* the host may refuse the clipboard; the selection still works */
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {(["all", "warn", "error"] as const).map((item) => (
          <button
            key={item}
            type="button"
            className={cn(
              "btn h-8 px-2.5 text-xs",
              filter === item && "pm-btn-segment-on",
            )}
            aria-pressed={filter === item}
            onClick={() => setFilter(item)}
          >
            {item === "all" ? tr.svcActivityAll : item === "warn" ? tr.svcActivityWarn : tr.svcActivityError}
          </button>
        ))}
        <input
          className="pm-custom-editor-search h-8 w-[11rem] flex-none"
          value={query}
          placeholder={tr.svcSearch}
          aria-label={tr.svcSearch}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button
          type="button"
          className={cn("btn h-8 px-2.5 text-xs", paused && "pm-btn-segment-on")}
          aria-pressed={paused}
          onClick={togglePause}
        >
          {tr.svcPause}
        </button>
        <button type="button" className="btn h-8 px-2.5 text-xs" onClick={() => void copyVisible()}>
          {tr.svcCopy}
        </button>
      </div>
      <div className="pm-svc-events min-h-0 flex-1" role="log" aria-live={paused ? "off" : "polite"}>
        {visible.length ? visible.map((event, index) => (
          <p key={`${event.session}-${index}-${event.message}`} className={`is-${event.severity}`}>
            {event.time ? <time>{event.time}</time> : <time />}
            <span>
              {event.message === "[pairing image omitted]" ? tr.svcPairingOmitted : event.message}
              {event.count > 1 ? <em>{formatT(tr.svcRepeated, event.count)}</em> : null}
            </span>
          </p>
        )) : <p className="is-empty">{tr.svcNoActivity}</p>}
      </div>
      {hasOlder ? (
        <button type="button" className="pm-svc-fold-toggle self-start" aria-expanded={older} onClick={() => setOlder((prev) => !prev)}>
          {tr.svcPreviousSession}
        </button>
      ) : null}
    </div>
  );
}