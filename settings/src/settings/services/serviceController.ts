import { useCallback, useEffect, useRef, useState } from "react";

export type ServiceId = "ipc" | "node" | "agent" | "mcp" | "drive";

export type ServiceDetailTab = "config" | "activity" | "console";

export type Phase =
  | "stopped"
  | "starting"
  | "running"
  | "stopping"
  | "restarting"
  | "failed"
  | "unknown";

export type ServiceRow = {
  id: string;
  autostart: boolean;
  running: boolean;
};

export type ServiceLogReply = {
  output?: string;
  path?: string;
};

export type AgentServe = {
  host: string;
  port: number;
  lan: boolean;
  lanPort: number;
  boundPort: number;
  serveKey: string;
  serveKeyConfigured?: boolean;
  scopes: string;
};

export type NodeServe = {
  port: number;
  lanPort: number;
  boundPort: number;
  remoteInput: boolean;
};

export type McpServe = {
  host: string;
  port: number;
};

export type DriveServe = {
  letter: string;
  home: boolean;
  homeLetter: string;
  /** stderr level for both tanit-drive letters. */
  logLevel: string;
};

const DRIVE_LOG_LEVELS = ["trace", "debug", "info", "warn", "error", "critical", "off"] as const;

export function driveLogLevel(value: string | undefined): string {
  const level = (value || "info").trim().toLowerCase();
  if (level === "warning") return "warn";
  if (level === "err") return "error";
  if (level === "none") return "off";
  return (DRIVE_LOG_LEVELS as readonly string[]).includes(level) ? level : "info";
}

export type ServicesReply = {
  services?: ServiceRow[];
  trayAutostart?: boolean;
  trayStartup?: boolean;
  agentServe?: AgentServe;
  nodeServe?: NodeServe;
  mcpServe?: McpServe;
  driveServe?: DriveServe;
};

export type Rpc = <T>(method: string, payload?: Record<string, unknown>) => Promise<T>;

export const ORDER: ServiceId[] = ["ipc", "node", "agent", "mcp", "drive"];
export const PAIR_SCOPES = ["chat", "files", "tools", "audio"] as const;
export type PairScope = (typeof PAIR_SCOPES)[number];

export const DEFAULT_AGENT: AgentServe = {
  host: "127.0.0.1",
  port: 8090,
  lan: true,
  lanPort: 0,
  boundPort: 0,
  serveKey: "",
  scopes: "chat,files,tools,audio",
};

export const DEFAULT_NODE: NodeServe = {
  port: 8092,
  lanPort: 8093,
  boundPort: 0,
  remoteInput: false,
};

export const DEFAULT_MCP: McpServe = {
  host: "127.0.0.1",
  port: 4444,
};

export const DEFAULT_DRIVE: DriveServe = {
  letter: "T",
  home: false,
  homeLetter: "",
  logLevel: "info",
};

/** IPC stays on when the status row is missing. Every other service stays off. */
export function serviceAutostart(id: ServiceId, row: ServiceRow | undefined): boolean {
  if (row) return row.autostart;
  return id === "ipc";
}

export function normalizeDriveLetter(raw: string): string {
  const letter = raw.trim().toUpperCase().replace(/[^A-Z]/g, "").charAt(0);
  return letter || "T";
}

export function optionalDriveLetter(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z]/g, "").charAt(0) || "";
}

export function scopeList(text: string): string[] {
  return text.split(/[,\s]+/).map((part) => part.trim()).filter(Boolean);
}

export function writeScope(text: string, scope: string, on: boolean): string {
  const current = scopeList(text);
  const known = new Set<string>(PAIR_SCOPES);
  const selected = PAIR_SCOPES.filter((name) => (name === scope ? on : current.includes(name)));
  const extra = current.filter((name) => !known.has(name));
  return [...selected, ...extra].join(",");
}

function shellToken(value: string): string {
  if (/^[\w./:=,@+-]+$/.test(value)) return value;
  return `'${value.replaceAll("'", "''")}'`;
}

function cliLine(exe: string, args: string[]): string {
  return [exe, ...args.map(shellToken)].join(" ");
}

