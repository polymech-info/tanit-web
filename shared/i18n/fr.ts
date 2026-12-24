// Thin wrapper — edit fr.json, not this file.
import type { Translation } from "./types";
import data from "./fr.json";

export const fr = data as Partial<Translation>;
