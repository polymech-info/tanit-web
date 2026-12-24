import type React from "react";
import { createContext, useContext, useMemo, useState } from "react";
import { ListFilter } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, type SelectOption } from "@pm/shared/components/Select";
import { useT } from "@/i18n/I18nContext";

export type EditorSectionOpenMap = Record<string, boolean>;

type EditorSectionOpenContextValue = {
  scope: string;
  values: EditorSectionOpenMap;
  onChange: (id: string, open: boolean) => void;
};

const EditorSectionOpenContext = createContext<EditorSectionOpenContextValue | null>(null);

export function editorSectionStateKey(scope: string, sectionId: string) {
  return `${scope}::${sectionId}`;
}

export function EditorSectionOpenProvider({
  scope,
  values,
  onChange,
  children,
}: {
  scope: string;
  values: EditorSectionOpenMap;
  onChange: (id: string, open: boolean) => void;
  children: React.ReactNode;
}) {
  const value = useMemo(
    () => ({ scope, values, onChange }),
    [scope, values, onChange],
  );
  return (
    <EditorSectionOpenContext.Provider value={value}>
      {children}
    </EditorSectionOpenContext.Provider>
  );
}

export function normalizeEditorSearch(query: string) {
  return query.trim().toLocaleLowerCase();
}

export function editorSearchMatches(
  query: string,
  ...parts: Array<string | undefined | null | false>
) {
  const normalized = normalizeEditorSearch(query);
  if (!normalized) return true;
  return parts.some((part) => part && String(part).toLocaleLowerCase().includes(normalized));
}

export function CommandEditorSearchRow({
  query,
  onQueryChange,
  showSetArgsOnly,
  onShowSetArgsOnlyChange,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  showSetArgsOnly: boolean;
  onShowSetArgsOnlyChange: (next: boolean) => void;
}) {
  const tr = useT();
  return (
    <div className="pm-custom-editor-search-row">
      <input
        className="pm-custom-editor-search"
        type="search"
        value={query}
        onChange={(event) => onQueryChange(event.currentTarget.value)}
        placeholder={tr.cmdEditorSearchPh}
        aria-label={tr.cmdEditorSearchAria}
      />
      <button
        type="button"
        className={`pm-picker-icon-btn pm-custom-editor-filter-btn${showSetArgsOnly ? " is-active" : ""}`}
        title={tr.cmdEditorShowSetOnly}
        aria-label={tr.cmdEditorShowSetOnlyAria}
        aria-pressed={showSetArgsOnly}
        onClick={() => onShowSetArgsOnlyChange(!showSetArgsOnly)}
      >
        <ListFilter size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

export function EditorSubhead({ title, description }: { title: string; description?: string }) {
  return (
    <div className="pm-custom-editor-subhead">
      <h5>{title}</h5>
      {description ? <p>{description}</p> : null}
    </div>
  );
}

export function FieldRow({ label, title, children, wide, className }: { label: string; title?: string; children: React.ReactNode; wide?: boolean; className?: string }) {
  return (
    <div className={`pm-custom-field ${wide ? "wide" : ""} ${className || ""}`}>
      <label title={title}>{label}</label>
      <div>{children}</div>
    </div>
  );
}

export function CheckRow({
  label,
  title,
  description,
  checked,
  onChange,
}: {
  label: string;
  title?: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={`pm-custom-check-field${description ? " wide" : ""}`} title={title}>
      <Checkbox checked={checked} onCheckedChange={(value) => onChange(value === true)} />
      <span>{label}</span>
      {description ? <small className="pm-custom-help pm-custom-check-help">{description}</small> : null}
    </label>
  );
}

export function SelectField({
  value,
  options,
  onChange,
  placeholder = "Select...",
  disabled,
  searchable,
  creatable,
  searchPlaceholder,
  emptyLabel,
  order,
  className,
  contentClassName,
}: {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
  creatable?: boolean;
  searchPlaceholder?: string;
  emptyLabel?: string;
  order?: "given" | "alpha";
  className?: string;
  contentClassName?: string;
}) {
  return (
    <Select
      value={value}
      onChange={onChange}
      options={options}
      placeholder={placeholder}
      disabled={disabled}
      searchable={searchable}
      creatable={creatable}
      searchPlaceholder={searchPlaceholder}
      emptyLabel={emptyLabel}
      order={order}
      className={className}
      contentClassName={contentClassName}
    />
  );
}

export function EditorSection({
  title,
  description,
  className,
  children,
}: {
  title: string;
  description?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`pm-custom-section ${className || ""}`}>
      <div className="pm-custom-section-head">
        <h4>{title}</h4>
        {description ? <p>{description}</p> : null}
      </div>
      <div className="pm-custom-grid">{children}</div>
    </section>
  );
}

export function CollapsibleEditorSection({
  title,
  description,
  className,
  sectionId,
  defaultOpen = false,
  searchQuery,
  searchTerms = [],
  forceVisible = false,
  forceOpen = false,
  children,
}: {
  title: string;
  description?: string;
  className?: string;
  /** Stable id for remembered open state. Defaults to `title`. */
  sectionId?: string;
  defaultOpen?: boolean;
  searchQuery?: string;
  searchTerms?: string[];
  forceVisible?: boolean;
  forceOpen?: boolean;
  children: React.ReactNode;
}) {
  const persist = useContext(EditorSectionOpenContext);
  const persistId = persist
    ? editorSectionStateKey(persist.scope, sectionId || title)
    : "";
  const stored = persist && persistId ? persist.values[persistId] : undefined;
  const [localOpen, setLocalOpen] = useState(defaultOpen);
  const open = persist ? (stored ?? defaultOpen) : localOpen;
  const setOpen = (next: boolean) => {
    if (persist && persistId) persist.onChange(persistId, next);
    else setLocalOpen(next);
  };
  const searching = normalizeEditorSearch(searchQuery || "").length > 0;
  const headerMatch = editorSearchMatches(searchQuery || "", title, description, ...searchTerms);
  if (searching && !headerMatch && !forceVisible) return null;
  const isOpen = searching || forceOpen ? headerMatch || forceVisible : open;
  return (
    <section className={`pm-custom-section ${isOpen ? "is-open" : "is-collapsed"} ${className || ""}`}>
      <div
        className="pm-custom-section-head pm-custom-section-head--collapsible"
        role="button"
        tabIndex={0}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") setOpen(!open); }}
      >
        <div>
          <h4>{title}</h4>
          {description ? <p>{description}</p> : null}
        </div>
        <svg
          className="pm-custom-chevron"
          style={{ transform: isOpen ? "rotate(180deg)" : "rotate(0deg)" }}
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M6 8.5 1 3.5h10z" />
        </svg>
      </div>
      {isOpen ? <div className="pm-custom-grid">{children}</div> : null}
    </section>
  );
}

export function PickerIconBtn({
  kind,
  title,
  onClick,
}: {
  kind: "file" | "folder";
  title: string;
  onClick: () => void;
}) {
  return (
    <button className="pm-picker-icon-btn" type="button" title={title} onClick={onClick} aria-label={title}>
      {kind === "folder" ? (
        <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M1 3.5A1.5 1.5 0 0 1 2.5 2h2.586c.397 0 .779.158 1.06.44L7.207 3.5H13.5A1.5 1.5 0 0 1 15 5v8a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 1 13V3.5z" />
        </svg>
      ) : (
        <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d="M9 1H3a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V6L9 1z" />
          <path d="M9 1v5h5" fill="none" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      )}
    </button>
  );
}
