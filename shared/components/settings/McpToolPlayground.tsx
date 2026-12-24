import { useMemo, useState } from "react";
import type { McpPingTool } from "../../settings/mcp";
import { CompactJSONTree } from "../json/CompactJSONTree";
import { coerceJsonValue, serializeForClipboard } from "../json/serializeForClipboard";
import { cn } from "../../lib/utils";

type FieldValue = string;

type Props = {
  serverName: string;
  tool: McpPingTool;
  onClose: () => void;
  onCall: (serverName: string, toolName: string, args: Record<string, unknown>) => Promise<unknown>;
  hideDescription?: boolean;
  hideClose?: boolean;
  hideHeader?: boolean;
};

type CallState = "idle" | "running" | "done" | "error";

function schemaProperties(schema: Record<string, unknown> | undefined): Array<{
  key: string;
  type: string;
  description?: string;
  required: boolean;
}> {
  if (!schema || typeof schema !== "object") return [];
  const props = schema["properties"] as Record<string, unknown> | undefined;
  if (!props) return [];
  const required: string[] = Array.isArray(schema["required"])
    ? (schema["required"] as string[])
    : [];
  return Object.entries(props).map(([key, def]) => {
    const d = (def as Record<string, unknown>) || {};
    return {
      key,
      type: (d["type"] as string) || "string",
      description: d["description"] as string | undefined,
      required: required.includes(key),
    };
  });
}

function resultText(result: unknown): string {
  if (result === undefined || result === null) return "(no result)";
  return serializeForClipboard(result);
}

export function McpToolPlayground({ serverName, tool, onClose, onCall, hideDescription, hideClose, hideHeader }: Props) {
  const fields = schemaProperties(tool.inputSchema);

  const [values, setValues] = useState<Record<string, FieldValue>>(() => {
    const init: Record<string, FieldValue> = {};
    for (const f of fields) init[f.key] = "";
    return init;
  });
  const [callState, setCallState] = useState<CallState>("idle");
  const [result, setResult] = useState<unknown>(undefined);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  function coerce(key: string, type: string, raw: string): unknown {
    if (raw === "") return undefined;
    if (type === "number" || type === "integer") return Number(raw);
    if (type === "boolean") return raw === "true" || raw === "1";
    if (type === "object" || type === "array") {
      try { return JSON.parse(raw); } catch { return raw; }
    }
    return raw;
  }

  async function run() {
    const args: Record<string, unknown> = {};
    for (const f of fields) {
      const v = coerce(f.key, f.type, values[f.key] ?? "");
      if (v !== undefined) args[f.key] = v;
    }
    setCallState("running");
    setResult(undefined);
    setElapsed(null);
    const t0 = Date.now();
    try {
      const res = await onCall(serverName, tool.name, args);
      setElapsed(Date.now() - t0);
      setResult(res);
      setCallState("done");
    } catch (e) {
      setElapsed(Date.now() - t0);
      setResult(e instanceof Error ? e.message : String(e));
      setCallState("error");
    }
  }

  const parsedResult = useMemo(
    () => (result === undefined ? undefined : coerceJsonValue(result)),
    [result],
  );

  function copyResult() {
    const text = resultText(parsedResult);
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div
      className={cn(
        "col-span-full flex min-h-0 flex-1 flex-col gap-2.5",
        hideHeader
          ? "my-0"
          : "my-1 mb-2 rounded-md border border-zinc-200 bg-zinc-50 px-3.5 py-3 dark:border-zinc-700 dark:bg-zinc-900",
      )}
    >
      {hideHeader ? null : (
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-xs font-semibold">
            <span className="text-indigo-600 dark:text-indigo-400">{serverName}</span>
            <span className="text-zinc-400">/</span>
            <span className="text-zinc-900 dark:text-zinc-100">{tool.name}</span>
          </span>
          {hideClose ? null : (
            <button className="cursor-pointer border-0 bg-transparent px-1 text-[13px] leading-none text-zinc-400 hover:text-red-500" type="button" onClick={onClose} title="Close">✕</button>
          )}
        </div>
      )}

      {!hideDescription && tool.description ? (
        <p className="m-0 text-xs text-zinc-500 dark:text-zinc-400">{tool.description}</p>
      ) : null}

      {fields.length > 0 ? (
        <div className="flex flex-col gap-2">
          {fields.map((f) => (
            <div key={f.key} className="flex flex-col gap-0.5">
              <label className="flex items-center gap-1.5  font-semibold">
                <span className="text-zinc-900 dark:text-zinc-100">{f.key}</span>
                {f.required ? <span className="text-xs text-red-500" title="required">*</span> : null}
                <span className="font-mono text-[10px] text-indigo-600 dark:text-indigo-400">{f.type}</span>
              </label>
              {f.description ? (
                <span className=" text-zinc-400">{f.description}</span>
              ) : null}
              <input
                className="rounded border border-zinc-300 bg-background px-1.5 py-1 text-xs text-foreground dark:border-zinc-600"
                value={values[f.key] ?? ""}
                onChange={(e) => setValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                placeholder={f.type === "object" || f.type === "array" ? '{"key":"value"}' : f.type}
                disabled={callState === "running"}
              />
            </div>
          ))}
        </div>
      ) : (
        <p className="m-0 text-xs text-zinc-400">No parameters required.</p>
      )}

      <div className="flex items-center gap-2.5">
        <button
          className="btn px-3.5 py-1 text-xs"
          type="button"
          onClick={() => void run()}
          disabled={callState === "running"}
        >
          {callState === "running" ? "Running…" : "Run"}
        </button>
        {elapsed !== null ? (
          <span className="font-mono  text-zinc-500 dark:text-zinc-400">{elapsed} ms</span>
        ) : null}
      </div>

      {(callState === "done" || callState === "error") ? (
        <div
          className={cn(
            "overflow-hidden rounded border border-border bg-background",
            callState === "error" && "border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40",
          )}
        >
          <div className="flex items-center justify-between border-b border-zinc-200 px-2.5 py-1  font-semibold text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
            <span>{callState === "error" ? "Error" : "Result"}</span>
            <button className="btn px-2 py-px text-[10px] opacity-75 hover:opacity-100" type="button" onClick={copyResult}>
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
          {callState === "error" ? (
            <pre className="m-0 max-h-[300px] overflow-y-auto p-2.5 font-mono break-words whitespace-pre-wrap text-zinc-900 dark:text-zinc-100">
              {resultText(result)}
            </pre>
          ) : (
            <div className="h-[min(22rem,50vh)] min-h-44 bg-background">
              <CompactJSONTree data={parsedResult} rootLabel="result" className="h-full" />
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
