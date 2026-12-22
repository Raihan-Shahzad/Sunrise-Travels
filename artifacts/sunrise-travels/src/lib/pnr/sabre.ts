/**
 * Sabre PNR parser.
 *
 * Reads a pasted Sabre reservation display (*A, *I, *R or a mix) and returns a
 * structured `ParsedPnr`. Each PNR section has its own reader so another GDS
 * can be added later without touching this one.
 *
 * Rules followed throughout:
 * - nothing is invented: a value that is not in the text stays empty;
 * - every assumption (a missing year, an unknown airport) becomes a check for
 *   the agent;
 * - phones, emails, remarks, OSI and document details never become passenger or
 *   flight data.
 *
 * The parser is a pure function. It keeps nothing and logs nothing.
 */
import { AIRPORTS } from "../airports";
import {
  AIRLINE_NAMES, CABIN_WORDS, PRIVATE_SSR, SEGMENT_STATUS, SSR_LABELS, TITLES, UNIVERSAL_CABINS,
  isConfirmedServiceStatus,
} from "./reference";
import type {
  ParsedBaggage, ParsedDate, ParsedPassenger, ParsedPnr, ParsedSegment, ParsedService, PassengerType, Provenance,
} from "./types";

const MONTHS: Record<string, number> = {
  JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11,
};
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_MS = 86_400_000;

const airportByCode = new Map(AIRPORTS.map(airport => [airport.code, airport]));

type Section = "itinerary" | "ticketing" | "facts" | "internal" | "pricing";

const SECTION_HEADERS: [RegExp, Section, string][] = [
  [/^TKT\/TIME LIMIT\b|^TICKETING\b/, "ticketing", ""],
  [/^GENERAL FACTS\b|^SPECIAL SERVICES?\b|^SERVICE INFO/, "facts", ""],
  [/^PHONES?\b/, "internal", "Phone"],
  [/^E-?MAILS?\b|^PASSENGER EMAIL|^EMAIL ADDRESS/, "internal", "Email"],
  [/^REMARKS?\b/, "internal", "Remark"],
  [/^RECEIVED FROM\b/, "internal", "Received from"],
  [/^ADDRESS\b|^DELIVERY ADDRESS|^BILLING ADDRESS/, "internal", "Address"],
  [/^SECURITY INFO|^AA FACTS|^ACCOUNTING|^CUSTOMER NUMBER|^FREQUENT (?:TRAVELER|FLYER)|^FORM OF PAYMENT|^FOP\b/, "internal", "Agency data"],
  [/^PRICE QUOTE|^PQ\b|^FARE CALC|^BAG(?:GAGE)? ALLOWANCE DATA/, "pricing", ""],
  [/^ITINERARY\b|^AIR SEGMENTS?\b|^NAMES?\b/, "itinerary", ""],
];

type DateToken = { day: number; month: number; year: number | null };

