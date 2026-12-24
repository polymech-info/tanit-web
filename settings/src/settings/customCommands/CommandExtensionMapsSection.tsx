import { useState, type KeyboardEvent } from "react";
import { type Translation } from "@/i18n/I18nContext";
import {
  addExtensionMap,
  addExtensionToList,
  cloneExtensionMaps,
  patchExtensionMap,
  removeExtensionFromList,
  removeExtensionMap,
} from "@pm/shared/customCommands/extensionMaps";
import type { CommandExtensionMap, CustomCommandItem } from "./types";
import { FieldRow } from "./FormControls";

function extensionChipClass() {
  return "inline-flex h-7 items-center gap-1 rounded-full border border-primary bg-primary px-2.5 text-xs text-primary-foreground";
}

function ExtensionListEditor({
  label,
  values,
  placeholder,
  onChange,
}: {
  label: string;
  values: string[];
  placeholder: string;
  onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState("");

  function commitDraft() {
    const next = addExtensionToList(values, draft);
    if (next.length === values.length) {
      setDraft("");
      return;
    }
    onChange(next);
    setDraft("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      commitDraft();
    }
  }

  return (
    <div className="pm-custom-extension-list">
      <label>{label}</label>
      <div className="flex flex-wrap items-center gap-1.5">
        {values.map((ext) => (
          <span key={ext} className={extensionChipClass()}>
            .{ext}
            <button
              type="button"
              className="pm-custom-extension-chip-remove"
              aria-label={`Remove .${ext}`}
              onClick={() => onChange(removeExtensionFromList(values, ext))}
            >
              ×
            </button>
          </span>
        ))}
        <input
          type="text"
          value={draft}
          placeholder={placeholder}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={onKeyDown}
          onBlur={commitDraft}
        />
      </div>
    </div>
  );
}

function ExtensionMapRow({
  tr,
  row,
  onChange,
  onRemove,
}: {
  tr: Translation;
  row: CommandExtensionMap;
  onChange: (next: CommandExtensionMap) => void;
  onRemove: () => void;
}) {
  return (
    <div className="pm-custom-extension-map">
      <FieldRow label={tr.cmdLblExtensionMapDesc} wide>
        <input
          type="text"
          value={row.description ?? ""}
          placeholder={tr.cmdPhExtensionMapDesc}
          onChange={(event) => onChange({
            ...row,
            description: event.currentTarget.value || undefined,
          })}
        />
      </FieldRow>
      <ExtensionListEditor
        label={tr.cmdLblAcceptsExtensions}
        values={row.accepts}
        placeholder={tr.cmdPhExtension}
        onChange={(accepts) => onChange({ ...row, accepts })}
      />
      <ExtensionListEditor
        label={tr.cmdLblGeneratesExtensions}
        values={row.generates}
        placeholder={tr.cmdPhExtension}
        onChange={(generates) => onChange({ ...row, generates })}
      />
      <div className="pm-custom-extension-map-actions">
        <button type="button" className="btn" onClick={onRemove}>{tr.cmdBtnRemoveExtensionMap}</button>
      </div>
    </div>
  );
}

export function CommandExtensionMapsSection({
  tr,
  item,
  onChange,
}: {
  tr: Translation;
  item: CustomCommandItem;
  onChange: (patch: Partial<CustomCommandItem>) => void;
}) {
  const maps = cloneExtensionMaps(item.extension_maps);

  return (
    <div className="pm-custom-meta-subsection">
      {maps.length ? (
        <div className="pm-custom-extension-maps">
          {maps.map((row, index) => (
            <ExtensionMapRow
              key={`${row.accepts.join(",")}-${row.generates.join(",")}-${index}`}
              tr={tr}
              row={row}
              onChange={(next) => onChange({
                extension_maps: patchExtensionMap(maps, index, next),
              })}
              onRemove={() => onChange({ extension_maps: removeExtensionMap(maps, index) })}
            />
          ))}
        </div>
      ) : null}
      <button
        type="button"
        className="btn"
        onClick={() => onChange({ extension_maps: addExtensionMap(maps) })}
      >
        {tr.cmdBtnAddExtensionMap}
      </button>
    </div>
  );
}
