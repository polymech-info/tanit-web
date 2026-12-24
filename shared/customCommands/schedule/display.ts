import type { CommandSchedule, ScheduleKind } from "../types";
import { parseClockHms } from "./schema";

const SELECTION_VARS = [
  "CURRENT_FILE",
  "CURRENT_FILE_NAME",
  "CURRENT_SELECTION",
  "PATH_DIR:CURRENT_FILE",
  "PATH_NAME:CURRENT_FILE",
  "PATH_BASE:CURRENT_FILE",
  "PATH_EXT:CURRENT_FILE",
];

export function weekdayLabel(isoDay: number, locale: string): string {
  const date = new Date(Date.UTC(2026, 0, 4 + isoDay));
  return new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(date);
}

export function formatMediumDate(ms: number, locale: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timeZone && timeZone !== "local" && timeZone !== "utc" ? timeZone : timeZone === "utc" ? "UTC" : undefined,
  }).format(new Date(ms));
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function lastDayOfMonth(year: number, month: number): number {
  const days = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (month === 2 && isLeapYear(year))
    return 29;
  return days[month] || 0;
}

function utcMs(year: number, month: number, day: number, hour: number, minute: number, second: number): number {
  return Date.UTC(year, month - 1, day, hour, minute, second);
}

function parseIsoMs(text: string | undefined): number {
  if (!text)
    return 0;
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? ms : 0;
}

function nextWallClock(
  nowMs: number,
  hour: number,
  minute: number,
  second: number,
  weekdays: number[],
  lastPlannedAt: number,
): number {
  const now = new Date(nowMs);
  let candidate = utcMs(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate(), hour, minute, second);
  if (candidate < nowMs)
    candidate += 86400000;
  for (let i = 0; i < 14; i += 1) {
    const day = new Date(candidate).getUTCDay();
    const iso = day === 0 ? 7 : day;
    const afterLast = lastPlannedAt <= 0 || candidate > lastPlannedAt;
    if (afterLast && (weekdays.length === 0 || weekdays.includes(iso)))
      return candidate;
    candidate += 86400000;
  }
  return 0;
}

function nextMonthly(nowMs: number, dayOfMonth: number, hour: number, minute: number, second: number, lastPlannedAt: number): number {
  const now = new Date(nowMs);
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth() + 1;
  const make = (y: number, m: number) => {
    const day = Math.min(dayOfMonth, lastDayOfMonth(y, m));
    return utcMs(y, m, day, hour, minute, second);
  };
  let candidate = make(year, month);
  if (candidate < nowMs || (lastPlannedAt > 0 && candidate <= lastPlannedAt)) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    candidate = make(year, month);
  }
  return candidate;
}

export function nextOccurrenceMs(schedule: CommandSchedule, afterMs: number, lastPlannedAt = 0): number {
  if (schedule.enabled === false)
    return 0;
  if (schedule.kind === "once") {
    const at = parseIsoMs(schedule.at);
    return at > 0 && (lastPlannedAt <= 0) ? at : 0;
  }
  if (schedule.kind === "interval") {
    const step = Math.max(1, schedule.intervalSeconds || 0) * 1000;
    if (!step)
      return 0;
    return lastPlannedAt > 0 ? lastPlannedAt + step : afterMs;
  }
  if (schedule.kind === "cron")
    return 0;
  const clock = parseClockHms(schedule.time);
  if (!clock)
    return 0;
  if (schedule.kind === "daily")
    return nextWallClock(afterMs, clock.hour, clock.minute, clock.second, [], lastPlannedAt);
  if (schedule.kind === "weekly")
    return nextWallClock(afterMs, clock.hour, clock.minute, clock.second, schedule.weekdays || [], lastPlannedAt);
  if (schedule.kind === "monthly")
    return nextMonthly(afterMs, schedule.day || 0, clock.hour, clock.minute, clock.second, lastPlannedAt);
  return 0;
}

export function previewOccurrences(schedule: CommandSchedule, afterMs: number, count: number): number[] {
  const out: number[] = [];
  let cursor = afterMs;
  let last = 0;
  for (let i = 0; i < count; i += 1) {
    const next = nextOccurrenceMs(schedule, cursor, last);
    if (next <= 0)
      break;
    out.push(next);
    last = next;
    cursor = next;
  }
  return out;
}

export function summarizeSchedule(
  schedule: CommandSchedule,
  locale: string,
  labels: {
    once: string;
    interval: string;
    daily: string;
    weekly: string;
    monthly: string;
    cron: string;
    everySeconds: string;
    everyMinutes: string;
    everyHours: string;
  },
): string {
  const kindLabel = labels[schedule.kind] || schedule.kind;
  if (schedule.kind === "interval") {
    const seconds = Math.max(1, schedule.intervalSeconds || 1);
    if (seconds >= 3600 && seconds % 3600 === 0)
      return labels.everyHours.replace("{0}", String(seconds / 3600));
    if (seconds >= 60 && seconds % 60 === 0)
      return labels.everyMinutes.replace("{0}", String(seconds / 60));
    return labels.everySeconds.replace("{0}", String(seconds));
  }
  if (schedule.kind === "once" && schedule.at)
    return `${kindLabel} · ${formatMediumDate(parseIsoMs(schedule.at), locale, schedule.timezone)}`;
  if (schedule.kind === "weekly") {
    const days = (schedule.weekdays || []).map((day) => weekdayLabel(day, locale)).join(", ");
    return `${kindLabel} · ${days} ${schedule.time || ""}`.trim();
  }
  if (schedule.kind === "monthly")
    return `${kindLabel} · ${schedule.day || "?"} ${schedule.time || ""}`.trim();
  if (schedule.kind === "cron")
    return `${kindLabel} · ${schedule.cron || ""}`.trim();
  return `${kindLabel} · ${schedule.time || ""}`.trim();
}

export function commandUsesSelectionVariables(item: { args?: string[]; cwd?: string; url?: string; path?: string; externalCommand?: { command?: string; args?: string[]; shellLine?: string; cwd?: string } }): boolean {
  const haystack = JSON.stringify({
    args: item.args,
    cwd: item.cwd,
    url: item.url,
    path: item.path,
    externalCommand: item.externalCommand,
  });
  return SELECTION_VARS.some((name) => haystack.includes(`\${${name}}`) || haystack.includes(name));
}

export function commandNeedsUnavailableHost(item: { appCommand?: string; ribbonCommand?: string; cliCommand?: string; externalCommand?: unknown }): boolean {
  return !item.cliCommand && !item.externalCommand && (!!item.appCommand || !!item.ribbonCommand);
}

export function kindOrder(): ScheduleKind[] {
  return ["once", "interval", "daily", "weekly", "monthly", "cron"];
}

export function clockDisplay(hour: number, minute: number, second = 0): string {
  return second ? `${pad(hour)}:${pad(minute)}:${pad(second)}` : `${pad(hour)}:${pad(minute)}`;
}
