import { Select } from "../../Select";

export const SCHEDULE_TIMEZONES = [
  { value: "utc", labelKey: "utc" as const },
  { value: "local", labelKey: "local" as const },
  { value: "Europe/Berlin" },
  { value: "Europe/London" },
  { value: "America/New_York" },
  { value: "America/Chicago" },
  { value: "America/Los_Angeles" },
  { value: "America/Sao_Paulo" },
  { value: "Asia/Tokyo" },
  { value: "Asia/Shanghai" },
  { value: "Asia/Kolkata" },
  { value: "Australia/Sydney" },
];

type Props = {
  value: string;
  utcLabel: string;
  localLabel: string;
  label: string;
  onChange: (timezone: string) => void;
};

export function ScheduleTimeZonePicker({ value, utcLabel, localLabel, label, onChange }: Props) {
  const known = SCHEDULE_TIMEZONES.some((zone) => zone.value === value);
  const options = SCHEDULE_TIMEZONES.map((zone) => ({
    value: zone.value,
    label: zone.value === "utc" ? utcLabel : zone.value === "local" ? localLabel : zone.value,
  }));
  if (!known && value)
    options.push({ value, label: value });

  return (
    <div className="pm-custom-field wide">
      <label>{label}</label>
      <Select value={value || "utc"} onChange={onChange} options={options} />
    </div>
  );
}
