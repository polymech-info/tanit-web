import {
  inspectAtPointPage,
  inspectSelectorPage,
  physicalToCssPoint,
  probeHitAtPoint,
  type FrameHitProbe,
  type InspectPageResult,
  type SerializeOptions,
} from "@pm/shared/inspect/domTraverse";
import { readSelectedText } from "@pm/shared/inspect/selectedText";

declare global {
  interface Window {
    __tanitDomProbe: {
      inspectAtPoint: (x: number, y: number, options?: SerializeOptions) => InspectPageResult | null;
      inspectSelector: (selector: string, options?: SerializeOptions) => InspectPageResult | null;
      probeHitAtPoint: (x: number, y: number, options?: SerializeOptions) => FrameHitProbe;
      physicalToCssPoint: (
        x: number,
        y: number,
      ) => { x: number; y: number; devicePixelRatio: number };
      getSelectedText: () => string;
    };
  }
}

window.__tanitDomProbe = {
  inspectAtPoint(x: number, y: number, options?: SerializeOptions) {
    return inspectAtPointPage(x, y, options);
  },
  inspectSelector(selector: string, options?: SerializeOptions) {
    return inspectSelectorPage(selector, options);
  },
  probeHitAtPoint(x: number, y: number, options?: SerializeOptions) {
    return probeHitAtPoint(x, y, options);
  },
  physicalToCssPoint(x: number, y: number) {
    return physicalToCssPoint(x, y);
  },
  getSelectedText() {
    return readSelectedText();
  },
};
