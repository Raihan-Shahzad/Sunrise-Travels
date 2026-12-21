import type { ParsedPnr, PnrSegment } from "./sabre";

export type JourneyGroup = { label: string; segments: PnrSegment[] };

/**
 * Splits the itinerary into journeys: the first is the outbound, the segment
 * that arrives back where the trip started begins the return, and any later
 * break in the route starts another journey.
 */
export function groupJourneys(parsed: ParsedPnr): JourneyGroup[] {
  const groups: JourneyGroup[] = [];
  let current: PnrSegment[] = [];
  let origin: string | null = null;

  const push = () => {
    if (!current.length) return;
    const index = groups.length;
    const label = index === 0 ? "Outbound" : index === 1 ? "Return" : `Journey ${index + 1}`;
    groups.push({ label, segments: current });
    current = [];
    origin = null;
  };

  parsed.segments.forEach(segment => {
    if (!current.length) {
      current = [segment];
      origin = segment.departure.code;
      return;
    }
    const previous = current[current.length - 1];
    if (segment.departure.code !== previous.arrival.code) {
      push();
      current = [segment];
      origin = segment.departure.code;
      return;
    }
    if (origin && segment.arrival.code === origin) {
      // This flight brings the traveller back to where the journey started.
      push();
      current = [segment];
      origin = segment.departure.code;
      return;
    }
    current.push(segment);
  });

  push();
  return groups;
}

export function segmentTimeLabel(segment: PnrSegment) {
  return `${segment.departure.time ?? "—"} → ${segment.arrival.time ?? "—"}`;
}

const weekdayFormatter = new Intl.DateTimeFormat("en-GB", { weekday: "short" });
const dateFormatter = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

function formatDate(value: string | null) {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return `${weekdayFormatter.format(date)} ${dateFormatter.format(date)}`;
}

function placeLabel(place: PnrSegment["departure"]) {
  return place.city ? `${place.city} (${place.code})` : place.code;
}

function passengerLabel(parsed: ParsedPnr, index: number) {
  const passenger = parsed.passengers[index];
  if (!passenger) return "";
  const title = passenger.title ? `${passenger.title} ` : "";
  return `${title}${passenger.givenName} ${passenger.surname}`.trim();
}

/**
 * Plain-text summary an agent can paste into a message for the customer.
 * It only contains details read from the PNR — no internal notes, costs or
 * raw Sabre commands.
 */
export function customerSummary(parsed: ParsedPnr): string {
  const lines: string[] = [];

  if (parsed.recordLocator) {
    lines.push(`Booking reference: ${parsed.recordLocator}`, "");
  }

  if (parsed.passengers.length) {
    lines.push(`Passengers (${parsed.passengers.length}):`);
    parsed.passengers.forEach((_, index) => lines.push(`• ${passengerLabel(parsed, index)}`));
    lines.push("");
  }

  const journeys = groupJourneys(parsed);
  journeys.forEach(journey => {
    lines.push(journey.label);
    journey.segments.forEach((segment, index) => {
      const date = formatDate(segment.departure.date);
      if (date) lines.push(date);
      if (index > 0) lines.push(`Connection in ${placeLabel(segment.departure)}`);
      const departureTime = segment.departure.time ?? "time to be confirmed";
      const arrivalTime = segment.arrival.time ?? "time to be confirmed";
      lines.push(
        `${departureTime} ${placeLabel(segment.departure)} → ${arrivalTime} ${placeLabel(segment.arrival)}`,
      );
      const flight = `${segment.airlineName ?? segment.airlineCode} ${segment.airlineCode}${segment.flightNumber}`;
      const travelClass = segment.bookingClass ? ` · Booking class ${segment.bookingClass}` : "";
      lines.push(`${flight}${travelClass}`);
      lines.push("");
    });
  });

  if (!journeys.length) {
    lines.push("No flight details were found in this booking.", "");
  }

  if (parsed.baggage.length) {
    lines.push(`Baggage: ${parsed.baggage.map(item => item.text).join("; ")}`);
  }

  if (parsed.ticketStatus) {
    lines.push(`Ticketing: ${parsed.ticketStatus}`);
  }

  if (parsed.ticketNumbers.length) {
    lines.push(`Ticket numbers: ${parsed.ticketNumbers.join(", ")}`);
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
