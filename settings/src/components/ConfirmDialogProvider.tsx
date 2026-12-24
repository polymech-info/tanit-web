import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useRef,
  useState,
} from "react";

import { getTranslation } from "@pm/shared/i18n";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type ConfirmRequest = {
  title: string;
  message: string;
  resolve: (confirmed: boolean) => void;
};

type Confirm = (message: string, title?: string) => Promise<boolean>;

const ConfirmDialogContext = createContext<Confirm | null>(null);

export function ConfirmDialogProvider({ children }: { children: ReactNode }) {
  const requestRef = useRef<ConfirmRequest | null>(null);
  const [request, setRequest] = useState<ConfirmRequest | null>(null);

  const settle = useCallback((confirmed: boolean) => {
    const current = requestRef.current;
    requestRef.current = null;
    setRequest(null);
    current?.resolve(confirmed);
  }, []);

  const tr = getTranslation(
    (window as Window & { SYSTEM_CONTEXT?: { language?: { displayLanguage?: string } } })
      .SYSTEM_CONTEXT?.language?.displayLanguage,
  );
  const confirm = useCallback<Confirm>((message, title = tr.confirm) => {
    return new Promise<boolean>((resolve) => {
      requestRef.current?.resolve(false);
      const next = { title, message, resolve };
      requestRef.current = next;
      setRequest(next);
    });
  }, []);

  return (
    <ConfirmDialogContext.Provider value={confirm}>
      {children}
      <AlertDialog open={request !== null} onOpenChange={(open) => { if (!open) settle(false); }}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{request?.title}</AlertDialogTitle>
            <AlertDialogDescription className="whitespace-pre-wrap">
              {request?.message}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => settle(false)}>{tr.cancel}</AlertDialogCancel>
            <AlertDialogAction onClick={() => settle(true)}>{tr.ok}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmDialogContext.Provider>
  );
}

export function useConfirmDialog(): Confirm {
  const confirm = useContext(ConfirmDialogContext);
  if (!confirm) throw new Error("useConfirmDialog must be used inside ConfirmDialogProvider");
  return confirm;
}
