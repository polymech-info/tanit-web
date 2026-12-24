import { useEffect } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $createTextNode,
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  createCommand,
  type LexicalCommand,
  type LexicalEditor,
} from "lexical";

import { createCollectedEntity, createCollectedEntityFromExtra, type SearchCollectedEntity } from "../search/searchCollect";
import { extractAtTriggerInSegment } from "../search/searchCollectDocument";
import type { SearchExtraItem } from "../search/searchExtraItems";
import type { SearchHit } from "../search/SearchResults";
import { $createCollectPillNode } from "./CollectPillNode";

export const INSERT_COLLECT_ENTITY_COMMAND: LexicalCommand<SearchCollectedEntity> =
  createCommand("INSERT_COLLECT_ENTITY_COMMAND");

export const REMOVE_AT_TRIGGER_COMMAND: LexicalCommand<void> =
  createCommand("REMOVE_AT_TRIGGER_COMMAND");

function $insertNodesReplacingAtTrigger(entity: SearchCollectedEntity): void {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) return;

  const anchorNode = selection.anchor.getNode();
  if (!$isTextNode(anchorNode)) {
    const pill = $createCollectPillNode(entity);
    const spacer = $createTextNode(" ");
    selection.insertNodes([pill, spacer]);
    spacer.select(1, 1);
    return;
  }

  const text = anchorNode.getTextContent();
  const offset = selection.anchor.offset;
  const trigger = extractAtTriggerInSegment(text, offset);
  const splitAt = trigger ? trigger.start : offset;
  const endAt = trigger ? trigger.end : offset;
  const before = text.slice(0, splitAt);
  const after = text.slice(endAt);

  const nodes = [
    ...(before ? [$createTextNode(before)] : []),
    $createCollectPillNode(entity),
    $createTextNode(after || " "),
  ];

  const first = nodes[0]!;
  anchorNode.replace(first);
  let prev = first;
  for (let i = 1; i < nodes.length; i += 1) {
    prev.insertAfter(nodes[i]!);
    prev = nodes[i]!;
  }

  const last = nodes[nodes.length - 1];
  if ($isTextNode(last)) {
    const pos = after ? after.length : 1;
    last.select(pos, pos);
  }
}

function $removeAtTriggerAtSelection(): void {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) return;

  const anchorNode = selection.anchor.getNode();
  if (!$isTextNode(anchorNode)) return;

  const text = anchorNode.getTextContent();
  const offset = selection.anchor.offset;
  const trigger = extractAtTriggerInSegment(text, offset);
  if (!trigger) return;

  const nextText = `${text.slice(0, trigger.start)}${text.slice(trigger.end)}`;
  anchorNode.setTextContent(nextText);
  anchorNode.select(trigger.start, trigger.start);
}

/** Register insert/remove commands used by typeahead pickers. */
export function InsertCollectEntityPlugin() {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    return editor.registerCommand(
      INSERT_COLLECT_ENTITY_COMMAND,
      (entity: SearchCollectedEntity) => {
        editor.update(() => {
          $insertNodesReplacingAtTrigger(entity);
        });
        return true;
      },
      1,
    );
  }, [editor]);

  useEffect(() => {
    return editor.registerCommand(
      REMOVE_AT_TRIGGER_COMMAND,
      () => {
        editor.update(() => {
          $removeAtTriggerAtSelection();
        });
        return true;
      },
      1,
    );
  }, [editor]);

  return null;
}

export function insertCollectHit(editor: LexicalEditor, hit: SearchHit): void {
  editor.dispatchCommand(INSERT_COLLECT_ENTITY_COMMAND, createCollectedEntity(hit));
}

export function insertCollectExtraItem(editor: LexicalEditor, item: SearchExtraItem): void {
  editor.dispatchCommand(INSERT_COLLECT_ENTITY_COMMAND, createCollectedEntityFromExtra(item));
}

export function removeAtTrigger(editor: LexicalEditor): void {
  editor.dispatchCommand(REMOVE_AT_TRIGGER_COMMAND, undefined);
}
