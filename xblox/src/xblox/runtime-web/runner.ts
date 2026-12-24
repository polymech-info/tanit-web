import type { BlocksFile, BlockNode, SwitchItemNode } from "@/schema/blocks-file";
import type { XbloxRunEvent, XbloxRunPayload } from "@pm/shared/web/hostBridge";
import { cloneJson, displayString, getPathValue, setPathValue, type WebRuntimeContext } from "./context";
import { compareValues, conditionTruthy, evaluateExpression, evaluateNumber } from "./expressions";
import { interpolateString } from "./strings";

type ExecutableBlock = BlockNode | SwitchItemNode;

export type WebRuntimeOptions = {
  maxLoopIterations?: number;
  waitBlocks?: boolean;
};

type RunState = {
  context: WebRuntimeContext;
  events: XbloxRunEvent[];
  breakRequested: boolean;
  loopDepth: number;
  ok: boolean;
  options: Required<WebRuntimeOptions>;
};

type ChainState = {
  active: boolean;
  matched: boolean;
};

const DEFAULT_OPTIONS: Required<WebRuntimeOptions> = {
  maxLoopIterations: 1_000,
  waitBlocks: false,
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function blockKind(block: ExecutableBlock): string {
  return typeof block.kind === "string" ? block.kind : "unknown";
}

function emit(state: RunState, event: XbloxRunEvent) {
  state.events.push(event);
  if (event.status === "error") state.ok = false;
}

function emitOk(state: RunState, path: string, kind: string, message = "", data?: unknown) {
  emit(state, { path, kind, status: "ok", message, data });
}

function emitWarning(state: RunState, path: string, kind: string, message: string, data?: unknown) {
  emit(state, { path, kind, status: "warning", message, data });
}

function emitError(state: RunState, path: string, kind: string, message: string, data?: unknown) {
  emit(state, { path, kind, status: "error", message, exitCode: 2, data });
}

function setResult(state: RunState, block: ExecutableBlock, value: unknown) {
  setPathValue(state.context, "PREVIOUS", value);
  const storeAs = typeof (block as { storeAs?: unknown }).storeAs === "string" ? (block as { storeAs: string }).storeAs.trim() : "";
  if (storeAs) setPathValue(state.context, storeAs, value);
}

function stringField(block: unknown, key: string, fallback = ""): string {
  const value = asRecord(block)[key];
  if (typeof value === "string") return value;
  if (value == null) return fallback;
  return displayString(value);
}

function arrayField(block: unknown, key: string): BlockNode[] {
  const value = asRecord(block)[key];
  return Array.isArray(value) ? value as BlockNode[] : [];
}

function selectedByFilter(value: unknown, filter: string): unknown {
  const trimmed = filter.trim();
  if (!trimmed || trimmed === ".") return value;
  if (trimmed.startsWith(".")) return getPathValue(value, trimmed.slice(1));
  return getPathValue(value, trimmed);
}

function normalizeIterable(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).map(([key, entryValue]) => ({ key, value: entryValue }));
  }
  return [value];
}

async function maybeWait(ms: number, state: RunState) {
  if (!state.options.waitBlocks || ms <= 0) return;
  await new Promise((resolve) => window.setTimeout(resolve, Math.min(ms, 30_000)));
}

async function runBlockList(blocks: ExecutableBlock[], listPath: string, state: RunState) {
  const chain: ChainState = { active: false, matched: false };
  for (let index = 0; index < blocks.length; index += 1) {
    if (state.breakRequested) return;
    const block = blocks[index];
    const path = listPath ? `${listPath}/${index}` : String(index);
    if ((block as { enabled?: boolean }).enabled === false) {
      emit(state, { path, kind: blockKind(block), status: "skipped", message: "block disabled" });
      chain.active = false;
      continue;
    }
    await runBlock(block, path, state, chain);
  }
}

