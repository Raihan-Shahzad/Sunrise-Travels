import { useMemo, useState } from "react";
import {
  AlertTriangle, Check, ChevronDown, Copy, Eraser, Info, Luggage, MessageCircle, Plane,
  PlaneLanding, PlaneTakeoff, Ticket, Users,
} from "lucide-react";
import { parseSabrePnr, type ParsedPnr, type PnrSegment } from "@/lib/pnr/sabre";
import { customerSummary, groupJourneys, segmentTimeLabel } from "@/lib/pnr/format";
import {
  ErrorBanner, SectionCard, inputClass, primaryButtonClass, secondaryButtonClass,
} from "@/admin/enquiry-ui";
import { formatDateOnly } from "@/admin/format";
import { useToast } from "@/hooks/use-toast";

function Place({ segment, direction }: { segment: PnrSegment; direction: "departure" | "arrival" }) {
  const place = direction === "departure" ? segment.departure : segment.arrival;
  const Icon = direction === "departure" ? PlaneTakeoff : PlaneLanding;
  return (
    <div className={direction === "arrival" ? "sm:text-right" : undefined}>
      <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">
        <Icon className="h-3 w-3" /> {direction === "departure" ? "Departure" : "Arrival"}
      </p>
      <p className="mt-1 font-heading text-lg font-semibold text-slate-900">
        {place.city ?? place.code}
      </p>
      <p className="text-xs text-slate-500">
        {place.code}
        {place.city && place.airportName ? ` · ${place.airportName}` : place.city ? "" : " · airport name unavailable"}
      </p>
      <p className="mt-1 text-sm font-medium text-slate-800">
        {place.time ?? "Time not stated"}
        <span className="text-slate-400"> · </span>
        {place.date ? formatDateOnly(place.date) : "Date not stated"}
      </p>
    </div>
  );
}

function SegmentCard({ segment }: { segment: PnrSegment }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-950 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
          <Plane className="h-3 w-3" />
          {segment.airlineName ?? `${segment.airlineCode} (airline name unavailable)`} {segment.airlineCode}{segment.flightNumber}
        </span>
        {segment.bookingClass && (
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">Class {segment.bookingClass}</span>
        )}
        {segment.statusLabel && (
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">{segment.statusLabel}</span>
        )}
        <span className="ml-auto text-[11px] text-slate-400">{segmentTimeLabel(segment)}</span>
      </div>
      <div className="mt-3 grid gap-4 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
        <Place segment={segment} direction="departure" />
        <div className="hidden flex-col items-center text-slate-300 sm:flex">
          <Plane className="h-4 w-4 rotate-90" />
        </div>
        <Place segment={segment} direction="arrival" />
      </div>
      {segment.warnings.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-lg bg-amber-50 p-2.5 text-[11px] text-amber-800">
          {segment.warnings.map(warning => <li key={warning}>• {warning}</li>)}
        </ul>
      )}
    </article>
  );
}

