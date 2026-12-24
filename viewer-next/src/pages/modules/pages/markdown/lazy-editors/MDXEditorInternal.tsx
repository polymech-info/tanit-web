import React, { useEffect, useMemo } from 'react';
import {
    MDXEditor, headingsPlugin, linkPlugin,
    toolbarPlugin, imagePlugin,
    quotePlugin, thematicBreakPlugin, tablePlugin,
    UndoRedo, BoldItalicUnderlineToggles,
    InsertThematicBreak,
    InsertTable, ListsToggle, listsPlugin, codeBlockPlugin, codeMirrorPlugin
} from '@mdxeditor/editor';
import '@mdxeditor/editor/style.css';
import '@/styles/mdx-editor-theme.css';
import { InsertCustomImage, MicrophoneTranscribe, FullscreenToggle, SaveButton } from '@/components/EditorActions';
import { useMdxEditorDarkMode } from '@/modules/pages/markdown/useMdxEditorDarkMode';
import { mdxCodeMirrorDarkExtensions } from '@/modules/pages/markdown/mdxCodeMirrorDarkExtensions';
import { linkEditorPlugin, InsertLinkToolbarButton } from './LinkPlugin';

export interface MDXEditorWithImagePickerProps {
    value: string;
    onChange: (markdown: string) => void;
    placeholder: string;
    onRequestImage: () => Promise<string>;
    onTextInsert: (text: string) => void;
    onSelectionChange?: (selectedText: string) => void;
    isFullscreen: boolean;
    onToggleFullscreen: () => void;
    onSave?: () => void;
    editorRef: React.MutableRefObject<any>;
    /** When set, overrides `html.dark` (viewer host passes this from `status.features.theme`). */
    isDarkTheme?: boolean;
}

const defaultSnippetContent = `
export default function App() {
  return (
    <div className="App">
      <h1>Hello CodeSandbox</h1>
      <h2>Start editing to see some magic happen!</h2>
    </div>
  );
}
`.trim()

export default function MDXEditorInternal({
    value,
    onChange,
    placeholder,
    onRequestImage,
    onTextInsert,
    onSelectionChange,
    isFullscreen,
    onToggleFullscreen,
    onSave,
    editorRef,
    isDarkTheme,
}: MDXEditorWithImagePickerProps) {
    // Handle text selection changes
    useEffect(() => {
        const handleSelectionChange = () => {
            if (onSelectionChange) {
                const selection = window.getSelection();
                if (selection && selection.toString().trim()) {
                    onSelectionChange(selection.toString().trim());
                } else {
                    onSelectionChange('');
                }
            }
        };

        // Add selection change listener
        document.addEventListener('selectionchange', handleSelectionChange);

        return () => {
            document.removeEventListener('selectionchange', handleSelectionChange);
        };
    }, [onSelectionChange]);

    const isDarkMode = useMdxEditorDarkMode(isDarkTheme);

    const allPlugins = React.useMemo(() => [
        headingsPlugin(),
        linkPlugin(),
        linkEditorPlugin(),
        imagePlugin(),
        quotePlugin(),
        thematicBreakPlugin(),
        listsPlugin(),
        tablePlugin(),
        codeBlockPlugin({ defaultCodeBlockLanguage: 'js' }),
        codeMirrorPlugin({
            codeBlockLanguages: {
                js: 'JavaScript',
                css: 'CSS',
                'json': 'JSON',
                'custom-gallery': 'JSON',
                '': 'Text'
            },
            codeMirrorExtensions: isDarkMode ? mdxCodeMirrorDarkExtensions() : [],
        }),
        //sandpackPlugin({ sandpackConfig: simpleSandpackConfig }),
        toolbarPlugin({
            toolbarClassName: 'mdx-toolbar',
            toolbarContents: () => (
                <>
                    <UndoRedo />
                    <ListsToggle />
                    <BoldItalicUnderlineToggles />
                    <InsertLinkToolbarButton />
                    <InsertThematicBreak />
                    <InsertTable />
                    <InsertCustomImage onRequestImage={onRequestImage} />
                    <SaveButton onSave={onSave} />
                </>
            )
        })
    ], [onRequestImage, isDarkMode]);

    return (
        <MDXEditor
            className={isDarkMode ? 'dark-theme dark-editor' : ''}
            ref={editorRef}
            markdown={value || ''}
            onChange={onChange}
            plugins={allPlugins}
            placeholder={placeholder}
            contentEditableClassName={`prose prose-sm max-w-none ${isDarkMode ? 'prose-invert' : ''}`}
        />
    );
}
