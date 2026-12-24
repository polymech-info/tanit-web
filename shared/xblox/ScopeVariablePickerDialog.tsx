import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { CommandVariableOption } from "../customCommands/types";
import {
  XbloxVariablesEditor,
  type XbloxVariablesEditorProps,
  type XbloxVariablesPickerOptions,
} from "./VariablesEditor";

function portalRoot(): HTMLElement {
  return document.querySelector(".xblox-app") ?? document.body;
}

export type ScopeVariablePickerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  /** Root scope JSON for optional value preview. */
  contextValue?: string;
  variableOptions?: CommandVariableOption[];
  pickerOptions?: XbloxVariablesPickerOptions;
  initialPickedName?: string | null;
  onConfirm: (variableName: string) => void;
  onCancel?: () => void;
  confirmLabel?: string;
  cancelLabel?: string;
  emptyText?: string;
  renderJsonTree?: XbloxVariablesEditorProps["renderJsonTree"];
  /** Persist root-scope edits from the picker variable manager. */
  onContextChange?: (context: Record<string, unknown>) => void;
};

export function ScopeVariablePickerDialog({
  open,
  onOpenChange,
  title = "Pick scope variable",
  description,
  contextValue = "{}",
  variableOptions,
  pickerOptions,
  initialPickedName = null,
  onConfirm,
  onCancel,
  confirmLabel = "OK",
  cancelLabel = "Cancel",
  emptyText = "No scope variables.",
  renderJsonTree,
  onContextChange,
}: ScopeVariablePickerDialogProps) {
  const [pickedName, setPickedName] = useState<string | null>(initialPickedName);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      setPickedName(initialPickedName);
      lastFocusedRef.current = document.activeElement as HTMLElement;
      window.setTimeout(() => cancelRef.current?.focus(), 50);
    } else if (lastFocusedRef.current) {
      lastFocusedRef.current.focus();
      lastFocusedRef.current = null;
    }
  }, [initialPickedName, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCancel?.();
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onCancel, onOpenChange, open]);

  const handleCancel = () => {
    onCancel?.();
    onOpenChange(false);
  };

  const handleConfirm = (name: string = pickedName ?? "") => {
    if (!name) return;
    onConfirm(name);
    onOpenChange(false);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      confirmRef.current?.focus();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      cancelRef.current?.focus();
    }
  };

  const handleContextJsonChange = (json: string) => {
    if (!onContextChange) return;
    try {
      const parsed = json.trim() ? JSON.parse(json) : {};
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        onContextChange(parsed as Record<string, unknown>);
      }
    } catch {
      // Ignore invalid JSON while editing.
    }
  };

  if (!open) return null;

  return createPortal(
    <div
      className="xblox-props-dialog-backdrop"
      role="presentation"
      style={{ zIndex: 1200 }}
      onMouseDown={() => onOpenChange(false)}
    >
      <div
        className="xblox-props-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="xblox-props-dialog-head">
          <div>
            <h3>{title}</h3>
            {description ? <p className="xblox-widget-muted">{description}</p> : null}
          </div>
        </div>

        <div className="xblox-props-dialog-body">
          <XbloxVariablesEditor
            value={contextValue}
            onChange={handleContextJsonChange}
            onApply={() => {}}
            canEdit={false}
            emptyText={emptyText}
            variableOptions={variableOptions}
            pickerOptions={{
              showSearchBar: true,
              showJSONViewer: false,
              ...pickerOptions,
              variableManager: pickerOptions?.variableManager === true && Boolean(onContextChange),
            }}
            pickedName={pickedName}
            onPickName={setPickedName}
            onConfirmPick={handleConfirm}
            renderJsonTree={renderJsonTree}
          />

          <div className="xblox-actions">
            <button ref={cancelRef} type="button" onClick={handleCancel}>
              {cancelLabel}
            </button>
            <button
              ref={confirmRef}
              type="button"
              disabled={!pickedName}
              onClick={() => handleConfirm()}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>,
    portalRoot(),
  );
}
