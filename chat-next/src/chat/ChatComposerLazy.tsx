import { lazy, Suspense } from "react";

import { ChatBootShell } from "./ChatBootShell";

const PmImageChatComposer = lazy(() =>
  import("@/pm-chat/PmImageChatComposer").then((m) => ({ default: m.PmImageChatComposer })),
);

type Props = { sessionId: string };

export function ChatComposerLazy({ sessionId }: Props) {
  return (
    <Suspense fallback={<ChatBootShell />}>
      <PmImageChatComposer sessionId={sessionId} />
    </Suspense>
  );
}
