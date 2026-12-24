// Thin wrapper — edit ar.json, not this file.
import type { Translation } from "./types";
import data from "./ar.json";

export const ar = data as Partial<Translation>;
