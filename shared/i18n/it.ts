// Thin wrapper — edit it.json, not this file.
import type { Translation } from "./types";
import data from "./it.json";

export const it = data as Partial<Translation>;
