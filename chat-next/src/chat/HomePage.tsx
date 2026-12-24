import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";

import { recordSessionVisited } from "@/chat/recentSessions";
import { listChatSessionsMeta, loadChatSessionFull } from "@pm/shared/chat/chatSessionsBackend";
import { shouldStartFreshChatSessionFromArgs } from "@/pm-chat/launchContext";
import {
  attachWebviewMessageBridge,
  cancelComposerReadyRetry,
  hasWebProviderHost,
} from "@/pm-chat/hostBridge";
import { ChatComposerLazy } from "@/chat/ChatComposerLazy";
import { ChatBootShell } from "@/chat/ChatBootShell";
import { usePmChatStore } from "@/pm-chat/pmChatStore";

/** App home: fresh session id; empty UI is Quick tools (style presets) + composer only. */
export function HomePage() {
  const navigate = useNavigate();
  const freshFromLaunch = shouldStartFreshChatSessionFromArgs();
  const [sessionId] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (hasWebProviderHost()) return;
    recordSessionVisited(sessionId, false);
  }, [sessionId]);

  useEffect(() => {
    if (!hasWebProviderHost()) return;

    // `--src` / fresh launch: composer mounts below on this route — no restore hop.
    if (freshFromLaunch) {
      recordSessionVisited(sessionId, false);
      return;
    }

    let cancelled = false;
    const detach = attachWebviewMessageBridge({
      onHostChatWeb: (doc) => usePmChatStore.getState().applyHostPersistence(doc),
      onHostSetActiveChatPreset: (id) => usePmChatStore.getState().acceptHostChatPreset(id),
      onHostRequestChatWebState: () => usePmChatStore.getState().flushChatWebStateToHostNow(),
      onHostRefreshChatPresets: () => void usePmChatStore.getState().refreshChatPresets(),
      onHostRefreshChatCommands: () => usePmChatStore.getState().notifyChatCommandsChanged(),
    });

    void (async () => {
      const sessions = await listChatSessionsMeta();
      if (cancelled) return;
      const hostActive = usePmChatStore.getState().hostActiveSessionId;
      const target = hostActive || sessions[0]?.id || sessionId;
      recordSessionVisited(target, false);
      // Load the transcript while this page still owns the host RPC listener.
      // Navigating first left the first auto-selected session blank until reselect.
      if (target && sessions.some((s) => s.id === target)) {
        await loadChatSessionFull(target);
        if (cancelled) return;
      }
      void navigate({ to: "/chat/$sessionId", params: { sessionId: target }, replace: true });
    })();

    return () => {
      cancelled = true;
      detach();
      cancelComposerReadyRetry();
    };
  }, [freshFromLaunch, navigate, sessionId]);

  if (hasWebProviderHost()) {
    // Fresh CLI context (`--src`): show composer on first paint — no restore hop.
    if (freshFromLaunch) {
      return (
        <div className="flex h-full min-h-0 flex-1 flex-col">
          <ChatComposerLazy sessionId={sessionId} />
        </div>
      );
    }
    // Resume last session: blank shell until route resolves (listChatSessionsMeta only).
    return (
      <div className="flex h-full min-h-0 flex-1" aria-busy="true">
        <ChatBootShell />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <ChatComposerLazy sessionId={sessionId} />
    </div>
  );
}
