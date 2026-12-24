import { useCallback, useEffect, useRef, useState } from "react";

type UseSettledSelectionOptions<T> = {
  initial: T;
  /** Delay before heavy UI (panels, parent sync) catches up. */
  delayMs?: number;
  onSettle?: (value: T) => void;
};

/**
 * Keeps an immediate value elsewhere (e.g. tree highlight) while debouncing
 * expensive downstream updates until navigation pauses.
 */
export function useSettledSelection<T>({
  initial,
  delayMs = 150,
  onSettle,
}: UseSettledSelectionOptions<T>) {
  const [settled, setSettled] = useState(initial);
  const timerRef = useRef<number | null>(null);
  const pendingRef = useRef(initial);
  const onSettleRef = useRef(onSettle);
  onSettleRef.current = onSettle;

  const flush = useCallback((value: T) => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    pendingRef.current = value;
    setSettled(value);
    onSettleRef.current?.(value);
  }, []);

  const schedule = useCallback(
    (value: T, immediate = false) => {
      pendingRef.current = value;
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (immediate) {
        flush(value);
        return;
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        flush(value);
      }, delayMs);
    },
    [delayMs, flush],
  );

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    },
    [],
  );

  return { settled, schedule, flush, pendingRef };
}
