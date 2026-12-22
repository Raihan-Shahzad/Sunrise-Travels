import type { StatusLevel } from "./types";

/** Airline names used to decode two-character carrier codes. Unknown codes stay as codes. */
export const AIRLINE_NAMES: Record<string, string> = {
  "3U": "Sichuan Airlines", "6E": "IndiGo", "9W": "Jet Airways",
  A3: "Aegean Airlines", AA: "American Airlines", AC: "Air Canada", AF: "Air France", AI: "Air India",
  AT: "Royal Air Maroc", AY: "Finnair", AZ: "ITA Airways", BA: "British Airways", BG: "Biman Bangladesh Airlines",
  BR: "EVA Air", BS: "US-Bangla Airlines", CA: "Air China", CI: "China Airlines", CX: "Cathay Pacific",
  CZ: "China Southern Airlines", DL: "Delta Air Lines", EI: "Aer Lingus", EK: "Emirates", ET: "Ethiopian Airlines",
  EY: "Etihad Airways", EW: "Eurowings", F3: "flyadeal", FZ: "flydubai", G9: "Air Arabia", GA: "Garuda Indonesia",
  GF: "Gulf Air", HU: "Hainan Airlines", HY: "Uzbekistan Airways", IB: "Iberia", IX: "Air India Express",
  J2: "Azerbaijan Airlines", J9: "Jazeera Airways", JL: "Japan Airlines", KE: "Korean Air", KL: "KLM",
  KQ: "Kenya Airways", KU: "Kuwait Airways", LH: "Lufthansa", LO: "LOT Polish Airlines", LX: "SWISS",
  ME: "Middle East Airlines", MH: "Malaysia Airlines", MS: "EgyptAir", MU: "China Eastern Airlines",
  NH: "All Nippon Airways", NZ: "Air New Zealand", OS: "Austrian Airlines", OZ: "Asiana Airlines",
  PA: "Airblue", PC: "Pegasus Airlines", PF: "Air Sial", PK: "Pakistan International Airlines",
  QF: "Qantas", QR: "Qatar Airways", RJ: "Royal Jordanian", SA: "South African Airways", SK: "SAS",
  SN: "Brussels Airlines", SQ: "Singapore Airlines", SV: "Saudia", TG: "Thai Airways", TK: "Turkish Airlines",
  TP: "TAP Air Portugal", U2: "easyJet", UA: "United Airlines", UK: "Vistara", UL: "SriLankan Airlines",
  UX: "Air Europa", VS: "Virgin Atlantic", W6: "Wizz Air", WY: "Oman Air", XY: "flynas", FR: "Ryanair",
  "8M": "Myanmar Airways", PG: "Bangkok Airways", "5W": "Wizz Air Abu Dhabi", OV: "SalamAir", ER: "SereneAir",
};

export type StatusInfo = { label: string; level: StatusLevel; note?: string };

/**
 * Segment status codes. The labels are what the customer sees; the level tells
 * the agent whether the flight needs attention. Codes outside this list are
 * shown as-is and flagged.
 */
export const SEGMENT_STATUS: Record<string, StatusInfo> = {
  HK: { label: "Confirmed", level: "ok" },
  KK: { label: "Confirmed", level: "ok", note: "Confirmed by the airline in reply to a request." },
  KL: { label: "Confirmed", level: "ok", note: "Confirmed from the waitlist." },
  RR: { label: "Reconfirmed", level: "ok" },
  SS: { label: "Confirmed", level: "attention", note: "Sold in the current session — confirm the booking has been ended (ET) so it becomes HK." },
  GK: { label: "Confirmed", level: "attention", note: "Passive segment — check the airline actually holds this booking." },
  HL: { label: "Waitlisted", level: "problem" },
  LL: { label: "Waitlisted", level: "problem" },
  DL: { label: "Waitlisted", level: "problem" },
  HN: { label: "Requested", level: "problem", note: "Requested but not yet confirmed by the airline." },
  NN: { label: "Requested", level: "problem", note: "Requested but not yet confirmed by the airline." },
  PN: { label: "Pending", level: "problem", note: "Awaiting the airline's reply." },
  TK: { label: "Schedule change", level: "problem", note: "Schedule change — check the new times with the airline and accept them before sending." },
  TL: { label: "Schedule change", level: "problem", note: "Schedule change from the waitlist — check with the airline." },
  TN: { label: "Schedule change", level: "problem", note: "Schedule change on a requested segment — check with the airline." },
  SC: { label: "Schedule change", level: "problem", note: "Schedule change — check with the airline." },
  WK: { label: "Schedule change", level: "problem", note: "Was confirmed before a schedule change — this segment is no longer valid." },
  HX: { label: "Cancelled by airline", level: "problem" },
  UC: { label: "Unable to confirm", level: "problem" },
  UN: { label: "Unable to confirm", level: "problem", note: "Unable to confirm or the flight does not operate." },
  US: { label: "Unable to confirm", level: "problem", note: "Unable to sell — passenger waitlisted or rejected." },
  NO: { label: "Not confirmed", level: "problem", note: "No action taken or no reply from the airline." },
  XX: { label: "Cancelled", level: "problem" },
  XK: { label: "Cancelled", level: "problem" },
};

