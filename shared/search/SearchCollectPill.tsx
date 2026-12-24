import { X } from "lucide-react";

import {
  collectEntityDescription,
  collectEntityIconStyle,
  collectEntityLabel,
  type SearchCollectedEntity,
} from "./searchCollect";

type SearchCollectPillProps = {
  entity: SearchCollectedEntity;
  inline?: boolean;
  selected?: boolean;
  onRemove?: (id: string) => void;
};

export function SearchCollectPill(props: SearchCollectPillProps) {
  const { entity, inline = false, selected = false, onRemove } = props;
  const label = collectEntityLabel(entity);
  const description = collectEntityDescription(entity);
  const { Icon, color } = collectEntityIconStyle(entity);

  return (
    <span
      className={[
        "search-collect-pill",
        inline ? "search-collect-pill--inline" : "",
        selected ? "search-collect-pill--selected" : "",
      ].filter(Boolean).join(" ")}
      data-kind={entity.kind}
      contentEditable={false}
      suppressContentEditableWarning
      title={description || label}
    >
      <span className="search-collect-pill-icon" aria-hidden="true">
        <Icon size={12} style={{ color }} />
      </span>
      <span className="search-collect-pill-label">{label}</span>
      {onRemove ? (
        <button
          type="button"
          className="search-collect-pill-remove"
          title={`Remove ${label}`}
          aria-label={`Remove ${label}`}
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onRemove(entity.id)}
        >
          <X size={11} />
        </button>
      ) : null}
    </span>
  );
}
