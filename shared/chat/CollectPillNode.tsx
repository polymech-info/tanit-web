import type { JSX } from "react";
import type {
  DOMConversionMap,
  DOMExportOutput,
  EditorConfig,
  LexicalNode,
  NodeKey,
  SerializedLexicalNode,
  Spread,
} from "lexical";
import { DecoratorNode } from "lexical";

import type { SearchCollectedEntity } from "../search/searchCollect";
import { CollectPillComponent } from "./CollectPillComponent";

export type SerializedCollectPillNode = Spread<
  { entity: SearchCollectedEntity; type: "collect-pill"; version: 1 },
  SerializedLexicalNode
>;

export class CollectPillNode extends DecoratorNode<JSX.Element> {
  __entity: SearchCollectedEntity;

  static getType(): string {
    return "collect-pill";
  }

  static clone(node: CollectPillNode): CollectPillNode {
    return new CollectPillNode(node.__entity, node.__key);
  }

  static importJSON(serialized: SerializedCollectPillNode): CollectPillNode {
    return $createCollectPillNode(serialized.entity);
  }

  constructor(entity: SearchCollectedEntity, key?: NodeKey) {
    super(key);
    this.__entity = entity;
  }

  exportJSON(): SerializedCollectPillNode {
    return {
      entity: this.__entity,
      type: "collect-pill",
      version: 1,
    };
  }

  createDOM(_config: EditorConfig): HTMLElement {
    const span = document.createElement("span");
    span.className = "chat-collect-pill-host";
    return span;
  }

  updateDOM(): false {
    return false;
  }

  isInline(): boolean {
    return true;
  }

  isKeyboardSelectable(): boolean {
    return true;
  }

  getEntity(): SearchCollectedEntity {
    return this.getLatest().__entity;
  }

  decorate(): JSX.Element {
    return <CollectPillComponent entity={this.__entity} nodeKey={this.getKey()} />;
  }

  exportDOM(): DOMExportOutput {
    const element = document.createElement("span");
    element.setAttribute("data-collect-pill", this.__entity.id);
    element.textContent = this.__entity.label;
    return { element };
  }

  static importDOM(): DOMConversionMap | null {
    return null;
  }
}

export function $createCollectPillNode(entity: SearchCollectedEntity): CollectPillNode {
  return new CollectPillNode(entity);
}

export function $isCollectPillNode(node: LexicalNode | null | undefined): node is CollectPillNode {
  return node instanceof CollectPillNode;
}