export const SSR_LABELS: Record<string, string> = {
  VGML: "Vegetarian meal (vegan)",
  VLML: "Vegetarian meal (lacto-ovo)",
  AVML: "Asian vegetarian meal",
  HNML: "Hindu meal",
  MOML: "Muslim meal",
  KSML: "Kosher meal",
  DBML: "Diabetic meal",
  GFML: "Gluten-free meal",
  LSML: "Low-salt meal",
  LFML: "Low-fat meal",
  NLML: "Low-lactose meal",
  BLML: "Bland meal",
  SFML: "Seafood meal",
  FPML: "Fruit platter meal",
  RVML: "Raw vegetarian meal",
  VJML: "Jain vegetarian meal",
  VOML: "Oriental vegetarian meal",
  CHML: "Child meal",
  BBML: "Baby meal",
  SPML: "Special meal",
  WCHR: "Wheelchair assistance (can climb stairs)",
  WCHS: "Wheelchair assistance (cannot climb stairs)",
  WCHC: "Wheelchair assistance (fully immobile)",
  WCMP: "Own manual wheelchair",
  WCBD: "Own wheelchair (dry battery)",
  WCBW: "Own wheelchair (wet battery)",
  BLND: "Assistance for a blind passenger",
  DEAF: "Assistance for a deaf passenger",
  DPNA: "Assistance for a passenger with a disability",
  MAAS: "Meet and assist",
  UMNR: "Unaccompanied minor service",
  BSCT: "Baby bassinet",
  EXST: "Extra seat",
  PETC: "Pet in cabin",
};

/**
 * SSR codes that are administrative or hold personal data. They never reach the
 * customer document (DOCS holds passport and date-of-birth details).
 */
export const PRIVATE_SSR = new Set([
  "DOCS", "DOCA", "DOCO", "FOID", "CTCE", "CTCM", "CTCR", "CTCH", "ADTK", "OTHS", "TKNE", "TKNA", "TKNM",
  "INFT", "CHLD", "FQTV", "FQTR", "FQTU", "PCTC", "GRPS", "SEAT", "RQST", "ASVC", "XBAG", "BAGR", "TWOV", "SECU",
]);

const CONFIRMED_SSR_STATUS = new Set(["HK", "KK", "KD", "KL"]);

export function isConfirmedServiceStatus(code: string | null) {
  return code ? CONFIRMED_SSR_STATUS.has(code) : false;
}

/**
 * Only booking classes whose cabin is the same on virtually every airline are
 * decoded; anything else is left for the agent to fill in.
 */
export const UNIVERSAL_CABINS: Record<string, string> = {
  Y: "Economy",
  J: "Business",
  C: "Business",
  F: "First",
};

export const CABIN_WORDS: [RegExp, string][] = [
  [/PREMIUM\s+ECONOMY/, "Premium Economy"],
  [/\bECONOMY\b/, "Economy"],
  [/\bBUSINESS\b/, "Business"],
  [/\bFIRST\b/, "First"],
];

export const TITLES = ["MR", "MRS", "MS", "MISS", "MSTR", "DR", "PROF", "SIR", "LADY", "REV", "SHEIKH", "HAJI", "HAJJA"];
