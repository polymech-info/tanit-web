import { useMemo, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "../../ui/popover";
import { formatMediumDate } from "../../../customCommands/schedule/display";

type Props = {
  valueIso: string;
  locale: string;
  labels: {
    at: string;
    time: string;
    changeDate: string;
    today: string;
    apply: string;
    cancel: string;
  };
  onChange: (iso: string) => void;
};

function toParts(iso: string): { date: string; time: string } {
  const ms = Date.parse(iso);
  const value = Number.isFinite(ms) ? new Date(ms) : new Date();
  const date = value.toISOString().slice(0, 10);
  const time = value.toISOString().slice(11, 19);
  return { date, time: time.length === 8 ? time : `${time}:00` };
}

function toIso(date: string, time: string): string {
  const clock = time.length === 5 ? `${time}:00` : time;
  const ms = Date.parse(`${date}T${clock}Z`);
  return Number.isFinite(ms) ? new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z") : `${date}T${clock}Z`;
}

export function ScheduleDateTimePicker({ valueIso, locale, labels, onChange }: Props) {
  const committed = useMemo(() => toParts(valueIso), [valueIso]);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(committed);
  const selectedMs = Date.parse(toIso(committed.date, committed.time));
  const accessibleName = `${labels.changeDate}, ${Number.isFinite(selectedMs) ? formatMediumDate(selectedMs, locale, "utc") : labels.at}`;

  return (
    <div className="pm-custom-field wide">
      <label>{labels.at}</label>
      <Popover
        open={open}
        onOpenChange={(next: boolean) => {
          setOpen(next);
          if (next)
            setDraft(committed);
        }}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            className="btn inline-flex h-9 min-w-[12rem] items-center justify-between rounded-md border border-input bg-background px-3 text-sm"
            aria-label={accessibleName}
          >
            {Number.isFinite(selectedMs) ? formatMediumDate(selectedMs, locale, "utc") : labels.at}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-80 space-y-3" align="start">
          <div className="pm-custom-field wide">
            <label>{labels.at}</label>
            <input
              className="pm-input"
              type="date"
              value={draft.date}
              onChange={(event) => setDraft((prev) => ({ ...prev, date: event.target.value }))}
            />
          </div>
          <div className="pm-custom-field">
            <label>{labels.time}</label>
            <input
              className="pm-input"
              type="time"
              step={1}
              value={draft.time.slice(0, 8)}
              onChange={(event) => setDraft((prev) => ({ ...prev, time: event.target.value }))}
            />
          </div>
          <div className="flex justify-between gap-2">
            <button
              type="button"
              className="btn"
              onClick={() => {
                const now = new Date();
                setDraft({
                  date: now.toISOString().slice(0, 10),
                  time: now.toISOString().slice(11, 19),
                });
              }}
            >
              {labels.today}
            </button>
            <div className="flex gap-2">
              <button type="button" className="btn" onClick={() => setOpen(false)}>{labels.cancel}</button>
              <button
                type="button"
                className="btn pm-btn-primary"
                onClick={() => {
                  onChange(toIso(draft.date, draft.time));
                  setOpen(false);
                }}
              >
                {labels.apply}
              </button>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
