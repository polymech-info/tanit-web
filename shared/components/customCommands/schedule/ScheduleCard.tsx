import { useMemo } from "react";
import { Checkbox } from "../../ui/checkbox";
import { Select } from "../../Select";
import { isSchedulerEnabled } from "../../../settings/featurePolicy";
import type { CommandSchedule, CustomCommandItem, ScheduleKind } from "../../../customCommands/types";
import {
  createSchedule,
  patchCommandSchedules,
  schedulesFromItem,
  validateSchedule,
} from "../../../customCommands/schedule/schema";
import {
  commandNeedsUnavailableHost,
  commandUsesSelectionVariables,
  summarizeSchedule,
} from "../../../customCommands/schedule/display";
import { formatT, useT } from "../../../i18n/I18nContext";
import { getLocaleInfo } from "../../../i18n";
import { ScheduleKindFields } from "./ScheduleKindFields";
import { SchedulePreview } from "./SchedulePreview";
import { ScheduleRunOptionsOverride } from "./ScheduleRunOptionsOverride";
import { ScheduleTimeZonePicker } from "./ScheduleTimeZonePicker";

type Props = {
  item: CustomCommandItem;
  onChange: (patch: Partial<CustomCommandItem>) => void;
  compact?: boolean;
  locale?: string;
};

function issueText(
  code: ReturnType<typeof validateSchedule>[number]["code"],
  tr: ReturnType<typeof useT>,
): string {
  switch (code) {
    case "missing-id": return tr.cmdScheduleNeedsId;
    case "interval": return tr.cmdScheduleInvalidInterval;
    case "once": return tr.cmdScheduleInvalidOnce;
    case "time": return tr.cmdScheduleInvalidTime;
    case "weekdays": return tr.cmdScheduleInvalidWeekdays;
    case "monthly-day": return tr.cmdScheduleInvalidMonthDay;
    case "cron": return tr.cmdScheduleInvalidCron;
  }
}

