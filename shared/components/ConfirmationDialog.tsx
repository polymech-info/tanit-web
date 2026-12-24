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

interface ConfirmationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description: React.ReactNode;
  onConfirm: () => void;
  onCancel?: () => void;
  confirmLabel?: React.ReactNode;
  cancelLabel?: React.ReactNode;
  variant?: "default" | "destructive" | "danger";
  icon?: React.ReactNode;
}

const dangerContentStyle: React.CSSProperties = {
  borderColor: "#ef4444",
  background: "var(--dialog-danger-bg, #fff1f2)",
  color: "var(--dialog-danger-fg, #450a0a)",
  boxShadow: "0 0 0 1px rgba(239,68,68,0.25), 0 24px 80px rgba(127,29,29,0.35)",
};

const dangerTitleStyle: React.CSSProperties = {
  color: "var(--dialog-danger-title, #b91c1c)",
  fontSize: 20,
};

const dangerDescriptionStyle: React.CSSProperties = {
  color: "var(--dialog-danger-text, #7f1d1d)",
};

const dangerActionStyle: React.CSSProperties = {
  background: "#dc2626",
  color: "#fff",
};

export const ConfirmationDialog = ({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  onCancel,
  confirmLabel = "Continue",
  cancelLabel = "Cancel",
  variant = "default",
  icon,
}: ConfirmationDialogProps) => {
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

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      confirmRef.current?.focus();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      cancelRef.current?.focus();
    }
  };

  const handleConfirm = (e: React.MouseEvent) => {
    e.preventDefault();
    onConfirm();
  };

  const handleCancel = (e: React.MouseEvent) => {
    e.preventDefault();
    if (onCancel) onCancel();
    else onOpenChange(false);
  };

  const destructive = variant === "destructive" || variant === "danger";

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        onKeyDown={handleKeyDown}
        style={variant === "danger" ? dangerContentStyle : undefined}
      >
        <AlertDialogHeader>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
            {icon ? (
              <div style={{ flexShrink: 0, fontSize: 40, lineHeight: 1, marginTop: 2 }}>
                {icon}
              </div>
            ) : null}
            <div style={{ minWidth: 0, flex: 1 }}>
              <AlertDialogTitle style={variant === "danger" ? dangerTitleStyle : undefined}>
                {title}
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div
                  style={{
                    marginTop: 8,
                    fontSize: 14,
                    ...(variant === "danger" ? dangerDescriptionStyle : {}),
                  }}
                >
                  {description}
                </div>
              </AlertDialogDescription>
            </div>
          </div>
        </AlertDialogHeader>
        <AlertDialogFooter style={{ marginTop: 16 }}>
          <AlertDialogCancel ref={cancelRef} onClick={handleCancel}>
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            ref={confirmRef}
            onClick={handleConfirm}
            style={destructive ? dangerActionStyle : undefined}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
