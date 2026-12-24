import { lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, createContext, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Eye } from "lucide-react";
import { useT } from "../i18n/I18nContext";
import { postToHost } from "../web/hostBridge";
import type { VariableBuilderInlineEditor } from "./VariableBuilderMonacoPane";
import { isKeyboardTypingContext } from "../keyboard";
import { mergeVariableOptions } from "../xblox/variableScope";
import { appendScopeVariableToContextJson, resolveScopeVariableNameForField, upsertScopeVariableInContextJson } from "../xblox/VariablesEditor";
import { resolveCommandVariables, type CommandVariableResolveTarget } from "./resolveCommandVariables";
import type { CommandVariableOption } from "./types";
import { variableNameFromLabel } from "../xblox/paramLabel";
import { Select, type SelectOption } from "../components/Select";
import { popOverlayTrap, pushOverlayTrap } from "../ui/overlayTrap";

const DEFAULT_VARIABLES: CommandVariableOption[] = [
  { name: "CURRENT_FILE", group: "Current file", description: "Current file absolute path from Explorer selection or the open preview." },
  { name: "CURRENT_FILE_NAME", group: "Current file", description: "Current file name including extension." },
  { name: "CURRENT_PATH", group: "Current file", description: "Current Explorer folder, or current file parent folder when a file is selected." },
  { name: "CURRENT_SELECTION", group: "Current file", description: "Whitespace-separated current Explorer selection list; entries are files or folders." },
  { name: "CURRENT_HWND", group: "Current window", description: "Decimal HWND of the selected taskbar app (launcher Apps pill)." },
  { name: "CURRENT_PID", group: "Current window", description: "Process id of the selected taskbar app." },
  { name: "CURRENT_WINTITLE", group: "Current window", description: "Window title of the selected taskbar app." },
  { name: "CURRENT_PROCESS", group: "Current window", description: "Process image name of the selected taskbar app (e.g. soffice.bin)." },
  { name: "CURRENT_SCREEN_SPEC", group: "Current window", description: "xblox capture spec screen:0:hwnd=${CURRENT_HWND}." },
  { name: "CURRENT_URL", group: "Browser", description: "URL of the current centre browser tab. Skips about:blank. Omitted when no page is open." },
  { name: "CURRENT_URL_TITLE", group: "Browser", description: "Title of the current centre browser tab." },
  { name: "LAST_URL", group: "Browser", description: "Newest centre-browser history URL, including a tab that is already closed." },
  { name: "BROWSER_TAB_COUNT", group: "Browser", description: "Number of open centre browser tabs with a real page. Omitted when none are open." },
  { name: "BROWSER_TAB_0", group: "Browser", description: "URL of the first open centre browser tab (0-based, tab order). Replace 0 with 1, 2, ... One argument." },
  { name: "BROWSER_TAB_1", group: "Browser", description: "URL of the second open centre browser tab. Same pattern as BROWSER_TAB_0." },
  { name: "BROWSER_TAB_TITLE_0", group: "Browser", description: "Title of the first open centre browser tab. Replace 0 with 1, 2, ..." },
  { name: "BROWSER_TAB_TITLE_1", group: "Browser", description: "Title of the second open centre browser tab. Same pattern as BROWSER_TAB_TITLE_0." },
  { name: "VOICE_WAKE", group: "Voice", description: "Wake phrase that matched this utterance. Empty when listening has no prefix." },
  { name: "VOICE_COMMAND", group: "Voice", description: "Spoken command after the wake phrase." },
  { name: "VOICE_FULL", group: "Voice", description: "Full transcript, including the wake phrase when one was used." },
  { name: "PATH_DIR:CURRENT_FILE", group: "Path helpers", description: "Parent directory of the current file." },
  { name: "PATH_NAME:CURRENT_FILE", group: "Path helpers", description: "Current file stem (filename without extension)." },
  { name: "PATH_BASE:CURRENT_FILE", group: "Path helpers", description: "Current file filename including extension." },
  { name: "PATH_EXT:CURRENT_FILE", group: "Path helpers", description: "Current file extension." },
  { name: "CWD", group: "Process", description: "Current command working directory." },
  { name: "PATH_SEP", group: "Process", description: "Native path separator for this platform." },
  { name: "PATH_LIST_SEP", group: "Process", description: "Native delimiter for lists of paths." },
  { name: "SRC_FILE", group: "Source", description: "Selected source file path." },
  { name: "SRC_DIR", group: "Source", description: "Selected source parent directory." },
  { name: "SRC_NAME", group: "Source", description: "Selected source filename without extension." },
  { name: "SRC_EXT", group: "Source", description: "Selected source extension." },
  { name: "SRC_FILE_EXT", group: "Source", description: "Selected source extension including the file suffix form used by pm-image templates." },
  { name: "YYYY", group: "Date / time", description: "Current four-digit year." },
  { name: "MM", group: "Date / time", description: "Current month number." },
  { name: "DD", group: "Date / time", description: "Current day of month." },
  { name: "HH", group: "Date / time", description: "Current hour." },
  { name: "SS", group: "Date / time", description: "Current seconds." },
  { name: "KNOWNFOLDER:Home", group: "Known folders - Portable", description: "User home/profile folder." },
  { name: "KNOWNFOLDER:Config", group: "Known folders - Portable", description: "User configuration folder." },
  { name: "KNOWNFOLDER:Data", group: "Known folders - Portable", description: "User data folder." },
  { name: "KNOWNFOLDER:Cache", group: "Known folders - Portable", description: "User cache folder." },
  { name: "KNOWNFOLDER:Temp", group: "Known folders - Portable", description: "Temporary files folder." },
  { name: "KNOWNFOLDER:Profile", group: "Known folders - User", description: "User profile folder." },
  { name: "KNOWNFOLDER:Desktop", group: "Known folders - User", description: "Current user's Desktop folder." },
  { name: "KNOWNFOLDER:Documents", group: "Known folders - User", description: "Current user's Documents folder." },
  { name: "KNOWNFOLDER:Downloads", group: "Known folders - User", description: "Current user's Downloads folder." },
  { name: "KNOWNFOLDER:Pictures", group: "Known folders - User", description: "Current user's Pictures folder." },
  { name: "KNOWNFOLDER:Local_App_Data", group: "Known folders - App data", description: "Current user's local application data folder." },
  { name: "KNOWNFOLDER:Roaming_App_Data", group: "Known folders - App data", description: "Current user's roaming application data folder." },
  { name: "KNOWNFOLDER:Program_Data", group: "Known folders - App data", description: "Shared program data folder." },
  { name: "KNOWNFOLDER:Public", group: "Known folders - Public", description: "Public user profile folder." },
  { name: "KNOWNFOLDER:Public_Documents", group: "Known folders - Public", description: "Public Documents folder." },
  { name: "KNOWNFOLDER:Windows", group: "Known folders - System", description: "Windows installation folder." },
  { name: "KNOWNFOLDER:Program_Files", group: "Known folders - System", description: "Program Files folder." },
  { name: "ENV:PATH", group: "Environment", description: "Environment variable lookup. Replace PATH with any variable name." },
  { name: "USER:MY_VARIABLE", group: "User", description: "User variable lookup from settings.json variables. Replace MY_VARIABLE with a saved variable name." },
];

