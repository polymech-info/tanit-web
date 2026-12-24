export function useAppStore<T>(selector: (state: { setShowGlobalFooter: (show: boolean) => void }) => T): T {
  return selector({
    setShowGlobalFooter: () => undefined,
  });
}
