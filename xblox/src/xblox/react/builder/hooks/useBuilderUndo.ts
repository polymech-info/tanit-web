import { useCallback, useEffect, useRef, useState } from "react";

import type { BlockNode } from "@/schema/blocks-file";

import type { UndoSnapshot } from "../builderTypes";

type UseBuilderUndoArgs = {
  value: BlockNode[];
  documentDescription: string;
  documentPath?: string;
  onChange: (next: BlockNode[]) => void;
  onDocumentDescriptionChange?: (next: string) => void;
};

export function useBuilderUndo({
  value,
  documentDescription,
  documentPath,
  onChange,
  onDocumentDescriptionChange,
}: UseBuilderUndoArgs) {
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const undoStack = useRef<UndoSnapshot[]>([]);
  const redoStack = useRef<UndoSnapshot[]>([]);

  const currentSnapshot = useCallback((): UndoSnapshot => ({
    blocks: value,
    description: documentDescription,
  }), [documentDescription, value]);

  const pushUndoSnapshot = useCallback(() => {
    undoStack.current = [...undoStack.current, currentSnapshot()].slice(-100);
    redoStack.current = [];
    setCanUndo(true);
    setCanRedo(false);
  }, [currentSnapshot]);

  const commitChange = useCallback((next: BlockNode[]) => {
    pushUndoSnapshot();
    onChange(next);
  }, [onChange, pushUndoSnapshot]);

  const commitDescriptionChange = useCallback((next: string) => {
    if (!onDocumentDescriptionChange || next === documentDescription) return;
    pushUndoSnapshot();
    onDocumentDescriptionChange(next);
  }, [documentDescription, onDocumentDescriptionChange, pushUndoSnapshot]);

  const undo = useCallback(() => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current = [...redoStack.current, currentSnapshot()];
    setCanUndo(undoStack.current.length > 0);
    setCanRedo(true);
    onChange(prev.blocks);
    onDocumentDescriptionChange?.(prev.description);
  }, [currentSnapshot, onChange, onDocumentDescriptionChange]);

  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current = [...undoStack.current, currentSnapshot()];
    setCanUndo(true);
    setCanRedo(redoStack.current.length > 0);
    onChange(next.blocks);
    onDocumentDescriptionChange?.(next.description);
  }, [currentSnapshot, onChange, onDocumentDescriptionChange]);

  useEffect(() => {
    undoStack.current = [];
    redoStack.current = [];
    setCanUndo(false);
    setCanRedo(false);
  }, [documentPath]);

  return {
    canUndo,
    canRedo,
    undo,
    redo,
    commitChange,
    commitDescriptionChange,
  };
}