export function ScheduleCard({ item, onChange, compact, locale }: Props) {
  const tr = useT();
  const resolvedLocale = locale
    || (typeof document !== "undefined" ? document.documentElement.lang : "")
    || getLocaleInfo(undefined).locale;
  const schedules = useMemo(() => schedulesFromItem(item), [item]);

  if (!isSchedulerEnabled())
    return null;

  const commit = (next: CommandSchedule[]) => {
    const triggers = patchCommandSchedules(item, next);
    onChange({ triggers: Object.keys(triggers).length ? triggers : undefined });
  };
  const updateAt = (index: number, patch: Partial<CommandSchedule>) => {
    commit(schedules.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row));
  };

  const kindOptions = [
    { value: "once", label: tr.cmdScheduleKindOnce },
    { value: "interval", label: tr.cmdScheduleKindInterval },
    { value: "daily", label: tr.cmdScheduleKindDaily },
    { value: "weekly", label: tr.cmdScheduleKindWeekly },
    { value: "monthly", label: tr.cmdScheduleKindMonthly },
    { value: "cron", label: tr.cmdScheduleKindCron },
  ];

  return (
    <div className={`pm-schedule-card space-y-3 ${compact ? "compact" : ""}`}>
      {schedules.map((schedule, index) => {
        const issues = validateSchedule(schedule);
        const summary = summarizeSchedule(schedule, resolvedLocale, {
          once: tr.cmdScheduleKindOnce,
          interval: tr.cmdScheduleKindInterval,
          daily: tr.cmdScheduleKindDaily,
          weekly: tr.cmdScheduleKindWeekly,
          monthly: tr.cmdScheduleKindMonthly,
          cron: tr.cmdScheduleKindCron,
          everySeconds: tr.cmdScheduleEverySeconds,
          everyMinutes: tr.cmdScheduleEveryMinutes,
          everyHours: tr.cmdScheduleEveryHours,
        });
        return (
          <div key={schedule.id} className="rounded-md border border-border p-3">
            <div className="mb-2 flex items-start justify-between gap-2">
              <div>
                <strong className="text-sm">{summary || tr.cmdScheduleUntitled}</strong>
                <div className="text-xs text-muted-foreground">{schedule.id}</div>
              </div>
              <button
                type="button"
                className="btn"
                onClick={() => commit(schedules.filter((_, rowIndex) => rowIndex !== index))}
              >
                {tr.cmdScheduleRemove}
              </button>
            </div>
            <div className="pm-custom-toggle-grid">
              <label className="pm-custom-check-field">
                <Checkbox
                  checked={schedule.enabled !== false}
                  onCheckedChange={(value: boolean | "indeterminate") => updateAt(index, { enabled: value === true })}
                />
                <span>{tr.cmdScheduleEnabled}</span>
              </label>
            </div>
            <div className="pm-custom-field">
              <label>{tr.cmdScheduleKind}</label>
              <Select
                value={schedule.kind}
                onChange={(kind) => {
                  const nextKind = kind as ScheduleKind;
                  const created = createSchedule(nextKind);
                  updateAt(index, {
                    kind: nextKind,
                    intervalSeconds: created.intervalSeconds,
                    at: created.at,
                    time: created.time,
                    weekdays: created.weekdays,
                    day: created.day,
                    cron: created.cron,
                  });
                }}
                options={kindOptions}
              />
            </div>
            <ScheduleKindFields
              schedule={schedule}
              locale={resolvedLocale}
              compact={compact}
              labels={{
                at: tr.cmdScheduleAt,
                time: tr.cmdScheduleTime,
                interval: tr.cmdScheduleInterval,
                seconds: tr.cmdScheduleIntervalUnitSeconds,
                minutes: tr.cmdScheduleIntervalUnitMinutes,
                hours: tr.cmdScheduleIntervalUnitHours,
                weekdays: tr.cmdScheduleWeekdays,
                dayOfMonth: tr.cmdScheduleDayOfMonth,
                cron: tr.cmdScheduleCron,
                cronHint: tr.cmdScheduleCronHint,
                changeDate: tr.cmdScheduleChangeDate,
                today: tr.cmdScheduleToday,
                apply: tr.ok,
                cancel: tr.cancel,
              }}
              onChange={(patch) => updateAt(index, patch)}
            />
            <ScheduleTimeZonePicker
              value={schedule.timezone || "utc"}
              label={tr.cmdScheduleTimezone}
              utcLabel={tr.cmdScheduleTimezoneUtc}
              localLabel={tr.cmdScheduleTimezoneLocal}
              onChange={(timezone) => updateAt(index, { timezone })}
            />
            {!compact ? (
              <>
                <div className="pm-custom-field">
                  <label>{tr.cmdScheduleMissed}</label>
                  <Select
                    value={schedule.missedPolicy || "runOnce"}
                    onChange={(missedPolicy) => updateAt(index, { missedPolicy: missedPolicy as CommandSchedule["missedPolicy"] })}
                    options={[
                      { value: "runOnce", label: tr.cmdScheduleMissedRunOnce },
                      { value: "skip", label: tr.cmdScheduleMissedSkip },
                    ]}
                  />
                </div>
                <div className="pm-custom-field">
                  <label>{tr.cmdScheduleOverlap}</label>
                  <Select
                    value={schedule.overlapPolicy || "skip"}
                    onChange={(overlapPolicy) => updateAt(index, { overlapPolicy: overlapPolicy as CommandSchedule["overlapPolicy"] })}
                    options={[
                      { value: "skip", label: tr.cmdScheduleOverlapSkip },
                      { value: "queueOne", label: tr.cmdScheduleOverlapQueueOne },
                      { value: "replace", label: tr.cmdScheduleOverlapReplace },
                    ]}
                  />
                </div>
                <ScheduleRunOptionsOverride
                  item={item}
                  schedule={schedule}
                  labels={{
                    mode: tr.cmdScheduleRunOptionsMode,
                    inherit: tr.cmdScheduleRunOptionsInherit,
                    replace: tr.cmdScheduleRunOptionsReplace,
                    singleton: tr.cmdScheduleSingleton,
                  }}
                  onChange={(patch) => updateAt(index, patch)}
                  onCommandRunOptions={(singleton) => onChange({ runOptions: { ...(item.runOptions || {}), singleton } })}
                />
                <SchedulePreview
                  schedule={schedule}
                  locale={resolvedLocale}
                  title={tr.cmdScheduleNextRuns}
                  empty={tr.cmdSchedulePreviewEmpty}
                />
              </>
            ) : null}
            {issues.map((issue) => (
              <small key={issue.code} className="pm-custom-help">{issueText(issue.code, tr)}</small>
            ))}
            {schedule.kind === "cron" ? (
              <small className="pm-custom-help">{tr.cmdScheduleCronUnsupported}</small>
            ) : null}
          </div>
        );
      })}
      <button
        type="button"
        className="btn"
        onClick={() => {
          const next = [...schedules, createSchedule(schedules.length ? schedules[0].kind : "interval")];
          const patch: Partial<CustomCommandItem> = {
            triggers: patchCommandSchedules(item, next),
          };
          if (item.runOptions?.singleton === undefined)
            patch.runOptions = { ...(item.runOptions || {}), singleton: true };
          onChange(patch);
        }}
      >
        {tr.cmdScheduleAdd}
      </button>
      {commandNeedsUnavailableHost(item) ? (
        <small className="pm-custom-help">{tr.cmdScheduleHostUnavailable}</small>
      ) : null}
      {commandUsesSelectionVariables(item) && (item.source?.kind || "selection") === "selection" && !item.source?.files?.length ? (
        <small className="pm-custom-help">{formatT(tr.cmdScheduleNeedsSelection, item.id || "")}</small>
      ) : null}
    </div>
  );
}

export function scheduleSearchTerms(tr: ReturnType<typeof useT>): string[] {
  return [
    tr.cmdSecSchedule,
    tr.cmdSecScheduleDesc,
    tr.cmdScheduleAdd,
    tr.cmdScheduleKind,
    tr.cmdScheduleKindOnce,
    tr.cmdScheduleKindInterval,
    tr.cmdScheduleKindDaily,
    tr.cmdScheduleKindWeekly,
    tr.cmdScheduleKindMonthly,
    tr.cmdScheduleTimezone,
    tr.cmdScheduleSingleton,
  ];
}
