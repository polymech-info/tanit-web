import type { MutableRefObject } from "react";

/** Stable DOM refs shared by the builder controller and shell (not in Zustand). */
export const builderRefs: {
  builder: MutableRefObject<HTMLElement | null>;
  centerStack: MutableRefObject<HTMLDivElement | null>;
  tree: MutableRefObject<HTMLDivElement | null>;
  insertMenuKeyboardAnchor: MutableRefObject<HTMLButtonElement | null>;
  insertMenuAnchor: MutableRefObject<HTMLElement | null>;
  propsDialog: MutableRefObject<HTMLDivElement | null>;
} = {
  builder: { current: null },
  centerStack: { current: null },
  tree: { current: null },
  insertMenuKeyboardAnchor: { current: null },
  insertMenuAnchor: { current: null },
  propsDialog: { current: null },
};

export function setInsertMenuAnchor(anchor: HTMLElement | null) {
  builderRefs.insertMenuAnchor.current = anchor;
}
