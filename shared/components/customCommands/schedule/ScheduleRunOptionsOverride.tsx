import { Checkbox } from "../../ui/checkbox";
import { Select } from "../../Select";
import type { CommandSchedule, CustomCommandItem } from "../../../customCommands/types";
import { beginScheduleRunOptionsReplace, revertScheduleRunOptionsInherit } from "../../../customCommands/schedule/effectiveRunOptions";

type Props = {
  item: CustomCommandItem;
  schedule: CommandSchedule;
  labels: {
    mode: string;
    inherit: string;
    replace: string;
    singleton: string;
  };
  onChange: (patch: Partial<CommandSchedule>) => void;
  onCommandRunOptions: (singleton: boolean) => void;
};

export function ScheduleRunOptionsOverride({
  item,
  schedule,
  labels,
  onChange,
  onCommandRunOptions,
}: Props) {
  const inherit = schedule.runOptionsMode !== "replace";
  const singleton = inherit
    ? !!item.runOptions?.singleton
    : !!schedule.runOptions?.singleton;

  return (
    <>
      <div className="pm-custom-field wide">
        <label>{labels.mode}</label>
        <Select
          value={inherit ? "inherit" : "replace"}
          onChange={(mode) => {
            if (mode === "replace")
              onChange(beginScheduleRunOptionsReplace(item, schedule));
            else
              onChange(revertScheduleRunOptionsInherit(schedule));
          }}
          options={[
            { value: "inherit", label: labels.inherit },
            { value: "replace", label: labels.replace },
          ]}
        />
      </div>
      <label className="pm-custom-check-field">
        <Checkbox
          checked={singleton}
          onCheckedChange={(value: boolean | "indeterminate") => {
            const next = value === true;
            if (inherit)
              onCommandRunOptions(next);
            else
              onChange({ runOptions: { ...(schedule.runOptions || {}), singleton: next } });
          }}
        />
        <span>{labels.singleton}</span>
      </label>
    </>
  );
}
