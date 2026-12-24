// Thin wrapper — edit es.json, not this file.
import type { Translation } from "./types";
import data from "./es.json";

export const es = data as Partial<Translation>;
