import { useCallback, useState } from "react";

const MAX_HISTORY_LENGTH = 50;

export const usePromptHistory = (_settingsKey: string = "promptHistory") => {
  const [promptHistory, setPromptHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [prompt, setPrompt] = useState("");

  const addPromptToHistory = useCallback((nextPrompt: string) => {
    if (!nextPrompt.trim()) return;
    setPromptHistory((history) => {
      if (history[0] === nextPrompt) return history;
      return [nextPrompt, ...history.filter((item) => item !== nextPrompt)].slice(0, MAX_HISTORY_LENGTH);
    });
    setHistoryIndex(-1);
  }, []);

  const navigateHistory = useCallback((direction: "up" | "down") => {
    setHistoryIndex((previousIndex) => {
      const nextIndex =
        direction === "up"
          ? Math.min(previousIndex + 1, promptHistory.length - 1)
          : Math.max(previousIndex - 1, -1);

      if (nextIndex !== previousIndex) {
        setPrompt(nextIndex === -1 ? "" : promptHistory[nextIndex] ?? "");
      }

      return nextIndex;
    });
  }, [promptHistory]);

  return {
    prompt,
    setPrompt,
    promptHistory,
    historyIndex,
    navigateHistory,
    addPromptToHistory,
    setHistoryIndex,
  };
};
