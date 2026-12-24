import "@/styles.css";
import { createRoot } from "react-dom/client";
import { PageViewerShell } from "@/bundles/page/PageViewerShell";
import { installSettingsHostRpcDispatch } from "@pm/shared/settings/hostRpc";
import { installPolyMechHostApi } from "@pm/shared/web/hostBridge";

installPolyMechHostApi();
installSettingsHostRpcDispatch();

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("#root missing");

createRoot(rootEl).render(<PageViewerShell />);
