import { useCallback, useEffect, useMemo } from "react";
import Editor, { type OnMount } from "@monaco-editor/react";
import type { editor } from "monaco-editor/esm/vs/editor/editor.api";
import "@pm/viewer/viewers/editor/monacoSetupEdcore";
import type { CommandVariableOption } from "./types";

const VARIABLE_LANGUAGE_ID = "pm-variable-expression";
const VARIABLE_COMPLETION_KEY = "__pmVariableCompletionOptions";

export type VariableBuilderInlineEditor = {
  focus: () => void;
  getModel: () => {
    getOffsetAt: (position: unknown) => number;
    getPositionAt: (offset: number) => unknown;
  } | null;
  getPosition: () => unknown;
  setPosition: (position: unknown) => void;
  onKeyDown: (listener: (event: { browserEvent: KeyboardEvent }) => void) => void;
  trigger: (source: string, handlerId: string, payload: unknown) => void;
};

function variableToken(name: string) {
  return "${" + name + "}";
}

function variableCompletionOptions(): CommandVariableOption[] {
  if (typeof window === "undefined") return [];
  const value = (window as unknown as Record<string, unknown>)[VARIABLE_COMPLETION_KEY];
  return Array.isArray(value) ? (value as CommandVariableOption[]) : [];
}

function ensureVariableLanguage(monacoApi: unknown) {
  const api = monacoApi as {
    languages?: {
      getLanguages?: () => Array<{ id?: string }>;
      register: (lang: { id: string }) => void;
      setMonarchTokensProvider: (id: string, provider: unknown) => void;
      registerCompletionItemProvider: (id: string, provider: unknown) => void;
      CompletionItemKind: { Variable: unknown };
    };
    editor?: { defineTheme?: (name: string, theme: unknown) => void };
    Range: new (line: number, col: number, endLine: number, endCol: number) => unknown;
    __pmVariableLanguage?: boolean;
    __pmVariableCompletion?: boolean;
  };
  if (!api?.languages) return;
  api.editor?.defineTheme?.("pm-variable-light", {
    base: "vs",
    inherit: true,
    rules: [
      { token: "pm-variable-brace", foreground: "dc2626", fontStyle: "bold" },
      { token: "pm-variable-scope", foreground: "7c3aed", fontStyle: "bold" },
      { token: "pm-variable-name", foreground: "0f766e", fontStyle: "bold" },
      { token: "pm-variable-separator", foreground: "ea580c", fontStyle: "bold" },
      { token: "pm-variable-text", foreground: "334155" },
    ],
    colors: {
      "editor.background": "#ffffff",
      "editorLineNumber.foreground": "#94a3b8",
    },
  });
  api.editor?.defineTheme?.("pm-variable-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "pm-variable-brace", foreground: "f87171", fontStyle: "bold" },
      { token: "pm-variable-scope", foreground: "c084fc", fontStyle: "bold" },
      { token: "pm-variable-name", foreground: "5eead4", fontStyle: "bold" },
      { token: "pm-variable-separator", foreground: "fbbf24", fontStyle: "bold" },
      { token: "pm-variable-text", foreground: "cbd5e1" },
    ],
    colors: {
      "editor.background": "#1f1f1f",
      "editorLineNumber.foreground": "#71717a",
    },
  });
  if (!api.__pmVariableLanguage) {
    const languages = api.languages.getLanguages?.() ?? [];
    if (!languages.some((item) => item.id === VARIABLE_LANGUAGE_ID)) {
      api.languages.register({ id: VARIABLE_LANGUAGE_ID });
    }
    api.languages.setMonarchTokensProvider(VARIABLE_LANGUAGE_ID, {
      tokenizer: {
        root: [
          [/\$\{/, "pm-variable-brace", "@variable"],
          [/./, "pm-variable-text"],
        ],
        variable: [
          [/\}/, "pm-variable-brace", "@pop"],
          [/(USER|ENV|KNOWNFOLDER|PATH_DIR|PATH_NAME|PATH_EXT|PATH_BASE|PATH_ABS)(?=:)/, "pm-variable-scope"],
          [/:/, "pm-variable-separator"],
          [/[A-Za-z0-9_]+/, "pm-variable-name"],
          [/./, "pm-variable-text"],
        ],
      },
    });
    api.__pmVariableLanguage = true;
  }
  if (!api.__pmVariableCompletion) {
    api.languages.registerCompletionItemProvider(VARIABLE_LANGUAGE_ID, {
      triggerCharacters: ["$", "{"],
      provideCompletionItems(model: { getLineContent: (line: number) => string }, position: { lineNumber: number; column: number }) {
        const line = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
        const dollarMatch = line.match(/\$\{?[A-Za-z0-9_:]*$/);
        let query = "";
        let startColumn = position.column;
        if (dollarMatch) {
          query = (dollarMatch[0].match(/[A-Za-z0-9_:]+$/)?.[0] ?? "").toUpperCase();
          startColumn = position.column - dollarMatch[0].length;
        }
        const range = new api.Range(position.lineNumber, startColumn, position.lineNumber, position.column);
        const variables = variableCompletionOptions();
        const filtered = dollarMatch
          ? (query
            ? variables.filter((variable) => {
              const haystack = `${variable.name} ${variable.group || ""} ${variable.description || ""}`.toUpperCase();
              return haystack.includes(query);
            })
            : variables)
          : variables;
        const suggestions = filtered.map((variable, index) => ({
          label: variable.name,
          kind: api.languages!.CompletionItemKind.Variable,
          insertText: variableToken(variable.name),
          range: dollarMatch ? range : new api.Range(position.lineNumber, position.column, position.lineNumber, position.column),
          sortText: String(index).padStart(5, "0"),
          detail: variable.group || "Variable",
          documentation: variable.description || variable.name,
        }));
        return { suggestions };
      },
    });
    api.__pmVariableCompletion = true;
  }
}

