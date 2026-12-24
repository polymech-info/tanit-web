import { Select } from "../../Select";
import type { CommandSchedule } from "../../../customCommands/types";
import { formatClockHms, joinIntervalSeconds, parseClockHms, splitIntervalSeconds } from "../../../customCommands/schedule/schema";
import { weekdayLabel } from "../../../customCommands/schedule/display";
import { ScheduleDateTimePicker } from "./ScheduleDateTimePicker";

type IntervalUnit = "seconds" | "minutes" | "hours";

type Props = {
  schedule: CommandSchedule;
  locale: string;
  compact?: boolean;
  labels: {
    at: string;
    time: string;
    interval: string;
    seconds: string;
    minutes: string;
    hours: string;
    weekdays: string;
    dayOfMonth: string;
    cron: string;
    cronHint: string;
    changeDate: string;
    today: string;
    apply: string;
    cancel: string;
  };
  onChange: (patch: Partial<CommandSchedule>) => void;
};

export function ScheduleKindFields({ schedule, locale, compact, labels, onChange }: Props) {
  const clock = parseClockHms(schedule.time) || { hour: 9, minute: 0, second: 0 };
  const interval = splitIntervalSeconds(schedule.intervalSeconds || 60);

  if (schedule.kind === "once") {
    return (
      <ScheduleDateTimePicker
        valueIso={schedule.at || ""}
        locale={locale}
        labels={labels}
        onChange={(at) => onChange({ at })}
      />
    );
  }

  if (schedule.kind === "interval") {
    return (
      <div className="pm-custom-field wide">
        <label>{labels.interval}</label>
        <div className="pm-custom-input-row">
          <input
            className="pm-input"
            type="number"
            min={1}
            value={interval.value}
            onChange={(event) => onChange({ intervalSeconds: joinIntervalSeconds(Number(event.target.value), interval.unit) })}
          />
          <Select
            value={interval.unit}
            onChange={(unit) => onChange({ intervalSeconds: joinIntervalSeconds(interval.value, unit as IntervalUnit) })}
            options={[
              { value: "seconds", label: labels.seconds },
              { value: "minutes", label: labels.minutes },
              { value: "hours", label: labels.hours },
            ]}
          />
        </div>
      </div>
    );
  }

  if (schedule.kind === "cron") {
    return (
      <div className="pm-custom-field wide">
        <label>{labels.cron}</label>
        <div>
          <input
            className="pm-input"
            value={schedule.cron || ""}
            onChange={(event) => onChange({ cron: event.target.value })}
            spellCheck={false}
          />
          <small className="pm-custom-help">{labels.cronHint}</small>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="pm-custom-field">
        <label>{labels.time}</label>
        <input
          className="pm-input"
          type="time"
          step={compact ? 60 : 1}
          value={formatClockHms(clock.hour, clock.minute, clock.second)}
          onChange={(event) => onChange({ time: event.target.value || "09:00" })}
        />
      </div>
      {schedule.kind === "weekly" ? (
        <div className="pm-custom-field wide">
          <label>{labels.weekdays}</label>
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 4, 5, 6, 7].map((day) => {
              const active = (schedule.weekdays || []).includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  className={`inline-flex h-7 cursor-pointer items-center rounded-full border px-3 text-xs transition-colors focus-visible:outline-none  ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:border-primary/60 hover:bg-accent hover:text-accent-foreground"
                  }`}
                  aria-pressed={active}
                  onClick={() => {
                    const current = schedule.weekdays || [];
                    const next = active ? current.filter((item) => item !== day) : [...current, day].sort((a, b) => a - b);
                    onChange({ weekdays: next });
                  }}
                >
                  {weekdayLabel(day, locale)}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      {schedule.kind === "monthly" ? (
        <div className="pm-custom-field">
          <label>{labels.dayOfMonth}</label>
          <input
            className="pm-input"
            type="number"
            min={1}
            max={31}
            value={schedule.day || 1}
            onChange={(event) => onChange({ day: Math.min(31, Math.max(1, Number(event.target.value) || 1)) })}
          />
        </div>
      ) : null}
    </>
  );
}
