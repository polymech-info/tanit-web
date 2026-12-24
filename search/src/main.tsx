import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";

import { router } from "@/router";

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Root element #root not found");

if (import.meta.env.DEV) {
  router.subscribe("onResolved", (event) => {
    console.debug("[search-router]", event.toLocation.pathname);
  });
}

createRoot(rootEl).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
