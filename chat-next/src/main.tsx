import { StrictMode, useEffect, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";

import { getLocaleInfo, getTranslation } from "@pm/shared/i18n";
import { setLocale as setUiLocale } from "@/pm-chat/i18n.js";
import { I18nContext } from "@pm/shared/i18n/I18nContext";
import { installPolyMechHostApi } from "@pm/shared/web/hostBridge";
import { installHostColorSchemeBridge } from "@pm/shared/theme/colorScheme";
import { bootProbeMark, logBootProbe, logBootProbeReady } from "@pm/shared/web/bootProbe";
import { attachChatHostNavigation } from "@/chat/hostNavigation";
import { installPhoneGuestHost } from "@/pm-chat/phoneGuest";
import { primeLaunchSrcPinsFromArgs, shouldStartFreshChatSessionFromArgs } from "@/pm-chat/launchContext";
import { router } from "@/router";
import { mergeEmbedFeatures, usePmChatStore } from "@/pm-chat/pmChatStore";
import type { EmbedFeatures } from "@/pm-chat/pmChatStore";
import "@/styles.css";

bootProbeMark("chat:module-top");
installPolyMechHostApi();
installHostColorSchemeBridge();
attachChatHostNavigation();
installPhoneGuestHost();
{
  const bootLocale = getLocaleInfo(usePmChatStore.getState().locale);
  setUiLocale(bootLocale.locale);
  document.documentElement.lang = bootLocale.locale;
  document.documentElement.dir = bootLocale.dir;
}

if (shouldStartFreshChatSessionFromArgs()) {
  primeLaunchSrcPinsFromArgs();
}

declare global {
  interface Window {
    /** Optional development overrides before the host sends `setStatus`. */
    __PM_DEV_EMBED_FEATURES?: Partial<EmbedFeatures>;
  }
}

if (import.meta.env.DEV && typeof window !== "undefined" && window.__PM_DEV_EMBED_FEATURES) {
  usePmChatStore.getState().setEmbedFeatures(
    mergeEmbedFeatures(usePmChatStore.getState().embedFeatures, window.__PM_DEV_EMBED_FEATURES),
  );
}

if (import.meta.env.DEV) {
  router.subscribe("onResolved", (event) => {
    // Phase 4: replace custom route-change listeners / ScrollRestoration onRouteChange
    console.debug("[analytics]", event.toLocation.pathname);
  });
}

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Root element #root not found");
}

const bootT0 = performance.now();
bootProbeMark("chat:module");
logBootProbe("chat", "boot:module", {
  href: location.href,
  sinceNavMs: Math.round(bootT0),
  marks: (window.__pmBoot?.marks ?? []).slice(),
  externalScripts: Array.from(document.scripts)
    .filter((s) => !!s.src)
    .map((s) => s.src.replace(/^https?:\/\/[^/]+/, "")),
});

function ChatRoot() {
  const locale = usePmChatStore((s) => s.locale);
  const localeInfo = useMemo(() => getLocaleInfo(locale), [locale]);
  const tr = useMemo(() => getTranslation(localeInfo.locale), [localeInfo.locale]);
  useEffect(() => {
    setUiLocale(localeInfo.locale);
    document.documentElement.lang = localeInfo.locale;
    document.documentElement.dir = localeInfo.dir;
  }, [localeInfo]);
  return (
    <I18nContext.Provider value={tr}>
      <RouterProvider router={router} />
    </I18nContext.Provider>
  );
}

createRoot(rootEl).render(
  <StrictMode>
    <ChatRoot />
  </StrictMode>,
);
bootProbeMark("chat:render");
logBootProbe("chat", "boot:render", { ms: Math.round(performance.now() - bootT0) });

// Defer probe snapshot until after first paint / router resolve.
queueMicrotask(() => {
  requestAnimationFrame(() => {
    logBootProbeReady("chat");
  });
});
