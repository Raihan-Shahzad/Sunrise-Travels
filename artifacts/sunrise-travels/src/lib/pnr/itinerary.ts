/**
 * Turns a parsed PNR into the editable itinerary an agent checks and exports.
 * Journeys and connections are worked out from the (possibly edited) flights
 * every time the document renders, so corrections flow straight through.
 */
import { AIRLINE_NAMES, SEGMENT_STATUS } from "./reference";
import type { ParsedPnr, PassengerType, StatusLevel } from "./types";

export type SegmentField =
  | "airline" | "flight" | "from" | "to" | "fromCity" | "toCity" | "departDate" | "departTime"
  | "arriveDate" | "arriveTime" | "status" | "cabin";

export type ItineraryPassenger = { id: string; title: string; givenName: string; surname: string; type: PassengerType };

export type ItineraryEndpoint = { code: string; city: string; airport: string; terminal: string };

export type ItinerarySegment = {
  id: string;
  airlineCode: string;
  airlineName: string;
  flightNumber: string;
  bookingClass: string;
  cabin: string;
  operatedBy: string;
  from: ItineraryEndpoint;
  to: ItineraryEndpoint;
  departDate: string;
  departTime: string;
  arriveDate: string;
  arriveTime: string;
  /** When true, the year of that date is a guess and the document leaves it out. */
  departYearUnsure: boolean;
  arriveYearUnsure: boolean;
  statusCode: string;
  statusLabel: string;
  statusLevel: StatusLevel;
  airlineLocator: string;
  /** Values the converter decoded from codes rather than read as text. */
  decoded: SegmentField[];
  /** Things the agent still has to look at, cleared one by one. */
  checks: string[];
};

export type ItineraryService = { id: string; text: string; passenger: string; confirmed: boolean };

export type Itinerary = {
  bookingReference: string;
  passengers: ItineraryPassenger[];
  segments: ItinerarySegment[];
  baggage: { id: string; text: string; route: string }[];
  services: ItineraryService[];
  ticketNumbers: string[];
};

