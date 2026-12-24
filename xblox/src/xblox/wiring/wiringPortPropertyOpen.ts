import type { MouseEvent } from "react";

export function flashWiringParamTarget(element: HTMLElement): void {
  element.classList.add("xblox-wiring-param--flash");
  window.setTimeout(() => {
    element.classList.remove("xblox-wiring-param--flash");
  }, 1200);
}

export function wiringPortPropertyDoubleClick(
  event: MouseEvent<HTMLElement>,
  blockPath: string,
  portId: string,
  openBlockPropertyField?: (blockPath: string, portId: string) => void,
): void {
  event.stopPropagation();
  event.preventDefault();
  flashWiringParamTarget(event.currentTarget);
  openBlockPropertyField?.(blockPath, portId);
}
