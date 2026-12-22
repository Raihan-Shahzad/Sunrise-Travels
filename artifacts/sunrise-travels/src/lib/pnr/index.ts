import { looksLikeSabre, parseSabrePnr } from "./sabre";
import type { ParsedPnr } from "./types";

export type GdsFormat = { id: ParsedPnr["format"]; name: string; detect: (raw: string) => boolean; parse: (raw: string) => ParsedPnr };

/** Supported GDS formats. Add another entry here to support a new GDS. */
export const GDS_FORMATS: GdsFormat[] = [
  { id: "sabre", name: "Sabre", detect: looksLikeSabre, parse: raw => parseSabrePnr(raw) },
];

export function parsePnr(raw: string): ParsedPnr {
  const format = GDS_FORMATS.find(candidate => candidate.detect(raw)) ?? GDS_FORMATS[0];
  return format.parse(raw);
}

export * from "./types";
