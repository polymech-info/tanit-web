import { useEffect, useState } from "react";

import { AgentFlowPane } from "./AgentFlowPane";
import { isChromeChatHost } from "./chatHost";
import { ChatPaneTabBar, type ChatPaneTab } from "./chatPaneTabBar";
import { ChatTranscript } from "./ChatTranscript";
import { ChromeDebugPane } from "./ChromeDebugPane";
import { usePmChatStore } from "./pmChatStore";
import { SESSION_REPORT_ENABLED, SessionReportPane } from "./sessionReportPane";

export type ChatMainPaneProps = {
  sessionId: string;
};

export function ChatMainPane({ sessionId }: ChatMainPaneProps) {
  const [activeTab, setActiveTab] = useState<ChatPaneTab>("chat");
  const hasAgentFlowActivity = usePmChatStore((s) => s.entries.some((e) => e.role === "user"));

  useEffect(() => {
    setActiveTab("chat");
  }, [sessionId]);

  return (
    <>
      <ChatPaneTabBar
        active={activeTab}
        onChange={setActiveTab}
        showLog
        showReport={SESSION_REPORT_ENABLED}
        showDebug={isChromeChatHost()}
        logLive={hasAgentFlowActivity}
        onReload={isChromeChatHost() ? () => usePmChatStore.getState().reloadChromeAgent() : undefined}
      />
      {activeTab === "log" ? (
        <AgentFlowPane />
      ) : activeTab === "debug" && isChromeChatHost() ? (
        <ChromeDebugPane />
      ) : activeTab === "report" ? (
        <SessionReportPane sessionId={sessionId} />
      ) : (
        <ChatTranscript />
      )}
    </>
  );
}
