import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $getNodeByKey, type NodeKey } from "lexical";

import { SearchCollectPill } from "../search/SearchCollectPill";
import type { SearchCollectedEntity } from "../search/searchCollect";
import { $isCollectPillNode } from "./CollectPillNode";
import { useChatComposerEditorContext } from "./ChatComposerEditorContext";

type CollectPillComponentProps = {
  entity: SearchCollectedEntity;
  nodeKey: NodeKey;
};

export function CollectPillComponent({ entity, nodeKey }: CollectPillComponentProps) {
  const [editor] = useLexicalComposerContext();
  const { onPillClick } = useChatComposerEditorContext();

  return (
    <span
      className={onPillClick ? "search-collect-pill-wrap search-collect-pill-wrap--clickable" : "search-collect-pill-wrap"}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest(".search-collect-pill-remove")) return;
        event.stopPropagation();
        onPillClick?.(entity, event);
      }}
    >
      <SearchCollectPill
        entity={entity}
        inline
        onRemove={() => {
          editor.update(() => {
            const node = $getNodeByKey(nodeKey);
            if ($isCollectPillNode(node)) node.remove();
          });
        }}
      />
    </span>
  );
}
