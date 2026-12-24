// Thin wrapper — edit zh.json, not this file.
import type { Translation } from "./types";
import data from "./zh.json";

export const zh = data as Partial<Translation>;
