// xblox-property-contrib.tsx
//
// Block-aware property panel contributions.
//
// Registry pattern
// ────────────────
// Each ContribAction declares:
//   • matches(kind)  — whether it applies to a given block kind
//   • label / title  — toolbar button text
//   • renderDialog() — returns a React node (dialog) when the button is clicked;
//                      called with the block, onPatch, and a close() callback
//
// Adding a new contrib = push one entry to CONTRIB_ACTIONS. Zero changes needed
// in the property panel itself.
//
// Exports
// ───────
//   EditableEnumInput    — free-text input with a suggestion drop-down (used by
//                          the generic native param renderer for editable_select)
//   BlockContribToolbar  — toolbar row + active dialog; drop into any panel

import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import { ClipboardPaste, FileJson } from "lucide-react";
import type { XbloxBlock } from "./BlockModel";

// ── Shared style token (mirrors the panel's inputStyle) ───────────────────────

const inputStyle: CSSProperties = {
  border: "1px solid var(--xblox-soft-border, #334155)",
  borderRadius: 6,
  background: "var(--xblox-input-bg, #020617)",
  color: "color-mix(in srgb, var(--xblox-text, #d7dee9) 78%, transparent)",
  fontSize: "0.82rem",
  fontWeight: 400,
  lineHeight: 1.25,
  padding: "4px 6px",
};

// ── EditableEnumInput — free-text input with preset suggestions ───────────────
//
// Renders like the model picker: the user can type any value or pick from the
// preset list via a ▾ button.  No validation — suggestions are hints only.
//
// Used in the generic native param renderer when ui.control === "editable_select".

