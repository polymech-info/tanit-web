import * as React from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import { Textarea } from "./ui/textarea";

interface JsonRawDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  onConfirm: () => void;
  confirmLabel?: React.ReactNode;
  cancelLabel?: React.ReactNode;
  placeholder?: string;
  error?: string;
}

export function JsonRawDialog({
  open,
  onOpenChange,
  title,
  description,
  value,
  onChange,
  onConfirm,
  confirmLabel = "Import",
  cancelLabel = "Cancel",
  placeholder,
  error,
}: JsonRawDialogProps) {
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const confirmRef = React.useRef<HTMLButtonElement>(null);
  const lastFocusedRef = React.useRef<HTMLElement | null>(null);

  React.useEffect(() => {
    if (open) {
      lastFocusedRef.current = document.activeElement as HTMLElement;
      window.setTimeout(() => cancelRef.current?.focus(), 50);
    } else if (lastFocusedRef.current) {
      lastFocusedRef.current.focus();
      lastFocusedRef.current = null;
    }
  }, [open]);

  const handleConfirm = (event: React.MouseEvent) => {
    event.preventDefault();
    onConfirm();
  };

  const handleCancel = (event: React.MouseEvent) => {
    event.preventDefault();
    onOpenChange(false);
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? (
            <AlertDialogDescription asChild>
              <div style={{ marginTop: 8, fontSize: 14 }}>{description}</div>
            </AlertDialogDescription>
          ) : null}
        </AlertDialogHeader>
        <Textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className="min-h-[280px] font-mono text-xs"
          spellCheck={false}
        />
        {error ? (
          <div style={{ fontSize: 13, color: "var(--destructive, #dc2626)" }}>{error}</div>
        ) : null}
        <AlertDialogFooter style={{ marginTop: 12 }}>
          <AlertDialogCancel ref={cancelRef} onClick={handleCancel}>
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction ref={confirmRef} onClick={handleConfirm}>
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
