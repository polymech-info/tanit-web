import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  callCommandStatesGet,
  type CommandOutputEvent,
  type CommandRunEvent,
  type CommandStatesReply,
  type ProviderRpcCaller,
} from '../web/hostBridge';
import type { CustomCommandOption } from '../customCommands/types';

export type CommandResult = {
  status: 'idle' | 'running' | 'ok' | 'error';
  exitCode?: number;
  error?: string;
  startedAt?: number;
  endedAt?: number;
};

export type CommandOutput = {
  stdout: string;
  stderr: string;
};

/** runId when a process-backed run is live; `true` for UI/process runs without one. */
type RunSnapshot = { runId: number | string | true };

export type CommandStoreState = {
  /** Catalog + initial state snapshot have loaded. */
  ready: boolean;
  /** Effective toggle flag per command id, sourced from commands.json. */
  toggles: Record<string, boolean>;
  /** Commands currently running (scene-start snapshot + live lifecycle). */
  running: Record<string, RunSnapshot>;
  /** Last known result (status/exit/error/timing) per command id. */
  results: Record<string, CommandResult>;
  /** Captured stdout/stderr per command id (latest run). */
  outputs: Record<string, CommandOutput>;
};

export type CommandStore = StoreApi<CommandStoreState>;

/** Minimal global surface so non-React page content (HtmlWidget/markdown) can read output. */
export type PmCommandsApi = {
  get: (commandId: string) => CommandResult | null;
  getOutput: (commandId: string) => CommandOutput | null;
  list: () => string[];
  subscribe: (listener: () => void) => () => void;
};

const MAX_OUTPUT_CHARS = 200_000;
const clip = (text: string): string =>
  text.length > MAX_OUTPUT_CHARS ? text.slice(text.length - MAX_OUTPUT_CHARS) : text;

function log(level: 'info' | 'warn' | 'error', message: string, detail?: unknown): void {
  const logger = console[level] || console.log;
  if (detail === undefined) logger('[command-runtime]', message);
  else logger('[command-runtime]', message, detail);
}

function hostRpc(): ProviderRpcCaller | null {
  if (typeof window === 'undefined') return null;
  const rpc = (window as Window & { pm?: { host?: { rpc?: unknown } } }).pm?.host?.rpc;
  return typeof rpc === 'function' ? (rpc as ProviderRpcCaller) : null;
}

function commandEventListener(): ((listener: (event: CommandRunEvent) => void) => () => void) | null {
  if (typeof window === 'undefined') return null;
  const fn = (window as Window & {
    pm?: { host?: { onCommandRunEvent?: (l: (e: CommandRunEvent) => void) => () => void } };
  }).pm?.host?.onCommandRunEvent;
  return typeof fn === 'function' ? fn : null;
}

function commandOutputListener(): ((listener: (event: CommandOutputEvent) => void) => () => void) | null {
  if (typeof window === 'undefined') return null;
  const fn = (window as Window & {
    pm?: { host?: { onCommandOutputEvent?: (l: (e: CommandOutputEvent) => void) => () => void } };
  }).pm?.host?.onCommandOutputEvent;
  return typeof fn === 'function' ? fn : null;
}

export function createCommandStore(): CommandStore {
  return createStore<CommandStoreState>(() => ({
    ready: false,
    toggles: {},
    running: {},
    results: {},
    outputs: {},
  }));
}

function applyRunEvent(store: CommandStore, event: CommandRunEvent): void {
  const commandId = event.commandId;
  if (!commandId) {
    log('warn', 'run event without commandId', event);
    return;
  }
  log('info', 'run event', {
    commandId,
    phase: event.phase,
    runId: event.runId,
    running: event.running,
    exitCode: event.exitCode,
    error: event.error,
    beforeRunning: commandId in store.getState().running,
  });
  if (event.phase === 'started') {
    store.setState((s) => ({
      running: { ...s.running, [commandId]: { runId: event.runId ?? true } },
      // Fresh run: reset captured output and mark running.
      outputs: { ...s.outputs, [commandId]: { stdout: '', stderr: '' } },
      results: { ...s.results, [commandId]: { status: 'running', startedAt: Date.now() } },
    }));
    log('info', 'running set', {
      commandId,
      runId: event.runId ?? true,
      runningCount: Object.keys(store.getState().running).length,
    });
    return;
  }
  if (event.phase === 'exited' || event.phase === 'failed') {
    store.setState((s) => {
      const running = { ...s.running };
      delete running[commandId];
      const prev = s.results[commandId] || { status: 'idle' as const };
      const failed = event.phase === 'failed' || (typeof event.exitCode === 'number' && event.exitCode !== 0);
      return {
        running,
        results: {
          ...s.results,
          [commandId]: {
            ...prev,
            status: failed ? 'error' : 'ok',
            exitCode: typeof event.exitCode === 'number' ? event.exitCode : prev.exitCode,
            error: event.error || prev.error,
            endedAt: Date.now(),
          },
        },
      };
    });
    log('info', 'running cleared', {
      commandId,
      phase: event.phase,
      exitCode: event.exitCode,
      runningCount: Object.keys(store.getState().running).length,
    });
  }
}