export function EditableEnumInput({
  value,
  suggestions,
  onChange,
}: {
  value: string;
  suggestions: string[];
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={rootRef} style={{ position: "relative", display: "flex" }}>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ ...inputStyle, flex: 1, borderTopRightRadius: 0, borderBottomRightRadius: 0 }}
      />
      <button
        type="button"
        title="Show presets"
        onClick={() => setOpen((o) => !o)}
        style={{
          ...inputStyle,
          padding: "0 0.45rem",
          cursor: "pointer",
          borderLeft: "none",
          borderTopLeftRadius: 0,
          borderBottomLeftRadius: 0,
          flex: "0 0 auto",
          lineHeight: 1,
        }}
      >▾</button>
      {open && (
        <div style={{
          position: "absolute", top: "calc(100% + 2px)", left: 0, right: 0, zIndex: 1200,
          background: "var(--xblox-flyout-bg, hsl(0 0% 10%))",
          border: "1px solid var(--xblox-soft-border, #334155)",
          borderRadius: 6, overflow: "hidden",
          boxShadow: "0 4px 16px rgba(0,0,0,0.35)",
        }}>
          {suggestions.map((s) => (
            <div
              key={s}
              onMouseDown={(e) => { e.preventDefault(); onChange(s); setOpen(false); }}
              style={{
                padding: "4px 8px", cursor: "pointer",
                fontSize: "0.82rem", fontWeight: value === s ? 600 : 400,
                background: value === s ? "var(--xblox-soft-border, #334155)" : "transparent",
                color: "var(--xblox-text, #d7dee9)",
              }}
            >{s}</div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── TextareaDialog — minimal overlay modal ────────────────────────────────────

function TextareaDialog({
  title,
  initialText,
  placeholder,
  onConfirm,
  onClose,
}: {
  title: string;
  initialText?: string;
  placeholder?: string;
  /** Return an error string on failure, or null on success (dialog closes). */
  onConfirm: (text: string) => string | null;
  onClose: () => void;
}) {
  const [text, setText] = useState(initialText ?? "");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const err = onConfirm(text);
    if (err) { setError(err); return; }
    onClose();
  };

  return createPortal(
    <div
      style={{
        position: "fixed", inset: 0, zIndex: 9000,
        background: "rgba(0,0,0,0.55)", display: "flex",
        alignItems: "center", justifyContent: "center",
      }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{
        background: "var(--xblox-input-bg, #020617)",
        border: "1px solid var(--xblox-soft-border, #334155)",
        borderRadius: 10, padding: "1rem", width: "min(600px, 90vw)",
        display: "flex", flexDirection: "column", gap: "0.6rem",
        boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
      }}>
        <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--xblox-text, #d7dee9)" }}>
          {title}
        </span>
        <textarea
          value={text}
          onChange={(e) => { setText(e.target.value); setError(null); }}
          placeholder={placeholder}
          rows={14}
          autoFocus
          spellCheck={false}
          style={{
            ...inputStyle,
            resize: "vertical",
            fontFamily: "monospace",
            fontSize: "0.78rem",
            lineHeight: 1.5,
          }}
        />
        {error ? (
          <span style={{ fontSize: "0.78rem", color: "var(--xblox-error, #f87171)" }}>{error}</span>
        ) : null}
        <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
          <button
            type="button"
            onClick={onClose}
            style={{ ...inputStyle, cursor: "pointer", padding: "4px 14px" }}
          >Cancel</button>
          <button
            type="button"
            onClick={submit}
            style={{
              ...inputStyle, cursor: "pointer", padding: "4px 14px",
              background: "var(--xblox-accent, #3b82f6)",
              color: "#fff", border: "none", fontWeight: 600,
            }}
          >OK</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ── Chrome DevTools fetch snippet parser ──────────────────────────────────────
//
// Converts "Copy as fetch" output from Chrome Network panel into a block patch.
// Extracts: url, method, headers (Bearer/Basic auth stripped to auth params),
// body (content-type → bodyType/bodyJson/bodyFields mapping).

const CHROME_FETCH_SKIP_HEADERS = new Set([
  "sec-ch-ua", "sec-ch-ua-mobile", "sec-ch-ua-platform",
  "sec-fetch-dest", "sec-fetch-mode", "sec-fetch-site", "sec-fetch-user",
  "upgrade-insecure-requests", "user-agent",
]);

function parseChromeDevToolsFetch(raw: string): Record<string, unknown> | null {
  try {
    const trimmed = raw.trim().replace(/;\s*$/, "");
    if (!trimmed.startsWith("fetch(")) return null;
    const inner = trimmed.slice("fetch(".length, -1);

    // URL: first JSON-quoted string argument
    const urlMatch = inner.match(/^"((?:[^"\\]|\\.)*)"\s*,\s*/s);
    if (!urlMatch) return null;
    const url = JSON.parse(`"${urlMatch[1]}"`);
    const opts = JSON.parse(inner.slice(urlMatch[0].length)) as Record<string, unknown>;

    const patch: Record<string, unknown> = { url };

    if (typeof opts.method === "string") patch.method = opts.method.toUpperCase();

    // Headers — extract auth, filter browser-only headers, record content-type
    const rawHeaders = (opts.headers ?? {}) as Record<string, string>;
    const keepHeaders: Record<string, string> = {};
    let contentType = "";

    for (const [k, v] of Object.entries(rawHeaders)) {
      const kl = k.toLowerCase();
      if (CHROME_FETCH_SKIP_HEADERS.has(kl)) continue;
      if (kl === "authorization") {
        const val = v.trim();
        if (/^bearer /i.test(val)) {
          patch.auth = "bearer";
          patch.authToken = val.replace(/^bearer /i, "");
        } else if (/^basic /i.test(val)) {
          patch.auth = "basic";
          try {
            const decoded = atob(val.replace(/^basic /i, ""));
            const sep = decoded.indexOf(":");
            patch.authUser = sep >= 0 ? decoded.slice(0, sep) : decoded;
            patch.authPass = sep >= 0 ? decoded.slice(sep + 1) : "";
          } catch { keepHeaders[k] = v; }
        } else {
          keepHeaders[k] = v;
        }
        continue;
      }
      if (kl === "content-type") { contentType = v.toLowerCase(); continue; }
      keepHeaders[k] = v;
    }

    if (Object.keys(keepHeaders).length > 0)
      patch.headers = JSON.stringify(keepHeaders, null, 2);

    // Body
    const body = opts.body;
    if (body == null) {
      patch.bodyType = "none";
    } else if (typeof body === "string") {
      if (contentType.includes("application/json")) {
        try {
          patch.bodyType = "json";
          patch.bodyJson = JSON.parse(body);
        } catch {
          patch.bodyType = "raw";
          patch.body = body;
          patch.headers = JSON.stringify({ ...keepHeaders, "content-type": contentType }, null, 2);
        }
      } else if (contentType.includes("application/x-www-form-urlencoded")) {
        patch.bodyType = "form";
        const form: Record<string, string> = {};
        for (const pair of body.split("&")) {
          const eq = pair.indexOf("=");
          const k = decodeURIComponent(eq >= 0 ? pair.slice(0, eq) : pair);
          const v = eq >= 0 ? decodeURIComponent(pair.slice(eq + 1)) : "";
          if (k) form[k] = v;
        }
        patch.bodyFields = form;
      } else {
        patch.bodyType = "raw";
        patch.body = body;
        if (contentType)
          patch.headers = JSON.stringify({ ...keepHeaders, "content-type": contentType }, null, 2);
      }
    }

    return patch;
  } catch {
    return null;
  }
}

// ── Contrib registry ──────────────────────────────────────────────────────────
//
// Each action declares:
//   matches(kind)  — whether it shows up for this block kind
//   label / title  — toolbar button label / tooltip
//   renderDialog() — the dialog to open (receives block, onPatch, onClose)

type DialogProps = {
  block: XbloxBlock;
  onPatch: (patch: Partial<Record<string, unknown>>) => void;
  onClose: () => void;
};

type ContribAction = {
  key: string;
  label: string;
  icon: React.ReactNode;
  title: string;
  matches: (kind: string) => boolean;
  renderDialog: (props: DialogProps) => React.ReactNode;
};

const NETWORK_KINDS = new Set(["fetch", "network", "httpRequest"]);

const CONTRIB_ACTIONS: ContribAction[] = [
  // ── From JSON — applies to every block kind ───────────────────────────────
  {
    key: "fromJson",
    label: "From JSON",
    icon: <FileJson aria-hidden="true" />,
    title: "Set block params from a JSON snippet",
    matches: () => true,
    renderDialog: ({ block, onPatch, onClose }) => (
      <TextareaDialog
        title="Set params from JSON"
        initialText={JSON.stringify(block, null, 2)}
        onConfirm={(text) => {
          try {
            onPatch(JSON.parse(text) as Record<string, unknown>);
            return null;
          } catch (e) {
            return `Invalid JSON: ${String(e)}`;
          }
        }}
        onClose={onClose}
      />
    ),
  },

  // ── Paste from Chrome — network blocks only ───────────────────────────────
  {
    key: "chrome",
    label: "Paste from Chrome",
    icon: <ClipboardPaste aria-hidden="true" />,
    title: "Import from Chrome DevTools → Network → Copy as fetch",
    matches: (kind) => NETWORK_KINDS.has(kind),
    renderDialog: ({ onPatch, onClose }) => (
      <TextareaDialog
        title="Paste Chrome DevTools fetch snippet"
        placeholder={"fetch(\"https://...\", {\n  \"headers\": { ... },\n  \"method\": \"GET\"\n});"}
        onConfirm={(text) => {
          const patch = parseChromeDevToolsFetch(text);
          if (!patch)
            return "Could not parse. Copy via Chrome DevTools → Network tab → right-click a request → Copy → Copy as fetch.";
          onPatch(patch);
          return null;
        }}
        onClose={onClose}
      />
    ),
  },
];

// ── BlockContribToolbar — toolbar row + active dialog ─────────────────────────
//
// Renders applicable action buttons for the current block kind and manages
// dialog state internally.  Drop into any property panel with:
//
//   <BlockContribToolbar block={block} onPatch={onPatch} />

export function BlockContribToolbar({
  block,
  onPatch,
}: {
  block: XbloxBlock;
  onPatch: (patch: Partial<Record<string, unknown>>) => void;
}) {
  const [active, setActive] = useState<ContribAction | null>(null);

  const applicable = CONTRIB_ACTIONS.filter((a) => a.matches(block.kind));

  return (
    <>
      <div className="xblox-block-actions">
        {applicable.map((action) => (
          <button
            key={action.key}
            type="button"
            title={action.title}
            aria-label={action.label}
            onClick={() => setActive(action)}
            className="xblox-block-action-button"
          >
            {action.icon}
            <span>{action.label}</span>
          </button>
        ))}
      </div>
      {active ? active.renderDialog({ block, onPatch, onClose: () => setActive(null) }) : null}
    </>
  );
}
