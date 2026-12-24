import { useCallback, useRef, useState, type RefObject } from "react";

import { createCollectedEntity, createCollectedEntityFromExtra } from "../search/searchCollect";
import type { AtTriggerMatch } from "../search/searchCollectDocument";
import { parseCollectPlainText } from "../search/searchCollectPlainText";
import type { SearchExtraItem } from "../search/searchExtraItems";
import type { SearchHit } from "../search/SearchResults";
import type { ChatComposerEditorHandle } from "./ChatComposerEditor";

export type UseLexicalChatComposerConfig = {
  seed?: string;
  onAfterCollectHit?: (hit: SearchHit, index: number) => void;
  onAfterCollectExtraItem?: (item: SearchExtraItem, index: number) => void;
};

export type UseLexicalChatComposerReturn = {
  editorHandleRef: RefObject<ChatComposerEditorHandle | null>;
  value: string;
  onChange: (next: string) => void;
  focusRequestToken: number;
  onAtTriggerChange: (match: AtTriggerMatch | null) => void;
  atTrigger: AtTriggerMatch | null;
  collectHit: (hit: SearchHit, index: number) => void;
  collectExtraItem: (item: SearchExtraItem, index: number) => void;
  /** Delete the in-progress `@` / `/` fragment without inserting a pill. */
  dismissAtTrigger: () => void;
  reset: (seed?: string) => void;
  requestFocus: () => void;
  getPlainText: () => string;
};

/** State hook for ChatComposerEditor — drop-in shape for ChatComposerDock migration. */
export function useLexicalChatComposer(config: UseLexicalChatComposerConfig = {}): UseLexicalChatComposerReturn {
  const { seed = "", onAfterCollectHit, onAfterCollectExtraItem } = config;

  const editorHandleRef = useRef<ChatComposerEditorHandle | null>(null);
  const [value, setValue] = useState(seed);
  const [focusRequestToken, setFocusRequestToken] = useState(0);
  const [atTrigger, setAtTrigger] = useState<AtTriggerMatch | null>(null);
  const valueRef = useRef(seed);

  const onChange = useCallback((next: string) => {
    valueRef.current = next;
    setValue(next);
  }, []);

  const onAtTriggerChange = useCallback((match: AtTriggerMatch | null) => {
    setAtTrigger((prev) => {
      if (prev === match) return prev;
      if (!prev && !match) return prev;
      if (
        prev
        && match
        && prev.trigger === match.trigger
        && prev.start === match.start
        && prev.end === match.end
        && prev.query === match.query
      ) {
        return prev;
      }
      return match;
    });
  }, []);

  const requestFocus = useCallback(() => {
    setFocusRequestToken((token) => token + 1);
  }, []);

  const collectHit = useCallback((hit: SearchHit, index: number) => {
    editorHandleRef.current?.insertHit(hit);
    requestFocus();
    onAfterCollectHit?.(hit, index);
  }, [onAfterCollectHit, requestFocus]);

  const collectExtraItem = useCallback((item: SearchExtraItem, index: number) => {
    editorHandleRef.current?.insertExtraItem(item);
    requestFocus();
    onAfterCollectExtraItem?.(item, index);
  }, [onAfterCollectExtraItem, requestFocus]);

  const dismissAtTrigger = useCallback(() => {
    editorHandleRef.current?.removeAtTrigger();
    setAtTrigger(null);
    requestFocus();
  }, [requestFocus]);

  const reset = useCallback((nextSeed = "") => {
    valueRef.current = nextSeed;
    setValue(nextSeed);
    setAtTrigger(null);
    // Force re-parse on next render via value prop; clear if empty.
    if (!nextSeed) editorHandleRef.current?.clear();
    else parseCollectPlainText(nextSeed);
  }, []);

  const getPlainText = useCallback(() => valueRef.current, []);

  return {
    editorHandleRef,
    value,
    onChange,
    focusRequestToken,
    onAtTriggerChange,
    atTrigger,
    collectHit,
    collectExtraItem,
    dismissAtTrigger,
    reset,
    requestFocus,
    getPlainText,
  };
}

export { createCollectedEntity, createCollectedEntityFromExtra };