/** Foreground command that matches the tray launch for the current form. */
export function serviceCommandLines(
  id: ServiceId,
  agent: AgentServe,
  node: NodeServe,
  mcp: McpServe,
  drive: DriveServe,
): string[] {
  if (id === "node") {
    const args = ["node", "serve", "--host", "127.0.0.1", "--port", String(node.port), "--lan"];
    if (node.lanPort > 0) args.push("--lan-port", String(node.lanPort));
    if (node.remoteInput) args.push("--remote-input");
    return [cliLine("tanit-cli", args)];
  }
  if (id === "agent") {
    const args = ["llm", "agent", "--serve", "--host", agent.host.trim() || "127.0.0.1", "--port", String(agent.port)];
    if (agent.lan) args.push("--lan");
    if (agent.lanPort > 0) args.push("--lan-port", String(agent.lanPort));
    const scopes = agent.scopes.trim();
    if (scopes) args.push("--pair", "--pair-scopes", scopes);
    if (agent.serveKey.trim()) args.push("--serve-api-key", agent.serveKey.trim());
    return [cliLine("tanit-cli", args)];
  }
  if (id === "mcp") {
    return [cliLine("tanit-cli", ["mcp", "--bind", mcp.host.trim() || "127.0.0.1", "--port", String(mcp.port)])];
  }
  if (id === "drive") {
    const letter = normalizeDriveLetter(drive.letter);
    const level = driveLogLevel(drive.logLevel);
    const phone = ["--log-level", level, "mount", "-l", letter, "--no-cms"];
    const lines = [cliLine("tanit-drive", phone)];
    const home = optionalDriveLetter(drive.homeLetter);
    if (drive.home && home && home !== letter)
      lines.push(cliLine("tanit-drive", ["--log-level", level, "mount", "-l", home, "--cms", "home"]));
    return lines;
  }
  return [];
}

