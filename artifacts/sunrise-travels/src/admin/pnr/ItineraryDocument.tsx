import { forwardRef } from "react";
import { Luggage, Plane, Sparkles, Ticket, Users } from "lucide-react";
import {
  displayDate, displayDuration, formatTicketNumber, groupJourneys, passengerDisplayName, placeName,
  type Itinerary, type ItinerarySegment, type Journey,
} from "@/lib/pnr/itinerary";
import { EMAIL, PHONE } from "@/lib/site-config";

export type DocumentOption = { key: string; label: string | null; itinerary: Itinerary };

/** A4 at 96 dpi. The document is always laid out at this width so exports match the preview. */
export const DOCUMENT_WIDTH = 794;

const STATUS_STYLE = {
  ok: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  attention: "bg-amber-50 text-amber-800 ring-amber-200",
  problem: "bg-rose-50 text-rose-700 ring-rose-200",
} as const;

const TYPE_LABEL = { adult: null, child: "Child", infant: "Infant" } as const;

function Endpoint({
  segment, side,
}: { segment: ItinerarySegment; side: "from" | "to" }) {
  const endpoint = side === "from" ? segment.from : segment.to;
  const time = side === "from" ? segment.departTime : segment.arriveTime;
  const date = side === "from" ? segment.departDate : segment.arriveDate;
  const unsure = side === "from" ? segment.departYearUnsure : segment.arriveYearUnsure;
  const align = side === "to" ? "text-right items-end" : "items-start";
  return (
    <div className={`flex min-w-0 flex-col ${align}`}>
      <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-slate-400">
        {side === "from" ? "Depart" : "Arrive"}
      </p>
      <p className="mt-1 font-heading text-[30px] font-semibold leading-none text-emerald-950">
        {time || "--:--"}
      </p>
      <p className="mt-1.5 text-[12px] font-semibold text-slate-700">{displayDate(date, unsure)}</p>
      <p className="mt-2 text-[15px] font-semibold leading-snug text-slate-900">
        {placeName(endpoint)} <span className="font-medium text-slate-400">{endpoint.code}</span>
      </p>
      {endpoint.airport && <p className="text-[11px] leading-snug text-slate-500">{endpoint.airport}</p>}
      {endpoint.terminal && (
        <p className="mt-1 inline-flex rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
          Terminal {endpoint.terminal}
        </p>
      )}
    </div>
  );
}

