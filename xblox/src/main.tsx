import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { PrototypeApp } from "@/PrototypeApp";
import { ensureDevAppFeatures } from "@pm/shared/settings/devAppFeatures";
import "@/styles.css";

// Benign browser warning when observers fire in the same frame as layout (React Flow, panels).
const resizeObserverLoopRe = /^ResizeObserver loop/;
window.addEventListener(
  "error",
  (event) => {
    if (event.message && resizeObserverLoopRe.test(event.message)) {
      event.stopImmediatePropagation();
    }
  },
  true,
);

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Root element #root not found");

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

void ensureDevAppFeatures().finally(() => {
  createRoot(rootEl).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <PrototypeApp />
      </QueryClientProvider>
    </StrictMode>,
  );
});
