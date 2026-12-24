import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";

import "@/widget.css";
import { XbloxWidget, type XbloxWidgetProps } from "@/widget/XbloxWidget";

export { XbloxWidget };
export type { XbloxWidgetOptions, XbloxWidgetProps } from "@/widget/XbloxWidget";
export { staticNativePalette } from "@/widget/staticPalette";

type MountedWidget = {
  root: Root;
  update(props: XbloxWidgetProps): void;
  unmount(): void;
};

export function renderXbloxWidget(element: Element, props: XbloxWidgetProps = {}): MountedWidget {
  const root = createRoot(element);
  const render = (nextProps: XbloxWidgetProps) => {
    root.render(
      <StrictMode>
        <XbloxWidget {...nextProps} />
      </StrictMode>,
    );
  };

  render(props);
  return {
    root,
    update: render,
    unmount: () => root.unmount(),
  };
}

declare global {
  interface Window {
    XBLOX_WIDGET_DOCUMENT?: XbloxWidgetProps["document"];
    XBLOX_WIDGET_OPTIONS?: Omit<XbloxWidgetProps, "document">;
  }
}

const autoMountElement = document.currentScript?.parentElement?.querySelector("[data-xblox-widget]")
  ?? document.querySelector("[data-xblox-widget]");

if (autoMountElement) {
  const rawDocument = autoMountElement.textContent?.trim();
  renderXbloxWidget(autoMountElement, {
    ...window.XBLOX_WIDGET_OPTIONS,
    document: window.XBLOX_WIDGET_DOCUMENT ?? (rawDocument ? rawDocument : undefined),
  });
}
