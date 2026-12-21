/**
 * Sabre PNR (cryptic display) parser.
 *
 * The parser only reports what is actually present in the pasted text. Anything
 * it cannot read is returned in `unparsedLines`, and every assumption it has to
 * make (an omitted year, a derived arrival date) is returned in `warnings`.
 *
 * Nothing here is persisted anywhere: callers keep the result in memory.
 */
import { AIRPORTS } from "../airports";

export type PnrPassenger = {
  surname: string;
  givenName: string;
  title: string | null;
  raw: string;
};

export type PnrPlace = {
  code: string;
  city: string | null;
  airportName: string | null;
};

export type PnrSegment = {
  index: number;
  airlineCode: string;
  airlineName: string | null;
  flightNumber: string;
  bookingClass: string | null;
  departure: PnrPlace & { date: string | null; time: string | null };
  arrival: PnrPlace & { date: string | null; time: string | null };
  statusCode: string | null;
  statusLabel: string | null;
  raw: string;
  warnings: string[];
};

export type ParsedPnr = {
  passengers: PnrPassenger[];
  segments: PnrSegment[];
  ticketNumbers: string[];
  ticketStatus: string | null;
  baggage: { text: string; raw: string }[];
  recordLocator: string | null;
  receivedFrom: string | null;
  remarks: string[];
  unparsedLines: { line: string; reason: string }[];
  warnings: string[];
  raw: string;
};

const AIRLINE_NAMES: Record<string, string> = {
  AA: "American Airlines",
  AC: "Air Canada",
  AF: "Air France",
  AI: "Air India",
  AT: "Royal Air Maroc",
  AZ: "ITA Airways",
  BA: "British Airways",
  CA: "Air China",
  CX: "Cathay Pacific",
  CZ: "China Southern",
  DL: "Delta Air Lines",
  EK: "Emirates",
  ET: "Ethiopian Airlines",
  EY: "Etihad Airways",
  F3: "Flyadeal",
  GF: "Gulf Air",
  HM: "Air Seychelles",
  IB: "Iberia",
  J9: "Jazeera Airways",
  JL: "Japan Airlines",
  KE: "Korean Air",
  KQ: "Kenya Airways",
  KL: "KLM",
  LH: "Lufthansa",
  LX: "Swiss International Air Lines",
  MH: "Malaysia Airlines",
  MS: "EgyptAir",
  MU: "China Eastern",
  NH: "All Nippon Airways",
  OS: "Austrian Airlines",
  PK: "Pakistan International Airlines",
  QR: "Qatar Airways",
  RJ: "Royal Jordanian",
  SA: "South African Airways",
  SQ: "Singapore Airlines",
  SV: "Saudia",
  TG: "Thai Airways",
  TK: "Turkish Airlines",
  TP: "TAP Air Portugal",
  UA: "United Airlines",
  UL: "SriLankan Airlines",
  VS: "Virgin Atlantic",
  WY: "Oman Air",
  XY: "flynas",
  "6E": "IndiGo",
  IX: "Air India Express",
};

const STATUS_LABELS: Record<string, string> = {
  HK: "Confirmed",
  HL: "Waitlisted",
  UC: "Unable to confirm",
  UN: "Unable to confirm",
  US: "Unable to sell",
  TK: "Holds confirmed seats",
  DK: "Waitlisted",
  DL: "Waitlisted",
  WL: "Waitlisted",
  WW: "Waitlisted",
  RR: "Reconfirmed",
  SC: "Schedule changed",
  NO: "No action taken",
  XX: "Cancelled",
};

const MONTHS: Record<string, number> = {
  JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5,
  JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11,
};

/** Prefixes Sabre uses for non-flight lines that must never be read as a segment. */
const NON_FLIGHT_PREFIXES = new Set(["AP", "TK", "RM", "OS", "SSR", "RCVD", "EOT", "ET", "XT", "FQTV", "DOCS"]);

const airportByCode = new Map(AIRPORTS.map(airport => [airport.code, airport]));

