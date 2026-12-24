import "@/styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ViewerApp } from "@/shell/ViewerApp";
import { installSettingsHostRpcDispatch } from "@pm/shared/settings/hostRpc";
import { installPolyMechHostApi } from "@pm/shared/web/hostBridge";
import { installDevFileShim } from "@/bridge/devFileShim";

// Browser dev only (no WebView host): devRpc fetches SVGs from devServer /viewer-tabler-icons/.
if (import.meta.env.DEV) {
  window.PM_TABLER_FILLED_BASE_URL = "/viewer-tabler-icons/";
  window.addEventListener("error", (event) => {
    if (
      event.message === "ResizeObserver loop completed with undelivered notifications."
      || event.message === "ResizeObserver loop limit exceeded"
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
}
installPolyMechHostApi();
installSettingsHostRpcDispatch();
// Browser dev only: load ?file=relative/path into the viewer.
// No-ops in WebView2 (C++ host present) and when ?file= is absent.
installDevFileShim();

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("#root missing");

createRoot(rootEl).render(
  <StrictMode>
    <ViewerApp />
  </StrictMode>,
);