type VariableBuilderButtonProps = {
  value: string;
  variables?: CommandVariableOption[];
  onChange: (value: string) => void;
  title?: string;
  /** Root scope JSON — enables context variable list + creation when paired with onScopeContextChange. */
  scopeContextValue?: string;
  onScopeContextChange?: (context: Record<string, unknown>) => void;
  /** Param/field name — fallback hoist name when no label is given. */
  fieldName?: string;
  /** Visible control label — From Variable names the scope var from this. */
  label?: string;
  /** Raw block value (preserves bool/number types when hoisting to scope). */
  sourceValue?: unknown;
};

export type VariableBuilderScopeContextValue = {
  contextValue: string;
  onContextChange?: (context: Record<string, unknown>) => void;
  blockId?: string;
};

/** Optional provider: xblox property panel passes root scope so ✦ can create variables. */
export const VariableBuilderScopeContext = createContext<VariableBuilderScopeContextValue | null>(null);

function scopeVariableOptionsFromContext(contextJson: string): CommandVariableOption[] {
  try {
    const parsed = contextJson.trim() ? JSON.parse(contextJson) : {};
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
    const out: CommandVariableOption[] = [];
    for (const key of Object.keys(parsed)) {
      if (key === "variable-description" || key === "variable-public") continue;
      out.push({
        name: key,
        group: "Context",
        description: "Root scope variable from the document context.",
      });
    }
    return out;
  } catch {
    return [];
  }
}

type VariableInputFieldProps = {
  value: string;
  variables?: CommandVariableOption[];
  onChange: (value: string) => void;
  onBlur?: () => void;
  onFocus?: () => void;
  placeholder?: string;
  title?: string;
  inputStyle?: CSSProperties;
  readOnly?: boolean;
  /** `/` path autocomplete. Off for xblox paths. Name typeahead (`cur` -> `${CURRENT_PATH}`) stays on. */
  slashMenu?: boolean;
  className?: string;
  fieldName?: string;
  label?: string;
  sourceValue?: unknown;
};

type VariableTextFieldProps = VariableInputFieldProps & {
  rows?: number;
};

const VARIABLE_COMPLETION_KEY = "__pmVariableCompletionOptions";

const VariableBuilderMonacoPane = lazy(() =>
  import(
    /* webpackChunkName: "monaco" */
    "./VariableBuilderMonacoPane"
  ).then((m) => ({ default: m.VariableBuilderMonacoPane })),
);
const SCOPE_FIRST_GROUPS = ["Block scope", "Context", "User"];

let latestCompletionVariables: CommandVariableOption[] = DEFAULT_VARIABLES;

function variableToken(name: string) {
  return "${" + name + "}";
}

function isPureVariableReference(value: string): boolean {
  return /^\$\{[A-Za-z0-9_:.]+\}$/.test(value.trim());
}

function valueForNewScopeVariable(draft: string, sourceValue?: unknown): unknown {
  if (sourceValue !== undefined) return sourceValue;
  const trimmed = draft.trim();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (/^-?\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10);
  if (/^-?\d+\.\d+$/.test(trimmed)) return Number.parseFloat(trimmed);
  return draft;
}

function setVariableCompletionOptions(variables: CommandVariableOption[]) {
  latestCompletionVariables = variables.length ? variables : DEFAULT_VARIABLES;
  if (typeof window === "undefined") return;
  (window as unknown as Record<string, CommandVariableOption[]>)[VARIABLE_COMPLETION_KEY] = latestCompletionVariables;
}

