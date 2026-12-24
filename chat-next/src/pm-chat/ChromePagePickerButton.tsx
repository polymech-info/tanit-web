import { useEffect, useRef, useState } from "react";

import { isChromeChatHost, postToChromeHost } from "./chatHost";

const MODES = [
  { id: "selector", label: "Selector", title: "Add the element to the chat" },
  { id: "html", label: "HTML", title: "Cleaned HTML" },
  { id: "markdown", label: "Markdown", title: "Add the element markdown to the chat" },
  { id: "screenshot", label: "Screenshot", title: "Save the element as an image and add it to the chat" },
  { id: "speak", label: "Speak", title: "Speak the element with the default voice" },
] as const;

function PointerIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 3l7.5 17 2.2-6.3L20 11.5z" />
      <path d="M15 15l5 5" />
    </svg>
  );
}

/** Chrome side panel only. Arms an element picker on the open page and copies the chosen form. */
export function ChromePagePickerButton() {
  const [open, setOpen] = useState(false);
  const [armed, setArmed] = useState<string | null>(null);
  const [hint, setHint] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (ev: MouseEvent) => {
      if (!rootRef.current?.contains(ev.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  if (!isChromeChatHost()) return null;

  const choose = (mode: string) => {
    setOpen(false);
    setHint("");
    void postToChromeHost({ kind: "armPagePicker", mode }).then((raw) => {
      const reply = raw as { ok?: boolean; error?: string } | undefined;
      if (reply?.ok) {
        setArmed(mode);
        return;
      }
      setArmed(null);
      const error = reply?.error || "Picker did not start";
      console.warn("[tanit-chrome] page picker", error);
      setHint(error);
    }).catch((error: unknown) => {
      setArmed(null);
      const message = error instanceof Error ? error.message : "Picker did not start";
      console.warn("[tanit-chrome] page picker", message);
      setHint(message);
    });
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        id="pm-page-picker"
        className={`pm-icon-btn${armed ? " text-violet-600 dark:text-violet-300" : ""}`}
        title={hint || "Pick an element on the page and copy it"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="sr-only">Pick page element</span>
        <PointerIcon />
      </button>
      {open ? (
        <div className="absolute bottom-full left-0 z-30 mb-1 min-w-[9.5rem] rounded-md border border-slate-200 bg-white py-1 shadow-md dark:border-slate-700 dark:bg-slate-900">
          {MODES.map((item) => (
            <button
              key={item.id}
              type="button"
              title={item.title}
              className="block w-full px-2.5 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              onClick={() => choose(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
