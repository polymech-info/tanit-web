import type { WiringPinLayoutVariant } from "../variant";
import { wiringBlockNodeRenderer } from "./registry";
import type { WiringBlockNodeRenderProps } from "./types";

export function WiringBlockNodeByLayout({
  variant,
  ...props
}: WiringBlockNodeRenderProps & { variant: WiringPinLayoutVariant }) {
  const Renderer = wiringBlockNodeRenderer(variant);
  return <Renderer {...props} />;
}
