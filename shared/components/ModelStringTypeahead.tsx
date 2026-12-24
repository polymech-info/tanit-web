/** @jsxImportSource preact */
import { useMemo } from "preact/hooks";
import type { ReactElement } from "react";

import { Select, type SelectOption } from "./Select";

export type ModelStringOption = string | {
  id: string;
  label?: string;
};

export type ModelStringTypeaheadProps = {
  id?: string;
  value: string;
  options: ModelStringOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  title?: string;
  emptyLabel?: string;
  /** Kept for callers. The list is the full filtered set. */
  maxRows?: number;
  className?: string;
  inputClassName?: string;
  menuClassName?: string;
  itemClassName?: string;
};

function normalizeOption(option: ModelStringOption): { id: string; label: string } {
  if (typeof option === "string") return { id: option, label: option };
  return { id: option.id, label: option.label || option.id };
}

export function ModelStringTypeahead({
  id,
  value,
  options,
  onChange,
  disabled,
  placeholder,
  title,
  emptyLabel = "No suggestions",
  className,
}: ModelStringTypeaheadProps): ReactElement {
  const selectOptions = useMemo(() => {
    const seen = new Set<string>();
    const rows: SelectOption[] = [];
    for (const option of options) {
      const item = normalizeOption(option);
      if (!item.id || seen.has(item.id)) continue;
      seen.add(item.id);
      rows.push({
        value: item.id,
        label: item.label,
        keywords: item.label !== item.id ? item.id : undefined,
      });
    }
    if (placeholder && !seen.has("")) {
      seen.add("");
      rows.unshift({ value: "", label: placeholder });
    }
    if (value && !seen.has(value))
      rows.unshift({ value, label: value });
    return rows;
  }, [options, placeholder, value]);

  return (
    <Select
      id={id}
      value={value}
      onChange={onChange}
      options={selectOptions}
      placeholder={placeholder}
      disabled={disabled}
      title={title}
      searchable
      creatable
      emptyLabel={emptyLabel}
      searchPlaceholder={placeholder || "Search…"}
      className={className}
    />
  ) as unknown as ReactElement;
}
