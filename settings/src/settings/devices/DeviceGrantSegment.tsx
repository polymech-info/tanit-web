import type { ReactNode } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export function DeviceGrantSegment<T extends string>({
  id,
  label,
  description,
  value,
  options,
  disabled,
  onChange,
  className,
  asideLink,
  children,
}: {
  id: string;
  label: string;
  description: string;
  value: T;
  options: { value: T; label: string }[];
  disabled: boolean;
  onChange: (next: T) => void;
  className?: string;
  asideLink?: { href: string; label: string };
  children?: ReactNode;
}) {
  return (
    <section
      className={`pm-device-perm-card${className ? ` ${className}` : ""}`}
      aria-labelledby={`${id}-label`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h3 id={`${id}-label`} className="m-0 font-semibold leading-snug text-foreground">
          {label}
        </h3>
        {asideLink ? (
          <a href={asideLink.href} className="pm-device-card-link shrink-0">
            {asideLink.label}
          </a>
        ) : null}
      </div>
      <p className="m-0 mt-1 leading-snug text-muted-foreground">{description}</p>
      <ToggleGroup
        type="single"
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (next) onChange(next as T);
        }}
        className="pm-device-segment mt-2"
        aria-label={label}
      >
        {options.map((option) => (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            className="pm-device-segment-item"
            aria-label={option.label}
          >
            {option.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {children}
    </section>
  );
}