import type { BlockParamFlag } from "../xblox/manifest";
import { Checkbox } from "./ui/checkbox";

export type FlagDisplayProps = {
  options: BlockParamFlag[];
  value?: number;
  onChange?: (value: number) => void;
  className?: string;
};

function hasFlag(value: number, flag: number): boolean {
  if (!Number.isFinite(value) || !Number.isFinite(flag) || flag <= 0) return false;
  return Math.floor(value / flag) % 2 === 1;
}

function toggleFlag(value: number, flag: number, checked: boolean): number {
  const enabled = hasFlag(value, flag);
  if (checked === enabled) return value;
  return checked ? value + flag : Math.max(0, value - flag);
}

export function FlagDisplay({ options, value = 0, onChange, className }: FlagDisplayProps) {
  const current = Number.isFinite(value) ? value : 0;
  return (
    <div className={className} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {options.map((flag) => {
        const checked = hasFlag(current, flag.value);
        const id = `flag-${flag.value}`;
        return (
          <label key={flag.value} htmlFor={id} style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: 8, alignItems: "start" }}>
            <Checkbox
              id={id}
              checked={checked}
              disabled={!onChange}
              onCheckedChange={(value) => onChange?.(toggleFlag(current, flag.value, value === true))}
              style={{ marginTop: 2 }}
            />
            <span>
              <span style={{ display: "block", fontSize: "0.82rem" }}>{flag.label}</span>
              {flag.description ? (
                <span style={{ display: "block", fontSize: "0.75rem", opacity: 0.72, lineHeight: 1.3 }}>{flag.description}</span>
              ) : null}
            </span>
          </label>
        );
      })}
    </div>
  );
}

export default FlagDisplay;
