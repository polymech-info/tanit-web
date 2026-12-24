import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Copy, Eye, FileCode, Hash, Moon, Sun, Type } from "lucide-react";
import {
  useViewerToolbarActions,
  viewerToolbarIconButtonClass,
  viewerToolbarToggleButtonClass,
} from "@/shell/ViewerToolbarContext";
import { ToolbarAnchoredMenu } from "@/shell/ToolbarAnchoredMenu";
import {
  viewerToolbarDropdownItem,
  viewerToolbarDropdownItemActive,
} from "@/shell/viewerToolbarClasses";

export const TEXT_LANGUAGE_OPTIONS = [
  { value: "auto", label: "Auto-detect" },
  { value: "none", label: "Plain Text" },
  { value: "typescript", label: "TypeScript" },
  { value: "javascript", label: "JavaScript" },
  { value: "json", label: "JSON" },
  { value: "python", label: "Python" },
  { value: "rust", label: "Rust" },
  { value: "go", label: "Go" },
  { value: "cpp", label: "C++" },
  { value: "c", label: "C" },
  { value: "sql", label: "SQL" },
  { value: "yaml", label: "YAML" },
  { value: "toml", label: "TOML" },
  { value: "markdown", label: "Markdown" },
  { value: "css", label: "CSS" },
  { value: "bash", label: "Bash/Shell" },
] as const;

type UseTextViewerToolbarArgs = {
  showAppToolbar: boolean;
  displayLang: string;
  lineCount: number;
  showLineCount: boolean;
  languageOverride: string;
  onLanguageOverride: (value: string) => void;
  showLineNumbers: boolean;
  onToggleLineNumbers: () => void;
  isDarkTheme: boolean;
  onToggleTheme: () => void;
  isMarkdown: boolean;
  mdShowPreview: boolean;
  onToggleMarkdownPreview: () => void;
  canCopy: boolean;
  copied: boolean;
  onCopy: () => void;
};

function TextViewerToolbarActions({
  displayLang,
  lineCount,
  showLineCount,
  languageOverride,
  onLanguageOverride,
  showLineNumbers,
  onToggleLineNumbers,
  isDarkTheme,
  onToggleTheme,
  isMarkdown,
  mdShowPreview,
  onToggleMarkdownPreview,
  canCopy,
  copied,
  onCopy,
}: Omit<UseTextViewerToolbarArgs, "showAppToolbar">) {
  const [langDropdownOpen, setLangDropdownOpen] = useState(false);
  const langDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!langDropdownOpen) return;
    function handleClickOutside(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (langDropdownRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest("[data-toolbar-menu]")) return;
      setLangDropdownOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [langDropdownOpen]);

  const iconBtn = `${viewerToolbarIconButtonClass()} w-7`;

  return (
    <>
      <span className="hidden shrink-0 text-xs tabular-nums text-slate-600 sm:inline dark:text-slate-400">
        {displayLang}
        {showLineCount && lineCount > 0 ? ` · ${lineCount} lines` : ""}
      </span>
      <div className="relative" ref={langDropdownRef}>
        <button
          type="button"
          className={`${viewerToolbarIconButtonClass()} gap-0.5 px-1.5`}
          title="Override language"
          aria-label="Override language"
          aria-expanded={langDropdownOpen}
          onClick={() => setLangDropdownOpen((open) => !open)}
        >
          <Type className="h-3.5 w-3.5" />
          <ChevronDown className={`h-3 w-3 transition-transform ${langDropdownOpen ? "rotate-180" : ""}`} />
        </button>
        <ToolbarAnchoredMenu
          open={langDropdownOpen}
          anchorRef={langDropdownRef}
          align="end"
          className="pm-toolbar-menu min-w-[9rem] overflow-x-hidden overflow-y-auto rounded-md border border-slate-200 bg-[#ffffff] py-1 shadow-lg dark:border-surface-mute/50 dark:bg-[#2d2d2d]"
        >
          {TEXT_LANGUAGE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`${viewerToolbarDropdownItem} ${
                languageOverride === opt.value ? viewerToolbarDropdownItemActive : ""
              }`}
              onClick={() => {
                onLanguageOverride(opt.value);
                setLangDropdownOpen(false);
              }}
            >
              {opt.label}
            </button>
          ))}
        </ToolbarAnchoredMenu>
      </div>
      <button
        type="button"
        className={`${viewerToolbarToggleButtonClass(showLineNumbers)} w-7`}
        title={showLineNumbers ? "Hide line numbers" : "Show line numbers"}
        aria-label={showLineNumbers ? "Hide line numbers" : "Show line numbers"}
        aria-pressed={showLineNumbers}
        onClick={onToggleLineNumbers}
      >
        <Hash className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        className={iconBtn}
        title={isDarkTheme ? "Switch to light theme" : "Switch to dark theme"}
        aria-label={isDarkTheme ? "Switch to light theme" : "Switch to dark theme"}
        onClick={onToggleTheme}
      >
        {isDarkTheme ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
      </button>
      {isMarkdown ? (
        <button
          type="button"
          className={iconBtn}
          title={mdShowPreview ? "View source" : "View preview"}
          aria-label={mdShowPreview ? "View source" : "View preview"}
          onClick={onToggleMarkdownPreview}
        >
          {mdShowPreview ? <FileCode className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
      ) : null}
      <button
        type="button"
        className={iconBtn}
        title="Copy"
        aria-label="Copy"
        disabled={!canCopy}
        onClick={onCopy}
      >
        {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </>
  );
}

export function useTextViewerToolbar(args: UseTextViewerToolbarArgs) {
  const { showAppToolbar, ...actionArgs } = args;
  const actions = useMemo(
    () => <TextViewerToolbarActions {...actionArgs} />,
    [
      actionArgs.displayLang,
      actionArgs.lineCount,
      actionArgs.showLineCount,
      actionArgs.languageOverride,
      actionArgs.onLanguageOverride,
      actionArgs.showLineNumbers,
      actionArgs.onToggleLineNumbers,
      actionArgs.isDarkTheme,
      actionArgs.onToggleTheme,
      actionArgs.isMarkdown,
      actionArgs.mdShowPreview,
      actionArgs.onToggleMarkdownPreview,
      actionArgs.canCopy,
      actionArgs.copied,
      actionArgs.onCopy,
    ],
  );

  useViewerToolbarActions(showAppToolbar ? actions : null);

  return { actions };
}