function SegmentCard({ segment }: { segment: ItinerarySegment }) {
  const airline = segment.airlineName || segment.airlineCode;
  const flight = `${segment.airlineCode}${segment.flightNumber}`;
  const cabin = [segment.cabin, segment.bookingClass ? `Class ${segment.bookingClass}` : ""].filter(Boolean).join(" · ");
  const operatedBy = segment.operatedBy && segment.operatedBy.toLowerCase() !== airline.toLowerCase() ? segment.operatedBy : "";
  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex items-center gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-2.5">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-emerald-950 text-amber-300">
          <Plane className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold text-slate-900">
            {airline} <span className="font-medium text-slate-500">· Flight {flight}</span>
          </p>
          {(cabin || operatedBy) && (
            <p className="truncate text-[11px] text-slate-500">
              {[cabin, operatedBy ? `Operated by ${operatedBy}` : ""].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>
        {segment.statusLabel && (
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ring-1 ${STATUS_STYLE[segment.statusLevel]}`}>
            {segment.statusLabel}
          </span>
        )}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_120px_minmax(0,1fr)] items-start gap-3 px-5 py-4">
        <Endpoint segment={segment} side="from" />
        <div className="flex flex-col items-center pt-7 text-slate-300">
          <div className="flex w-full items-center gap-1.5">
            <span className="h-2 w-2 shrink-0 rounded-full border-2 border-emerald-800" />
            <span className="h-px flex-1 border-t-2 border-dashed border-amber-400" />
            <Plane className="h-4 w-4 shrink-0 text-amber-500" />
            <span className="h-px flex-1 border-t-2 border-dashed border-amber-400" />
            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-800" />
          </div>
          <p className="mt-2 text-[10px] font-semibold uppercase tracking-[.14em] text-slate-400">{flight}</p>
        </div>
        <Endpoint segment={segment} side="to" />
      </div>
      {segment.airlineLocator && (
        <p className="border-t border-slate-100 px-5 py-2 text-[11px] text-slate-500">
          Airline booking reference <span className="font-semibold tracking-wider text-slate-800">{segment.airlineLocator}</span>
        </p>
      )}
    </article>
  );
}

function ConnectionStrip({ journey, index }: { journey: Journey; index: number }) {
  const connection = journey.connections[index];
  return (
    <div className="flex items-center gap-3 py-2 pl-8">
      <span className="h-8 border-l-2 border-dotted border-amber-400" />
      <p className="rounded-full bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-200">
        {connection.changeAirport ? "Change of airport" : "Connection"} in {connection.place}
        {connection.minutes !== null ? ` · ${displayDuration(connection.minutes)} between flights` : ""}
      </p>
    </div>
  );
}

function JourneySection({ journey }: { journey: Journey }) {
  const first = journey.segments[0];
  const last = journey.segments[journey.segments.length - 1];
  const stops = journey.segments.length - 1;
  const heading = (
    <div className="mb-3 flex items-end justify-between gap-4 border-b border-slate-200 pb-2">
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[.2em] text-amber-600">{journey.label}</p>
        <p className="font-heading text-[19px] font-semibold text-emerald-950">
          {placeName(first.from)} <span className="text-amber-500">→</span> {placeName(last.to)}
        </p>
      </div>
      <p className="shrink-0 text-right text-[11px] font-medium text-slate-500">
        {displayDate(first.departDate, first.departYearUnsure)}
        <br />
        {stops === 0 ? "Direct flight" : `${stops} connection${stops === 1 ? "" : "s"}`}
      </p>
    </div>
  );
  return (
    <section className="mt-6">
      {journey.segments.map((segment, index) => (
        <div key={segment.id} data-block="">
          {index === 0 && heading}
          {index > 0 && <ConnectionStrip journey={journey} index={index - 1} />}
          <SegmentCard segment={segment} />
        </div>
      ))}
    </section>
  );
}

function OptionSection({ option, multiple }: { option: DocumentOption; multiple: boolean }) {
  const { itinerary } = option;
  const journeys = groupJourneys(itinerary.segments);
  const hasExtras = itinerary.baggage.length > 0 || itinerary.services.length > 0 || itinerary.ticketNumbers.length > 0;
  return (
    <div className={multiple ? "mt-8 first:mt-6" : "mt-6"}>
      <div data-block="">
        {multiple && option.label && (
          <div className="mb-4 flex items-center gap-3 rounded-2xl bg-emerald-950 px-5 py-3 text-white">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-amber-400 font-heading text-lg font-bold text-emerald-950">
              {option.label.replace(/^Option\s+/i, "")}
            </span>
            <div className="min-w-0">
              <p className="font-heading text-[18px] font-semibold leading-tight">{option.label}</p>
              {journeys.length > 0 && (
                <p className="truncate text-[11px] text-emerald-100/80">
                  {journeys.map(journey => `${placeName(journey.segments[0].from)} → ${placeName(journey.segments[journey.segments.length - 1].to)}`).join("  ·  ")}
                </p>
              )}
            </div>
          </div>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 rounded-2xl border border-slate-200 bg-[#fbfaf6] px-5 py-4">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">
              <Users className="h-3.5 w-3.5 text-amber-600" />
              {itinerary.passengers.length} passenger{itinerary.passengers.length === 1 ? "" : "s"}
            </p>
            {itinerary.passengers.length > 0 ? (
              <ul className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1">
                {itinerary.passengers.map(passenger => (
                  <li key={passenger.id} className="text-[13px] font-semibold text-slate-900">
                    {passengerDisplayName(passenger)}
                    {TYPE_LABEL[passenger.type] && (
                      <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-800">
                        {TYPE_LABEL[passenger.type]}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[12px] text-slate-500">Passenger names to be confirmed</p>
            )}
          </div>
          {itinerary.bookingReference && (
            <div className="text-right">
              <p className="text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">Booking reference</p>
              <p className="mt-1 font-heading text-[22px] font-semibold tracking-[.12em] text-emerald-950">
                {itinerary.bookingReference}
              </p>
            </div>
          )}
        </div>
      </div>

      {journeys.map((journey, index) => <JourneySection key={`${journey.label}-${index}`} journey={journey} />)}
      {journeys.length === 0 && (
        <p data-block="" className="mt-6 rounded-2xl border border-dashed border-slate-300 p-5 text-center text-[13px] text-slate-500">
          Flight details to be confirmed.
        </p>
      )}

      {hasExtras && (
        <div data-block="" className="mt-6 grid grid-cols-2 gap-4">
          {itinerary.baggage.length > 0 && (
            <div className="rounded-2xl border border-slate-200 px-5 py-4">
              <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">
                <Luggage className="h-3.5 w-3.5 text-amber-600" /> Baggage
              </p>
              <ul className="mt-2 space-y-1.5">
                {itinerary.baggage.map(item => (
                  <li key={item.id} className="text-[12px] text-slate-800">
                    <span className="font-semibold">{item.text}</span>
                    {item.route && <span className="text-slate-500"> · {item.route.replace("-", " → ")}</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {itinerary.services.length > 0 && (
            <div className="rounded-2xl border border-slate-200 px-5 py-4">
              <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">
                <Sparkles className="h-3.5 w-3.5 text-amber-600" /> Special requests
              </p>
              <ul className="mt-2 space-y-1.5">
                {itinerary.services.map(service => (
                  <li key={service.id} className="text-[12px] text-slate-800">
                    <span className="font-semibold">{service.text}</span>
                    {service.passenger && <span className="text-slate-500"> · {service.passenger}</span>}
                    <span className={`ml-1.5 text-[10px] font-bold uppercase ${service.confirmed ? "text-emerald-700" : "text-amber-700"}`}>
                      {service.confirmed ? "Confirmed by airline" : "Requested"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {itinerary.ticketNumbers.length > 0 && (
            <div className="rounded-2xl border border-slate-200 px-5 py-4">
              <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">
                <Ticket className="h-3.5 w-3.5 text-amber-600" /> E-ticket numbers
              </p>
              <ul className="mt-2 space-y-1">
                {itinerary.ticketNumbers.map(number => (
                  <li key={number} className="font-mono text-[12px] font-semibold text-slate-800">{formatTicketNumber(number)}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const ItineraryDocument = forwardRef<HTMLDivElement, { options: DocumentOption[]; issuedOn: Date; id?: string }>(
  function ItineraryDocument({ options, issuedOn, id }, ref) {
    const multiple = options.length > 1;
    const issued = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(issuedOn);
    return (
      <div
        ref={ref}
        id={id}
        className="relative bg-white px-10 pb-10 pt-9 font-sans text-slate-900"
        style={{ width: DOCUMENT_WIDTH }}
      >
        <header data-block="">
          <div className="flex items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <img src={`${import.meta.env.BASE_URL}logo.png`} alt="Sunrise Travels" className="h-[68px] w-auto object-contain" />
              <div className="border-l-2 border-amber-400 pl-4">
                <p className="font-heading text-[17px] font-semibold leading-tight text-emerald-950">Sunrise Travels Centre Ltd</p>
                <p className="mt-1 text-[11px] text-slate-500">{PHONE}</p>
                <p className="text-[11px] text-slate-500">{EMAIL}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="font-heading text-[24px] font-semibold text-emerald-950">
                {multiple ? "Flight options" : "Flight itinerary"}
              </p>
              <p className="text-[11px] text-slate-500">Prepared on {issued}</p>
            </div>
          </div>
          <div className="mt-5 h-[3px] rounded-full bg-gradient-to-r from-emerald-950 via-amber-400 to-emerald-950" />
          {multiple && (
            <p className="mt-4 text-[12px] leading-relaxed text-slate-600">
              We have prepared {options.length} flight options for you. Each option is shown separately below — let us know
              which one you would like.
            </p>
          )}
        </header>

        {options.map(option => <OptionSection key={option.key} option={option} multiple={multiple} />)}

        <footer data-block="" className="mt-8 rounded-2xl bg-emerald-950 px-6 py-4 text-white">
          <p className="text-[11px] leading-relaxed text-emerald-100/90">
            All times are local to each airport. Please check every name, date and time on this itinerary and tell us
            straight away if anything is not right.
          </p>
          <p className="mt-2 text-[12px] font-semibold text-amber-300">
            Sunrise Travels Centre Ltd · {PHONE} · {EMAIL}
          </p>
        </footer>
      </div>
    );
  },
);

export default ItineraryDocument;
