import type { CommandRunOptions, CommandSchedule, CustomCommandItem } from "../types";
import { resolveRunOptionsMode } from "./schema";

export function cloneRunOptions(options: CommandRunOptions | undefined): CommandRunOptions {
  return { ...(options || {}) };
}

export function resolveEffectiveRunOptions(
  item: CustomCommandItem,
  schedule: CommandSchedule,
): CommandRunOptions {
  if (resolveRunOptionsMode(schedule) === "replace")
    return cloneRunOptions(schedule.runOptions);
  return cloneRunOptions(item.runOptions);
}

export function beginScheduleRunOptionsReplace(
  item: CustomCommandItem,
  schedule: CommandSchedule,
): CommandSchedule {
  return {
    ...schedule,
    runOptionsMode: "replace",
    runOptions: cloneRunOptions(schedule.runOptions ?? item.runOptions),
  };
}

export function revertScheduleRunOptionsInherit(schedule: CommandSchedule): CommandSchedule {
  const next = { ...schedule, runOptionsMode: "inherit" as const };
  return next;
}
