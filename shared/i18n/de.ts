// Thin wrapper — edit de.json, not this file.
import type { Translation } from "./types";
import data from "./de.json";

export const de = data as Partial<Translation>;
