import { useEffect, useState } from "react";

function readDocumentDark(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.classList.contains("dark");
}

/** Host prop wins; otherwise follow `html.dark` (Win32 viewer sets this from host theme). */
export function useMdxEditorDarkMode(isDarkTheme?: boolean): boolean {
  const [documentDark, setDocumentDark] = useState(readDocumentDark);

  useEffect(() => {
    if (isDarkTheme !== undefined) return;
    const root = document.documentElement;
    const sync = () => setDocumentDark(root.classList.contains("dark"));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [isDarkTheme]);

  return isDarkTheme ?? documentDark;
}
