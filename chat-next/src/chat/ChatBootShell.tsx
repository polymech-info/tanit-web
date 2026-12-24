/** Lightweight shell shown before the heavy chat composer chunk loads. */
export function ChatBootShell() {
  return (
    <div className="pm-boot" aria-live="polite">
      Loading chat…
    </div>
  );
}
