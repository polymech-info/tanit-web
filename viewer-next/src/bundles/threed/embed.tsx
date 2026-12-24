import "@/styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThreeDViewerShell } from "@/bundles/threed/ThreeDViewerShell";
import { installSettingsHostRpcDispatch } from "@pm/shared/settings/hostRpc";
import { installPolyMechHostApi } from "@pm/shared/web/hostBridge";

installPolyMechHostApi();
installSettingsHostRpcDispatch();

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("#root missing");

createRoot(rootEl).render(
  <StrictMode>
    <ThreeDViewerShell />
  </StrictMode>,
);
