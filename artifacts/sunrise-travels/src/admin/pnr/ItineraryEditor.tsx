import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, Plus, Trash2 } from "lucide-react";
import {
  airlineNameFor, emptySegment, newId,
  type Itinerary, type ItineraryEndpoint, type ItinerarySegment, type SegmentField,
} from "@/lib/pnr/itinerary";
import type { PassengerType, StatusLevel } from "@/lib/pnr/types";
import { inputClass } from "@/admin/enquiry-ui";

const STATUS_CHOICES: { label: string; level: StatusLevel }[] = [
  { label: "Confirmed", level: "ok" },
  { label: "Reconfirmed", level: "ok" },
  { label: "Waitlisted", level: "problem" },
  { label: "Requested", level: "problem" },
  { label: "Pending", level: "problem" },
  { label: "Schedule change", level: "problem" },
  { label: "Unable to confirm", level: "problem" },
  { label: "Not confirmed", level: "problem" },
  { label: "Cancelled", level: "problem" },
  { label: "Cancelled by airline", level: "problem" },
];

const small = `${inputClass} !py-2 !text-[13px]`;

function Field({
  label, children, tag, wide,
}: { label: string; children: ReactNode; tag?: "decoded" | "check" | null; wide?: boolean }) {
  return (
    <label className={`block min-w-0 ${wide ? "col-span-2" : ""}`}>
      <span className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        {label}
        {tag === "decoded" && (
          <span className="rounded bg-sky-50 px-1 py-px text-[9px] font-bold normal-case tracking-normal text-sky-700 ring-1 ring-sky-200" title="Worked out from a code in the PNR">
            decoded
          </span>
        )}
        {tag === "check" && (
          <span className="rounded bg-amber-50 px-1 py-px text-[9px] font-bold normal-case tracking-normal text-amber-800 ring-1 ring-amber-200">
            check
          </span>
        )}
      </span>
      {children}
    </label>
  );
}

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {action}
      </div>
      <div className="space-y-3 p-4">{children}</div>
    </section>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">
      <Plus className="h-3.5 w-3.5" /> {children}
    </button>
  );
}