function ResultPanel({ parsed }: { parsed: ParsedPnr }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const journeys = useMemo(() => groupJourneys(parsed), [parsed]);
  const summary = useMemo(() => customerSummary(parsed), [parsed]);

  const checks = useMemo(() => {
    const items: string[] = [...parsed.warnings];
    parsed.segments.forEach(segment => {
      segment.warnings.forEach(warning => items.push(`Segment ${segment.index}: ${warning}`));
    });
    parsed.unparsedLines.forEach(line => items.push(`Not understood — “${line.line}”: ${line.reason}`));
    return Array.from(new Set(items));
  }, [parsed]);

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(summary);
    } catch {
      const area = document.createElement("textarea");
      area.value = summary;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
    toast({ title: "Customer summary copied", description: "Paste it into a message, email or document." });
  }

  function openWhatsApp() {
    window.open(`https://wa.me/?text=${encodeURIComponent(summary)}`, "_blank", "noopener,noreferrer");
  }

  if (!parsed.passengers.length && !parsed.segments.length) {
    return (
      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
        <p className="flex items-center gap-2 font-semibold text-amber-900"><AlertTriangle className="h-4 w-4" /> Nothing could be read reliably</p>
        <p className="mt-2 text-sm leading-6 text-amber-900">
          No passenger names or flight segments were recognised. Paste the complete Sabre PNR display (all numbered lines), not
          just the booking reference. The converter never invents details it cannot find.
        </p>
        {checks.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs text-amber-900">
            {checks.map(item => <li key={item}>• {item}</li>)}
          </ul>
        )}
      </section>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.16em] text-emerald-800">Customer-friendly summary</p>
          <p className="mt-1 text-sm text-slate-500">Plain text, ready to copy or send. Internal details are never included.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void copySummary()} className={secondaryButtonClass}>
            {copied ? <Check className="h-4 w-4 text-emerald-700" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied" : "Copy summary"}
          </button>
          <button type="button" onClick={openWhatsApp} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1fbd5a]">
            <MessageCircle className="h-4 w-4" /> Open WhatsApp
          </button>
        </div>
      </div>

      {checks.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <p className="flex items-center gap-2 font-semibold text-amber-900"><AlertTriangle className="h-4 w-4" /> Please check these before sending</p>
          <ul className="mt-2 space-y-1 text-xs leading-5 text-amber-900">
            {checks.map(item => <li key={item}>• {item}</li>)}
          </ul>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <SectionCard title="Passengers" description={`${parsed.passengers.length} passenger${parsed.passengers.length === 1 ? "" : "s"} on this booking`}>
            {parsed.passengers.length === 0 ? (
              <p className="text-sm text-slate-500">No passenger names could be read from this PNR.</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {parsed.passengers.map(passenger => (
                  <li key={passenger.raw} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                    <Users className="h-3.5 w-3.5 text-slate-400" />
                    <span className="font-medium text-slate-900">
                      {passenger.title ? `${passenger.title} ` : ""}{passenger.givenName} {passenger.surname}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          {journeys.map(journey => (
            <SectionCard
              key={journey.label}
              title={journey.label}
              description={journey.segments.length > 1 ? `${journey.segments.length} flights including connections` : "Direct flight"}
            >
              <div className="space-y-3">
                {journey.segments.map((segment, index) => (
                  <div key={`${segment.index}-${index}`}>
                    {index > 0 && (
                      <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-[10px] font-semibold text-indigo-700">
                        <Plane className="h-3 w-3" /> Connection
                      </p>
                    )}
                    <SegmentCard segment={segment} />
                  </div>
                ))}
              </div>
            </SectionCard>
          ))}

          <SectionCard title="Baggage" description="Only shown when the PNR states it">
            {parsed.baggage.length === 0 ? (
              <p className="text-sm text-slate-500">No baggage allowance was found in this PNR. Do not assume one — check with the airline.</p>
            ) : (
              <ul className="space-y-2">
                {parsed.baggage.map(item => (
                  <li key={item.raw} className="flex items-start gap-2 rounded-xl border border-slate-200 p-3 text-sm">
                    <Luggage className="mt-0.5 h-4 w-4 shrink-0 text-emerald-800" />
                    <div>
                      <p className="font-medium text-slate-900">{item.text}</p>
                      <p className="mt-0.5 break-words text-[11px] text-slate-500">{item.raw}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard title="Tickets" description="Booking status and ticketing status are different things">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">Booking status</p>
                <p className="mt-1 text-sm font-medium text-slate-900">
                  {parsed.segments.some(segment => segment.statusLabel) ? "See each flight above" : "Not stated in the PNR"}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">Ticketing status</p>
                <p className="mt-1 text-sm font-medium text-slate-900">{parsed.ticketStatus ? `TK ${parsed.ticketStatus}` : "Not stated in the PNR"}</p>
              </div>
            </div>
            <div className="mt-3">
              <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">Ticket numbers</p>
              {parsed.ticketNumbers.length === 0 ? (
                <p className="mt-1 text-sm text-slate-500">No ticket numbers found in this PNR.</p>
              ) : (
                <ul className="mt-1 flex flex-wrap gap-2">
                  {parsed.ticketNumbers.map(number => (
                    <li key={number} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-700 ring-1 ring-slate-200">
                      <Ticket className="h-3 w-3 text-slate-400" /> {number}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </SectionCard>

          <SectionCard title="Customer message" description="Exactly what the copy and WhatsApp actions send">
            <pre className="whitespace-pre-wrap rounded-xl bg-slate-50 p-4 font-sans text-sm leading-6 text-slate-700">{summary}</pre>
          </SectionCard>
        </div>

        <aside className="space-y-4">
          <details className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
            <summary className="flex cursor-pointer items-center justify-between font-semibold text-slate-800">
              Original PNR text <ChevronDown className="h-4 w-4 text-slate-400" />
            </summary>
            <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-950 p-3 font-mono text-[11px] leading-5 text-emerald-100">{parsed.raw}</pre>
            <p className="mt-2 text-[11px] text-slate-500">Kept exactly as pasted, separate from the simplified summary.</p>
          </details>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs leading-5 text-slate-500 shadow-sm">
            <p className="flex items-center gap-1.5 font-semibold text-slate-700"><Info className="h-4 w-4 text-emerald-800" /> How this works</p>
            <p className="mt-1">
              The converter reads the PNR text you paste. It does not look anything up with the airline, so nothing is added that
              was not in the PNR. Fields it cannot read are listed above for you to check.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default function PnrConverterPage() {
  const [raw, setRaw] = useState("");
  const [parsed, setParsed] = useState<ParsedPnr | null>(null);
  const [error, setError] = useState("");

  function convert() {
    setError("");
    if (!raw.trim()) {
      setError("Paste the complete PNR text first.");
      setParsed(null);
      return;
    }
    try {
      setParsed(parseSabrePnr(raw));
    } catch {
      setParsed(null);
      setError("The PNR could not be read at all. Check that you pasted the full display text.");
    }
  }

  function clearAll() {
    setRaw("");
    setParsed(null);
    setError("");
  }

  return (
    <div>
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.2em] text-emerald-800">PNR Converter</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold sm:text-4xl">Convert a PNR</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">
            Paste the complete Sabre PNR text below. The converter turns it into a clear, customer-friendly flight summary.
          </p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError("")} />

      <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600" htmlFor="pnr-input">
          Raw Sabre PNR text
        </label>
        <p className="mb-2 text-xs text-slate-500">
          Include every line of the PNR display — names, flight segments, ticketing and baggage lines. A booking reference on its
          own is not enough.
        </p>
        <textarea
          id="pnr-input"
          value={raw}
          onChange={event => setRaw(event.target.value)}
          spellCheck={false}
          placeholder={"1.1SMITH/JOHN MR\n2. BA 0117 Y 15JAN 6 LHRJFK HK1  0930 1215  15JAN  E\n3. BA 0118 Y 22JAN 4 JFKLHR HK1  1800 0600+1 22JAN E\n4. AP LON 0207 123 4567\n5. TK OK"}
          className={`${inputClass} min-h-[240px] font-mono text-xs leading-5`}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={convert} className={primaryButtonClass}>
            <Plane className="h-4 w-4" /> Convert
          </button>
          <button type="button" onClick={clearAll} className={secondaryButtonClass}>
            <Eraser className="h-4 w-4" /> Clear
          </button>
        </div>
      </section>

      {parsed ? <ResultPanel parsed={parsed} /> : (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center">
          <Plane className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 font-semibold text-slate-800">Your converted booking will appear here</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
            Nothing is invented: if a field is missing from the PNR, it is left out and flagged for you to check.
          </p>
        </section>
      )}
    </div>
  );
}
