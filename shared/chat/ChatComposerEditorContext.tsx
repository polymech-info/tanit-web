import { createContext, useContext, useMemo } from "react";

import type { SearchCollectedEntity } from "../search/searchCollect";

type ChatComposerEditorContextValue = {
  onPillClick?: (entity: SearchCollectedEntity, event?: { detail?: number }) => void;
};

const ChatComposerEditorContext = createContext<ChatComposerEditorContextValue>({});

export function ChatComposerEditorProvider({
  onPillClick,
  children,
}: ChatComposerEditorContextValue & { children: React.ReactNode }) {
  const value = useMemo(() => ({ onPillClick }), [onPillClick]);
  return (
    <ChatComposerEditorContext.Provider value={value}>
      {children}
    </ChatComposerEditorContext.Provider>
  );
}

export function useChatComposerEditorContext(): ChatComposerEditorContextValue {
  return useContext(ChatComposerEditorContext);
}
