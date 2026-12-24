import { parseWiringInputParam, parseWiringOutputSlot } from "./wiringConnection";

/** Maps a wiring handle/port id to the block property field name in the props panel. */
export function wiringPortPropertyKey(portId: string): string | null {
  const inputParam = parseWiringInputParam(portId);
  if (inputParam) return inputParam;
  if (parseWiringOutputSlot(portId)) return "storeAs";
  return null;
}
