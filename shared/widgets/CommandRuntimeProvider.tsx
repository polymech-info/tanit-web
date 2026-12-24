import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useStore } from 'zustand';
import {
  attachCommandHost,
  createCommandStore,
  installCommandsGlobal,
  type CommandStore,
  type CommandStoreState,
} from './commandStore';

export type {
  CommandResult,
  CommandOutput,
  CommandStoreState,
  PmCommandsApi,
} from './commandStore';

const CommandStoreCtx = createContext<CommandStore | null>(null);

// Used when a widget renders outside a provider (e.g. isolated tests); keeps the
// useStore hook order stable instead of branching on a null store.
const fallbackStore = createCommandStore();

/**
 * Scene-level command runtime. Creates one store, wires it to the WebView host
 * (catalog toggle flags, run-state snapshot, lifecycle + output events) and
 * installs `window.pm.commands`. Inert without a host. Provide once per page.
 */
export function CommandRuntimeProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createCommandStore);
  useEffect(() => {
    const detach = attachCommandHost(store);
    const uninstall = installCommandsGlobal(store);
    return () => {
      detach();
      uninstall();
    };
  }, [store]);
  return <CommandStoreCtx.Provider value={store}>{children}</CommandStoreCtx.Provider>;
}

/** Select a slice of the command runtime store. Reactive across all surfaces. */
export function useCommandStore<T>(selector: (state: CommandStoreState) => T): T {
  const store = useContext(CommandStoreCtx) ?? fallbackStore;
  return useStore(store, selector);
}

/** Raw store handle for imperative reads/writes (e.g. markCommandStopped). */
export function useCommandStoreApi(): CommandStore {
  return useContext(CommandStoreCtx) ?? fallbackStore;
}