function IconButton({ label, onClick, children, disabled }: { label: string; onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function SegmentEditor({
  segment, index, count, onChange, onMove, onRemove,
}: {
  segment: ItinerarySegment;
  index: number;
  count: number;
  onChange: (segment: ItinerarySegment) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const tag = (field: SegmentField) => (segment.decoded.includes(field) ? "decoded" as const : null);
  const update = (patch: Partial<ItinerarySegment>, edited?: SegmentField) =>
    onChange({ ...segment, ...patch, decoded: edited ? segment.decoded.filter(item => item !== edited) : segment.decoded });
  const endpoint = (side: "from" | "to", patch: Partial<ItineraryEndpoint>, edited?: SegmentField) =>
    update({ [side]: { ...segment[side], ...patch } } as Partial<ItinerarySegment>, edited);

  return (
    <article className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:p-4">
      <div className="mb-3 flex items-center gap-2">
        <span className="rounded-lg bg-emerald-950 px-2 py-1 text-[11px] font-bold text-amber-200">Flight {index + 1}</span>
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-500">
          {segment.from.code || "???"} → {segment.to.code || "???"}
        </span>
        <IconButton label="Move up" onClick={() => onMove(-1)} disabled={index === 0}><ArrowUp className="h-4 w-4" /></IconButton>
        <IconButton label="Move down" onClick={() => onMove(1)} disabled={index === count - 1}><ArrowDown className="h-4 w-4" /></IconButton>
        <IconButton label="Remove flight" onClick={onRemove}><Trash2 className="h-4 w-4" /></IconButton>
      </div>

      {segment.checks.length > 0 && (
        <ul className="mb-3 space-y-1.5">
          {segment.checks.map(check => (
            <li key={check} className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
              <span className="min-w-0 flex-1">{check}</span>
              <button
                type="button"
                onClick={() => onChange({ ...segment, checks: segment.checks.filter(item => item !== check) })}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100"
              >
                <Check className="h-3 w-3" /> Checked
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Airline code">
          <input
            className={small}
            value={segment.airlineCode}
            maxLength={3}
            onChange={event => {
              const code = event.target.value.toUpperCase();
              const known = airlineNameFor(code);
              update({ airlineCode: code, airlineName: known || segment.airlineName });
            }}
          />
        </Field>
        <Field label="Airline" tag={tag("airline")} wide>
          <input className={small} value={segment.airlineName} onChange={event => update({ airlineName: event.target.value }, "airline")} />
        </Field>
        <Field label="Flight number">
          <input className={small} value={segment.flightNumber} onChange={event => update({ flightNumber: event.target.value.toUpperCase() })} />
        </Field>

        {(["from", "to"] as const).map(side => {
          const place = segment[side];
          const dateKey = side === "from" ? "departDate" : "arriveDate";
          const timeKey = side === "from" ? "departTime" : "arriveTime";
          const unsureKey = side === "from" ? "departYearUnsure" : "arriveYearUnsure";
          return (
            <div key={side} className="col-span-2 grid grid-cols-2 gap-3 rounded-xl bg-white p-3 ring-1 ring-slate-200">
              <p className="col-span-2 text-[11px] font-bold uppercase tracking-[.14em] text-emerald-800">
                {side === "from" ? "Departure" : "Arrival"}
              </p>
              <Field label="Airport code">
                <input className={small} value={place.code} maxLength={3} onChange={event => endpoint(side, { code: event.target.value.toUpperCase() })} />
              </Field>
              <Field label="City" tag={tag(side === "from" ? "fromCity" : "toCity")}>
                <input className={small} value={place.city} onChange={event => endpoint(side, { city: event.target.value }, side === "from" ? "fromCity" : "toCity")} />
              </Field>
              <Field label="Airport name" wide>
                <input className={small} value={place.airport} onChange={event => endpoint(side, { airport: event.target.value })} />
              </Field>
              <Field label="Date" tag={segment[unsureKey] ? "check" : null}>
                <input
                  type="date"
                  className={small}
                  value={segment[dateKey]}
                  onChange={event => update({ [dateKey]: event.target.value, [unsureKey]: false } as Partial<ItinerarySegment>)}
                />
              </Field>
              <Field label="Time (local)">
                <input type="time" className={small} value={segment[timeKey]} onChange={event => update({ [timeKey]: event.target.value } as Partial<ItinerarySegment>)} />
              </Field>
              {segment[unsureKey] && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-900 ring-1 ring-amber-200 col-span-2">
                  <span className="flex-1">The year is not in the PNR, so the itinerary leaves it out.</span>
                  <button
                    type="button"
                    onClick={() => update({ [unsureKey]: false } as Partial<ItinerarySegment>)}
                    className="rounded-md bg-white px-2 py-0.5 font-semibold ring-1 ring-amber-200 hover:bg-amber-100"
                  >
                    {segment[dateKey].slice(0, 4)} is right
                  </button>
                </div>
              )}
              <Field label="Terminal">
                <input className={small} value={place.terminal} onChange={event => endpoint(side, { terminal: event.target.value })} placeholder="Not in PNR" />
              </Field>
            </div>
          );
        })}

        <Field label="Status" tag={tag("status")}>
          <select
            className={small}
            value={segment.statusLabel}
            onChange={event => {
              const choice = STATUS_CHOICES.find(item => item.label === event.target.value);
              update({ statusLabel: event.target.value, statusLevel: choice?.level ?? "attention" }, "status");
            }}
          >
            {!STATUS_CHOICES.some(item => item.label === segment.statusLabel) && (
              <option value={segment.statusLabel}>{segment.statusLabel || "Not stated"}</option>
            )}
            {STATUS_CHOICES.map(item => <option key={item.label} value={item.label}>{item.label}</option>)}
          </select>
        </Field>
        <Field label="Cabin" tag={segment.decoded.includes("cabin") ? "decoded" : null}>
          <input className={small} value={segment.cabin} onChange={event => update({ cabin: event.target.value }, "cabin")} placeholder="e.g. Economy" />
        </Field>
        <Field label="Booking class">
          <input className={small} value={segment.bookingClass} maxLength={2} onChange={event => update({ bookingClass: event.target.value.toUpperCase() })} />
        </Field>
        <Field label="Airline reference">
          <input className={small} value={segment.airlineLocator} onChange={event => update({ airlineLocator: event.target.value.toUpperCase() })} />
        </Field>
        <Field label="Operated by" wide>
          <input className={small} value={segment.operatedBy} onChange={event => update({ operatedBy: event.target.value })} placeholder="Only if another airline flies it" />
        </Field>
      </div>
    </article>
  );
}

export default function ItineraryEditor({
  itinerary, onChange,
}: { itinerary: Itinerary; onChange: (itinerary: Itinerary) => void }) {
  const set = (patch: Partial<Itinerary>) => onChange({ ...itinerary, ...patch });
  const segments = itinerary.segments;

  return (
    <div className="space-y-4">
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
        <span>Plain fields: read from the PNR</span>
        <span><span className="rounded bg-sky-50 px-1 font-bold text-sky-700 ring-1 ring-sky-200">decoded</span> worked out from a code</span>
        <span><span className="rounded bg-amber-50 px-1 font-bold text-amber-800 ring-1 ring-amber-200">check</span> needs your confirmation</span>
      </p>

      <Panel title="Booking">
        <Field label="Booking reference">
          <input className={`${small} max-w-xs uppercase tracking-wider`} value={itinerary.bookingReference} onChange={event => set({ bookingReference: event.target.value.toUpperCase() })} placeholder="Not in PNR" />
        </Field>
      </Panel>

      <Panel
        title={`Passengers (${itinerary.passengers.length})`}
        action={<AddButton onClick={() => set({ passengers: [...itinerary.passengers, { id: newId("pax"), title: "", givenName: "", surname: "", type: "adult" }] })}>Add passenger</AddButton>}
      >
        {itinerary.passengers.length === 0 && <p className="text-sm text-slate-500">No passenger names were found. Add them by hand.</p>}
        {itinerary.passengers.map(passenger => {
          const change = (patch: Partial<typeof passenger>) =>
            set({ passengers: itinerary.passengers.map(item => (item.id === passenger.id ? { ...item, ...patch } : item)) });
          return (
            <div key={passenger.id} className="grid grid-cols-6 gap-2 rounded-xl bg-slate-50 p-2 sm:grid-cols-[90px_minmax(0,1fr)_minmax(0,1fr)_110px_auto] sm:bg-transparent sm:p-0">
              <input className={`${small} col-span-2 sm:col-span-1`} value={passenger.title} onChange={event => change({ title: event.target.value })} placeholder="Title" aria-label="Title" />
              <input className={`${small} col-span-4 sm:col-span-1`} value={passenger.givenName} onChange={event => change({ givenName: event.target.value })} placeholder="First name" aria-label="First name" />
              <input className={`${small} col-span-3 sm:col-span-1`} value={passenger.surname} onChange={event => change({ surname: event.target.value })} placeholder="Surname" aria-label="Surname" />
              <select className={`${small} col-span-2 sm:col-span-1`} value={passenger.type} onChange={event => change({ type: event.target.value as PassengerType })} aria-label="Passenger type">
                <option value="adult">Adult</option>
                <option value="child">Child</option>
                <option value="infant">Infant</option>
              </select>
              <IconButton label="Remove passenger" onClick={() => set({ passengers: itinerary.passengers.filter(item => item.id !== passenger.id) })}>
                <Trash2 className="h-4 w-4" />
              </IconButton>
            </div>
          );
        })}
      </Panel>

      <Panel title={`Flights (${segments.length})`} action={<AddButton onClick={() => set({ segments: [...segments, emptySegment()] })}>Add flight</AddButton>}>
        {segments.length === 0 && <p className="text-sm text-slate-500">No flights were found. Add them by hand.</p>}
        {segments.map((segment, index) => (
          <SegmentEditor
            key={segment.id}
            segment={segment}
            index={index}
            count={segments.length}
            onChange={next => set({ segments: segments.map(item => (item.id === segment.id ? next : item)) })}
            onRemove={() => set({ segments: segments.filter(item => item.id !== segment.id) })}
            onMove={direction => {
              const next = [...segments];
              const target = index + direction;
              [next[index], next[target]] = [next[target], next[index]];
              set({ segments: next });
            }}
          />
        ))}
      </Panel>

      <Panel title="Baggage" action={<AddButton onClick={() => set({ baggage: [...itinerary.baggage, { id: newId("bag"), text: "", route: "" }] })}>Add baggage</AddButton>}>
        {itinerary.baggage.length === 0 && (
          <p className="text-sm text-slate-500">No baggage allowance is in the PNR, so none is shown. Only add one you have confirmed.</p>
        )}
        {itinerary.baggage.map(item => (
          <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_110px_auto] gap-2">
            <input className={small} value={item.text} onChange={event => set({ baggage: itinerary.baggage.map(bag => (bag.id === item.id ? { ...bag, text: event.target.value } : bag)) })} placeholder="e.g. Checked baggage: 2 pieces, each up to 23 kg" />
            <input className={small} value={item.route} onChange={event => set({ baggage: itinerary.baggage.map(bag => (bag.id === item.id ? { ...bag, route: event.target.value.toUpperCase() } : bag)) })} placeholder="LHR-JED" aria-label="Route" />
            <IconButton label="Remove baggage" onClick={() => set({ baggage: itinerary.baggage.filter(bag => bag.id !== item.id) })}><Trash2 className="h-4 w-4" /></IconButton>
          </div>
        ))}
      </Panel>

      <Panel title="Special requests" action={<AddButton onClick={() => set({ services: [...itinerary.services, { id: newId("svc"), text: "", passenger: "", confirmed: false }] })}>Add request</AddButton>}>
        {itinerary.services.length === 0 && <p className="text-sm text-slate-500">No meal or assistance requests in the PNR.</p>}
        {itinerary.services.map(service => {
          const change = (patch: Partial<typeof service>) =>
            set({ services: itinerary.services.map(item => (item.id === service.id ? { ...item, ...patch } : item)) });
          return (
            <div key={service.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,200px)_auto_auto]">
              <input className={small} value={service.text} onChange={event => change({ text: event.target.value })} placeholder="e.g. Wheelchair assistance" />
              <input className={`${small} hidden sm:block`} value={service.passenger} onChange={event => change({ passenger: event.target.value })} placeholder="Passenger (optional)" />
              <label className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-600">
                <input type="checkbox" checked={service.confirmed} onChange={event => change({ confirmed: event.target.checked })} />
                Confirmed by airline
              </label>
              <IconButton label="Remove request" onClick={() => set({ services: itinerary.services.filter(item => item.id !== service.id) })}><Trash2 className="h-4 w-4" /></IconButton>
            </div>
          );
        })}
      </Panel>

      <Panel title="E-ticket numbers" action={<AddButton onClick={() => set({ ticketNumbers: [...itinerary.ticketNumbers, ""] })}>Add ticket</AddButton>}>
        {itinerary.ticketNumbers.length === 0 && <p className="text-sm text-slate-500">No ticket numbers in the PNR, so none are shown.</p>}
        {itinerary.ticketNumbers.map((number, index) => (
          <div key={index} className="grid grid-cols-[minmax(0,260px)_auto] gap-2">
            <input
              className={`${small} font-mono`}
              value={number}
              onChange={event => set({ ticketNumbers: itinerary.ticketNumbers.map((item, position) => (position === index ? event.target.value : item)) })}
              placeholder="13-digit ticket number"
            />
            <IconButton label="Remove ticket" onClick={() => set({ ticketNumbers: itinerary.ticketNumbers.filter((_, position) => position !== index) })}><Trash2 className="h-4 w-4" /></IconButton>
          </div>
        ))}
      </Panel>
    </div>
  );
}
