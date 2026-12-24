import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  callCommandRun,
  callCommandRunCancel,
  type CommandRunEvent,
  type CommandRunReply,
  type ProviderRpcCaller,
} from '../web/hostBridge';
import type { CustomCommandItem } from '../customCommands/types';
import { useCommandStore, useCommandStoreApi } from './CommandRuntimeProvider';
import { markCommandStopped, selectRunId, type CommandOutput, type CommandResult } from './commandStore';

export type WidgetActionStatus = 'idle' | 'running' | 'fault';

export type WidgetActionOptions = {
  /** Fallback command id when `action` carries none (legacy widget prop). */
  commandId?: string;
  /** In page edit/preview mode commands are not executed. */
  isEditMode?: boolean;
};

export type WidgetActionApi = {
  /** Resolved command id used for state/results lookup. */
  id: string;
  status: WidgetActionStatus;
  isToggle: boolean;
  isRunning: boolean;
  result: CommandResult | null;
  output: CommandOutput | null;
  run: () => Promise<void>;
  stop: () => Promise<void>;
  /** Toggle-aware click: stops a running toggle, otherwise runs. */
  click: () => Promise<void>;
};

type ActiveRun = {
  runId?: number | string;
  commandId?: string;
  // 'run'    -> process-backed run (inline cli/external) cancelled by killing it.
  // 'posted' -> UI command dispatched via WM_COMMAND; stopped by re-invoking it
  //             (toggling it off), exactly like clicking the ribbon button again.
  mode: 'run' | 'posted';
};