function currentSlashPrefix(value: string, caret: number) {
  const beforeCaret = value.slice(0, caret);
  const match = beforeCaret.match(/\/([A-Za-z0-9_:.]*)$/);
  if (!match) return null;
  return { query: match[1].toUpperCase(), tokenStart: beforeCaret.length - match[0].length };
}

function currentVariablePrefix(value: string, caret: number) {
  const beforeCaret = value.slice(0, caret);
  const match = beforeCaret.match(/\$\{?([A-Za-z0-9_:]*)$/);
  if (!match) return null;
  const tokenStart = beforeCaret.length - match[0].length;
  return { query: match[1].toUpperCase(), tokenStart };
}

function currentBarePrefix(value: string, caret: number, variables: CommandVariableOption[]) {
  const beforeCaret = value.slice(0, caret);
  const match = beforeCaret.match(/(?:^|[\s"'=])([A-Za-z][A-Za-z0-9_:.]{1,})$/);
  if (!match) return null;
  const raw = match[1];
  const query = raw.toUpperCase();
  if (!variables.some((variable) => variable.name.toUpperCase().includes(query))) return null;
  return { query, tokenStart: beforeCaret.length - raw.length };
}

function currentInsertPrefix(value: string, caret: number, variables: CommandVariableOption[] = []) {
  return currentSlashPrefix(value, caret) ?? currentVariablePrefix(value, caret) ?? currentBarePrefix(value, caret, variables);
}

function normalizedVariables(variables?: CommandVariableOption[]) {
  return mergeVariableOptions(DEFAULT_VARIABLES, variables);
}

function groupedVariables(variables: CommandVariableOption[]) {
  return variables.reduce<Record<string, CommandVariableOption[]>>(
    (groups, variable) => {
      const group = variable.group || "Other";
      groups[group] = groups[group] || [];
      groups[group].push(variable);
      return groups;
    },
    {}
  );
}

function orderedVariableGroups(variables: CommandVariableOption[]) {
  const groups = groupedVariables(variables);
  return Object.keys(groups)
    .sort((a, b) => {
      const rank = (group: string) => {
        const idx = SCOPE_FIRST_GROUPS.indexOf(group);
        return idx >= 0 ? idx : SCOPE_FIRST_GROUPS.length;
      };
      const byRank = rank(a) - rank(b);
      return byRank !== 0 ? byRank : a.localeCompare(b);
    })
    .map((group) => [group, groups[group]] as const);
}

function openPreviewTarget(target: CommandVariableResolveTarget) {
  postToHost({
    t: target.kind === "folder" ? "hostShellExploreFolder" : "hostShellOpenPath",
    path: target.path,
  });
}

type PreviewLinkMatch = {
  index: number;
  length: number;
  target: CommandVariableResolveTarget;
};

function findNextPreviewLink(text: string, from: number, targets: CommandVariableResolveTarget[]): PreviewLinkMatch | null {
  let best: PreviewLinkMatch | null = null;
  for (const target of targets) {
    const variants = [`"${target.path}"`, `'${target.path}'`, target.path];
    for (const variant of variants) {
      const index = text.indexOf(variant, from);
      if (index < 0) continue;
      if (!best || index < best.index || (index === best.index && variant.length > best.length)) {
        best = { index, length: variant.length, target };
      }
    }
  }
  return best;
}

function renderLinkedPreviewText(
  text: string,
  targets: CommandVariableResolveTarget[],
  openLabel: (target: CommandVariableResolveTarget) => string,
): ReactNode {
  if (!targets.length) return text;
  const parts: ReactNode[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    const match = findNextPreviewLink(text, cursor, targets);
    if (!match) {
      parts.push(text.slice(cursor));
      break;
    }
    if (match.index > cursor)
      parts.push(text.slice(cursor, match.index));
    parts.push(
      <button
        key={`${match.index}-${match.target.path}`}
        className={`pm-variable-preview-link pm-variable-preview-link--${match.target.kind}`}
        type="button"
        title={openLabel(match.target)}
        onClick={() => openPreviewTarget(match.target)}
      >
        {text.slice(match.index, match.index + match.length)}
      </button>,
    );
    cursor = match.index + match.length;
  }
  return parts.length === 1 ? parts[0] : parts;
}

export function VariableBuilderButton({
  value,
  variables,
  onChange,
  title = "Variable Builder",
  scopeContextValue: scopeContextValueProp,
  onScopeContextChange: onScopeContextChangeProp,
  fieldName,
  label,
  sourceValue,
}: VariableBuilderButtonProps) {
  const scopeCtx = useContext(VariableBuilderScopeContext);
  const scopeContextValue = scopeContextValueProp ?? scopeCtx?.contextValue ?? "{}";
  const onScopeContextChange = onScopeContextChangeProp ?? scopeCtx?.onContextChange;
  const blockId = scopeCtx?.blockId;
  const tr = useT();
  const dialogTitle = title === "Variable Builder" ? tr.varTitle : title;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [caret, setCaret] = useState(value.length);
  const [search, setSearch] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [newScopeVarName, setNewScopeVarName] = useState("");
  const [scopeManagerError, setScopeManagerError] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const editorRef = useRef<VariableBuilderInlineEditor | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const choiceRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const previewGen = useRef(0);
  const [previewText, setPreviewText] = useState("");
  const [previewError, setPreviewError] = useState<string | undefined>();
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewTargets, setPreviewTargets] = useState<CommandVariableResolveTarget[]>([]);
  const scopeVariableOptions = useMemo(
    () => scopeVariableOptionsFromContext(scopeContextValue),
    [scopeContextValue],
  );
  const availableVariables = useMemo(
    () => mergeVariableOptions(normalizedVariables(variables), scopeVariableOptions),
    [variables, scopeVariableOptions],
  );
  const searchQuery = search.trim().toLowerCase();
  const filteredVariables = useMemo(() => {
    if (!searchQuery) return availableVariables;
    return availableVariables.filter((variable) => {
      const haystack = `${variable.name} ${variable.group || ""} ${variable.description || ""}`.toLowerCase();
      return haystack.includes(searchQuery);
    });
  }, [availableVariables, searchQuery]);
  const variablesByGroup = useMemo(() => orderedVariableGroups(filteredVariables), [filteredVariables]);
  const activePrefix = currentInsertPrefix(draft, caret, availableVariables);
  const suggestions = useMemo(() => {
    if (!activePrefix) return [];
    return availableVariables.filter((variable) => variable.name.toUpperCase().includes(activePrefix.query));
  }, [activePrefix, availableVariables]);

  useEffect(() => {
    if (open) {
      setDraft(value);
      setCaret(value.length);
      setSearch("");
      setHighlightedIndex(0);
      setNewScopeVarName("");
      setScopeManagerError(null);
      window.setTimeout(() => {
        editorRef.current?.focus();
      }, 0);
    }
  }, [open, value]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [searchQuery, availableVariables]);

  useEffect(() => {
    if (!open) return;
    const active = filteredVariables[highlightedIndex];
    if (!active) return;
    choiceRefs.current[active.name]?.scrollIntoView({ block: "nearest" });
  }, [filteredVariables, highlightedIndex, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }
      if (event.key === "/" && isKeyboardTypingContext(event.target)) {
        event.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) setVariableCompletionOptions(availableVariables);
  }, [availableVariables, open]);

  const resolvePreview = useCallback(async (text: string) => {
    const gen = ++previewGen.current;
    setPreviewBusy(true);
    setPreviewError(undefined);
    setPreviewTargets([]);
    try {
      const result = await resolveCommandVariables(text);
      if (gen !== previewGen.current) return;
      setPreviewText(result.resolved);
      setPreviewError(result.error);
      setPreviewTargets(result.targets ?? []);
    } catch (error) {
      if (gen !== previewGen.current) return;
      setPreviewText("");
      setPreviewError(error instanceof Error ? error.message : tr.varPreviewUnavailable);
      setPreviewTargets([]);
    } finally {
      if (gen === previewGen.current)
        setPreviewBusy(false);
    }
  }, [tr.varPreviewUnavailable]);

  useEffect(() => {
    if (!open) {
      previewGen.current += 1;
      setPreviewText("");
      setPreviewError(undefined);
      setPreviewBusy(false);
      setPreviewTargets([]);
      return;
    }
    void resolvePreview(value);
  }, [open, resolvePreview, value]);

  function syncCaret() {
    const editorInst = editorRef.current;
    const model = editorInst?.getModel();
    const position = editorInst?.getPosition();
    if (!model || !position) {
      setCaret(draft.length);
      return;
    }
    setCaret(model.getOffsetAt(position));
  }

  function insertVariable(name: string) {
    const token = variableToken(name);
    const prefix = currentInsertPrefix(draft, caret, availableVariables);
    const start = prefix?.tokenStart ?? caret;
    const nextDraft = draft.slice(0, start) + token + draft.slice(caret);
    const nextCaret = start + token.length;
    setDraft(nextDraft);
    setCaret(nextCaret);
    window.setTimeout(() => {
      const editorInst = editorRef.current;
      const model = editorInst?.getModel();
      if (!editorInst || !model) return;
      editorInst.focus();
      editorInst.setPosition(model.getPositionAt(nextCaret));
    }, 0);
  }

  function addScopeVariable() {
    if (!onScopeContextChange) {
      setScopeManagerError("Cannot add variables here.");
      return;
    }
    const trimmed = newScopeVarName.trim();
    if (!trimmed) {
      setScopeManagerError("Enter a variable name.");
      return;
    }
    const nextJson = appendScopeVariableToContextJson(scopeContextValue, trimmed);
    if (!nextJson) {
      setScopeManagerError("Invalid or duplicate name.");
      return;
    }
    try {
      const parsed = JSON.parse(nextJson) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setScopeManagerError("Could not add variable.");
        return;
      }
      onScopeContextChange(parsed);
      setScopeManagerError(null);
      setNewScopeVarName("");
      insertVariable(trimmed);
    } catch {
      setScopeManagerError("Could not add variable.");
    }
  }

  const hoistName = variableNameFromLabel(label || "") || fieldName?.trim() || "";
  const canCreateFromVariable = Boolean(
    onScopeContextChange && hoistName && !isPureVariableReference(draft),
  );

  function createFromVariable() {
    if (!onScopeContextChange || !hoistName) return;
    const varName = resolveScopeVariableNameForField(scopeContextValue, hoistName, blockId);
    const storedValue = valueForNewScopeVariable(draft, sourceValue);
    const nextJson = upsertScopeVariableInContextJson(scopeContextValue, varName, storedValue);
    if (!nextJson) {
      setScopeManagerError("Could not create variable.");
      return;
    }
    try {
      const parsed = JSON.parse(nextJson) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setScopeManagerError("Could not create variable.");
        return;
      }
      onScopeContextChange(parsed);
      setScopeManagerError(null);
      const token = variableToken(varName);
      setDraft(token);
      setCaret(token.length);
      onChange(token);
    } catch {
      setScopeManagerError("Could not create variable.");
    }
  }

  function applyDraft() {
    onChange(draft);
    setOpen(false);
  }

  function insertHighlightedVariable() {
    const active = filteredVariables[highlightedIndex];
    if (active)
      insertVariable(active.name);
  }

  function onSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((index) => filteredVariables.length ? (index + 1) % filteredVariables.length : 0);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((index) => filteredVariables.length ? (index - 1 + filteredVariables.length) % filteredVariables.length : 0);
      return;
    }
    if (e.key === "Home") {
      e.preventDefault();
      setHighlightedIndex(0);
      return;
    }
    if (e.key === "End") {
      e.preventDefault();
      setHighlightedIndex(Math.max(0, filteredVariables.length - 1));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      insertHighlightedVariable();
      return;
    }
    if (e.key === "Escape" && search) {
      e.preventDefault();
      setSearch("");
    }
  }

  const monacoTheme = (
    document.documentElement.classList.contains("dark") ||
    (triggerRef.current?.closest(".xblox-theme-dark") && !triggerRef.current?.closest(".xblox-theme-light"))
  ) ? "pm-variable-dark" : "pm-variable-light";
  const lightChrome = monacoTheme === "pm-variable-light";
  const previewOpenLabel = useCallback((target: CommandVariableResolveTarget) => (
    target.kind === "folder" ? tr.varPreviewOpenFolder : tr.varPreviewOpenFile
  ), [tr.varPreviewOpenFile, tr.varPreviewOpenFolder]);
  const previewBody = previewError
    ? previewError
    : previewText
      ? renderLinkedPreviewText(previewText, previewTargets, previewOpenLabel)
      : (previewBusy ? tr.loading : tr.varPreviewEmpty);

  const panel = open ? createPortal(
    <div
      className={`pm-variable-builder-overlay${lightChrome ? " pm-variable-builder-overlay--light" : ""}`}
      role="presentation"
      onMouseDown={() => setOpen(false)}
    >
      <div
        className={`pm-variable-builder-popover${lightChrome ? " pm-variable-builder-popover--light" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={dialogTitle}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="pm-variable-builder">
          <aside className="pm-variable-list pm-scroll" aria-label={tr.varBuiltInLbl}>
            <div className="pm-variable-list-head">
              <strong>{tr.varBuiltInHeader}</strong>
              <span>{filteredVariables.length} / {availableVariables.length}</span>
            </div>
            {onScopeContextChange ? (
              <form
                className="xblox-variables-picker-manager"
                onSubmit={(event) => {
                  event.preventDefault();
                  addScopeVariable();
                }}
              >
                <input
                  className="xblox-variables-picker-manager-name"
                  value={newScopeVarName}
                  onChange={(event) => {
                    setNewScopeVarName(event.target.value);
                    if (scopeManagerError) setScopeManagerError(null);
                  }}
                  placeholder="New variable name"
                  aria-label="New variable name"
                  spellCheck={false}
                />
                <button type="submit" className="xblox-variables-picker-manager-add mb-4">
                  + Add
                </button>
                {scopeManagerError ? (
                  <p className="xblox-variables-picker-manager-error">{scopeManagerError}</p>
                ) : null}
              </form>
            ) : null}
            <input
              ref={searchRef}
              className="pm-variable-search mb-4"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={onSearchKeyDown}
              placeholder={tr.varSearchPh}
              aria-label={tr.varSearchAria}
              aria-activedescendant={filteredVariables[highlightedIndex] ? `pm-variable-choice-${filteredVariables[highlightedIndex].name}` : undefined}
            />
            {filteredVariables.length ? variablesByGroup.map(([group, groupVariables]) => (
              <section key={group} className="pm-variable-group">
                <h4>{group}</h4>
                {groupVariables.map((variable) => (
                  <button
                    key={variable.name}
                    id={`pm-variable-choice-${variable.name}`}
                    ref={(node) => {
                      choiceRefs.current[variable.name] = node;
                    }}
                    className={`pm-variable-choice ${filteredVariables[highlightedIndex]?.name === variable.name ? "active" : ""}`}
                    type="button"
                    title={`${variableToken(variable.name)} — ${variable.description || variable.group || ""}`}
                    onMouseEnter={() => setHighlightedIndex(filteredVariables.findIndex((item) => item.name === variable.name))}
                    onClick={() => insertVariable(variable.name)}
                  >
                    <code>{variableToken(variable.name)}</code>
                    <span>{variable.description}</span>
                  </button>
                ))}
              </section>
            )) : (
              <div className="pm-variable-empty">{tr.varSuggestionsEmpty}</div>
            )}
          </aside>
          <section className="pm-variable-compose">
            <label htmlFor="pm-variable-builder-text">{tr.varValueLbl}</label>
            <div id="pm-variable-builder-text" className="pm-variable-monaco">
              <Suspense fallback={<div className="pm-variable-monaco-loading">{tr.loading}</div>}>
                <VariableBuilderMonacoPane
                  className="pm-variable-monaco-editor"
                  theme={monacoTheme}
                  value={draft}
                  ariaLabel={tr.varValueLbl}
                  onChange={(next) => {
                    setDraft(next);
                    window.setTimeout(syncCaret, 0);
                  }}
                  onMount={(editorInst) => {
                    editorRef.current = editorInst;
                    setVariableCompletionOptions(availableVariables);
                  }}
                  onCursorOffsetChange={setCaret}
                />
              </Suspense>
            </div>
            {activePrefix ? (
              <div className="pm-variable-suggestions pm-scroll" role="listbox" aria-label={tr.varSuggestionsAria}>
                {suggestions.length ? (
                  suggestions.map((variable) => (
                    <button key={variable.name} type="button" title={`${variableToken(variable.name)} — ${variable.description || variable.group || ""}`} onClick={() => insertVariable(variable.name)}>
                      <code>{variableToken(variable.name)}</code>
                      <span>{variable.description}</span>
                    </button>
                  ))
                ) : (
                  <span>{tr.varSuggestionsEmpty}</span>
                )}
              </div>
            ) : null}
            <div className="pm-variable-preview" aria-label={tr.varPreviewAria} data-busy={previewBusy ? "true" : undefined} data-error={previewError ? "true" : undefined}>
              <div className="pm-variable-preview-head">
                <div className="pm-variable-preview-label">{tr.varPreviewLbl}</div>
              </div>
              <div className={`pm-variable-preview-text pm-scroll${previewError ? " pm-variable-preview-text--error" : ""}`}>
                {previewBody}
              </div>
            </div>
            <div className="pm-variable-builder-actions">
              {canCreateFromVariable ? (
                <button
                  className="btn pm-variable-from-var-btn"
                  type="button"
                  title={`Create scope variable from this value (${hoistName})`}
                  onClick={createFromVariable}
                >
                  From Variable
                </button>
              ) : null}
              <button
                className="pm-variable-preview-btn"
                type="button"
                title={tr.varPreviewRefresh}
                aria-label={tr.varPreviewRefresh}
                disabled={previewBusy}
                onClick={() => void resolvePreview(draft)}
              >
                <Eye size={16} strokeWidth={1.75} />
              </button>
              <button className="btn" type="button" onClick={() => setDraft("")}>{tr.varBtnClear}</button>
              <button className="btn" type="button" onClick={() => setOpen(false)}>{tr.varBtnCancel}</button>
              <button className="btn" type="button" onClick={applyDraft}>{tr.varBtnApply}</button>
            </div>
          </section>
        </div>
      </div>
    </div>,
    triggerRef.current?.closest(".xblox-app") ?? document.body
  ) : null;

  return (
    <>
      <button ref={triggerRef} className="pm-variable-builder-trigger" type="button" title={dialogTitle} aria-label={dialogTitle} onClick={() => setOpen(true)}>
        ✦
      </button>
      {panel}
    </>
  );
}

type VariableSlashMenuProps = {
  query: string;
  typed: string;
  variables: CommandVariableOption[];
  onPick: (name: string) => void;
  onClose: () => void;
};

function scrollOptionIntoList(list: HTMLElement, option: HTMLElement) {
  const listRect = list.getBoundingClientRect();
  const optionRect = option.getBoundingClientRect();
  if (optionRect.top < listRect.top) list.scrollTop -= listRect.top - optionRect.top;
  else if (optionRect.bottom > listRect.bottom) list.scrollTop += optionRect.bottom - listRect.bottom;
}

function VariableSlashMenu({ query, typed, variables, onPick, onClose }: VariableSlashMenuProps) {
  const tr = useT();
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const filtered = useMemo(() => {
    if (!query) return variables;
    return variables
      .filter((variable) => variable.name.toUpperCase().includes(query))
      .sort((a, b) => {
        const aName = a.name.toUpperCase();
        const bName = b.name.toUpperCase();
        const aStart = aName.startsWith(query) ? 0 : 1;
        const bStart = bName.startsWith(query) ? 0 : 1;
        if (aStart !== bStart) return aStart - bStart;
        const aAt = aName.indexOf(query);
        const bAt = bName.indexOf(query);
        if (aAt !== bAt) return aAt - bAt;
        return aName.localeCompare(bName);
      });
  }, [query, variables]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [query, variables]);

  useEffect(() => {
    const list = listRef.current;
    const option = optionRefs.current[highlightedIndex];
    if (!list || !option) return;
    scrollOptionIntoList(list, option);
  }, [highlightedIndex, filtered]);

  useEffect(() => {
    pushOverlayTrap();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        onCloseRef.current();
        return;
      }
      if (!filtered.length) return;
      const last = filtered.length - 1;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        event.stopPropagation();
        setHighlightedIndex((index) => (index + 1) % filtered.length);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        event.stopPropagation();
        setHighlightedIndex((index) => (index - 1 + filtered.length) % filtered.length);
      } else if (event.key === "Home") {
        event.preventDefault();
        event.stopPropagation();
        setHighlightedIndex(0);
      } else if (event.key === "End") {
        event.preventDefault();
        event.stopPropagation();
        setHighlightedIndex(last);
      } else if (event.key === "PageDown" || event.key === "PageUp") {
        event.preventDefault();
        event.stopPropagation();
        const list = listRef.current;
        const row = optionRefs.current[highlightedIndex]?.offsetHeight
          || optionRefs.current[0]?.offsetHeight
          || 40;
        const page = Math.max(1, Math.floor((list?.clientHeight || row) / row) - 1);
        const delta = event.key === "PageDown" ? page : -page;
        setHighlightedIndex((index) => Math.max(0, Math.min(last, index + delta)));
      } else if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        onPick(filtered[highlightedIndex]?.name ?? filtered[0].name);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      popOverlayTrap();
    };
  }, [filtered, highlightedIndex, onPick]);

  const style: CSSProperties = {
    position: "fixed",
    zIndex: 10050,
    top: "50%",
    left: "50%",
    right: "auto",
    transform: "translate(-50%, -50%)",
    width: Math.min(420, window.innerWidth - 32),
  };

  return createPortal(
    <div
      className="pm-variable-inline-menu"
      style={style}
      role="dialog"
      data-state="open"
      aria-label={tr.varSuggestionsAria}
      onMouseDown={(event) => event.preventDefault()}
    >
      <div className="pm-variable-inline-query">{typed}</div>
      <div ref={listRef} className="pm-variable-inline-list pm-scroll" role="listbox">
        {filtered.length ? filtered.map((variable, index) => (
          <button
            key={variable.name}
            ref={(node) => { optionRefs.current[index] = node; }}
            type="button"
            role="option"
            aria-selected={index === highlightedIndex}
            className={index === highlightedIndex ? "active" : ""}
            onMouseEnter={() => setHighlightedIndex(index)}
            onClick={() => onPick(variable.name)}
          >
            <code>{variableToken(variable.name)}</code>
            <small>{variable.group ? `${variable.group} — ` : ""}{variable.description || variable.name}</small>
          </button>
        )) : (
          <div className="pm-variable-empty">{tr.varSuggestionsEmpty}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function useVariableSlashMenu(
  value: string,
  variables: CommandVariableOption[] | undefined,
  onChange: (value: string) => void,
  fieldRef: RefObject<HTMLInputElement | HTMLTextAreaElement | null>,
  enabled = true,
) {
  const availableVariables = useMemo(() => normalizedVariables(variables), [variables]);
  const [menu, setMenu] = useState<{ query: string; tokenStart: number; caret: number; anchor: DOMRect } | null>(null);

  const syncMenu = useCallback((nextValue: string, caret: number) => {
    if (!enabled) {
      setMenu(null);
      return;
    }
    const anchor = fieldRef.current?.getBoundingClientRect();
    const prefix = (enabled ? currentSlashPrefix(nextValue, caret) : null)
      ?? currentVariablePrefix(nextValue, caret)
      ?? currentBarePrefix(nextValue, caret, availableVariables);
    if (!prefix || !anchor) {
      setMenu(null);
      return;
    }
    setMenu({ query: prefix.query, tokenStart: prefix.tokenStart, caret, anchor });
  }, [availableVariables, enabled, fieldRef]);

  const onFieldChange = useCallback((nextValue: string, caret: number) => {
    onChange(nextValue);
    syncMenu(nextValue, caret);
  }, [onChange, syncMenu]);

  const onFieldKeyDown = useCallback((event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (!menu) return;
    if (event.key === "Escape") {
      event.preventDefault();
      setMenu(null);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End" || event.key === "PageDown" || event.key === "PageUp" || event.key === "Enter") {
      event.preventDefault();
    }
  }, [menu]);

  const closeMenu = useCallback(() => setMenu(null), []);

  const pickVariable = useCallback((name: string) => {
    if (!menu) return;
    const token = variableToken(name);
    const nextValue = value.slice(0, menu.tokenStart) + token + value.slice(menu.caret);
    onChange(nextValue);
    setMenu(null);
    window.setTimeout(() => {
      const field = fieldRef.current;
      if (!field) return;
      const nextCaret = menu.tokenStart + token.length;
      field.focus();
      field.setSelectionRange(nextCaret, nextCaret);
    }, 0);
  }, [fieldRef, menu, onChange, value]);

  const slashMenu = menu ? (
    <VariableSlashMenu
      query={menu.query}
      typed={value.slice(menu.tokenStart, menu.caret)}
      variables={availableVariables}
      onPick={pickVariable}
      onClose={closeMenu}
    />
  ) : null;

  return { onFieldChange, onFieldKeyDown, syncMenu, closeMenu, slashMenu };
}

function bindVariableFieldHandlers(
  readOnly: boolean | undefined,
  onFieldChange: (nextValue: string, caret: number) => void,
  onFieldKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void,
  syncMenu: (nextValue: string, caret: number) => void,
  closeMenu: () => void,
  onBlur?: () => void,
  onFocus?: () => void,
  slashMenuEnabled = true,
) {
  return {
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const caret = event.target.selectionStart ?? event.target.value.length;
      onFieldChange(event.target.value, caret);
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      onFieldKeyDown(event);
      if (slashMenuEnabled && event.key === "/" && !readOnly) {
        window.setTimeout(() => {
          const field = event.currentTarget;
          syncMenu(field.value, field.selectionStart ?? field.value.length);
        }, 0);
      }
    },
    onFocus: () => {
      onFocus?.();
    },
    onBlur: () => {
      window.setTimeout(() => {
        closeMenu();
        onBlur?.();
      }, 120);
    },
    onClick: (event: React.MouseEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      syncMenu(event.currentTarget.value, event.currentTarget.selectionStart ?? event.currentTarget.value.length);
    },
    onKeyUp: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End" || event.key === "PageDown" || event.key === "PageUp" || event.key === "Enter" || event.key === "Escape") return;
      syncMenu(event.currentTarget.value, event.currentTarget.selectionStart ?? event.currentTarget.value.length);
    },
  };
}

function useFocusedDraft(value: string, onChange: (value: string) => void) {
  const focusedRef = useRef(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (!focusedRef.current) setDraft(value);
  }, [value]);

  const emit = useCallback((next: string) => {
    setDraft(next);
    onChange(next);
  }, [onChange]);

  const wrapFocus = (handler?: () => void) => () => {
    focusedRef.current = true;
    handler?.();
  };
  const wrapBlur = (handler?: () => void) => () => {
    focusedRef.current = false;
    handler?.();
  };

  return { draft, emit, wrapFocus, wrapBlur };
}

export function VariableInputField({ value, variables, onChange, onBlur, onFocus, placeholder, title, inputStyle, readOnly, slashMenu: slashMenuEnabled = true, fieldName, label, sourceValue, className }: VariableInputFieldProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { draft, emit, wrapFocus, wrapBlur } = useFocusedDraft(value, onChange);
  const { onFieldChange, onFieldKeyDown, syncMenu, closeMenu, slashMenu } = useVariableSlashMenu(draft, variables, emit, inputRef, slashMenuEnabled);
  const fieldHandlers = bindVariableFieldHandlers(readOnly, onFieldChange, onFieldKeyDown, syncMenu, closeMenu, wrapBlur(onBlur), wrapFocus(onFocus), slashMenuEnabled);

  return (
    <div className="pm-variable-field">
      <input
        ref={inputRef}
        className={className}
        value={draft}
        readOnly={readOnly}
        {...fieldHandlers}
        placeholder={placeholder}
        title={title}
        style={inputStyle}
      />
      {!readOnly ? (
        <VariableBuilderButton
          value={draft}
          variables={variables}
          onChange={emit}
          fieldName={fieldName}
          label={label}
          sourceValue={sourceValue}
        />
      ) : null}
      {!readOnly ? slashMenu : null}
    </div>
  );
}

export function VariableTextField({
  value,
  variables,
  onChange,
  rows = 1,
  placeholder,
  title,
  inputStyle,
  readOnly,
  onBlur,
  onFocus,
  className = "pm-custom-args-textarea pm-scroll",
  slashMenu: slashMenuEnabled = true,
  fieldName,
  label,
  sourceValue,
}: VariableTextFieldProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const { draft, emit, wrapFocus, wrapBlur } = useFocusedDraft(value, onChange);
  const { onFieldChange, onFieldKeyDown, syncMenu, closeMenu, slashMenu } = useVariableSlashMenu(draft, variables, emit, textareaRef, slashMenuEnabled);
  const fieldHandlers = bindVariableFieldHandlers(readOnly, onFieldChange, onFieldKeyDown, syncMenu, closeMenu, wrapBlur(onBlur), wrapFocus(onFocus), slashMenuEnabled);

  return (
    <div className="pm-variable-field pm-variable-field--textarea">
      <textarea
        ref={textareaRef}
        className={className}
        rows={rows}
        value={draft}
        readOnly={readOnly}
        {...fieldHandlers}
        placeholder={placeholder}
        title={title}
        style={inputStyle}
      />
      {!readOnly ? (
        <VariableBuilderButton
          value={draft}
          variables={variables}
          onChange={emit}
          fieldName={fieldName}
          label={label}
          sourceValue={sourceValue}
        />
      ) : null}
      {!readOnly ? slashMenu : null}
    </div>
  );
}

function withCurrentSelectOption(options: SelectOption[], value: string): SelectOption[] {
  if (!value || options.some((option) => option.value === value)) return options;
  return [{ value, label: value }, ...options];
}

export function VariableSelectRow({
  value,
  variables,
  onChange,
  fieldName,
  label,
  sourceValue,
  children,
}: {
  value: string;
  variables?: CommandVariableOption[];
  onChange: (value: string) => void;
  fieldName?: string;
  label?: string;
  sourceValue?: unknown;
  children: ReactNode;
}) {
  return (
    <div className="pm-variable-field pm-variable-field--select">
      {children}
      <VariableBuilderButton
        value={value}
        variables={variables}
        onChange={onChange}
        fieldName={fieldName}
        label={label}
        sourceValue={sourceValue ?? value}
      />
    </div>
  );
}

export function VariableSelectField({
  value,
  options,
  onChange,
  variables,
  placeholder,
  disabled,
  searchable,
  creatable,
  searchPlaceholder,
  emptyLabel,
  order,
  fieldName,
  label,
  sourceValue,
}: {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  variables?: CommandVariableOption[];
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
  creatable?: boolean;
  searchPlaceholder?: string;
  emptyLabel?: string;
  order?: "given" | "alpha";
  fieldName?: string;
  label?: string;
  sourceValue?: unknown;
}) {
  return (
    <VariableSelectRow
      value={value}
      variables={variables}
      onChange={onChange}
      fieldName={fieldName}
      label={label}
      sourceValue={sourceValue}
    >
      <Select
        value={value}
        onChange={onChange}
        options={withCurrentSelectOption(options, value)}
        placeholder={placeholder}
        disabled={disabled}
        searchable={searchable}
        creatable={creatable}
        searchPlaceholder={searchPlaceholder}
        emptyLabel={emptyLabel}
        order={order}
      />
    </VariableSelectRow>
  );
}