let counter = 0;
export function newId(prefix: string) {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}`;
}

export function buildItinerary(parsed: ParsedPnr): Itinerary {
  const passengerName = (raw: string | null) => {
    if (!raw) return "";
    const [surname, given = ""] = raw.split("/");
    const match = parsed.passengers.find(
      passenger => passenger.surname.toUpperCase() === surname.trim() &&
        given.trim().startsWith(passenger.givenName.toUpperCase()),
    );
    if (match) return `${match.title ? `${match.title} ` : ""}${match.givenName} ${match.surname}`;
    return "";
  };

  return {
    bookingReference: parsed.recordLocator ?? "",
    passengers: parsed.passengers.map(passenger => ({
      id: newId("pax"),
      title: passenger.title ?? "",
      givenName: passenger.givenName,
      surname: passenger.surname,
      type: passenger.type,
    })),
    segments: parsed.segments.map(segment => {
      const decoded: SegmentField[] = [];
      if (segment.airlineName) decoded.push("airline");
      if (segment.departure.city) decoded.push("fromCity");
      if (segment.arrival.city) decoded.push("toCity");
      if (segment.statusLabel && SEGMENT_STATUS[segment.statusCode ?? ""]) decoded.push("status");
      if (segment.cabinSource === "decoded") decoded.push("cabin");
      return {
        id: newId("seg"),
        airlineCode: segment.airlineCode,
        airlineName: segment.airlineName ?? "",
        flightNumber: segment.flightNumber,
        bookingClass: segment.bookingClass ?? "",
        cabin: segment.cabin ?? "",
        operatedBy: segment.operatedBy ?? "",
        from: {
          code: segment.departure.code,
          city: segment.departure.city ?? "",
          airport: segment.departure.airportName ?? "",
          terminal: segment.departure.terminal ?? "",
        },
        to: {
          code: segment.arrival.code,
          city: segment.arrival.city ?? "",
          airport: segment.arrival.airportName ?? "",
          terminal: segment.arrival.terminal ?? "",
        },
        departDate: segment.departure.date?.iso ?? "",
        departTime: segment.departure.time ?? "",
        arriveDate: segment.arrival.date?.iso ?? "",
        arriveTime: segment.arrival.time ?? "",
        departYearUnsure: segment.departure.date?.yearSource === "assumed",
        arriveYearUnsure: segment.arrival.date?.yearSource === "assumed",
        statusCode: segment.statusCode ?? "",
        statusLabel: segment.statusLabel ?? "",
        statusLevel: segment.statusLevel,
        airlineLocator: segment.airlineLocator ?? "",
        decoded,
        checks: [...segment.checks],
      };
    }),
    baggage: parsed.baggage.map(item => ({ id: newId("bag"), text: item.text, route: item.route ?? "" })),
    services: parsed.services
      .filter(service => !/^Special service/.test(service.label))
      .map(service => ({
        id: newId("svc"),
        text: service.label,
        passenger: passengerName(service.passenger),
        confirmed: service.confirmed,
      })),
    ticketNumbers: parsed.ticketNumbers,
  };
}

export function emptySegment(): ItinerarySegment {
  return {
    id: newId("seg"),
    airlineCode: "", airlineName: "", flightNumber: "", bookingClass: "", cabin: "", operatedBy: "",
    from: { code: "", city: "", airport: "", terminal: "" },
    to: { code: "", city: "", airport: "", terminal: "" },
    departDate: "", departTime: "", arriveDate: "", arriveTime: "",
    departYearUnsure: false, arriveYearUnsure: false,
    statusCode: "", statusLabel: "", statusLevel: "attention", airlineLocator: "",
    decoded: [], checks: ["Added by hand — check every detail."],
  };
}

export function airlineNameFor(code: string) {
  return AIRLINE_NAMES[code.toUpperCase()] ?? "";
}

// ---------------------------------------------------------------------------
// Journeys
// ---------------------------------------------------------------------------

export type Connection = { minutes: number | null; changeAirport: boolean; place: string };

export type Journey = {
  label: string;
  segments: ItinerarySegment[];
  /** connections[i] sits between segments[i] and segments[i + 1]. */
  connections: Connection[];
};

function stamp(date: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [year, month, day] = date.split("-").map(Number);
  const [hours, minutes] = time.split(":").map(Number);
  return Date.UTC(year, month - 1, day, hours, minutes);
}

function sameCity(a: ItineraryEndpoint, b: ItineraryEndpoint) {
  return Boolean(a.city && b.city && a.city.toLowerCase() === b.city.toLowerCase());
}

function connectionBetween(previous: ItinerarySegment, next: ItinerarySegment): Connection | null {
  const sameAirport = previous.to.code.toUpperCase() === next.from.code.toUpperCase();
  if (!sameAirport && !sameCity(previous.to, next.from)) return null;
  const arrived = stamp(previous.arriveDate, previous.arriveTime);
  const leaves = stamp(next.departDate, next.departTime);
  let minutes: number | null = null;
  if (arrived !== null && leaves !== null) {
    minutes = Math.round((leaves - arrived) / 60_000);
    if (minutes < 0 || minutes > 24 * 60) return null;
  } else if (previous.arriveDate && next.departDate) {
    const days = (Date.parse(next.departDate) - Date.parse(previous.arriveDate)) / 86_400_000;
    if (Number.isNaN(days) || days < 0 || days > 1) return null;
  } else {
    return null;
  }
  return { minutes, changeAirport: !sameAirport, place: next.from.city || next.from.code };
}

export function groupJourneys(segments: ItinerarySegment[]): Journey[] {
  const journeys: Journey[] = [];
  segments.forEach(segment => {
    const current = journeys[journeys.length - 1];
    const previous = current?.segments[current.segments.length - 1];
    const connection = previous ? connectionBetween(previous, segment) : null;
    if (current && connection) {
      current.segments.push(segment);
      current.connections.push(connection);
    } else {
      journeys.push({ label: "", segments: [segment], connections: [] });
    }
  });

  const origin = journeys[0]?.segments[0]?.from;
  journeys.forEach((journey, index) => {
    const end = journey.segments[journey.segments.length - 1].to;
    const returnsHome = Boolean(origin && index > 0 && (end.code === origin.code || sameCity(end, origin)));
    if (journeys.length === 1) journey.label = "Your journey";
    else if (index === 0) journey.label = "Outbound";
    else if (returnsHome && index === journeys.length - 1) journey.label = "Return";
    else journey.label = journeys.length === 2 ? "Return" : `Journey ${index + 1}`;
    if (journeys.length > 2 && index === 0) journey.label = "Journey 1";
  });
  return journeys;
}

// ---------------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------------

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Thu 15 Jan 2026", or "15 Jan" when the year has not been confirmed. */
export function displayDate(value: string, yearUnsure: boolean) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value ? value : "Date to be confirmed";
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (yearUnsure) return `${day} ${MONTH_SHORT[month - 1]}`;
  const weekday = WEEKDAY_SHORT[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${weekday} ${day} ${MONTH_SHORT[month - 1]} ${year}`;
}

export function displayDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest}m`;
  return rest ? `${hours}h ${pad2(rest)}m` : `${hours}h`;
}

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

export function passengerDisplayName(passenger: ItineraryPassenger) {
  return [passenger.title, passenger.givenName, passenger.surname].filter(Boolean).join(" ");
}

export function formatTicketNumber(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.length === 13 ? `${digits.slice(0, 3)}-${digits.slice(3)}` : value;
}

export function placeName(endpoint: ItineraryEndpoint) {
  return endpoint.city || endpoint.code || "—";
}

export function optionLetter(index: number) {
  let value = index;
  let label = "";
  do {
    label = String.fromCharCode(65 + (value % 26)) + label;
    value = Math.floor(value / 26) - 1;
  } while (value >= 0);
  return label;
}

/** Every outstanding check on an itinerary, for the "please check" panel. */
export function itineraryChecks(itinerary: Itinerary) {
  const items: { segmentId: string | null; label: string; text: string }[] = [];
  itinerary.segments.forEach((segment, index) => {
    const label = `Flight ${index + 1}${segment.airlineCode || segment.flightNumber ? ` · ${segment.airlineCode}${segment.flightNumber}` : ""}`;
    segment.checks.forEach(text => items.push({ segmentId: segment.id, label, text }));
  });
  return items;
}
