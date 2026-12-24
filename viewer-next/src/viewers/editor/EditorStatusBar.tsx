import { useEffect, useRef, useState } from "react";
import { ChevronDown, Loader2, Wand2 } from "lucide-react";
import {
  BEAUTIFY_TARGETS,
  type BeautifyTarget,
} from "@/viewers/editor/editorBeautify";
import {
  viewerToolbarDropdownItem,
  viewerToolbarDropdownItemActive,
  viewerToolbarDropdownUp,
} from "@/shell/viewerToolbarClasses";

export type EditorCursorInfo = {
  line: number;
  column: number;
  selected: number;
};

const LANGUAGE_OPTS = [
  { value: "auto", label: "Auto-detect" },
  { value: "typescript", label: "TypeScript" },
  { value: "javascript", label: "JavaScript" },
  { value: "python", label: "Python" },
  { value: "rust", label: "Rust" },
  { value: "go", label: "Go" },
  { value: "ruby", label: "Ruby" },
  { value: "java", label: "Java" },
  { value: "kotlin", label: "Kotlin" },
  { value: "csharp", label: "C#" },
  { value: "lua", label: "Lua" },
  { value: "php", label: "PHP" },
  { value: "cpp", label: "C++" },
  { value: "c", label: "C" },
  { value: "json", label: "JSON" },
  { value: "yaml", label: "YAML" },
  { value: "markdown", label: "Markdown" },
  { value: "html", label: "HTML" },
  { value: "css", label: "CSS" },
  { value: "scss", label: "SCSS" },
  { value: "less", label: "Less" },
  { value: "sql", label: "SQL" },
  { value: "shell", label: "Shell" },
  { value: "bat", label: "Batch" },
  { value: "powershell", label: "PowerShell" },
  { value: "dockerfile", label: "Dockerfile" },
  { value: "graphql", label: "GraphQL" },
  { value: "bicep", label: "Bicep" },
  { value: "ini", label: "TOML / INI" },
  { value: "xml", label: "XML" },
  { value: "plaintext", label: "Plain Text" },
] as const;

const statusBtn =
  "inline-flex h-full items-center gap-1 px-1.5 text-[11px] text-slate-600 transition-colors hover:bg-slate-100/80 disabled:cursor-not-allowed disabled:opacity-45 dark:text-slate-300 dark:hover:bg-white/8";

function formatCount(n: number): string {
  return n.toLocaleString();
}

export function languageLabel(langOverride: string, detected: string): string {
  if (langOverride === "auto") {
    const hit = LANGUAGE_OPTS.find((o) => o.value === detected);
    return hit && hit.value !== "auto" ? `${hit.label} (Auto)` : "Auto-detect";
  }
  return LANGUAGE_OPTS.find((o) => o.value === langOverride)?.label ?? langOverride;
}

export { LANGUAGE_OPTS };

export function EditorStatusBar({
  langOverride,
  detectedLanguage,
  onLangChange,
  formatBusy,
  formatErr,
  formatDisabled,
  quickFormatTarget,
  onFormat,
  cursor,
  charCount,
  eol,
  richText,
}: {
  langOverride: string;
  detectedLanguage: string;
  onLangChange: (value: string) => void;
  formatBusy: boolean;
  formatErr: string | null;
  formatDisabled: boolean;
  quickFormatTarget: BeautifyTarget | string | null;
  onFormat: (target: BeautifyTarget) => void;
  cursor: EditorCursorInfo;
  charCount: number;
  eol: "CRLF" | "LF";
  richText: boolean;
}) {
  const [formatOpen, setFormatOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const formatRef = useRef<HTMLDivElement>(null);
  const langRef = useRef<HTMLDivElement>(null);
  const langName = languageLabel(langOverride, detectedLanguage);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (formatRef.current && !formatRef.current.contains(e.target as Node))
        setFormatOpen(false);
      if (langRef.current && !langRef.current.contains(e.target as Node))
        setLangOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  return (
    <div
      className="relative z-20 flex h-6 shrink-0 items-stretch overflow-visible border-t bg-slate-50 text-[11px] leading-none dark:bg-[#252526]"
      style={{ borderColor: "var(--border)" }}
    >
      <div className="relative flex items-stretch" ref={formatRef}>
        <button
          type="button"
          className={statusBtn}
          disabled={formatDisabled || formatBusy}
          onClick={() => void onFormat("auto")}
          title={richText ? "Switch to Source to format" : "Format document (Ctrl+Shift+F)"}
        >
          {formatBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wand2 className="h-3 w-3" />}
          <span>Format</span>
        </button>
        <button
          type="button"
          className={`${statusBtn} px-1`}
          disabled={formatDisabled || formatBusy}
          onClick={() => setFormatOpen((v) => !v)}
          title="Choose formatter"
          aria-label="Format options"
          aria-expanded={formatOpen}
        >
          <ChevronDown className={`h-3 w-3 transition-transform ${formatOpen ? "rotate-180" : ""}`} />
        </button>
        {formatOpen ? (
          <div className={`${viewerToolbarDropdownUp} left-0 max-h-56 min-w-[11rem]`}>
            {BEAUTIFY_TARGETS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`${viewerToolbarDropdownItem} ${
                  opt.id !== "auto" && opt.id === quickFormatTarget ? viewerToolbarDropdownItemActive : ""
                }`}
                onClick={() => {
                  setFormatOpen(false);
                  void onFormat(opt.id);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {formatErr ? (
        <span className="flex max-w-[10rem] items-center truncate px-1.5 text-red-600 dark:text-red-400" title={formatErr}>
          {formatErr}
        </span>
      ) : null}

      <div className="flex-1" />

      <div className="flex items-stretch text-slate-500 dark:text-slate-400">
        {richText ? (
          <span className="flex items-center px-2">Rich text</span>
        ) : (
          <span className="flex items-center px-2 tabular-nums" title="Line and column">
            Ln {formatCount(cursor.line)}, Col {formatCount(cursor.column)}
          </span>
        )}
        {cursor.selected > 0 ? (
          <span className="flex items-center px-2 tabular-nums" title="Selected characters">
            {formatCount(cursor.selected)} sel
          </span>
        ) : null}
        <span className="flex items-center px-2 tabular-nums" title="Characters in file">
          {formatCount(charCount)} chars
        </span>
        <span className="flex items-center px-2" title="Line ending">
          {eol}
        </span>
        <span className="flex items-center px-2" title="Encoding">
          UTF-8
        </span>
      </div>

      <div className="relative flex items-stretch" ref={langRef}>
        <button
          type="button"
          className={statusBtn}
          onClick={() => setLangOpen((v) => !v)}
          title="Override language"
          aria-expanded={langOpen}
        >
          <span>{langName}</span>
          <ChevronDown className={`h-3 w-3 transition-transform ${langOpen ? "rotate-180" : ""}`} />
        </button>
        {langOpen ? (
          <div className={`${viewerToolbarDropdownUp} right-0 max-h-64 min-w-[10rem]`}>
            {LANGUAGE_OPTS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`${viewerToolbarDropdownItem} ${
                  langOverride === opt.value ? viewerToolbarDropdownItemActive : ""
                }`}
                onClick={() => {
                  onLangChange(opt.value);
                  setLangOpen(false);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
