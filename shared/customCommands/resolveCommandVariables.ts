import {
  attachHostMessageListener,
  createProviderRpcClient,
} from "../web/hostBridge";

export type CommandVariableResolveContext = {
  cwd?: string;
  sourceFile?: string;
  selectionPaths?: string[];
};

export type CommandVariableResolveKind = "file" | "folder" | "none";

export type CommandVariableResolveTarget = {
  kind: Exclude<CommandVariableResolveKind, "none">;
  path: string;
};

export type CommandVariableResolveResult = {
  resolved: string;
  kind?: CommandVariableResolveKind;
  path?: string;
  targets?: CommandVariableResolveTarget[];
  error?: string;
};

type ResolveReply = {
  resolved?: unknown;
  kind?: unknown;
  path?: unknown;
  targets?: unknown;
  error?: unknown;
};

function asResolveKind(value: unknown): CommandVariableResolveKind | undefined {
  return value === "file" || value === "folder" ? value : undefined;
}

function parseResolveTargets(raw: unknown): CommandVariableResolveTarget[] {
  if (!Array.isArray(raw)) return [];
  const out: CommandVariableResolveTarget[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const kind = asResolveKind((item as { kind?: unknown }).kind);
    const path = typeof (item as { path?: unknown }).path === "string"
      ? (item as { path: string }).path
      : "";
    if ((kind === "file" || kind === "folder") && path)
      out.push({ kind, path });
  }
  return out;
}

export async function resolveCommandVariables(
  value: string,
  context: CommandVariableResolveContext = {},
): Promise<CommandVariableResolveResult> {
  const client = createProviderRpcClient({ idPrefix: "cmdvar-" });
  const detach = attachHostMessageListener({
    onProviderRpcReply: (message) => {
      if (String(message.id ?? "").startsWith("cmdvar-"))
        client.handleHostProviderRpc(message);
    },
  });
  try {
    const reply = await client.call<ResolveReply>({
      method: "commandVariablesResolve",
      value,
      cwd: context.cwd,
      sourceFile: context.sourceFile,
      selectionPaths: context.selectionPaths,
    });
    if (!reply.ok) {
      return {
        resolved: value,
        error: reply.error || "commandVariablesResolve failed",
      };
    }
    const resolved = typeof reply.data?.resolved === "string" ? reply.data.resolved : value;
    const error = typeof reply.data?.error === "string" ? reply.data.error : undefined;
    const path = typeof reply.data?.path === "string" ? reply.data.path : undefined;
    const kind = asResolveKind(reply.data?.kind);
    const targets = parseResolveTargets(reply.data?.targets);
    if (!targets.length && kind && kind !== "none" && path)
      targets.push({ kind, path });
    return { resolved, kind, path, targets, error };
  } finally {
    detach();
  }
}
