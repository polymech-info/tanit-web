import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { buildIconPickerView } from "@pm/shared/tablerIcons/iconCatalog";
import { fetchTablerFilledSvg } from "@pm/shared/tablerIcons/iconSvg";
import { COLOR_PRESETS } from "./helpers";
import type { CommandVariableOption, TablerIconOption } from "./types";
import { FieldRow } from "./FormControls";
import { VariableInputField } from "@pm/shared/components/VariableFields";
import { useT, formatT } from "@/i18n/I18nContext";

function iconLabel(name: string) {
  return name.replace(/-/g, " ");
}

function useTablerIconSvg(icon?: TablerIconOption): string {
  const [svg, setSvg] = useState(icon?.svg || "");
  useEffect(() => {
    if (icon?.svg) {
      setSvg(icon.svg);
      return;
    }
    if (!icon?.name) {
      setSvg("");
      return;
    }
    let cancelled = false;
    void fetchTablerFilledSvg(icon.name).then((loaded) => {
      if (!cancelled) setSvg(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [icon?.name, icon?.svg]);
  return svg;
}

function IconPreview({ icon, className }: { icon?: TablerIconOption; className?: string }) {
  const svg = useTablerIconSvg(icon);
  if (svg) {
    return <span className={className || "pm-icon-preview"} dangerouslySetInnerHTML={{ __html: svg }} />;
  }
  return <span className={className || "pm-icon-preview pm-icon-preview-empty"} aria-hidden>?</span>;
}

export function IconPicker({
  value,
  icons,
  variables,
  onChange,
}: {
  value: string;
  icons: TablerIconOption[];
  variables?: CommandVariableOption[];
  onChange: (value: string) => void;
}) {
  const tr = useT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const popoverBodyRef = useRef<HTMLDivElement>(null);
  const byName = useMemo(() => new Map(icons.map((icon) => [icon.name, icon])), [icons]);
  const selected = byName.get(value);

  const view = useMemo(
    () => buildIconPickerView(icons, query, pageIndex),
    [icons, query, pageIndex],
  );

  useEffect(() => {
    if (!open) {
      setQuery("");
      setPageIndex(0);
    }
  }, [open]);

  useEffect(() => {
    popoverBodyRef.current?.scrollTo({ top: 0 });
  }, [pageIndex, query, open]);

  function closePicker() {
    setOpen(false);
    setQuery("");
    setPageIndex(0);
  }

  return (
    <FieldRow label={tr.iconRowLabel}>
      <div className="pm-icon-picker">
        <div className="pm-icon-picker-anchor">
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <button
                className="pm-icon-picker-button"
                type="button"
                title={value ? iconLabel(value) : tr.iconBtnChoose}
                aria-label={tr.iconBtnChoose}
              >
                <IconPreview icon={selected} />
              </button>
            </PopoverTrigger>
            <PopoverContent
              className="pm-icon-popover pm-icon-popover--centered"
              align="center"
              side="bottom"
              sideOffset={8}
              collisionPadding={12}
              onEscapeKeyDown={(e) => {
                e.preventDefault();
                closePicker();
              }}
            >
              <div ref={popoverBodyRef} className="pm-icon-popover-body">
                <input
                  className="pm-icon-search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPageIndex(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      e.stopPropagation();
                      closePicker();
                    }
                  }}
                  placeholder={tr.iconSearchPh}
                  autoFocus
                />
                <div className="pm-icon-groups">
                  {view.sections.map((group) => (
                    <section key={group.id} className="pm-icon-group">
                      {group.label ? <h4>{group.label}</h4> : null}
                      <div className="pm-icon-grid">
                        {group.names.map((name) => {
                          const icon = byName.get(name);
                          return (
                            <button
                              key={name}
                              className={`pm-icon-choice ${value === name ? "active" : ""}`}
                              type="button"
                              title={iconLabel(name)}
                              onClick={() => {
                                onChange(name);
                                closePicker();
                              }}
                            >
                              <IconPreview icon={icon} />
                              <span title={iconLabel(name)}>{iconLabel(name)}</span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                  {!view.sections.some((group) => group.names.length) ? (
                    <div className="pm-icon-empty">{tr.iconEmpty}</div>
                  ) : null}
                </div>
                {view.pageCount > 1 ? (
                  <div className="pm-icon-pager" role="navigation" aria-label={tr.iconPagerNav}>
                    <button
                      className="pm-icon-pager-btn"
                      type="button"
                      disabled={view.pageIndex <= 0}
                      aria-label={tr.iconPagerPrev}
                      title={tr.iconPagerPrev}
                      onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                    >
                      <ChevronLeft className="pm-icon-pager-glyph" aria-hidden />
                    </button>
                    <span className="pm-icon-pager-label">
                      {formatT(tr.iconPagerPage, view.pageIndex + 1, view.pageCount)}
                    </span>
                    <button
                      className="pm-icon-pager-btn"
                      type="button"
                      disabled={view.pageIndex >= view.pageCount - 1}
                      aria-label={tr.iconPagerNext}
                      title={tr.iconPagerNext}
                      onClick={() => setPageIndex((p) => Math.min(view.pageCount - 1, p + 1))}
                    >
                      <ChevronRight className="pm-icon-pager-glyph" aria-hidden />
                    </button>
                  </div>
                ) : null}
              </div>
            </PopoverContent>
          </Popover>
        </div>
        <VariableInputField value={value} variables={variables} onChange={onChange} placeholder={tr.iconNamePh} />
      </div>
    </FieldRow>
  );
}

function colorInputHex(value: string) {
  return /^#[0-9a-f]{6}$/i.test(value) ? value : "#7F33F0";
}

export function ColorPicker({
  value,
  variables,
  onChange,
}: {
  value: string;
  variables?: CommandVariableOption[];
  onChange: (value: string) => void;
}) {
  const tr = useT();
  const normalized = value || "";
  const [draft, setDraft] = useState(normalized);
  const colorInputRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    setDraft(normalized);
  }, [normalized]);

  useEffect(() => {
    const input = colorInputRef.current;
    if (!input) return;
    const commitFromNativePicker = () => {
      const next = input.value.toUpperCase();
      setDraft(next);
      onChangeRef.current(next);
    };
    input.addEventListener("change", commitFromNativePicker);
    return () => input.removeEventListener("change", commitFromNativePicker);
  }, []);

  function commit(next: string) {
    setDraft(next);
    onChange(next);
  }

  return (
    <FieldRow label={tr.colorRowLabel}>
      <div className="pm-color-picker">
        <div className="pm-color-picker-row">
          <input
            ref={colorInputRef}
            className="pm-native-color"
            type="color"
            value={colorInputHex(draft)}
            onInput={(event) => setDraft(event.currentTarget.value.toUpperCase())}
            title={tr.colorTitleCustom}
          />
          <VariableInputField value={draft} variables={variables} onChange={commit} placeholder="#7F33F0" />
        </div>
        <div className="pm-color-presets">
          <button className={`pm-color-clear ${!draft ? "active" : ""}`} type="button" onClick={() => commit("")}>
            {tr.colorAuto}
          </button>
          {COLOR_PRESETS.map((color) => (
            <button
              key={color}
              className={`pm-color-chip ${draft.toUpperCase() === color ? "active" : ""}`}
              type="button"
              title={color}
              style={{ backgroundColor: color }}
              onClick={() => commit(color)}
            />
          ))}
        </div>
      </div>
    </FieldRow>
  );
}