function logWidgetAction(level: 'info' | 'warn' | 'error', message: string, detail?: unknown): void {
  const prefix = '[widget-action]';
  const logger = console[level] || console.log;
  if (detail === undefined) logger(prefix, message);
  else logger(prefix, message, detail);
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

/**
 * Command-execution delegate shared by every interactive widget (button, and
 * future radio groups / dropdowns). Sources the toggle flag, scene-start run
 * state, results and captured output from the shared command runtime store, and
 * owns the dispatch lifecycle (run vs cancel-vs-reinvoke, optimistic state).
 */
export function useWidgetAction(action?: CustomCommandItem, options: WidgetActionOptions = {}): WidgetActionApi {
  const { commandId, isEditMode = false } = options;

  const actionId = action?.id || action?.appCommand || action?.cliCommand || action?.ribbonCommand || commandId || '';
  // Toggle is a command-level detail (commands.json), not a page-authored prop:
  // honor an explicit action override but otherwise inherit from the catalog.
  const toggleId = action?.id || commandId || actionId;

  const storeApi = useCommandStoreApi();
  const isToggleFromCatalog = useCommandStore((s) => (toggleId ? s.toggles[toggleId] === true : false));
  const effectiveToggle = action?.toggle ?? isToggleFromCatalog;

  const ready = useCommandStore((s) => s.ready);
  const sceneRunning = useCommandStore((s) => (toggleId ? toggleId in s.running : false));
  const sceneRunId = useCommandStore((s) => selectRunId(s, toggleId));
  const result = useCommandStore((s) => (actionId ? s.results[actionId] ?? null : null));
  const output = useCommandStore((s) => (actionId ? s.outputs[actionId] ?? null : null));

  const [runState, setRunState] = useState<WidgetActionStatus>('idle');
  const [activeRun, setActiveRun] = useState<ActiveRun | null>(null);

  const buildRunPayload = useCallback((): Record<string, unknown> | null => {
    const payload: Record<string, unknown> = { method: 'commandRun' };
    if (action?.id || commandId) payload.id = action?.id || commandId;
    else if (action?.appCommand) payload.appCommand = action.appCommand;
    else if (action?.ribbonCommand) payload.ribbonCommand = action.ribbonCommand;
    else if (action?.cliCommand) payload.cliCommand = action.cliCommand;
    if (action?.args) payload.args = action.args;
    if (action?.cwd) payload.cwd = action.cwd;
    if (action?.logLevel) payload.logLevel = action.logLevel;
    if (action?.runOptions) payload.runOptions = action.runOptions;
    if (action?.externalCommand) payload.externalCommand = action.externalCommand;
    const hasTarget = payload.id || payload.appCommand || payload.ribbonCommand
      || payload.cliCommand || payload.externalCommand;
    return hasTarget ? payload : null;
  }, [action, commandId]);

  const stop = useCallback(async () => {
    const rpc = hostRpc();
    if (!rpc) {
      logWidgetAction('error', 'host rpc unavailable for stop');
      setRunState('fault');
      return;
    }
    logWidgetAction('info', 'stop begin', {
      actionId,
      commandId,
      activeRun,
      effectiveToggle,
      sceneRunning,
      sceneRunId,
    });
    // Process-backed runs (inline cli/external) carry a runId and are stopped by
    // cancelling the run. UI toggle commands (custom/app/ribbon posted via
    // WM_COMMAND) are stopped the same way the ribbon does it: by re-invoking the
    // command, which toggles it off.
    if (activeRun?.mode === 'run') {
      logWidgetAction('info', 'commandRunCancel request', activeRun);
      const reply = await callCommandRunCancel(rpc, activeRun);
      logWidgetAction(reply.ok === false ? 'error' : 'info', 'commandRunCancel reply', reply);
      if (reply.ok === false) {
        setRunState('fault');
        return;
      }
      setRunState('idle');
      setActiveRun(null);
      logWidgetAction('info', 'stop local clear after cancel', { actionId, activeRun });
      return;
    }
    const payload = buildRunPayload();
    if (!payload) {
      logWidgetAction('warn', 'toggle stop without target');
      return;
    }
    logWidgetAction('info', 'commandRun stop (re-invoke toggle)', payload);
    const reply = await callCommandRun(rpc, payload as Parameters<typeof callCommandRun>[1]);
    logWidgetAction(reply.ok === false ? 'error' : 'info', 'commandRun stop reply', reply);
    if (reply.ok === false) {
      setRunState('fault');
      return;
    }
    // Re-invoking toggled the command off. WM_COMMAND commands may not emit an
    // 'exited' event, so clear the shared store directly to keep every surface
    // bound to this command in sync. A later 'exited' is a harmless no-op.
    const stoppedId = activeRun?.commandId || actionId;
    if (stoppedId) markCommandStopped(storeApi, stoppedId);
    setRunState('idle');
    setActiveRun(null);
    logWidgetAction('info', 'stop local clear after re-invoke', { actionId, stoppedId });
  }, [activeRun, actionId, buildRunPayload, commandId, effectiveToggle, sceneRunId, sceneRunning, storeApi]);

  const run = useCallback(async () => {
    if (isEditMode) {
      logWidgetAction('info', 'commandRun skipped in page edit mode', { actionId, commandId });
      return;
    }
    const rpc = hostRpc();
    if (!rpc) {
      logWidgetAction('error', 'host rpc unavailable');
      setRunState('fault');
      return;
    }
    const payload = buildRunPayload();
    if (!payload) {
      logWidgetAction('warn', 'commandRun without target', { actionId, commandId, action });
      return;
    }

    // Capture stdout/stderr into the page command runtime for inline process
    // commands, unless the command explicitly opens its own console window.
    const runOpts = (action?.runOptions ?? {}) as { newShellWindow?: boolean; runInConsole?: boolean };
    const wantsConsole = runOpts.newShellWindow === true || runOpts.runInConsole === true;
    if ((action?.cliCommand || action?.externalCommand) && !wantsConsole) payload.capture = true;

    logWidgetAction('info', 'commandRun request', payload);
    setRunState('running');
    try {
      const reply = await callCommandRun(rpc, payload as Parameters<typeof callCommandRun>[1]);
      logWidgetAction(reply.ok === false ? 'error' : 'info', 'commandRun reply', reply);
      if (reply.ok === false) {
        setRunState('fault');
        return;
      }
      const data = (reply.data || {}) as CommandRunReply;
      const replyRunId = data.runId;
      const replyCommandId = data.commandId || data.id || (payload.id as string | undefined) || commandId || actionId;
      if (replyRunId != null) {
        // Process-backed run: cancellable by runId.
        setActiveRun({ runId: replyRunId, commandId: replyCommandId, mode: 'run' });
        setRunState('running');
        logWidgetAction('info', 'run active process', { actionId, replyCommandId, replyRunId });
      } else if (effectiveToggle) {
        // UI toggle command (status "posted"): stopped by re-invoking.
        setActiveRun({ commandId: replyCommandId, mode: 'posted' });
        setRunState('running');
        logWidgetAction('info', 'run active posted', { actionId, replyCommandId });
      } else {
        setActiveRun(null);
        setRunState('idle');
        logWidgetAction('info', 'run one-shot complete', { actionId, replyCommandId });
      }
    } catch {
      logWidgetAction('error', 'commandRun threw');
      setRunState('fault');
    }
  }, [action, actionId, buildRunPayload, commandId, effectiveToggle, isEditMode]);

  const click = useCallback(async () => {
    logWidgetAction('info', 'click', { actionId, commandId, effectiveToggle, isEditMode, runState });
    if (isEditMode) return;
    if (runState === 'running' && effectiveToggle) return stop();
    if (runState === 'running') {
      logWidgetAction('warn', 'click ignored (already running)', { actionId });
      return;
    }
    return run();
  }, [actionId, commandId, effectiveToggle, isEditMode, run, runState, stop]);

  // Scene-start restore: if the host reports this command already running (e.g. a
  // toggle service started from the ribbon or a prior session), reflect it so the
  // first click stops rather than launching a duplicate. Runs once when ready so
  // it can't undo a later explicit stop.
  const restoredRef = useRef(false);
  const storeConfirmedRunningRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current || !ready || isEditMode) return;
    restoredRef.current = true;
    if (!toggleId || !sceneRunning) return;
    logWidgetAction('info', 'scene restore running', { actionId, toggleId, sceneRunId });
    setActiveRun(sceneRunId != null
      ? { runId: sceneRunId, commandId: toggleId, mode: 'posted' }
      : { commandId: toggleId, mode: 'posted' });
    setRunState('running');
  }, [ready, isEditMode, toggleId, sceneRunning, sceneRunId]);

  // Continuous native/ribbon sync. Scene-start restore above intentionally runs
  // once, but later ribbon/launcher/native lifecycle changes still need to drive
  // mounted widgets. Do not clear optimistic page starts until the store has
  // actually confirmed this command was running at least once.
  useEffect(() => {
    if (!ready || isEditMode || !toggleId) return;
    if (sceneRunning) {
      if (!storeConfirmedRunningRef.current || runState !== 'running') {
        logWidgetAction('info', 'store sync running', {
          actionId,
          toggleId,
          sceneRunId,
          previousRunState: runState,
          activeRun,
        });
      }
      storeConfirmedRunningRef.current = true;
      setActiveRun((prev) => {
        const next = {
          runId: sceneRunId ?? prev?.runId,
          commandId: toggleId,
          mode: prev?.mode ?? 'posted' as const,
        };
        return prev?.runId === next.runId
          && prev?.commandId === next.commandId
          && prev?.mode === next.mode
          ? prev
          : next;
      });
      setRunState('running');
      return;
    }
    if (!storeConfirmedRunningRef.current) return;
    logWidgetAction('info', 'store sync stopped', {
      actionId,
      toggleId,
      previousRunState: runState,
      activeRun,
    });
    storeConfirmedRunningRef.current = false;
    setActiveRun(null);
    setRunState((prev) => (prev === 'fault' ? prev : 'idle'));
  }, [ready, isEditMode, toggleId, sceneRunning, sceneRunId, actionId, runState, activeRun]);

  // Live lifecycle: a 'started' confirms/updates the run, an 'exited'/'failed'
  // clears it (and lets other surfaces clear too, via the shared store).
  useEffect(() => {
    const onCommandRunEvent = commandEventListener();
    if (!onCommandRunEvent) return undefined;
    const matches = (event: CommandRunEvent): boolean => {
      const eventRunId = event.runId == null ? '' : String(event.runId);
      const activeRunId = activeRun?.runId == null ? '' : String(activeRun.runId);
      const eventCommandId = event.commandId || '';
      const activeCommandId = activeRun?.commandId || actionId || commandId || '';
      return (!!eventRunId && !!activeRunId && eventRunId === activeRunId)
        || (!!eventCommandId && !!activeCommandId && eventCommandId === activeCommandId);
    };
    return onCommandRunEvent((event) => {
      if (!matches(event)) return;
      logWidgetAction('info', 'commandRun event', event);
      if (event.phase === 'started') {
        setActiveRun((prev) => ({
          runId: event.runId ?? prev?.runId,
          commandId: event.commandId || prev?.commandId || actionId || commandId,
          mode: prev?.mode ?? 'posted',
        }));
        setRunState('running');
        return;
      }
      if (event.phase === 'failed' || (event.phase === 'exited' && typeof event.exitCode === 'number' && event.exitCode !== 0)) {
        setRunState('fault');
        setActiveRun(null);
        return;
      }
      if (event.phase === 'exited') {
        setRunState('idle');
        setActiveRun(null);
      }
    });
  }, [activeRun, actionId, commandId]);

  return useMemo<WidgetActionApi>(() => ({
    id: actionId,
    status: runState,
    isToggle: effectiveToggle,
    isRunning: runState === 'running',
    result,
    output,
    run,
    stop,
    click,
  }), [actionId, runState, effectiveToggle, result, output, run, stop, click]);
}
