export type AppLogRow = {
  id: string;
  seq: number;
  level: string;
  source: string;
  message: string;
  time: string;
  raw: string;
};

function normalizeLevel(level: string): string {
  const n = level.trim().toUpperCase();
  if (n === "WARNING") return "WARN";
  if (n === "ERR" || n === "CRITICAL") return "ERROR";
  if (["TRACE", "DEBUG", "INFO", "WARN", "ERROR", "FATAL"].includes(n)) return n;
  if (n === "UI" || n === "—") return "INFO";
  return "INFO";
}

function compactTime(stamp: string): string {
  const m = stamp.match(/(\d{2}:\d{2}:\d{2})(?:\.(\d+))?/);
  if (!m) return stamp.slice(0, 12);
  return m[2] ? `${m[1]}.${m[2]!.slice(0, 3)}` : m[1]!;
}

function splitSourceBody(body: string): { source: string; message: string } {
  const m = body.trim().match(/^\[([^\]]+)\]\s*(.*)$/);
  if (m) return { source: m[1]!, message: m[2] || "" };
  return { source: "log", message: body.trim() };
}

/** Parse spdlog / LogPanel-style lines into columns. */
export function parseAppLogLine(raw: string, seq: number): AppLogRow {
  const line = raw.replace(/\r/g, "").trimEnd();
  let time = "";
  let level = "INFO";
  let source = "log";
  let message = line;

  const re3 = /^\[([^\]]+)\]\s+\[([^\]]+)\]\s+\[([^\]]+)\]\s+(.*)$/;
  const re2 = /^\[([^\]]+)\]\s+\[([^\]]+)\]\s+(.*)$/;
  const m3 = line.match(re3);
  const m2 = !m3 ? line.match(re2) : null;
  if (m3 && /^(trace|debug|info|warn|warning|error|err|critical)$/i.test(m3[3]!)) {
    time = compactTime(m3[1]!);
    level = normalizeLevel(m3[3]!);
    ({ source, message } = splitSourceBody(m3[4]!));
  } else if (m2 && /^(trace|debug|info|warn|warning|error|err|critical)$/i.test(m2[2]!)) {
    time = compactTime(m2[1]!);
    level = normalizeLevel(m2[2]!);
    ({ source, message } = splitSourceBody(m2[3]!));
  }

  return {
    id: `${seq}`,
    seq,
    level,
    source,
    message,
    time: time || "--:--:--",
    raw: line,
  };
}

export function parseAppLogText(text: string): AppLogRow[] {
  const lines = text.split(/\r?\n/);
  const rows: AppLogRow[] = [];
  let seq = 0;
  for (const line of lines) {
    if (!line.trim()) continue;
    rows.push(parseAppLogLine(line, seq++));
  }
  return rows;
}

function tryParseJson(slice: string): unknown | null {
  const trimmed = slice.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    /* fall through */
  }
  for (let end = trimmed.length; end > 0; end--) {
    const ch = trimmed[end - 1];
    if (ch !== "}" && ch !== "]") continue;
    try {
      return JSON.parse(trimmed.slice(0, end));
    } catch {
      continue;
    }
  }
  return null;
}

/** Pull a JSON object or array from the tail of a log line when present. */
export function jsonPayloadInLogLine(raw: string): unknown | null {
  const brace = raw.indexOf("{");
  const bracket = raw.indexOf("[");
  let start = -1;
  if (brace >= 0 && bracket >= 0) start = Math.min(brace, bracket);
  else start = brace >= 0 ? brace : bracket;
  if (start < 0) return null;
  return tryParseJson(raw.slice(start));
}