function applyOutputEvent(store: CommandStore, event: CommandOutputEvent): void {
  const commandId = event.commandId;
  if (!commandId || !event.chunk) return;
  store.setState((s) => {
    const current = s.outputs[commandId] || { stdout: '', stderr: '' };
    const next: CommandOutput = { ...current };
    if (event.stream === 'stderr') next.stderr = clip(current.stderr + event.chunk);
    else next.stdout = clip(current.stdout + event.chunk);
    return { outputs: { ...s.outputs, [commandId]: next } };
  });
}

/**
 * Mark a command stopped without a host lifecycle event. UI toggle commands
 * dispatched via WM_COMMAND may not emit an 'exited' event; once a surface has
 * re-invoked to toggle one off, this keeps the shared store (and every other
 * surface bound to the same command) consistent.
 */
export function markCommandStopped(store: CommandStore, commandId: string): void {
  if (!commandId) return;
  log('info', 'mark stopped request', {
    commandId,
    beforeRunning: commandId in store.getState().running,
  });
  store.setState((s) => {
    if (!(commandId in s.running)) return s;
    const running = { ...s.running };
    delete running[commandId];
    const prev = s.results[commandId] || { status: 'idle' as const };
    return {
      running,
      results: { ...s.results, [commandId]: { ...prev, status: 'ok', endedAt: Date.now() } },
    };
  });
  log('info', 'mark stopped applied', {
    commandId,
    afterRunning: commandId in store.getState().running,
  });
}

/**
 * Wire the store to the WebView host: load the command catalog (toggle flags),
 * snapshot the current run-state, and subscribe to lifecycle/output events.
 * Returns a detach function. Inert (no-op) without a host.
 */
export function attachCommandHost(store: CommandStore): () => void {
  const cleanups: Array<() => void> = [];
  let cancelled = false;

  const onRun = commandEventListener();
  if (onRun) {
    cleanups.push(onRun((event) => applyRunEvent(store, event)));
  } else {
    log('warn', 'host command run event listener unavailable');
  }
  const onOut = commandOutputListener();
  if (onOut) {
    cleanups.push(onOut((event) => applyOutputEvent(store, event)));
  } else {
    log('warn', 'host command output event listener unavailable');
  }

  const rpc = hostRpc();
  if (!rpc) {
    log('warn', 'no host rpc; runtime inert');
    return () => {
      cancelled = true;
      cleanups.forEach((c) => c());
    };
  }

  void (async () => {
    try {
      const result = await rpc<{ commands?: CustomCommandOption[] }>({ method: 'settingsVisibleCustomCommandsGet' });
      if (cancelled) return;
      const commands = result.ok === false ? [] : result.data?.commands ?? [];
      const toggles: Record<string, boolean> = {};
      const ids: string[] = [];
      for (const command of commands) {
        if (!command.id) continue;
        ids.push(command.id);
        if (command.toggle) toggles[command.id] = true;
      }
      store.setState({ toggles });

      if (ids.length) {
        const states = await callCommandStatesGet(rpc, ids);
        if (cancelled) return;
        const reply = (states.ok === false ? {} : states.data || {}) as CommandStatesReply;
        const snapshot: Record<string, RunSnapshot> = {};
        for (const entry of reply.states ?? []) {
          if (entry.commandId && entry.running) snapshot[entry.commandId] = { runId: true };
        }
        store.setState((s) => ({ running: { ...snapshot, ...s.running } }));
      }
    } catch (error) {
      log('error', 'catalog/state load failed', error);
    } finally {
      if (!cancelled) store.setState({ ready: true });
    }
  })();

  return () => {
    cancelled = true;
    cleanups.forEach((c) => c());
  };
}

/** Install `window.pm.commands` backed by the store. Returns an uninstall function. */
export function installCommandsGlobal(store: CommandStore): () => void {
  if (typeof window === 'undefined') return () => {};
  const pm = (window as Window & { pm?: Record<string, unknown> }).pm;
  if (!pm) return () => {};
  const api: PmCommandsApi = {
    get: (commandId) => store.getState().results[commandId] ?? null,
    getOutput: (commandId) => store.getState().outputs[commandId] ?? null,
    list: () => Object.keys(store.getState().results),
    subscribe: (listener) => store.subscribe(listener),
  };
  pm.commands = api;
  return () => {
    if (pm.commands === api) delete pm.commands;
  };
}

export function selectRunId(state: CommandStoreState, commandId?: string): number | string | undefined {
  if (!commandId) return undefined;
  const snap = state.running[commandId];
  return snap && snap.runId !== true ? snap.runId : undefined;
}
