import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type ViewerToolbarContextValue = {
  actions: ReactNode;
  secondary: ReactNode;
  setActions: (node: ReactNode) => void;
  setSecondary: (node: ReactNode) => void;
};

const ViewerToolbarContext = createContext<ViewerToolbarContextValue | null>(null);

export function ViewerToolbarProvider({ children }: { children: ReactNode }) {
  const [actions, setActions] = useState<ReactNode>(null);
  const [secondary, setSecondary] = useState<ReactNode>(null);
  const value = useMemo(
    () => ({ actions, secondary, setActions, setSecondary }),
    [actions, secondary],
  );
  return (
    <ViewerToolbarContext.Provider value={value}>
      {children}
    </ViewerToolbarContext.Provider>
  );
}

export function useViewerToolbar(): Pick<ViewerToolbarContextValue, "actions" | "secondary"> {
  const ctx = useContext(ViewerToolbarContext);
  return { actions: ctx?.actions ?? null, secondary: ctx?.secondary ?? null };
}

/** Register viewer-specific toolbar actions for the global ViewerApp bar. */
export function useViewerToolbarActions(actions: ReactNode, secondary: ReactNode = null) {
  const ctx = useContext(ViewerToolbarContext);
  useEffect(() => {
    if (!ctx) return;
    ctx.setActions(actions);
    ctx.setSecondary(secondary);
    return () => {
      ctx.setActions(null);
      ctx.setSecondary(null);
    };
  }, [ctx, actions, secondary]);
}

/** Hosted file size for the viewer toolbar (`1.2 GB`, `48 MB`, `12 KB`). */
export function formatHostedFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB", "TB"] as const;
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 10 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[unit]}`;
}

/** Shared icon button styling for the global viewer toolbar. */
export function viewerToolbarIconButtonClass(disabled = false): string {
  return [
    "flex h-7 items-center justify-center rounded-md border border-slate-300 text-slate-700 transition-colors hover:bg-slate-50/80 dark:border-surface-mute/50 dark:bg-surface-dark/70 dark:text-slate-300 dark:hover:bg-surface-dimmed",
    disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
  ].join(" ");
}

/** On/off toolbar control — full class swap so dark `bg-surface-*` cannot hide the pressed fill. */
export function viewerToolbarToggleButtonClass(pressed: boolean, disabled = false): string {
  return [
    "flex h-7 items-center justify-center rounded-md border text-xs font-medium transition-colors",
    disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
    pressed
      ? "border-blue-500 bg-blue-50/80 text-blue-700 dark:border-blue-400 dark:bg-blue-950/40 dark:text-blue-200"
      : "border-slate-300 text-slate-700 hover:bg-slate-50/80 dark:border-surface-mute/50 dark:bg-surface-dark/70 dark:text-slate-300 dark:hover:bg-surface-dimmed",
  ].join(" ");
}