export function portOk(port: number, allowEmpty: boolean): boolean {
  if (port === 0 && allowEmpty) return true;
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

const SECRET = /tanit:\/\/pair\?\S+|tp1_[A-Za-z0-9_-]{6,}|tn1_[A-Za-z0-9_-]{6,}/g;

export function redactActivity(text: string): string {
  return text.replace(SECRET, (token) => (token.startsWith("tanit:") ? "tanit://pair?redacted" : `${token.slice(0, 4)}redacted`));
}

function isQrLine(line: string): boolean {
  const marks = line.match(/\u2580|\u2584|\u2588|\u258c|\u2590/g);
  return (marks?.length ?? 0) >= 6;
}

export type ActivityEvent = {
  time: string;
  severity: "info" | "warn" | "error";
  message: string;
  count: number;
  session: "current" | "previous";
};

function severityOf(message: string): ActivityEvent["severity"] {
  const text = message.toLowerCase();
  if (/\berror\b|\bfailed\b|\bcould not\b|\brefused\b/.test(text)) return "error";
  if (/\bwarn/.test(text)) return "warn";
  return "info";
}

export function parseActivity(raw: string): ActivityEvent[] {
  const lines = redactActivity(raw).split(/\r?\n/);
  let sessionAt = 0;
  lines.forEach((line, index) => {
    if (line.trim() === "Tanit LAN" || line.startsWith("Tanit LAN")) sessionAt = index;
  });
  const events: ActivityEvent[] = [];
  let omitted = false;
  lines.forEach((line, index) => {
    if (!line.trim()) return;
    if (isQrLine(line)) {
      if (omitted) return;
      omitted = true;
      line = "[pairing image omitted]";
    } else {
      omitted = false;
    }
    const stamped = /^(\d{4}-\d{2}-\d{2} )(\d{2}:\d{2}:\d{2}) (.*)$/.exec(line);
    const time = stamped ? stamped[2] : "";
    const message = (stamped ? stamped[3] : line).trim();
    if (!message) return;
    const session = index >= sessionAt ? "current" : "previous";
    const severity = severityOf(message);
    const prev = events[events.length - 1];
    if (prev && prev.message === message && prev.severity === severity && prev.session === session) {
      prev.count += 1;
      if (time) prev.time = time;
      return;
    }
    events.push({ time, severity, message, count: 1, session });
  });
  return events;
}

function sameAgent(a: AgentServe, b: AgentServe): boolean {
  return a.host === b.host && a.port === b.port && a.lan === b.lan
    && a.lanPort === b.lanPort && a.serveKey === b.serveKey && a.scopes === b.scopes;
}

export function useServiceLogTail(rpc: Rpc, id: ServiceId | null, active: boolean) {
  const [output, setOutput] = useState("");
  const [path, setPath] = useState("");

  const loadLog = useCallback(
    async (serviceId: ServiceId) => {
      const data = await rpc<ServiceLogReply>("settingsServicesLogTail", { id: serviceId });
      setOutput(data.output ?? "");
      setPath(typeof data.path === "string" ? data.path : "");
    },
    [rpc],
  );

  useEffect(() => {
    if (!id || id === "ipc" || !active) return;
    void loadLog(id);
    const timer = window.setInterval(() => void loadLog(id), 2000);
    return () => window.clearInterval(timer);
  }, [active, id, loadLog]);

  const clearLog = useCallback(async () => {
    if (!id || id === "ipc") return;
    await rpc("settingsServicesClear", { id });
    await loadLog(id);
  }, [id, loadLog, rpc]);

  const refresh = useCallback(() => {
    if (id && id !== "ipc") void loadLog(id);
  }, [id, loadLog]);

  return { output, path, clearLog, refresh };
}

export function useServiceController(rpc: Rpc) {
  const [rows, setRows] = useState<ServiceRow[]>([]);
  const [agent, setAgent] = useState<AgentServe>(DEFAULT_AGENT);
  const [node, setNode] = useState<NodeServe>(DEFAULT_NODE);
  const [mcp, setMcp] = useState<McpServe>(DEFAULT_MCP);
  const [drive, setDrive] = useState<DriveServe>(DEFAULT_DRIVE);
  const savedAgent = useRef(DEFAULT_AGENT);
  const savedNode = useRef(DEFAULT_NODE);
  const savedMcp = useRef(DEFAULT_MCP);
  const savedDrive = useRef(DEFAULT_DRIVE);
  const dirtyAgent = useRef(false);
  const agentKeyTouched = useRef(false);
  const dirtyNode = useRef(false);
  const dirtyMcp = useRef(false);
  const dirtyDrive = useRef(false);
  const [agentDirty, setAgentDirty] = useState(false);
  const [nodeDirty, setNodeDirty] = useState(false);
  const [mcpDirty, setMcpDirty] = useState(false);
  const [driveDirty, setDriveDirty] = useState(false);
  const [phase, setPhase] = useState<Partial<Record<ServiceId, Phase>>>({});
  const [fault, setFault] = useState<Partial<Record<ServiceId, string>>>({});
  const [pageError, setPageError] = useState<string | null>(null);
  const [trayAutostart, setTrayAutostartOn] = useState(false);
  const [trayStartup, setTrayStartupOn] = useState(false);
  const [trayStartupBusy, setTrayStartupBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const adopt = useCallback((data: ServicesReply) => {
    const nextRows = Array.isArray(data.services) ? data.services : [];
    setRows(nextRows);
    if (typeof data.trayAutostart === "boolean") setTrayAutostartOn(data.trayAutostart);
    if (typeof data.trayStartup === "boolean") setTrayStartupOn(data.trayStartup);
    if (data.agentServe) {
      const next = {
        ...DEFAULT_AGENT,
        ...data.agentServe,
        serveKey: "",
        serveKeyConfigured: !!data.agentServe.serveKeyConfigured,
      };
      savedAgent.current = next;
      setAgent((prev) => (dirtyAgent.current ? { ...prev, boundPort: next.boundPort } : next));
      if (!dirtyAgent.current) agentKeyTouched.current = false;
    }
    if (data.nodeServe) {
      const next = { ...DEFAULT_NODE, ...data.nodeServe };
      savedNode.current = next;
      setNode((prev) => (dirtyNode.current ? { ...prev, boundPort: next.boundPort } : next));
    }
    if (data.mcpServe) {
      const next = { ...DEFAULT_MCP, ...data.mcpServe };
      savedMcp.current = next;
      if (!dirtyMcp.current) setMcp(next);
    }
    if (data.driveServe) {
      const next = {
        ...DEFAULT_DRIVE,
        letter: normalizeDriveLetter(data.driveServe.letter ?? DEFAULT_DRIVE.letter),
        home: data.driveServe.home === true,
        homeLetter: optionalDriveLetter(data.driveServe.homeLetter ?? ""),
        logLevel: driveLogLevel(data.driveServe.logLevel),
      };
      savedDrive.current = next;
      if (!dirtyDrive.current) setDrive(next);
    }
    setPhase((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const row of nextRows) {
        const id = row.id as ServiceId;
        const current = next[id];
        if ((current === "starting" || current === "restarting") && row.running) {
          delete next[id];
          changed = true;
        }
        if (current === "stopping" && !row.running) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    if (nextRows.length) setPageError(null);
  }, []);

  const load = useCallback(async () => {
    try {
      const data = await rpc<ServicesReply>("settingsServicesGet");
      adopt(data);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : String(err));
      setPhase((prev) => (Object.keys(prev).length ? prev : {
        ipc: "unknown",
        node: "unknown",
        agent: "unknown",
        mcp: "unknown",
        drive: "unknown",
      }));
    }
  }, [adopt, rpc]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 2000);
    return () => window.clearInterval(timer);
  }, [load]);

  function shownPhase(id: ServiceId, running: boolean): Phase {
    const local = phase[id];
    if (local === "starting" || local === "stopping" || local === "restarting" || local === "failed" || local === "unknown")
      return local;
    return running ? "running" : "stopped";
  }

  const command = async (id: ServiceId, method: "settingsServicesRun" | "settingsServicesStop", next: Phase) => {
    setBusyId(id);
    setFault((prev) => ({ ...prev, [id]: "" }));
    setPhase((prev) => ({ ...prev, [id]: next }));
    try {
      const data = await rpc<ServicesReply>(method, { id });
      adopt(data);
      const row = (data.services ?? []).find((item) => item.id === id);
      const ready = next === "stopping" ? !row?.running : !!row?.running;
      if (!ready) {
        window.setTimeout(() => {
          if (phaseRef.current[id] === next)
            setPhase((prev) => (prev[id] === next ? { ...prev, [id]: "failed" } : prev));
        }, 8000);
      }
    } catch (err) {
      setPhase((prev) => ({ ...prev, [id]: "failed" }));
      setFault((prev) => ({ ...prev, [id]: err instanceof Error ? err.message : String(err) }));
    } finally {
      setBusyId(null);
    }
  };

  const restart = async (id: ServiceId) => {
    setBusyId(id);
    setFault((prev) => ({ ...prev, [id]: "" }));
    setPhase((prev) => ({ ...prev, [id]: "restarting" }));
    try {
      await rpc<ServicesReply>("settingsServicesStop", { id });
      const data = await rpc<ServicesReply>("settingsServicesRun", { id });
      adopt(data);
    } catch (err) {
      setPhase((prev) => ({ ...prev, [id]: "failed" }));
      setFault((prev) => ({ ...prev, [id]: err instanceof Error ? err.message : String(err) }));
    } finally {
      setBusyId(null);
    }
  };

  const saveTrayFlag = async (payload: { trayAutostart?: boolean; trayStartup?: boolean }) => {
    setTrayStartupBusy(true);
    setPageError(null);
    try {
      const data = await rpc<ServicesReply>("settingsServicesSet", payload);
      adopt(data);
      return true;
    } catch (err) {
      setPageError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setTrayStartupBusy(false);
    }
  };

  const setAutostart = async (id: ServiceId, autostart: boolean) => {
    setBusyId(id);
    try {
      const data = await rpc<ServicesReply>("settingsServicesSet", { id, autostart });
      adopt(data);
      return true;
    } catch (err) {
      setFault((prev) => ({ ...prev, [id]: err instanceof Error ? err.message : String(err) }));
      return false;
    } finally {
      setBusyId(null);
    }
  };

  function mark(id: ServiceId, on: boolean) {
    if (id === "agent") {
      dirtyAgent.current = on;
      setAgentDirty(on);
    } else if (id === "node") {
      dirtyNode.current = on;
      setNodeDirty(on);
    } else if (id === "mcp") {
      dirtyMcp.current = on;
      setMcpDirty(on);
    } else if (id === "drive") {
      dirtyDrive.current = on;
      setDriveDirty(on);
    }
  }

  function editAgent(patch: Partial<AgentServe>) {
    mark("agent", true);
    if ("serveKey" in patch) agentKeyTouched.current = true;
    setAgent((prev) => ({ ...prev, ...patch }));
  }

  function editNode(patch: Partial<NodeServe>) {
    mark("node", true);
    setNode((prev) => ({ ...prev, ...patch }));
  }

  function editMcp(patch: Partial<McpServe>) {
    mark("mcp", true);
    setMcp((prev) => ({ ...prev, ...patch }));
  }

  function editDrive(patch: Partial<DriveServe>) {
    mark("drive", true);
    setDrive((prev) => ({
      ...prev,
      ...patch,
      letter: patch.letter !== undefined ? normalizeDriveLetter(patch.letter) : prev.letter,
      homeLetter: patch.homeLetter !== undefined ? optionalDriveLetter(patch.homeLetter) : prev.homeLetter,
      logLevel: patch.logLevel !== undefined ? driveLogLevel(patch.logLevel) : prev.logLevel,
    }));
  }

  function discard(id: ServiceId) {
    mark(id, false);
    if (id === "agent") setAgent(savedAgent.current);
    if (id === "node") setNode(savedNode.current);
    if (id === "mcp") setMcp(savedMcp.current);
    if (id === "drive") setDrive(savedDrive.current);
    setFault((prev) => ({ ...prev, [id]: "" }));
  }

  function validate(id: ServiceId): string | null {
    if (id === "node") {
      if (!portOk(node.port, false)) return "port";
      if (!portOk(node.lanPort, true)) return "port";
      if (node.lanPort !== 0 && node.lanPort === node.port) return "same";
    }
    if (id === "agent") {
      if (!agent.host.trim()) return "host";
      if (!portOk(agent.port, false) || !portOk(agent.lanPort, true)) return "port";
      if (agent.lanPort !== 0 && agent.lanPort === agent.port) return "same";
    }
    if (id === "mcp") {
      if (!mcp.host.trim()) return "host";
      if (!portOk(mcp.port, false)) return "port";
    }
    if (id === "drive") {
      if (!/^[A-Z]$/.test(normalizeDriveLetter(drive.letter))) return "letter";
      const home = optionalDriveLetter(drive.homeLetter);
      if (drive.home && home && home === normalizeDriveLetter(drive.letter)) return "homeLetter";
    }
    return null;
  }

  const apply = async (id: ServiceId, restartAfter: boolean, autostart?: boolean) => {
    const problem = validate(id);
    if (problem) {
      setFault((prev) => ({ ...prev, [id]: problem }));
      return false;
    }
    const row = rows.find((item) => item.id === id);
    setBusyId(id);
    setFault((prev) => ({ ...prev, [id]: "" }));
    try {
      const payload: Record<string, unknown> = { id, autostart: autostart ?? serviceAutostart(id, row) };
      if (id === "agent") {
        payload.agent = {
          ...agent,
          host: agent.host.trim(),
          serveKeyTouched: agentKeyTouched.current,
        };
      }
      if (id === "node") payload.node = node;
      if (id === "mcp") payload.mcp = { ...mcp, host: mcp.host.trim() };
      if (id === "drive") {
        payload.drive = {
          letter: normalizeDriveLetter(drive.letter),
          home: drive.home,
          homeLetter: optionalDriveLetter(drive.homeLetter),
          logLevel: driveLogLevel(drive.logLevel),
        };
      }
      const data = await rpc<ServicesReply>("settingsServicesSet", payload);
      mark(id, false);
      if (id === "agent") agentKeyTouched.current = false;
      adopt(data);
      if (restartAfter && row?.running) await restart(id);
      return true;
    } catch (err) {
      setFault((prev) => ({ ...prev, [id]: err instanceof Error ? err.message : String(err) }));
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const runningCount = rows.filter((row) => shownPhase(row.id as ServiceId, row.running) === "running").length;
  const stoppedCount = rows.filter((row) => {
    const current = shownPhase(row.id as ServiceId, row.running);
    return current === "stopped" || current === "failed";
  }).length;

  return {
    rows,
    agent,
    node,
    mcp,
    drive,
    savedAgent: savedAgent.current,
    savedNode: savedNode.current,
    savedMcp: savedMcp.current,
    savedDrive: savedDrive.current,
    agentDirty: agentDirty && !sameAgent(agent, savedAgent.current),
    nodeDirty: nodeDirty && (
      node.port !== savedNode.current.port
      || node.lanPort !== savedNode.current.lanPort
      || node.remoteInput !== savedNode.current.remoteInput
    ),
    mcpDirty: mcpDirty && (mcp.host !== savedMcp.current.host || mcp.port !== savedMcp.current.port),
    driveDirty: driveDirty && (
      normalizeDriveLetter(drive.letter) !== savedDrive.current.letter
      || drive.home !== savedDrive.current.home
      || optionalDriveLetter(drive.homeLetter) !== savedDrive.current.homeLetter
      || driveLogLevel(drive.logLevel) !== driveLogLevel(savedDrive.current.logLevel)
    ),
    shownPhase,
    fault,
    pageError,
    busyId,
    runningCount,
    stoppedCount,
    trayAutostart,
    trayStartup,
    trayStartupBusy,
    setTrayAutostart: (on: boolean) => saveTrayFlag({ trayAutostart: on }),
    setTrayStartup: (on: boolean) => saveTrayFlag({ trayStartup: on }),
    load,
    start: (id: ServiceId) => command(id, "settingsServicesRun", "starting"),
    stop: (id: ServiceId) => command(id, "settingsServicesStop", "stopping"),
    restart,
    setAutostart,
    editAgent,
    editNode,
    editMcp,
    editDrive,
    discard,
    apply,
  };
}
