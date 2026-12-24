import { useCallback, useMemo, type ReactNode } from "react";
import Editor, { type OnMount } from "@monaco-editor/react";
import type { editor } from "monaco-editor";
import "./monacoSetup";

export type MonacoEditorPreset = "minimal" | "full";

type MonacoTextEditorProps = {
  value: string;
  onChange: (value: string) => void;
  language?: string;
  theme?: string;
  preset?: MonacoEditorPreset;
  options?: editor.IStandaloneEditorConstructionOptions;
  className?: string;
  loading?: ReactNode;
  beforeMount?: (monacoApi: Parameters<OnMount>[1]) => void;
  onMount?: OnMount;
  onCursorOffsetChange?: (offset: number) => void;
};

function presetOptions(preset: MonacoEditorPreset): editor.IStandaloneEditorConstructionOptions {
  if (preset === "minimal") {
    return {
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
  }

  return {
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    lineNumbers: "on",
    renderWhitespace: "none",
    fontSize: 13,
    fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', Consolas, 'Courier New', monospace",
    padding: { top: 8, bottom: 8 },
    automaticLayout: true,
    tabSize: 2,
    insertSpaces: true,
    folding: true,
    bracketPairColorization: { enabled: true },
    renderLineHighlight: "all",
    smoothScrolling: true,
    cursorBlinking: "smooth",
    contextmenu: true,
  };
}

export function MonacoTextEditor({
  value,
  onChange,
  language = "plaintext",
  theme = "vs-dark",
  preset = "full",
  options,
  className,
  loading,
  beforeMount,
  onMount,
  onCursorOffsetChange,
}: MonacoTextEditorProps) {
  const editorOptions = useMemo(
    () => ({ ...presetOptions(preset), ...options }),
    [options, preset],
  );

  const handleMount: OnMount = useCallback((editorInst, monacoApi) => {
    const updateCursor = () => {
      const model = editorInst.getModel();
      const position = editorInst.getPosition();
      if (!model || !position) return;
      onCursorOffsetChange?.(model.getOffsetAt(position));
    };
    editorInst.onDidChangeCursorPosition(updateCursor);
    updateCursor();
    onMount?.(editorInst, monacoApi);
  }, [onCursorOffsetChange, onMount]);

  return (
    <div className={className ?? "pm-monaco-text-editor"} style={{ width: "100%", height: "100%", minHeight: 0 }}>
      <Editor
        height="100%"
        language={language}
        value={value}
        theme={theme}
        onChange={(next) => onChange(next ?? "")}
        beforeMount={beforeMount}
        onMount={handleMount}
        loading={loading}
        options={editorOptions}
      />
    </div>
  );
}