type SegmentDraft = Omit<ParsedSegment, "departure" | "arrival"> & {
  departure: ParsedSegment["departure"];
  arrival: ParsedSegment["arrival"];
  departureToken: DateToken;
  arrivalToken: DateToken | null;
  dayOffset: number | null;
  weekday: number | null;
};

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function iso(date: Date) {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function utcDate(year: number, month: number, day: number): Date | null {
  const date = new Date(Date.UTC(year, month, day));
  if (date.getUTCMonth() !== month || date.getUTCDate() !== day) return null;
  return date;
}

function fromIso(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function titleCase(value: string) {
  return value
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(^|[\s'-])([a-z])/g, (_match, prefix: string, letter: string) => `${prefix}${letter.toUpperCase()}`);
}

function readDateToken(token: string): DateToken | null {
  const match = /^(\d{1,2})(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(\d{2}|\d{4})?$/.exec(token);
  if (!match) return null;
  const day = Number(match[1]);
  if (day < 1 || day > 31) return null;
  let year: number | null = null;
  if (match[3]) year = match[3].length === 4 ? Number(match[3]) : 2000 + Number(match[3]);
  return { day, month: MONTHS[match[2]], year };
}

/** Accepts 24-hour (1405) and Sabre 12-hour (205P, 1130A, 1200N, 1200M) times. */
function readTime(token: string): string | null {
  const match = /^(\d{3,4})([APNM])?$/.exec(token);
  if (!match) return null;
  const digits = match[1].padStart(4, "0");
  let hours = Number(digits.slice(0, 2));
  const minutes = Number(digits.slice(2));
  if (minutes > 59) return null;
  const suffix = match[2];
  if (suffix) {
    if (hours < 1 || hours > 12) return null;
    if (suffix === "A") hours = hours === 12 ? 0 : hours;
    else if (suffix === "P") hours = hours === 12 ? 12 : hours + 12;
    else if (suffix === "N") hours = 12;
    else if (suffix === "M") hours = 0;
  }
  if (hours > 23) return null;
  return `${pad(hours)}:${pad(minutes)}`;
}

function place(code: string) {
  const airport = airportByCode.get(code);
  return { code, city: airport?.city ?? null, airportName: airport?.name ?? null };
}

/** Removes a Sabre item number ("1.", " 2 ", "12.") from the start of a line. */
function stripItemNumber(line: string) {
  const match = /^\s*(\d{1,3})(?:\.\s*|\s+)(?=\S)(.*)$/.exec(line);
  if (match && !/^\d/.test(match[2])) return { number: Number(match[1]), body: match[2].trim() };
  return { number: null, body: line.trim() };
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

const NAME_START = /(?:^|\s)(\d{1,2}\.\d{1,2})(?=I?\/?[A-Z])/g;

function looksLikeNameLine(line: string) {
  return /^\s*\d{1,2}\.\d{1,2}I?\/?[A-Z][A-Z' -]*\//.test(line);
}

function parseNameChunk(chunk: string, nameNumber: string | null, checks: string[]): ParsedPassenger | null {
  let text = chunk.trim();
  let type: PassengerType = "adult";
  if (/^I\//.test(text)) {
    type = "infant";
    text = text.slice(2);
  }
  // Remove passenger-type and date-of-birth suffixes: *ADT, *C05, *CHD, *INF, *12MAR24, (CHD/05)
  const typeTag = /\*([A-Z0-9]+)/.exec(text)?.[1] ?? "";
  if (/^(?:C\d{2}|CHD|CNN)$/.test(typeTag) || /\(\s*CHD/.test(text)) type = type === "infant" ? type : "child";
  if (/^(?:INF|INS)$/.test(typeTag)) type = "infant";
  text = text.replace(/\*.*$/, "").replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();

  const match = /^([A-Z][A-Z' -]*?)\s*\/\s*([A-Z][A-Z' -]*)$/.exec(text);
  if (!match) return null;
  const surname = match[1].trim();
  let given = match[2].trim();
  let title: string | null = null;

  const spaced = new RegExp(`\\s(${TITLES.join("|")})$`).exec(given);
  if (spaced) {
    title = spaced[1];
    given = given.slice(0, spaced.index).trim();
  } else {
    const glued = /^(.{2,}?)(MRS|MSTR|MISS|MR)$/.exec(given);
    if (glued && !given.includes(" ")) {
      title = glued[2];
      given = glued[1];
      checks.push(`Title ${glued[2]} was joined to the first name of ${titleCase(surname)} — check the name is right.`);
    }
  }
  if (!surname || !given) return null;
  if (type === "adult" && title === "MSTR") type = "child";
  return {
    nameNumber,
    surname: titleCase(surname),
    givenName: titleCase(given),
    title: title ? titleCase(title) : null,
    type,
  };
}

function parseNameLine(line: string, checks: string[]): ParsedPassenger[] {
  const starts: { index: number; number: string; end: number }[] = [];
  NAME_START.lastIndex = 0;
  let match = NAME_START.exec(line);
  while (match) {
    const index = match.index + match[0].indexOf(match[1]);
    starts.push({ index, number: match[1], end: index + match[1].length });
    match = NAME_START.exec(line);
  }
  const passengers: ParsedPassenger[] = [];
  starts.forEach((start, position) => {
    const next = starts[position + 1]?.index ?? line.length;
    const passenger = parseNameChunk(line.slice(start.end, next), start.number, checks);
    if (passenger) passengers.push(passenger);
  });
  return passengers;
}

// ---------------------------------------------------------------------------
// Air segments
// ---------------------------------------------------------------------------

const SEGMENT_HEAD =
  /^([A-Z0-9]{2})\s*(\d{1,4})([A-Z])?\s+(?:([A-Z])\s+)?(\d{1,2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(?:\d{2})?)\s+(?:([1-7])\s+)?([A-Z]{3})\s*[-/ ]?\s*([A-Z]{3})(?=[\s*]|$)(.*)$/;

function parseSegment(body: string, segmentNumber: number | null): SegmentDraft | null {
  const head = SEGMENT_HEAD.exec(body);
  if (!head) return null;
  const airlineCode = head[1];
  if (!/[A-Z]/.test(airlineCode)) return null;
  const departureToken = readDateToken(head[5]);
  if (!departureToken) return null;

  const checks: string[] = [];
  const bookingClass = head[3] ?? head[4] ?? null;
  const weekday = head[6] ? Number(head[6]) : null;
  const from = place(head[7]);
  const to = place(head[8]);
  let rest = head[9] ?? "";

  let airlineLocator: string | null = null;
  const locator = /\/DC([A-Z0-9]{2})\s*\*\s*([A-Z0-9]{5,8})\b/.exec(rest);
  if (locator) airlineLocator = locator[2];
  // Everything after " /" is a Sabre tail (/DC..., /E, /O) that is not flight data.
  rest = rest.replace(/\s\/.*$/, "").replace(/\*/g, " ");

  const tokens = rest.split(/\s+/).filter(Boolean);
  let statusCode: string | null = null;
  let seatCount: number | null = null;
  const times: string[] = [];
  let dayOffset: number | null = null;
  let arrivalToken: DateToken | null = null;

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (!statusCode && times.length === 0) {
      const status = /^([A-Z]{2})(\d{1,2})?$/.exec(token);
      if (status && (status[2] || SEGMENT_STATUS[status[1]])) {
        statusCode = status[1];
        if (status[2]) seatCount = Number(status[2]);
        else if (/^\d{1,2}$/.test(tokens[index + 1] ?? "") && !readTime(tokens[index + 1])) {
          seatCount = Number(tokens[index + 1]);
          index += 1;
        }
        continue;
      }
    }
    const timed = /^(\d{3,4}[APNM]?)(?:([+#¥-])(\d))?$/.exec(token);
    if (timed && times.length < 2) {
      const time = readTime(timed[1]);
      if (time) {
        times.push(time);
        if (timed[2] && times.length === 2) dayOffset = (timed[2] === "-" ? -1 : 1) * Number(timed[3]);
        continue;
      }
    }
    const offset = /^([+#¥-])(\d)$/.exec(token);
    if (offset && times.length === 2 && dayOffset === null) {
      dayOffset = (offset[1] === "-" ? -1 : 1) * Number(offset[2]);
      continue;
    }
    if (times.length === 2 && !arrivalToken) {
      const date = readDateToken(token);
      if (date) {
        arrivalToken = date;
        continue;
      }
    }
  }

  const known = statusCode ? SEGMENT_STATUS[statusCode] : undefined;
  if (!statusCode) checks.push("No booking status in the PNR for this flight — check it before sending.");
  else if (!known) checks.push(`Status ${statusCode} is not a code the converter recognises — check what it means.`);
  else if (known.note) checks.push(`${statusCode}: ${known.note}`);
  else if (known.level === "problem") checks.push(`${statusCode}: ${known.label} — this flight is not confirmed.`);
  if (!times[0]) checks.push("Departure time not in the PNR.");
  if (!times[1]) checks.push("Arrival time not in the PNR.");
  if (!from.city) checks.push(`Airport ${from.code} is not in the airport list — add the city name.`);
  if (!to.city) checks.push(`Airport ${to.code} is not in the airport list — add the city name.`);
  const airlineName = AIRLINE_NAMES[airlineCode] ?? null;
  if (!airlineName) checks.push(`Airline ${airlineCode} is not in the airline list — add the airline name.`);

  const cabin = bookingClass ? UNIVERSAL_CABINS[bookingClass] ?? null : null;

  return {
    segmentNumber,
    airlineCode,
    airlineName,
    flightNumber: head[2],
    bookingClass,
    cabin,
    cabinSource: cabin ? "decoded" : null,
    operatedBy: null,
    departure: { ...from, terminal: null, date: null, time: times[0] ?? null },
    arrival: { ...to, terminal: null, date: null, time: times[1] ?? null },
    statusCode,
    statusLabel: known?.label ?? (statusCode ? `Status ${statusCode}` : null),
    statusLevel: known?.level ?? "attention",
    seatCount,
    airlineLocator,
    checks,
    raw: body,
    departureToken,
    arrivalToken,
    dayOffset,
    weekday,
  };
}

/** Lines printed under a segment: operating carrier, terminals, cabin. */
function applySegmentDetail(segment: SegmentDraft, upper: string) {
  let used = false;
  const operated = /OPERATED BY\s*(?:\/\s*)?([A-Z0-9][A-Z0-9 &.'-]*?)(?:\s{2,}|\s+DBA\b|\s*$)/.exec(upper);
  if (operated) {
    const value = operated[1].trim();
    segment.operatedBy = AIRLINE_NAMES[value] ?? titleCase(value);
    used = true;
  }
  const depTerminal = /DEPART(?:S|URE)?\s+(?:FROM\s+)?(?:[A-Z]{3}\s+)?TERMINAL\s+([A-Z0-9]{1,3})\b/.exec(upper);
  if (depTerminal) {
    segment.departure.terminal = depTerminal[1];
    used = true;
  }
  const arrTerminal = /ARRIVE(?:S)?\s+(?:AT\s+)?(?:[A-Z]{3}\s+)?TERMINAL\s+([A-Z0-9]{1,3})\b/.exec(upper);
  if (arrTerminal) {
    segment.arrival.terminal = arrTerminal[1];
    used = true;
  }
  for (const [pattern, cabin] of CABIN_WORDS) {
    if (pattern.test(upper)) {
      segment.cabin = cabin;
      segment.cabinSource = "pnr";
      used = true;
      break;
    }
  }
  return used;
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

function sabreWeekday(date: Date) {
  // Sabre: 1 = Monday … 7 = Sunday
  const day = date.getUTCDay();
  return day === 0 ? 7 : day;
}

function resolveDate(
  token: DateToken,
  lowerBound: Date,
  weekday: number | null,
  checks: string[],
  isFirst: boolean,
): ParsedDate | null {
  if (token.year !== null) {
    const stated = utcDate(token.year, token.month, token.day);
    return stated ? { iso: iso(stated), yearSource: "stated" } : null;
  }
  const startYear = lowerBound.getUTCFullYear();
  let chosen: Date | null = null;
  for (const year of [startYear, startYear + 1, startYear + 2]) {
    const candidate = utcDate(year, token.month, token.day);
    if (candidate && candidate.getTime() >= lowerBound.getTime()) {
      chosen = candidate;
      break;
    }
  }
  if (!chosen) return null;

  if (weekday !== null) {
    if (isFirst && sabreWeekday(chosen) !== weekday) {
      // The day-of-week indicator is good evidence for the year of the first flight.
      const later = utcDate(chosen.getUTCFullYear() + 1, token.month, token.day);
      if (later && sabreWeekday(later) === weekday) return { iso: iso(later), yearSource: "weekday" };
    }
    if (sabreWeekday(chosen) === weekday) {
      return { iso: iso(chosen), yearSource: isFirst ? "weekday" : "sequence" };
    }
    const shown = WEEKDAY_NAMES[weekday % 7];
    checks.push(
      `The PNR says this flight is on a ${shown}, which does not match ${token.day} ${titleCase(Object.keys(MONTHS)[token.month])} ${chosen.getUTCFullYear()} — check the date and year.`,
    );
    return { iso: iso(chosen), yearSource: "assumed" };
  }
  if (isFirst) {
    checks.push(`The year is not in the PNR — ${chosen.getUTCFullYear()} is assumed. Confirm it before sending.`);
    return { iso: iso(chosen), yearSource: "assumed" };
  }
  return { iso: iso(chosen), yearSource: "sequence" };
}

function addDays(value: string, days: number) {
  return iso(new Date(fromIso(value).getTime() + days * DAY_MS));
}

function resolveSegmentDates(drafts: SegmentDraft[], reference: Date, referenceIsBookingDate: boolean) {
  let lower = referenceIsBookingDate ? reference : new Date(reference.getTime() - 30 * DAY_MS);
  let previousUnsure = false;
  drafts.forEach((segment, index) => {
    const departure = resolveDate(segment.departureToken, lower, segment.weekday, segment.checks, index === 0);
    if (departure && previousUnsure && departure.yearSource !== "stated") departure.yearSource = "assumed";
    segment.departure.date = departure;
    if (departure) {
      previousUnsure = departure.yearSource === "assumed";
      lower = new Date(fromIso(departure.iso).getTime() - DAY_MS);
    }

    if (segment.arrivalToken && departure) {
      const arrival = resolveDate(segment.arrivalToken, new Date(fromIso(departure.iso).getTime() - DAY_MS), null, [], false);
      if (arrival) arrival.yearSource = departure.yearSource === "assumed" && arrival.yearSource !== "stated" ? "assumed" : arrival.yearSource;
      segment.arrival.date = arrival;
    } else if (departure) {
      const offset = segment.dayOffset ?? 0;
      segment.arrival.date = { iso: addDays(departure.iso, offset), yearSource: departure.yearSource };
      if (
        segment.dayOffset === null &&
        segment.departure.time &&
        segment.arrival.time &&
        segment.arrival.time < segment.departure.time
      ) {
        segment.checks.push(
          "Arrival time is earlier than departure but the PNR has no next-day marker — check the arrival date.",
        );
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Services, ticketing, baggage
// ---------------------------------------------------------------------------

function readTicketNumbers(text: string) {
  const numbers: string[] = [];
  const pattern = /(?<!\d)(\d{3})-?(\d{10})(?!\d)/g;
  let match = pattern.exec(text);
  while (match) {
    numbers.push(`${match[1]}${match[2]}`);
    match = pattern.exec(text);
  }
  return numbers;
}

function readService(body: string): { service: ParsedService | null; tickets: string[]; baggage: ParsedBaggage | null } | null {
  const match = /^SSR\s*([A-Z]{4})\s*([A-Z0-9]{2})?\s*([A-Z]{2})?(\d{1,2})?\s*(.*)$/.exec(body);
  if (!match) return null;
  const [, code, airline, status, , rest] = match;
  if (code === "TKNE" || code === "TKNA" || code === "TKNM") {
    return { service: null, tickets: readTicketNumbers(rest), baggage: null };
  }
  if (PRIVATE_SSR.has(code)) return { service: null, tickets: [], baggage: null };
  const passenger = /([A-Z][A-Z'-]+\/[A-Z][A-Z' ]*?)\s*$/.exec(rest)?.[1] ?? null;
  return {
    service: {
      code,
      label: SSR_LABELS[code] ?? `Special service ${code}`,
      airlineCode: airline ?? null,
      statusCode: status ?? null,
      confirmed: isConfirmedServiceStatus(status ?? null),
      passenger,
    },
    tickets: [],
    baggage: null,
  };
}

function readBaggage(upper: string): ParsedBaggage | null {
  const isCabin = /CARRY\s*-?ON|CABIN BAG|HAND ?BAG/.test(upper);
  if (!/BAG(?:GAGE)?\s*ALLOWANCE|^BG\b|^BAGGAGE\b|FREE BAG|CARRY\s*-?ON\s*ALLOWANCE|CHECKED BAG/.test(upper)) return null;
  const routeMatch = /-([A-Z]{3})([A-Z]{3})-/.exec(upper);
  const route = routeMatch ? `${routeMatch[1]}-${routeMatch[2]}` : null;
  const prefix = isCabin ? "Cabin baggage" : "Checked baggage";
  if (/\bNIL\b|-0+P\b|\b0\s*PC\b|NO FREE/.test(upper)) return { text: `${prefix}: none included`, route };
  const pieces = /(?:-|\s|^)0?(\d{1,2})\s*(?:P|PC|PCS|PIECES?)(?=\b|\/)/.exec(upper);
  const perPiece = /UP TO\s+\d+\s+POUNDS\/(\d+)\s+KILOGRAMS/.exec(upper) ?? /UP TO\s+(\d+)\s*KG/.exec(upper);
  if (pieces) {
    const count = Number(pieces[1]);
    const each = perPiece ? `, each up to ${perPiece[1]} kg` : "";
    return { text: `${prefix}: ${count} piece${count === 1 ? "" : "s"}${each}`, route };
  }
  const weight = /(?:-|\s|^)0?(\d{1,3})\s*(?:K|KG|KGS|KILOS?)(?=\b|\/)/.exec(upper);
  if (weight) return { text: `${prefix}: ${Number(weight[1])} kg`, route };
  return null;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

export function looksLikeSabre(raw: string) {
  return /\b\d{1,2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\b/.test(raw.toUpperCase());
}

export function parseSabrePnr(raw: string, options?: { today?: Date }): ParsedPnr {
  const today = options?.today ?? new Date();
  const checks: string[] = [];
  const passengers: ParsedPassenger[] = [];
  const drafts: SegmentDraft[] = [];
  const services: ParsedService[] = [];
  const baggage: ParsedBaggage[] = [];
  const tickets = new Set<string>();
  const internal: { kind: string; text: string }[] = [];
  const nonAirSegments: string[] = [];
  const unrecognised: string[] = [];
  let recordLocator: string | null = null;
  let locatorProvenance = "pnr" as Provenance;
  let bookingDate: Date | null = null;
  let ticketingTimeLimit: string | null = null;
  let ticketedIndicator: string | null = null;

  let section: Section = "itinerary";
  let sectionKind = "";
  let lastSegment: SegmentDraft | null = null;

  const lines = raw
    .replace(/\r\n?/g, "\n")
    .replace(/[‡§]/g, " ")
    .split("\n")
    .map(line => line.replace(/\s+$/, "").toUpperCase())
    .filter(line => line.trim().length > 0);

  lines.forEach((line, lineIndex) => {
    const trimmed = line.trim();

    // Record locator and booking date from the received-from / history line:
    // "LON1S.LON1S*AWS 1234/11DEC24 ABCDEF H"
    const created = /\b\d{4}\/(\d{2})(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(\d{2})\s+([A-Z]{6})\b(?:\s+[A-Z])?\s*$/.exec(trimmed);
    if (created) {
      bookingDate = utcDate(2000 + Number(created[3]), MONTHS[created[2]], Number(created[1]));
      if (!recordLocator || locatorProvenance === "check") {
        recordLocator = created[4];
        locatorProvenance = "pnr";
      }
      internal.push({ kind: "Booking history", text: trimmed });
      return;
    }

    const labelled =
      /(?:RECORD\s*LOCATOR|REC\s*LOC|RECLOC|RLOC|PNR\s*(?:REF(?:ERENCE)?|LOCATOR|NO\.?)?|BOOKING\s*REF(?:ERENCE)?)\s*[:#-]?\s*([A-Z0-9]{6})\b/.exec(trimmed);
    if (labelled && !/\d{1,2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)/.test(labelled[1])) {
      recordLocator = labelled[1];
      locatorProvenance = "pnr";
      return;
    }

    const header = SECTION_HEADERS.find(([pattern]) => pattern.test(trimmed));
    if (header) {
      section = header[1];
      sectionKind = header[2];
      lastSegment = null;
      // Some displays print the first entry on the header line: "TKT/TIME LIMIT 1.TAW15DEC/"
      const after = trimmed.replace(header[0], "").replace(/^[\s:-]+/, "");
      if (!after) return;
      if (section === "internal") {
        internal.push({ kind: sectionKind, text: after });
        return;
      }
    }

    // Baggage lines (from a price quote) can sit anywhere, even under PHONES.
    const earlyBag = readBaggage(stripItemNumber(trimmed).body);
    if (earlyBag) {
      if (!baggage.some(item => item.text === earlyBag.text && item.route === earlyBag.route)) baggage.push(earlyBag);
      return;
    }

    if (section === "internal") {
      const segmentShaped = SEGMENT_HEAD.test(stripItemNumber(trimmed).body);
      if (!segmentShaped && (/^\d{1,3}\./.test(trimmed) || !looksLikeNameLine(trimmed))) {
        internal.push({ kind: sectionKind, text: trimmed });
        return;
      }
    }

    if (looksLikeNameLine(trimmed)) {
      const found = parseNameLine(trimmed, checks);
      if (found.length) {
        passengers.push(...found);
        section = "itinerary";
        lastSegment = null;
        return;
      }
    }

    const { number, body } = stripItemNumber(trimmed);

    // Ticketing: TAW (time limit) and T- (ticketed) entries, ticket numbers.
    const timeLimit = /^(?:\d)?TAW\s*(?:[A-Z0-9]{3,5}\s+)?(\d{1,2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC))/.exec(body);
    if (timeLimit) {
      ticketingTimeLimit = timeLimit[1];
      return;
    }
    if (/^T-\d{1,2}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)/.test(body) || /^TKT-?OK\b|^T-OK\b/.test(body)) {
      ticketedIndicator = body;
      return;
    }
    if (/^(?:TE|TKT|ETKT|E-TKT|TICKET)\b|^TKT\s*NBR|ELECTRONIC TICKET/.test(body) || (section === "ticketing" && readTicketNumbers(body).length)) {
      const numbers = readTicketNumbers(body);
      if (numbers.length) {
        numbers.forEach(value => tickets.add(value));
        return;
      }
      if (section === "ticketing") {
        internal.push({ kind: "Ticketing", text: body });
        return;
      }
    }

    // SSR / OSI
    if (/^SSR/.test(body)) {
      const result = readService(body);
      if (result) {
        result.tickets.forEach(value => tickets.add(value));
        if (result.service) services.push(result.service);
        return;
      }
    }
    if (/^OSI\b/.test(body) || /^3OSI/.test(body)) {
      internal.push({ kind: "OSI", text: body });
      return;
    }
    if (/^(?:RM|5\.|H-|AP\b|9|FQTV|FF|CTC|PE\b|EMAIL)/.test(body) && !SEGMENT_HEAD.test(body)) {
      internal.push({ kind: "Agency data", text: body });
      return;
    }

    const bag = readBaggage(body);
    if (bag) {
      if (!baggage.some(item => item.text === bag.text && item.route === bag.route)) baggage.push(bag);
      return;
    }

    if (/^(?:ARNK|OTH|HHL|HTL|CAR|CCR|TUR|INS|SUR|MIS)\b/.test(body)) {
      nonAirSegments.push(body);
      lastSegment = null;
      return;
    }

    if (section !== "ticketing" && section !== "facts") {
      const segment = parseSegment(body, number);
      if (segment) {
        drafts.push(segment);
        lastSegment = segment;
        section = "itinerary";
        return;
      }
    }

    if (lastSegment && number === null && applySegmentDetail(lastSegment, body)) return;

    if (section === "pricing" || section === "ticketing" || section === "facts") {
      internal.push({ kind: section === "pricing" ? "Pricing" : section === "ticketing" ? "Ticketing" : "General facts", text: body });
      return;
    }

    if (lineIndex === 0 && /^[A-Z]{6}$/.test(body)) {
      recordLocator = body;
      locatorProvenance = "check";
      return;
    }

    if (/^\s*$|^\*|^EOT|^PRICE QUOTE RECORD|^PASSENGER EMAIL DATA|^PQ RECORD|^NO NAMES/.test(body)) {
      internal.push({ kind: "Display", text: body });
      return;
    }

    unrecognised.push(trimmed);
  });

  resolveSegmentDates(drafts, bookingDate ?? today, Boolean(bookingDate));

  const seatHolders = passengers.filter(passenger => passenger.type !== "infant").length;
  drafts.forEach(segment => {
    if (segment.seatCount !== null && seatHolders > 0 && segment.seatCount !== seatHolders) {
      segment.checks.push(
        `The PNR holds ${segment.seatCount} seat${segment.seatCount === 1 ? "" : "s"} on this flight but lists ${seatHolders} passenger${seatHolders === 1 ? "" : "s"} who need a seat.`,
      );
    }
  });

  if (!passengers.length) checks.push("No passenger names were found in this PNR.");
  if (!drafts.length) checks.push("No flights were found in this PNR.");
  if (recordLocator && locatorProvenance === "check") {
    checks.push(`“${recordLocator}” on the first line was read as the booking reference — check it.`);
  }
  if (!recordLocator && drafts.length) checks.push("No booking reference was found in the PNR.");
  if (ticketingTimeLimit && !tickets.size) {
    checks.push(`Ticketing time limit ${ticketingTimeLimit} found — this is a deadline, not a ticket. No ticket numbers are in the PNR.`);
  }
  if (!tickets.size && !ticketingTimeLimit && !ticketedIndicator && drafts.length) {
    checks.push("No ticketing information found — a confirmed flight does not mean a ticket has been issued.");
  }
  if (ticketedIndicator && !tickets.size) {
    checks.push("The PNR shows a ticketing entry, but no ticket numbers — add them if the customer needs them.");
  }
  services.forEach(service => {
    if (!service.confirmed) {
      checks.push(`${service.label} is ${service.statusCode ? `status ${service.statusCode}` : "without a status"} — it will show as requested, not confirmed.`);
    }
  });
  if (nonAirSegments.length) {
    checks.push(`${nonAirSegments.length} non-flight segment${nonAirSegments.length === 1 ? "" : "s"} (e.g. ARNK, hotel, car) left out of the itinerary.`);
  }

  const segments: ParsedSegment[] = drafts.map(draft => {
    const { departureToken: _d, arrivalToken: _a, dayOffset: _o, weekday: _w, ...segment } = draft;
    return segment;
  });

  return {
    format: "sabre",
    recordLocator,
    passengers,
    segments,
    services,
    baggage,
    ticketNumbers: [...tickets],
    ticketingTimeLimit,
    ticketedIndicator,
    internal,
    nonAirSegments,
    unrecognised,
    checks,
  };
}
