import { useEffect, useState } from "react";

import { isChromeChatHost } from "./chatHost";
import { ChatPaneTabBar, type ChatPaneTab } from "./chatPaneTabBar";
import { ChatTranscript } from "./ChatTranscript";
import { ChromeDebugPane } from "./ChromeDebugPane";
import { usePmChatStore } from "./pmChatStore";
import { SESSION_REPORT_ENABLED, SessionReportPane } from "./sessionReportPane";

/** Stub when `VITE_HAS_AGENTFLOW` is off — keeps AgentFlowPane / @xyflow out of the bundle. */
export function ChatMainPane({ sessionId }: { sessionId: string }) {
  const [activeTab, setActiveTab] = useState<ChatPaneTab>("chat");

  useEffect(() => {
    setActiveTab("chat");
  }, [sessionId]);

  const showDebug = isChromeChatHost();
  if (!SESSION_REPORT_ENABLED && !showDebug) return <ChatTranscript />;

  return (
    <>
      <ChatPaneTabBar
        active={activeTab}
        onChange={setActiveTab}
        showLog={false}
        showReport={SESSION_REPORT_ENABLED}
        showDebug={showDebug}
        onReload={showDebug ? () => usePmChatStore.getState().reloadChromeAgent() : undefined}
      />
      {activeTab === "debug" && showDebug ? (
        <ChromeDebugPane />
      ) : activeTab === "report" && SESSION_REPORT_ENABLED ? (
        <SessionReportPane sessionId={sessionId} />
      ) : (
        <ChatTranscript />
      )}
    </>
  );
}
