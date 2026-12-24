/**
 * Lexical-based chat composer with inline collect pills.
 * Import from `@pm/shared/chat` — wire into ChatComposerDock to replace SearchCollectInlineEditor.
 */

export { ChatComposerEditor } from "./ChatComposerEditor";
export type { ChatComposerEditorHandle, ChatComposerEditorProps } from "./ChatComposerEditor";

export { useLexicalChatComposer } from "./useLexicalChatComposer";
export type { UseLexicalChatComposerConfig, UseLexicalChatComposerReturn } from "./useLexicalChatComposer";

export { CollectPillNode, $createCollectPillNode, $isCollectPillNode } from "./CollectPillNode";
export type { SerializedCollectPillNode } from "./CollectPillNode";

export {
  $initializeFromPlainText,
  $serializeToPlainText,
  plainTextToSegments,
} from "./chatComposerCodec";

export { readAtTriggerFromLexicalEditor } from "./PlainTextValuePlugin";

export {
  INSERT_COLLECT_ENTITY_COMMAND,
  REMOVE_AT_TRIGGER_COMMAND,
  insertCollectHit,
  insertCollectExtraItem,
  removeAtTrigger,
} from "./InsertCollectEntityPlugin";

export { EnterSubmitPlugin } from "./EnterSubmitPlugin";
export { FocusRequestPlugin } from "./FocusRequestPlugin";
export { PlainTextValuePlugin } from "./PlainTextValuePlugin";
export { LexicalComposerBridge } from "./LexicalComposerBridge";