async function runBlock(block: ExecutableBlock, path: string, state: RunState, chain?: ChainState) {
  const kind = blockKind(block);
  const record = block as Record<string, unknown>;
  switch (kind) {
    case "stdout":
    case "log": {
      const message = interpolateString(stringField(block, "message", stringField(block, "value", "PREVIOUS")), state.context);
      setResult(state, block, message);
      emit(state, {
        path,
        kind,
        status: "ok",
        message,
        stdout: kind === "stdout" ? [message] : undefined,
        data: { level: stringField(block, "level", kind === "log" ? "info" : "info"), value: message },
      });
      chain && (chain.active = false);
      return;
    }
    case "setVariable": {
      const name = stringField(block, "name");
      if (!name) {
        emitError(state, path, kind, "setVariable is missing name");
        return;
      }
      let value: unknown = null;
      const valueFrom = stringField(block, "valueFrom", stringField(block, "from"));
      try {
        if (valueFrom) value = getPathValue(state.context, valueFrom) ?? null;
        else if (typeof record.expression === "string" && record.expression.trim()) value = evaluateExpression(record.expression, state.context);
        else if ("value" in record) value = record.value;
      } catch (error) {
        emitError(state, path, kind, error instanceof Error ? error.message : "setVariable expression failed");
        return;
      }
      setPathValue(state.context, name, value);
      setResult(state, block, value);
      emitOk(state, path, kind, "variable set", { name, value });
      chain && (chain.active = false);
      return;
    }
    case "getVariable": {
      const name = stringField(block, "name");
      const value = name ? getPathValue(state.context, name) ?? null : null;
      const target = stringField(block, "target");
      if (target) setPathValue(state.context, target, value);
      setResult(state, block, value);
      emitOk(state, path, kind, "variable read", { name, target, value });
      chain && (chain.active = false);
      return;
    }
    case "if": {
      let matched = false;
      try {
        matched = conditionTruthy(stringField(block, "condition"), state.context);
      } catch (error) {
        emitError(state, path, kind, error instanceof Error ? error.message : "if condition failed");
        return;
      }
      if (matched) await runBlockList(arrayField(block, "consequent"), `${path}/consequent`, state);
      if (chain) {
        chain.active = true;
        chain.matched = matched;
      }
      emit(state, { path, kind, status: matched ? "ok" : "skipped", message: matched ? "if matched" : "if not matched" });
      return;
    }
    case "elseIf": {
      if (!chain?.active) {
        emitWarning(state, path, kind, "orphan elseIf - no preceding if/elseIf sibling");
        return;
      }
      if (chain.matched) {
        emit(state, { path, kind, status: "skipped", message: "chain already matched" });
        return;
      }
      let matched = false;
      try {
        matched = conditionTruthy(stringField(block, "condition"), state.context);
      } catch (error) {
        emitError(state, path, kind, error instanceof Error ? error.message : "elseIf condition failed");
        return;
      }
      if (matched) {
        await runBlockList(arrayField(block, "items"), `${path}/items`, state);
        chain.matched = true;
      }
      emit(state, { path, kind, status: matched ? "ok" : "skipped", message: matched ? "elseIf matched" : "elseIf not matched" });
      return;
    }
    case "else": {
      if (!chain?.active) {
        emitWarning(state, path, kind, "orphan else - no preceding if/elseIf sibling");
        return;
      }
      const runBody = !chain.matched;
      if (runBody) await runBlockList(arrayField(block, "items"), `${path}/items`, state);
      chain.matched = true;
      chain.active = false;
      emit(state, { path, kind, status: runBody ? "ok" : "skipped", message: runBody ? "else ran" : "chain already matched" });
      return;
    }
    case "break": {
      if (!state.loopDepth) {
        emitWarning(state, path, kind, "break outside a loop - ignored");
        return;
      }
      state.breakRequested = true;
      emitOk(state, path, kind, "break requested");
      chain && (chain.active = false);
      return;
    }
    case "while": {
      chain && (chain.active = false);
      const limit = Number(record.loopLimit ?? state.options.maxLoopIterations);
      let iterations = 0;
      state.loopDepth += 1;
      try {
        while (iterations < limit && !state.breakRequested && conditionTruthy(stringField(block, "condition"), state.context)) {
          await runBlockList(arrayField(block, "items"), `${path}/items`, state);
          iterations += 1;
        }
      } catch (error) {
        emitError(state, path, kind, error instanceof Error ? error.message : "while condition failed");
      } finally {
        state.loopDepth -= 1;
        state.breakRequested = false;
      }
      emitOk(state, path, kind, "while body complete", { iterations });
      return;
    }
    case "for": {
      chain && (chain.active = false);
      const variable = stringField(block, "variable", "i");
      const comparator = stringField(block, "comparator", "<");
      const modifier = stringField(block, "modifier", "+1");
      const limit = Number(record.loopLimit ?? state.options.maxLoopIterations);
      let current: number;
      let finalValue: number;
      try {
        current = evaluateNumber(stringField(block, "initial", "0"), state.context);
        finalValue = evaluateNumber(stringField(block, "final", "0"), state.context);
      } catch (error) {
        emitError(state, path, kind, error instanceof Error ? error.message : "for expression failed");
        return;
      }
      let iterations = 0;
      state.loopDepth += 1;
      try {
        while (iterations < limit && !state.breakRequested && compareValues(current, comparator, finalValue)) {
          setPathValue(state.context, variable, current);
          setPathValue(state.context, "loop.index", iterations);
          await runBlockList(arrayField(block, "items"), `${path}/items`, state);
          if (state.breakRequested) break;
          if (!modifier) current += 1;
          else if (modifier.startsWith("+") || modifier.startsWith("-")) current += evaluateNumber(modifier, state.context);
          else {
            setPathValue(state.context, variable, current);
            current = evaluateNumber(modifier, state.context);
          }
          iterations += 1;
        }
      } catch (error) {
        emitError(state, path, kind, error instanceof Error ? error.message : "for modifier failed");
      } finally {
        state.loopDepth -= 1;
        state.breakRequested = false;
      }
      setPathValue(state.context, variable, current);
      emitOk(state, path, kind, "for body complete", { iterations });
      return;
    }
    case "switch": {
      chain && (chain.active = false);
      const switchExpr = stringField(block, "variable");
      const switchValue = getPathValue(state.context, switchExpr) ?? switchExpr;
      const items = Array.isArray(record.items) ? record.items as SwitchItemNode[] : [];
      let fallback = -1;
      let matched = -1;
      items.forEach((item, index) => {
        if (item.kind === "switchDefault") fallback = index;
        else if (matched < 0) {
          let exprValue: unknown = item.expression;
          try { exprValue = evaluateExpression(item.expression, state.context); } catch { exprValue = item.expression.replace(/^['"]|['"]$/g, ""); }
          if (compareValues(switchValue, item.comparator || "===", exprValue)) matched = index;
        }
      });
      const index = matched >= 0 ? matched : fallback;
      if (index >= 0) await runBlockList(items[index].consequent, `${path}/items/${index}/consequent`, state);
      emitOk(state, path, kind, "switch complete", { matched: index });
      return;
    }
    case "case":
    case "switchDefault":
      emitWarning(state, path, kind, `${kind} outside a switch - skipped`);
      return;
    case "iterator": {
      chain && (chain.active = false);
      const inputName = stringField(block, "input", stringField(block, "from", "PREVIOUS"));
      const input = getPathValue(state.context, inputName);
      if (input === undefined) {
        emitError(state, path, kind, `iterator input is missing: ${inputName}`);
        return;
      }
      const selected = selectedByFilter(input, stringField(block, "filter", stringField(block, "query", ".")));
      const items = normalizeIterable(selected);
      setResult(state, block, items);
      emitOk(state, path, kind, `iterator prepared ${items.length} item(s)`, { input: inputName, count: items.length, result: items });
      const saved = {
        current: getPathValue(state.context, "CURRENT"),
        previous: getPathValue(state.context, "PREVIOUS"),
        currentIndex: getPathValue(state.context, "CURRENT_INDEX"),
        index: getPathValue(state.context, "index"),
      };
      state.loopDepth += 1;
      try {
        for (let index = 0; index < items.length && !state.breakRequested; index += 1) {
          setPathValue(state.context, "CURRENT", items[index]);
          setPathValue(state.context, "PREVIOUS", items[index]);
          setPathValue(state.context, "CURRENT_INDEX", index);
          setPathValue(state.context, "index", index);
          await runBlockList(arrayField(block, "items"), `${path}/items`, state);
        }
      } finally {
        state.loopDepth -= 1;
        state.breakRequested = false;
        setPathValue(state.context, "CURRENT", saved.current);
        setPathValue(state.context, "PREVIOUS", saved.previous);
        setPathValue(state.context, "CURRENT_INDEX", saved.currentIndex);
        setPathValue(state.context, "index", saved.index);
      }
      return;
    }
    case "group":
    case "runScript":
      await runBlockList(arrayField(block, "items"), `${path}/items`, state);
      emitOk(state, path, kind, "group complete");
      return;
    case "wait": {
      await maybeWait(Number(record.ms ?? 0), state);
      emitOk(state, path, kind, "wait complete", { ms: Number(record.ms ?? 0) });
      return;
    }
    default:
      emit(state, { path, kind, status: "skipped", message: `web runtime does not support ${kind}` });
      chain && (chain.active = false);
  }
}

export async function runWebXbloxDocument(document: BlocksFile, options: WebRuntimeOptions = {}): Promise<XbloxRunPayload> {
  const state: RunState = {
    context: cloneJson(asRecord(document.context)),
    events: [],
    breakRequested: false,
    loopDepth: 0,
    ok: true,
    options: { ...DEFAULT_OPTIONS, ...options },
  };
  await runBlockList(Array.isArray(document.roots) ? document.roots : [], "", state);
  return {
    ok: state.ok,
    exitCode: state.ok ? 0 : 1,
    events: state.events,
  };
}
