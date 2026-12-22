/**
 * Shared shapes for the PNR converter.
 *
 * A GDS-specific parser (only Sabre today) turns raw text into a `ParsedPnr`.
 * The converter then turns that into an editable `Itinerary` the agent can
 * correct before exporting. Nothing here is ever persisted.
 */

/** Where a value came from, so the agent can tell what to double-check. */
export type Provenance = "pnr" | "decoded" | "check";

export type StatusLevel = "ok" | "attention" | "problem";

export type PassengerType = "adult" | "child" | "infant";

export type ParsedPassenger = {
  nameNumber: string | null;
  surname: string;
  givenName: string;
  title: string | null;
  type: PassengerType;
};

export type YearSource = "stated" | "weekday" | "sequence" | "assumed";

export type ParsedDate = {
  /** ISO yyyy-mm-dd */
  iso: string;
  yearSource: YearSource;
};

export type ParsedEndpoint = {
  code: string;
  city: string | null;
  airportName: string | null;
  terminal: string | null;
  date: ParsedDate | null;
  /** 24-hour HH:MM, local to the airport */
  time: string | null;
};

export type ParsedSegment = {
  segmentNumber: number | null;
  airlineCode: string;
  airlineName: string | null;
  flightNumber: string;
  bookingClass: string | null;
  cabin: string | null;
  cabinSource: Provenance | null;
  operatedBy: string | null;
  departure: ParsedEndpoint;
  arrival: ParsedEndpoint;
  statusCode: string | null;
  statusLabel: string | null;
  statusLevel: StatusLevel;
  seatCount: number | null;
  airlineLocator: string | null;
  checks: string[];
  raw: string;
};

export type ParsedService = {
  code: string;
  label: string;
  airlineCode: string | null;
  statusCode: string | null;
  confirmed: boolean;
  passenger: string | null;
};

export type ParsedBaggage = {
  text: string;
  route: string | null;
};

export type ParsedPnr = {
  format: "sabre";
  recordLocator: string | null;
  passengers: ParsedPassenger[];
  segments: ParsedSegment[];
  services: ParsedService[];
  baggage: ParsedBaggage[];
  ticketNumbers: string[];
  ticketingTimeLimit: string | null;
  ticketedIndicator: string | null;
  /** Agent-only lines: OSI, remarks, phones, received-from. Never shown to customers. */
  internal: { kind: string; text: string }[];
  nonAirSegments: string[];
  unrecognised: string[];
  checks: string[];
};