const MINIMAL_OPTIONS: editor.IStandaloneEditorConstructionOptions = {
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  lineNumbers: "off",
  glyphMargin: false,
  folding: false,
  lineDecorationsWidth: 14,
  lineNumbersMinChars: 0,
  overviewRulerBorder: false,
  hideCursorInOverviewRuler: true,
  renderLineHighlight: "none",
  renderWhitespace: "none",
  scrollbar: {
    verticalScrollbarSize: 8,
    horizontalScrollbarSize: 8,
    useShadows: false,
  },
  fontSize: 13,
  fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', Consolas, 'Courier New', monospace",
  padding: { top: 10, bottom: 10 },
  automaticLayout: true,
  tabSize: 2,
  insertSpaces: true,
  wordWrap: "on",
  quickSuggestions: { other: true, comments: false, strings: true },
  suggestOnTriggerCharacters: true,
  wordBasedSuggestions: "off",
  contextmenu: true,
};

export type VariableBuilderMonacoPaneProps = {
  className?: string;
  theme: string;
  value: string;
  ariaLabel: string;
  onChange: (value: string) => void;
  onMount: (editor: VariableBuilderInlineEditor) => void;
  onCursorOffsetChange: (offset: number) => void;
};

export function VariableBuilderMonacoPane({
  className,
  theme,
  value,
  ariaLabel,
  onChange,
  onMount,
  onCursorOffsetChange,
}: VariableBuilderMonacoPaneProps) {
  const editorOptions = useMemo(
    () => ({
      ...MINIMAL_OPTIONS,
      ariaLabel,
      wordWrap: "on" as const,
      quickSuggestions: { other: true, comments: false, strings: true },
      suggestOnTriggerCharacters: true,
      wordBasedSuggestions: "off" as const,
    }),
    [ariaLabel],
  );

  useEffect(() => {
    const t0 = performance.now();
    console.info(
      `[settings-app] monaco:pane:mount ${JSON.stringify({ sinceNavMs: Math.round(t0) })}`,
    );
    return () => {
      console.info(
        `[settings-app] monaco:pane:unmount ${JSON.stringify({
          livedMs: Math.round(performance.now() - t0),
        })}`,
      );
    };
  }, []);

  const handleMount: OnMount = useCallback((editorInst, monacoApi) => {
    const mountT0 = performance.now();
    ensureVariableLanguage(monacoApi);
    onMount(editorInst as unknown as VariableBuilderInlineEditor);
    console.info(
      `[settings-app] monaco:editor:ready ${JSON.stringify({
        ms: Math.round(performance.now() - mountT0),
        sinceNavMs: Math.round(performance.now()),
      })}`,
    );
    editorInst.focus();
    const updateCursor = () => {
      const model = editorInst.getModel();
      const position = editorInst.getPosition();
      if (!model || !position) return;
      onCursorOffsetChange?.(model.getOffsetAt(position));
    };
    editorInst.onDidChangeCursorPosition(updateCursor);
    updateCursor();
    editorInst.onKeyDown((event) => {
      const key = event.browserEvent.key;
      if (key === "$" || key === "{") {
        window.setTimeout(() => {
          editorInst.trigger("keyboard", "editor.action.triggerSuggest", {});
        }, 0);
      }
    });
  }, [onCursorOffsetChange, onMount]);

  return (
    <div className={className ?? "pm-monaco-text-editor"} style={{ width: "100%", height: "100%", minHeight: 0 }}>
      <Editor
        height="100%"
        language={VARIABLE_LANGUAGE_ID}
        value={value}
        theme={theme}
        onChange={(next) => onChange(next ?? "")}
        beforeMount={ensureVariableLanguage}
        onMount={handleMount}
        options={editorOptions}
      />
    </div>
  );
}
