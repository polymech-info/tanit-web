import { newId } from "../helpers";
import type {
  CommandRunOptions,
  CommandSchedule,
  CommandTriggers,
  CustomCommandItem,
  CustomCommandsDocument,
  ScheduleKind,
  ScheduleMissedPolicy,
  ScheduleOverlapPolicy,
  ScheduleRunOptionsMode,
} from "../types";

export const SCHEDULE_KINDS: ScheduleKind[] = [
  "once",
  "interval",
  "daily",
  "weekly",
  "monthly",
  "cron",
];

export const SCHEDULE_OVERLAP_POLICIES: ScheduleOverlapPolicy[] = ["skip", "queueOne", "replace"];
export const SCHEDULE_MISSED_POLICIES: ScheduleMissedPolicy[] = ["skip", "runOnce"];

const ISO_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

export function isScheduleKind(value: unknown): value is ScheduleKind {
  return typeof value === "string" && (SCHEDULE_KINDS as string[]).includes(value);
}

export function parseClockHms(text: string | undefined): { hour: number; minute: number; second: number } | null {
  if (!text) return null;
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(text.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] ? Number(match[3]) : 0;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59)
    return null;
  return { hour, minute, second };
}

export function formatClockHms(hour: number, minute: number, second = 0): string {
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  if (!second) return `${hh}:${mm}`;
  return `${hh}:${mm}:${String(second).padStart(2, "0")}`;
}

export function createSchedule(kind: ScheduleKind = "interval"): CommandSchedule {
  const base: CommandSchedule = {
    id: newId("schedule"),
    enabled: true,
    kind,
    timezone: "utc",
    missedPolicy: "runOnce",
    overlapPolicy: "skip",
    runOptionsMode: "inherit",
  };
  if (kind === "interval")
    return { ...base, intervalSeconds: 60 };
  if (kind === "once")
    return { ...base, at: new Date(Date.now() + 60 * 60 * 1000).toISOString().replace(/\.\d{3}Z$/, "Z") };
  if (kind === "weekly")
    return { ...base, time: "09:00", weekdays: [1, 2, 3, 4, 5] };
  if (kind === "monthly")
    return { ...base, time: "09:00", day: 1 };
  if (kind === "cron")
    return { ...base, cron: "0 9 * * 1-5" };
  return { ...base, time: "09:00" };
}

export function normalizeSchedule(raw: unknown): CommandSchedule | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    return null;
  const value = raw as Record<string, unknown>;
  const id = typeof value.id === "string" ? value.id.trim() : "";
  if (!id || !isScheduleKind(value.kind))
    return null;
  const schedule: CommandSchedule = {
    id,
    enabled: value.enabled !== false,
    kind: value.kind,
    timezone: typeof value.timezone === "string" && value.timezone.trim() ? value.timezone.trim() : "utc",
    missedPolicy: value.missedPolicy === "skip" ? "skip" : "runOnce",
    overlapPolicy: SCHEDULE_OVERLAP_POLICIES.includes(value.overlapPolicy as ScheduleOverlapPolicy)
      ? value.overlapPolicy as ScheduleOverlapPolicy
      : "skip",
    runOptionsMode: value.runOptionsMode === "replace" ? "replace" : "inherit",
  };
  if (typeof value.intervalSeconds === "number" && Number.isFinite(value.intervalSeconds))
    schedule.intervalSeconds = Math.max(1, Math.floor(value.intervalSeconds));
  if (typeof value.at === "string")
    schedule.at = value.at;
  if (typeof value.time === "string")
    schedule.time = value.time;
  if (Array.isArray(value.weekdays)) {
    schedule.weekdays = value.weekdays
      .filter((day): day is number => typeof day === "number" && ISO_WEEKDAYS.includes(day as typeof ISO_WEEKDAYS[number]))
      .filter((day, index, all) => all.indexOf(day) === index);
  }
  const day = typeof value.day === "number" ? value.day : typeof value.dayOfMonth === "number" ? value.dayOfMonth : 0;
  if (day >= 1 && day <= 31)
    schedule.day = day;
  if (typeof value.cron === "string")
    schedule.cron = value.cron;
  if (value.runOptions && typeof value.runOptions === "object" && !Array.isArray(value.runOptions))
    schedule.runOptions = value.runOptions as CommandRunOptions;
  return schedule;
}

