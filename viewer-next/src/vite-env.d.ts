interface ImportMetaEnv {
  readonly VITE_PAGE_EDITOR_ENV?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_EDIT_MODE?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_AI_LAYOUT?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_AI_ASSISTANT?: string;
  readonly VITE_PAGE_HOME_WIDGETS?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_CATEGORIES?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_TYPES?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_VARIABLES?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_I18N?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_PAGE_TRANSLATIONS?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_WIDGET_TRANSLATIONS?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_EMAIL?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_EMAIL_PREVIEW?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_EMAIL_SEND?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_PARENT_PICKER?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_CHILD_PAGES?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_LAYOUT_IMPORT_EXPORT?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_LAYOUT_TEMPLATES?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_WIDGET_SNIPPETS?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_MEDIA_WIDGETS?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_FEED_WIDGETS?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_VFS?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_SUPPORT_CHAT_WIDGET?: string;
  readonly VITE_PAGE_EDITOR_ENABLE_COMPETITORS_MAP_WIDGET?: string;
  readonly VITE_VIEWER_SOURCE_PAGE_STANDALONE?: string;
  readonly VITE_VIEWER_MARKDOWN_MERMAID_RENDERER?: "standard" | "beautiful";
  readonly VITE_SERVER_IMAGE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  PM_TABLER_FILLED_BASE_URL?: string;
}
