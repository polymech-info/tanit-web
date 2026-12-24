import { useEffect, useState } from "react";

import { fetchTablerFilledSvg } from "../tablerIcons/iconSvg";
import type { SearchExtraItem } from "./searchExtraItems";

type SearchExtraItemRowProps = {
  item: SearchExtraItem;
  index: number;
  selected: boolean;
  onSelect: (index: number) => void;
  onActivate?: (item: SearchExtraItem, index: number) => void;
  rowId?: string;
};

function ExtraItemIcon({ item }: { item: SearchExtraItem }) {
  const Icon = item.icon;
  const iconName = item.iconName?.trim() || "";
  const [svg, setSvg] = useState("");

  useEffect(() => {
    if (!iconName) {
      setSvg("");
      return;
    }
    let active = true;
    void fetchTablerFilledSvg(iconName).then((next) => {
      if (active) setSvg(next);
    });
    return () => {
      active = false;
    };
  }, [iconName]);

  if (svg) {
    return (
      <span
        className="pm-search-hit-icon-tabler"
        style={item.iconColor ? { color: item.iconColor } : undefined}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    );
  }

  return <Icon size={15} style={item.iconColor ? { color: item.iconColor } : undefined} />;
}

export function SearchExtraItemRow(props: SearchExtraItemRowProps) {
  const { item, index, selected, onSelect, onActivate, rowId } = props;

  return (
    <li
      id={rowId ?? `search-extra-${index}`}
      role="option"
      aria-selected={selected}
      className={`pm-search-hit pm-search-hit--minimal pm-search-hit--extra ${selected ? "pm-search-hit--selected" : ""}`}
      data-kind={item.kind}
      title={item.description || item.label}
      onMouseEnter={() => onSelect(index)}
      onClick={() => {
        onSelect(index);
        onActivate?.(item, index);
      }}
    >
      <span className="pm-search-hit-icon pm-search-hit-icon--compact" aria-hidden="true">
        <ExtraItemIcon item={item} />
      </span>
      <div className="pm-search-hit-row">
        <span className="pm-search-hit-title">{item.label}</span>
        {item.description ? (
          <span className="pm-search-hit-path-minimal">{item.description}</span>
        ) : null}
      </div>
    </li>
  );
}
