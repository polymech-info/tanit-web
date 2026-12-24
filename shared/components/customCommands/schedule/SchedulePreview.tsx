import { formatMediumDate, previewOccurrences } from "../../../customCommands/schedule/display";
import type { CommandSchedule } from "../../../customCommands/types";

type Props = {
  schedule: CommandSchedule;
  locale: string;
  title: string;
  empty: string;
  count?: number;
};

export function SchedulePreview({ schedule, locale, title, empty, count = 5 }: Props) {
  const now = Date.now();
  const occurrences = previewOccurrences(schedule, now, count);
  const zone = schedule.timezone === "local" ? undefined : schedule.timezone === "utc" ? "utc" : schedule.timezone;
  return (
    <div className="pm-custom-field wide">
      <label>{title}</label>
      {occurrences.length ? (
        <ol className="m-0 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          {occurrences.map((ms) => (
            <li key={ms}>{formatMediumDate(ms, locale, zone)}</li>
          ))}
        </ol>
      ) : (
        <small className="pm-custom-help">{empty}</small>
      )}
    </div>
  );
}
