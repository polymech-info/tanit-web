import React, { useCallback, useMemo } from "react";
import {
  MDXEditor,
  headingsPlugin,
  linkPlugin,
  linkDialogPlugin,
  toolbarPlugin,
  quotePlugin,
  thematicBreakPlugin,
  tablePlugin,
  imagePlugin,
  markdownShortcutPlugin,
  searchPlugin,
  frontmatterPlugin,
  UndoRedo,
  BoldItalicUnderlineToggles,
  BlockTypeSelect,
  InsertThematicBreak,
  InsertTable,
  ListsToggle,
  CreateLink,
  listsPlugin,
  codeBlockPlugin,
  codeMirrorPlugin,
} from "@mdxeditor/editor";
import "@mdxeditor/editor/style.css";
import "@/styles/mdx-editor-theme.css";
import "./mdx-editor-viewer.css";
import { useMdxEditorDarkMode } from "@/modules/pages/markdown/useMdxEditorDarkMode";
import { mdxCodeMirrorDarkExtensions } from "@/modules/pages/markdown/mdxCodeMirrorDarkExtensions";
import { resolveMarkdownAssetUrl } from "@/viewers/markdown/markdownBaseUrl";
import {
  InsertCitationButton,
  InsertDisplayMathButton,
  InsertFootnoteButton,
  InsertInlineMathButton,
} from "@/viewers/markdown/lazy-editors/ScientificInsertToolbar";

const CODE_BLOCK_LANGUAGES = {
  "": "Text",
  text: "Text",
  js: "JavaScript",
  javascript: "JavaScript",
  ts: "TypeScript",
  typescript: "TypeScript",
  css: "CSS",
  json: "JSON",
  html: "HTML",
  markdown: "Markdown",
  md: "Markdown",
  python: "Python",
  py: "Python",
  bash: "Bash",
  sh: "Shell",
  sql: "SQL",
  yaml: "YAML",
  yml: "YAML",
  xml: "XML",
  rust: "Rust",
  go: "Go",
  cpp: "C++",
  c: "C",
  math: "Math",
};

export interface MDXEditorViewerProps {
  value: string;
  onChange: (markdown: string) => void;
  placeholder?: string;
  isDarkTheme?: boolean;
  baseUrl?: string;
  assetEpoch?: number;
  editorRef: React.MutableRefObject<unknown>;
}

export default function MDXEditorInternal({
  value,
  onChange,
  placeholder,
  isDarkTheme = false,
  baseUrl,
  assetEpoch,
  editorRef,
}: MDXEditorViewerProps) {
  const isDarkMode = useMdxEditorDarkMode(isDarkTheme);
  const imagePreviewHandler = useCallback(
    async (src: string) => resolveMarkdownAssetUrl(src, baseUrl, assetEpoch),
    [assetEpoch, baseUrl],
  );

  const plugins = useMemo(
    () => [
      frontmatterPlugin(),
      headingsPlugin(),
      linkPlugin(),
      linkDialogPlugin(),
      quotePlugin(),
      thematicBreakPlugin(),
      listsPlugin(),
      tablePlugin(),
      markdownShortcutPlugin(),
      searchPlugin(),
      imagePlugin({
        disableImageSettingsButton: true,
        disableImageResize: true,
        imagePreviewHandler,
      }),
      codeBlockPlugin({ defaultCodeBlockLanguage: "text" }),
      codeMirrorPlugin({
        codeBlockLanguages: CODE_BLOCK_LANGUAGES,
        codeMirrorExtensions: isDarkMode ? mdxCodeMirrorDarkExtensions() : [],
      }),
      toolbarPlugin({
        toolbarClassName: "mdx-toolbar mdx-toolbar-viewer",
        toolbarContents: () => (
          <>
            <UndoRedo />
            <BlockTypeSelect />
            <BoldItalicUnderlineToggles />
            <ListsToggle />
            <CreateLink />
            <InsertThematicBreak />
            <InsertTable />
            <InsertInlineMathButton />
            <InsertDisplayMathButton />
            <InsertCitationButton />
            <InsertFootnoteButton />
          </>
        ),
      }),
    ],
    [imagePreviewHandler, isDarkMode],
  );

  return (
    <MDXEditor
      className={isDarkMode ? "dark-theme dark-editor mdx-editor-viewer-root" : "mdx-editor-viewer-root"}
      ref={editorRef}
      markdown={value || ""}
      onChange={onChange}
      plugins={plugins}
      placeholder={placeholder}
      contentEditableClassName={`prose prose-sm max-w-none p-8 ${isDarkMode ? "prose-invert" : ""}`}
    />
  );
}