function place(code: string): PnrPlace {
  const airport = airportByCode.get(code);
  return { code, city: airport?.city ?? null, airportName: airport?.name ?? null };
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function isoDate(year: number, month: number, day: number) {
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

function formatTime(token: string) {
  const digits = token.replace(/[^0-9]/g, "");
  if (digits.length === 3) return `0${digits[0]}:${digits.slice(1)}`;
  if (digits.length === 4) return `${digits.slice(0, 2)}:${digits.slice(2)}`;
  return null;
}

type DateToken = { day: number; month: number; year: number | null };

function readDateToken(token: string): DateToken | null {
  const match = /^(\d{1,2})([A-Z]{3})(\d{2})?$/.exec(token.toUpperCase());
  if (!match) return null;
  const month = MONTHS[match[2]];
  if (month === undefined) return null;
  const day = Number(match[1]);
  if (day < 1 || day > 31) return null;
  const year = match[3] ? 2000 + Number(match[3]) : null;
  return { day, month, year };
}

function resolveDate(token: DateToken, today: Date, warnings: string[]): string | null {
  if (token.year !== null) return isoDate(token.year, token.month, token.day);
  const candidates = [today.getFullYear(), today.getFullYear() + 1, today.getFullYear() - 1];
  const todayIso = today.getTime();
  const windowStart = -183 * 86_400_000;
  const windowEnd = 366 * 86_400_000;
  for (const year of candidates) {
    const time = new Date(year, token.month, token.day).getTime();
    if (Number.isNaN(time)) continue;
    const delta = time - todayIso;
    if (delta >= windowStart && delta <= windowEnd) {
      warnings.push(`Year not stated in the PNR — assumed ${year}.`);
      return isoDate(year, token.month, token.day);
    }
  }
  const fallback = today.getFullYear();
  warnings.push(`Year not stated in the PNR — assumed ${fallback}.`);
  return isoDate(fallback, token.month, token.day);
}

function addDays(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  date.setDate(date.getDate() + days);
  return isoDate(date.getFullYear(), date.getMonth(), date.getDate());
}

function titleCase(value: string) {
  return value
    .toLowerCase()
    .replace(/(^|[\s'-])([a-z])/g, (_match, prefix: string, letter: string) => `${prefix}${letter.toUpperCase()}`);
}

function stripLineNumber(line: string) {
  // "1.1SMITH/JOHN MR", "1.SMITH/JOHN MR", "2 BA 0117 ...", "2.BA 0117 ..."
  const withNumber = /^\s*\d{1,2}\.\d+([A-Z].*)$/.exec(line);
  if (withNumber) return { body: withNumber[1].trim(), passengerIndex: true };
  const plain = /^\s*\d{1,2}[.\s]\s*(.+)$/.exec(line);
  if (plain) return { body: plain[1].trim(), passengerIndex: false };
  return { body: line.trim(), passengerIndex: false };
}

function parsePassenger(line: string, body: string): PnrPassenger | null {
  const cleaned = body.replace(/\([^)]*\)/g, " ").trim();
  const match = /^([A-Z][A-Z' -]*)\/([A-Z][A-Z' -]*?)\s*$/i.exec(cleaned);
  if (!match) return null;
  const surname = titleCase(match[1].trim());
  let given = match[2].trim().toUpperCase();
  let title: string | null = null;
  const titleMatch = /\s+(MR|MRS|MS|MISS|DR|MSTR|PROF)$/.exec(given);
  if (titleMatch) {
    title = titleMatch[1];
    given = given.slice(0, titleMatch.index).trim();
  }
  if (!surname || !given) return null;
  return {
    surname,
    givenName: titleCase(given),
    title: title ? title.charAt(0) + title.slice(1).toLowerCase() : null,
    raw: line,
  };
}

type SegmentDraft = {
  airlineCode: string;
  flightNumber: string;
  bookingClass: string | null;
  departureCode: string;
  arrivalCode: string;
  departureDate: DateToken;
  arrivalDate: DateToken | null;
  departureTime: string | null;
  arrivalTime: string | null;
  dayOffset: number;
  statusCode: string | null;
};

function parseSegmentBody(body: string): SegmentDraft | null {
  const tokens = body.split(/\s+/).filter(Boolean);
  if (tokens.length < 5) return null;

  const airlineCode = tokens[0].toUpperCase();
  if (!/^[A-Z0-9]{2}$/.test(airlineCode) || NON_FLIGHT_PREFIXES.has(airlineCode)) return null;

  const flightMatch = /^(\d{1,4})[A-Z]?$/.exec(tokens[1]);
  if (!flightMatch) return null;

  let index = 2;
  let bookingClass: string | null = null;
  if (/^[A-Z]$/.test(tokens[index] ?? "")) {
    bookingClass = tokens[index];
    index += 1;
  }

  const departureDate = readDateToken(tokens[index] ?? "");
  if (!departureDate) return null;
  index += 1;

  if (/^\d$/.test(tokens[index] ?? "")) index += 1;

  let departureCode: string | null = null;
  let arrivalCode: string | null = null;
  const routing = /^([A-Z]{3})([A-Z]{3})$/.exec(tokens[index] ?? "");
  if (routing) {
    departureCode = routing[1];
    arrivalCode = routing[2];
    index += 1;
  } else if (/^[A-Z]{3}$/.test(tokens[index] ?? "") && /^[A-Z]{3}$/.test(tokens[index + 1] ?? "")) {
    departureCode = tokens[index];
    arrivalCode = tokens[index + 1];
    index += 2;
  }
  if (!departureCode || !arrivalCode) return null;

  let statusCode: string | null = null;
  const status = /^([A-Z]{2})(\d{1,2})?$/.exec(tokens[index] ?? "");
  if (status && STATUS_LABELS[status[1]]) {
    statusCode = status[1];
    index += 1;
  }

  let departureTime: string | null = null;
  let arrivalTime: string | null = null;
  let dayOffset = 0;
  const timePattern = /^(\d{3,4})(?:([+-])(\d))?$/;
  const first = timePattern.exec(tokens[index] ?? "");
  if (first) {
    departureTime = formatTime(first[1]);
    index += 1;
    const second = timePattern.exec(tokens[index] ?? "");
    if (second) {
      arrivalTime = formatTime(second[1]);
      if (second[2]) dayOffset = (second[2] === "+" ? 1 : -1) * Number(second[3]);
      index += 1;
    }
  }

  const arrivalDate = readDateToken(tokens[index] ?? "");

  return {
    airlineCode,
    flightNumber: String(Number(flightMatch[1])),
    bookingClass,
    departureCode,
    arrivalCode,
    departureDate,
    arrivalDate,
    departureTime,
    arrivalTime,
    dayOffset,
    statusCode,
  };
}

function readBaggage(line: string): { text: string; raw: string } | null {
  const upper = line.toUpperCase();
  if (!/SSR\s+BAGR|\bBG[: ]/.test(upper)) return null;
  const allowance = /(\d{1,2})\s*PC\b/.exec(upper);
  if (allowance) {
    const pieces = Number(allowance[1]);
    return { text: `${pieces} piece${pieces === 1 ? "" : "s"} of checked baggage`, raw: line.trim() };
  }
  const weight = /(\d{1,3})\s*K(?:G|ILO)?\b/.exec(upper);
  if (weight) return { text: `${weight[1]} kg checked baggage`, raw: line.trim() };
  return { text: line.trim(), raw: line.trim() };
}

function readTicketNumbers(line: string) {
  const numbers = new Set<string>();
  const pattern = /\b(\d{13})\b/g;
  let match = pattern.exec(line);
  while (match) {
    numbers.add(match[1]);
    match = pattern.exec(line);
  }
  return [...numbers];
}

export function parseSabrePnr(raw: string, options?: { today?: Date }): ParsedPnr {
  const today = options?.today ?? new Date();
  const warnings: string[] = [];
  const passengers: PnrPassenger[] = [];
  const segments: PnrSegment[] = [];
  const ticketNumbers = new Set<string>();
  const baggage: { text: string; raw: string }[] = [];
  const remarks: string[] = [];
  const unparsedLines: { line: string; reason: string }[] = [];
  let ticketStatus: string | null = null;
  let recordLocator: string | null = null;
  let receivedFrom: string | null = null;

  const lines = raw.split(/\r?\n/).map(line => line.trim()).filter(Boolean);

  lines.forEach(line => {
    const { body } = stripLineNumber(line);
    const upper = body.toUpperCase();

    const locator = /^(?:LOC|RECLOC|RECORD\s*LOCATOR)[\s:/]*([A-Z0-9]{6})\b/i.exec(body);
    if (locator) {
      recordLocator = locator[1].toUpperCase();
      return;
    }

    if (/^RCVD\b/i.test(body)) {
      receivedFrom = body.replace(/^RCVD\s*/i, "").trim() || null;
      return;
    }

    if (/^TK\b/i.test(upper)) {
      const status = /^TK\s+([A-Z]{2,4})\b/i.exec(body);
      if (status) {
        ticketStatus = status[1].toUpperCase();
        readTicketNumbers(body).forEach(number => ticketNumbers.add(number));
        return;
      }
    }

    if (/^RM\b/i.test(upper)) {
      const text = body.replace(/^RM\s*/i, "").trim();
      if (text) remarks.push(text);
      return;
    }

    const baggageEntry = readBaggage(body);
    if (baggageEntry) {
      baggage.push(baggageEntry);
      readTicketNumbers(body).forEach(number => ticketNumbers.add(number));
      return;
    }

    if (/SSR\s+TKNE|^T\*|^TKT/i.test(upper)) {
      readTicketNumbers(body).forEach(number => ticketNumbers.add(number));
      return;
    }

    if (/^(?:SSR|OS|FQTV|AP|EOT|ET|XT)\b/i.test(upper)) {
      // Known non-itinerary lines (phones, services, end of transaction).
      if (/^SSR\b/i.test(upper) && !/SSR\s+(?:BAGR|TKNE)/.test(upper)) {
        unparsedLines.push({ line, reason: "Service line kept in the PNR but not needed in the flight summary." });
      }
      return;
    }

    const passenger = parsePassenger(line, body);
    if (passenger) {
      passengers.push(passenger);
      return;
    }

    const draft = parseSegmentBody(body);
    if (draft) {
      const segmentWarnings: string[] = [];
      const departureDate = resolveDate(draft.departureDate, today, segmentWarnings);
      let arrivalDate: string | null = null;
      if (draft.arrivalDate) {
        arrivalDate = resolveDate(draft.arrivalDate, today, segmentWarnings);
      } else if (departureDate) {
        if (draft.dayOffset !== 0) {
          arrivalDate = addDays(departureDate, draft.dayOffset);
          segmentWarnings.push(`Arrival date not stated — calculated as ${draft.dayOffset > 0 ? "the next day" : "the previous day"} from the time shown.`);
        } else if (draft.departureTime && draft.arrivalTime && draft.arrivalTime < draft.departureTime) {
          arrivalDate = addDays(departureDate, 1);
          segmentWarnings.push("Arrival appears to be the next day — calculated from the times shown.");
        } else {
          arrivalDate = departureDate;
        }
      }

      if (!draft.departureTime) segmentWarnings.push("Departure time not stated in the PNR.");
      if (!draft.arrivalTime) segmentWarnings.push("Arrival time not stated in the PNR.");
      if (!draft.statusCode) segmentWarnings.push("Flight status not stated in the PNR.");

      const departure = place(draft.departureCode);
      const arrival = place(draft.arrivalCode);
      if (!departure.city) segmentWarnings.push(`Airport ${draft.departureCode} is not in the airport list — city name unavailable.`);
      if (!arrival.city) segmentWarnings.push(`Airport ${draft.arrivalCode} is not in the airport list — city name unavailable.`);

      segments.push({
        index: segments.length + 1,
        airlineCode: draft.airlineCode,
        airlineName: AIRLINE_NAMES[draft.airlineCode] ?? null,
        flightNumber: draft.flightNumber,
        bookingClass: draft.bookingClass,
        departure: { ...departure, date: departureDate, time: draft.departureTime },
        arrival: { ...arrival, date: arrivalDate, time: draft.arrivalTime },
        statusCode: draft.statusCode,
        statusLabel: draft.statusCode ? STATUS_LABELS[draft.statusCode] ?? null : null,
        raw: line,
        warnings: Array.from(new Set(segmentWarnings)),
      });
      return;
    }

    // A bare 6-character locator line is ambiguous, so it is reported rather than guessed.
    if (/^[A-Z0-9]{6}$/.test(upper) && /\d/.test(upper)) {
      unparsedLines.push({ line, reason: "Could be a booking reference, but that is not certain — check it." });
      return;
    }

    unparsedLines.push({ line, reason: "This line was not recognised as a passenger, flight or known Sabre field." });
  });

  if (!passengers.length) warnings.push("No passenger names were recognised in this PNR.");
  if (!segments.length) warnings.push("No flight segments were recognised in this PNR.");
  if (ticketStatus === null && ticketNumbers.size === 0) {
    warnings.push("No ticketing information found — the booking status shown is not a ticket status.");
  }

  return {
    passengers,
    segments,
    ticketNumbers: [...ticketNumbers],
    ticketStatus,
    baggage,
    recordLocator,
    receivedFrom,
    remarks,
    unparsedLines,
    warnings,
    raw,
  };
}