export function schedulesFromItem(item: CustomCommandItem): CommandSchedule[] {
  const raw = item.triggers?.schedules;
  if (!Array.isArray(raw))
    return [];
  return raw.map(normalizeSchedule).filter((row): row is CommandSchedule => !!row);
}

export function persistableSchedule(schedule: CommandSchedule): CommandSchedule {
  const next = { ...schedule };
  if (next.runOptionsMode !== "replace")
    delete next.runOptions;
  return next;
}

export function patchCommandSchedules(
  item: CustomCommandItem,
  schedules: CommandSchedule[],
): CommandTriggers {
  const triggers: CommandTriggers = { ...(item.triggers || {}) };
  if (schedules.length)
    triggers.schedules = schedules;
  else
    delete triggers.schedules;
  return triggers;
}

export function persistableCommandItem(item: CustomCommandItem): CustomCommandItem {
  const schedules = schedulesFromItem(item).map(persistableSchedule);
  const triggers = patchCommandSchedules(item, schedules);
  return {
    ...item,
    triggers: Object.keys(triggers).length ? triggers : undefined,
    items: item.items?.map(persistableCommandItem),
  };
}

export function persistableCommandsDocument(doc: CustomCommandsDocument): CustomCommandsDocument {
  if (!doc.ribbon?.groups)
    return doc;
  return {
    ...doc,
    ribbon: {
      ...doc.ribbon,
      groups: doc.ribbon.groups.map((group) => ({
        ...group,
        items: group.items?.map(persistableCommandItem),
      })),
    },
  };
}

export type ScheduleIssue = {
  code: "missing-id" | "interval" | "once" | "time" | "weekdays" | "monthly-day" | "cron";
  scheduleId: string;
};

export function validateSchedule(schedule: CommandSchedule): ScheduleIssue[] {
  const issues: ScheduleIssue[] = [];
  if (!schedule.id)
    issues.push({ code: "missing-id", scheduleId: schedule.id });
  if (schedule.kind === "interval" && !(schedule.intervalSeconds && schedule.intervalSeconds >= 1))
    issues.push({ code: "interval", scheduleId: schedule.id });
  if (schedule.kind === "once" && !schedule.at)
    issues.push({ code: "once", scheduleId: schedule.id });
  if ((schedule.kind === "daily" || schedule.kind === "weekly" || schedule.kind === "monthly") && !parseClockHms(schedule.time))
    issues.push({ code: "time", scheduleId: schedule.id });
  if (schedule.kind === "weekly" && !schedule.weekdays?.length)
    issues.push({ code: "weekdays", scheduleId: schedule.id });
  if (schedule.kind === "monthly" && !(schedule.day && schedule.day >= 1 && schedule.day <= 31))
    issues.push({ code: "monthly-day", scheduleId: schedule.id });
  if (schedule.kind === "cron" && !schedule.cron?.trim())
    issues.push({ code: "cron", scheduleId: schedule.id });
  return issues;
}

export function splitIntervalSeconds(seconds: number): { value: number; unit: "seconds" | "minutes" | "hours" } {
  const safe = Math.max(1, Math.floor(seconds || 1));
  if (safe >= 3600 && safe % 3600 === 0)
    return { value: safe / 3600, unit: "hours" };
  if (safe >= 60 && safe % 60 === 0)
    return { value: safe / 60, unit: "minutes" };
  return { value: safe, unit: "seconds" };
}

export function joinIntervalSeconds(value: number, unit: "seconds" | "minutes" | "hours"): number {
  const safe = Math.max(1, Math.floor(value || 1));
  if (unit === "hours")
    return safe * 3600;
  if (unit === "minutes")
    return safe * 60;
  return safe;
}

export function resolveRunOptionsMode(schedule: CommandSchedule): ScheduleRunOptionsMode {
  return schedule.runOptionsMode === "replace" ? "replace" : "inherit";
}
