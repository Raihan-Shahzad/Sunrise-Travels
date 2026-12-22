import { createPortal } from "react-dom";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, CheckCircle2, ChevronDown, Download, Eraser, FileImage, Loader2, Lock, Plane, Plus, Printer, Trash2,
} from "lucide-react";
import { parsePnr } from "@/lib/pnr";
import { buildItinerary, itineraryChecks, newId, optionLetter, type Itinerary } from "@/lib/pnr/itinerary";
import ItineraryDocument, { DOCUMENT_WIDTH, type DocumentOption } from "@/admin/pnr/ItineraryDocument";
import ItineraryEditor from "@/admin/pnr/ItineraryEditor";
import { downloadImage, downloadPdf, printDocument } from "@/admin/pnr/export";
import { inputClass, primaryButtonClass, secondaryButtonClass } from "@/admin/enquiry-ui";

/**
 * Everything on this page lives in React state only. Nothing is saved to the
 * database, browser storage or logs; leaving the page or pressing Clear drops it.
 */
type OptionState = {
  id: string;
  raw: string;
  converting: boolean;
  error: string;
  itinerary: Itinerary | null;
  /** Booking-level checks from the parser (segment checks live on each flight). */
  checks: string[];
  /** Agent-only lines left out of the customer document. */
  leftOut: { kind: string; text: string }[];
  /** The PNR text was changed after converting. */
  stale: boolean;
};

const EXAMPLE = `1.1KHAN/AHMED MR  2.1KHAN/SARA MRS
 1 EK   2Y 15JAN 4 LHRDXB HK2  1405  0015+1
 2 EK 803Y 16JAN 5 DXBJED HK2  0300  0505
 3 EK 806Y 30JAN 5 JEDDXB HK2  1215  1545
 4 EK   5Y 30JAN 5 DXBLHR HK2  2010  0040+1
TKT/TIME LIMIT
  1.TAW15DEC/`;

function emptyOption(): OptionState {
  return { id: newId("opt"), raw: "", converting: false, error: "", itinerary: null, checks: [], leftOut: [], stale: false };
}

function PreviewScaler({ children }: { children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    const update = () => {
      if (!outer.current || !inner.current) return;
      const next = Math.min(1, outer.current.clientWidth / DOCUMENT_WIDTH);
      setScale(next);
      setHeight(inner.current.offsetHeight * next);
    };
    update();
    const observer = new ResizeObserver(update);
    if (outer.current) observer.observe(outer.current);
    if (inner.current) observer.observe(inner.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={outer} className="w-full overflow-hidden" style={{ height }}>
      <div
        ref={inner}
        className="mx-auto origin-top-left shadow-[0_10px_40px_-12px_rgba(15,23,42,.25)]"
        style={{ width: DOCUMENT_WIDTH, transform: `scale(${scale})` }}
      >
        {children}
      </div>
    </div>
  );
}

const PRINT_CSS = `
#pnr-print-portal { display: none; }
@media print {
  @page { size: A4; margin: 12mm 0; }
  @page :first { margin-top: 0; }
  html, body { background: #fff !important; }
  body > *:not(#pnr-print-portal) { display: none !important; }
  #pnr-print-portal { display: block; }
  #pnr-print-portal > div { margin: 0 auto; }
  #pnr-print-portal [data-block] { break-inside: avoid; page-break-inside: avoid; }
  * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
}`;

export default function PnrConverterPage() {
  const [options, setOptions] = useState<OptionState[]>(() => [emptyOption()]);
  const [activeId, setActiveId] = useState(options[0].id);
  const [exporting, setExporting] = useState<"pdf" | "image" | null>(null);
  const [exportError, setExportError] = useState("");
  const [editorOpen, setEditorOpen] = useState(true);
  const documentRef = useRef<HTMLDivElement>(null);
  const issuedOn = useMemo(() => new Date(), []);

  const activeIndex = Math.max(0, options.findIndex(option => option.id === activeId));
  const active = options[activeIndex];
  const multiple = options.length > 1;

  const patch = (id: string, next: Partial<OptionState>) =>
    setOptions(current => current.map(option => (option.id === id ? { ...option, ...next } : option)));

  function convert(option: OptionState) {
    if (!option.raw.trim()) {
      patch(option.id, { error: "Paste the complete PNR first.", itinerary: null });
      return;
    }
    patch(option.id, { converting: true, error: "" });
    window.setTimeout(() => {
      try {
        const parsed = parsePnr(option.raw);
        if (!parsed.segments.length && !parsed.passengers.length) {
          patch(option.id, {
            converting: false,
            itinerary: null,
            checks: [],
            leftOut: [],
            stale: false,
            error:
              "No flights or passenger names could be found. Paste the full Sabre PNR display (all the numbered lines), not just the booking reference.",
          });
          return;
        }
        patch(option.id, {
          converting: false,
          itinerary: buildItinerary(parsed),
          checks: parsed.checks,
          leftOut: [
            ...parsed.internal,
            ...parsed.nonAirSegments.map(text => ({ kind: "Non-flight segment", text })),
            ...parsed.unrecognised.map(text => ({ kind: "Not recognised", text })),
            ...(parsed.ticketingTimeLimit ? [{ kind: "Ticketing time limit", text: parsed.ticketingTimeLimit }] : []),
          ],
          stale: false,
          error: "",
        });
        setEditorOpen(true);
      } catch {
        patch(option.id, { converting: false, itinerary: null, error: "This PNR could not be read. Check that you pasted the whole display text." });
      }
    }, 120);
  }

  function addOption() {
    const next = emptyOption();
    setOptions(current => [...current, next]);
    setActiveId(next.id);
  }

  function removeOption(id: string) {
    setOptions(current => {
      const remaining = current.filter(option => option.id !== id);
      const list = remaining.length ? remaining : [emptyOption()];
      if (id === activeId) setActiveId(list[Math.min(activeIndex, list.length - 1)].id);
      return list;
    });
  }

  function clearOption(id: string) {
    patch(id, { raw: "", itinerary: null, checks: [], leftOut: [], error: "", stale: false });
  }

  function startOver() {
    const fresh = emptyOption();
    setOptions([fresh]);
    setActiveId(fresh.id);
    setExportError("");
  }

  const documentOptions: DocumentOption[] = options.flatMap((option, index) =>
    option.itinerary ? [{ key: option.id, label: multiple ? `Option ${optionLetter(index)}` : null, itinerary: option.itinerary }] : [],
  );
  const missing = options.map((option, index) => (option.itinerary ? null : optionLetter(index))).filter(Boolean) as string[];
  const openChecks = options.reduce(
    (sum, option) => sum + (option.itinerary ? itineraryChecks(option.itinerary).length + option.checks.length : 0),
    0,
  );

  const fileBase = (() => {
    const references = documentOptions.map(option => option.itinerary.bookingReference).filter(Boolean);
    if (documentOptions.length > 1) return "Sunrise-Travels-flight-options";
    return `Sunrise-Travels-itinerary${references[0] ? `-${references[0]}` : ""}`;
  })();

  async function runExport(kind: "pdf" | "image") {
    if (!documentRef.current) return;
    setExporting(kind);
    setExportError("");
    try {
      if (kind === "pdf") await downloadPdf(documentRef.current, `${fileBase}.pdf`);
      else await downloadImage(documentRef.current, `${fileBase}.png`);
    } catch {
      setExportError(kind === "pdf" ? "The PDF could not be created. Try again, or use Print and save as PDF." : "The image could not be created. Try again.");
    } finally {
      setExporting(null);
    }
  }

  const activeChecks = active?.itinerary ? [...active.checks, ...itineraryChecks(active.itinerary).map(item => `${item.label}: ${item.text}`)] : [];

  return (
    <div>
      <style>{PRINT_CSS}</style>

      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.2em] text-emerald-800">PNR Converter</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold sm:text-4xl">Turn a PNR into an itinerary</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">
            Paste the complete Sabre PNR and press Convert. Add more options to offer the customer a choice — they all go into
            one document.
          </p>
        </div>
        <p className="inline-flex items-center gap-1.5 self-start rounded-full bg-white px-3 py-1.5 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200 sm:self-auto">
          <Lock className="h-3.5 w-3.5 text-emerald-700" /> Nothing is saved — cleared when you leave
        </p>
      </div>

      {/* Option tabs */}
      <div className="mb-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="PNR options">
        {options.map((option, index) => {
          const selected = option.id === active?.id;
          return (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveId(option.id)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                selected ? "bg-emerald-950 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              {option.itinerary ? (
                <CheckCircle2 className={`h-4 w-4 ${selected ? "text-amber-300" : "text-emerald-600"}`} />
              ) : (
                <span className={`h-2 w-2 rounded-full ${selected ? "bg-amber-300" : "bg-slate-300"}`} />
              )}
              Option {optionLetter(index)}
            </button>
          );
        })}
        <button
          type="button"
          onClick={addOption}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-dashed border-emerald-800/40 px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50"
        >
          <Plus className="h-4 w-4" /> Add option
        </button>
      </div>

      {active && (
        <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600" htmlFor="pnr-input">
              {multiple ? `Option ${optionLetter(activeIndex)} — ` : ""}Paste the complete Sabre PNR
            </label>
            {multiple && (
              <button type="button" onClick={() => removeOption(active.id)} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50">
                <Trash2 className="h-3.5 w-3.5" /> Remove option {optionLetter(activeIndex)}
              </button>
            )}
          </div>
          <p className="mb-2 text-xs text-slate-500">
            Include every line — names, flights, ticketing and general facts. Phones, emails, remarks and OSI lines are
            recognised and never shown to the customer.
          </p>
          <textarea
            id="pnr-input"
            value={active.raw}
            onChange={event => patch(active.id, { raw: event.target.value, stale: Boolean(active.itinerary), error: "" })}
            spellCheck={false}
            autoComplete="off"
            placeholder={EXAMPLE}
            className={`${inputClass} min-h-[220px] font-mono text-xs leading-5`}
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => convert(active)} disabled={active.converting} className={`${primaryButtonClass} !px-6`}>
              {active.converting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plane className="h-4 w-4" />}
              {active.converting ? "Converting…" : active.itinerary ? "Convert again" : "Convert PNR"}
            </button>
            <button type="button" onClick={() => clearOption(active.id)} className={secondaryButtonClass}>
              <Eraser className="h-4 w-4" /> Clear
            </button>
            {multiple && (
              <button type="button" onClick={startOver} className="ml-auto text-xs font-semibold text-slate-500 hover:text-slate-800">
                Clear all options
              </button>
            )}
          </div>

          {active.error && (
            <p className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {active.error}
            </p>
          )}
          {active.stale && (
            <p className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              The PNR text has changed. Press Convert again to update this option — that replaces any edits you made below.
            </p>
          )}
          {active.itinerary && !active.converting && (
            <p className="mt-4 flex items-center gap-2 text-sm font-medium text-emerald-800">
              <CheckCircle2 className="h-4 w-4" />
              Converted: {active.itinerary.passengers.length} passenger{active.itinerary.passengers.length === 1 ? "" : "s"},{" "}
              {active.itinerary.segments.length} flight{active.itinerary.segments.length === 1 ? "" : "s"}.
            </p>
          )}
        </section>
      )}

      {active?.itinerary && (
        <div className="mb-5 space-y-4">
          {activeChecks.length > 0 && (
            <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
              <p className="flex items-center gap-2 font-semibold text-amber-900">
                <AlertTriangle className="h-4 w-4" /> Check before sending ({activeChecks.length})
              </p>
              <ul className="mt-2 space-y-1 text-xs leading-5 text-amber-900">
                {activeChecks.map(item => <li key={item}>• {item}</li>)}
              </ul>
              {active.checks.length > 0 && (
                <button type="button" onClick={() => patch(active.id, { checks: [] })} className="mt-3 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100">
                  Mark booking checks as done
                </button>
              )}
            </section>
          )}

          {active.leftOut.length > 0 && (
            <details className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
              <summary className="flex cursor-pointer items-center justify-between font-semibold text-slate-800">
                Left out of the customer document ({active.leftOut.length})
                <ChevronDown className="h-4 w-4 text-slate-400" />
              </summary>
              <p className="mt-2 text-xs text-slate-500">Agent-only lines: phones, emails, remarks, OSI, pricing and anything not recognised.</p>
              <ul className="mt-2 max-h-64 space-y-1 overflow-auto">
                {active.leftOut.map((item, index) => (
                  <li key={`${item.kind}-${index}`} className="rounded-lg bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-600">
                    <span className="mr-2 font-sans font-semibold text-slate-500">{item.kind}</span>{item.text}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <button
              type="button"
              onClick={() => setEditorOpen(open => !open)}
              className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
              aria-expanded={editorOpen}
            >
              <span>
                <span className="block font-heading text-lg font-semibold">
                  Check and edit {multiple ? `Option ${optionLetter(activeIndex)}` : "the details"}
                </span>
                <span className="block text-xs text-slate-500">Changes appear in the itinerary straight away.</span>
              </span>
              <ChevronDown className={`h-5 w-5 text-slate-400 transition-transform ${editorOpen ? "rotate-180" : ""}`} />
            </button>
            {editorOpen && (
              <div className="border-t border-slate-100 p-4 sm:p-5">
                <ItineraryEditor itinerary={active.itinerary} onChange={itinerary => patch(active.id, { itinerary })} />
              </div>
            )}
          </section>
        </div>
      )}

      {/* Preview and export */}
      <section className="rounded-2xl border border-slate-200 bg-[#eef0ea] p-3 shadow-sm sm:p-5">
        <div className="mb-4 flex flex-col justify-between gap-3 px-1 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.16em] text-emerald-800">Customer itinerary preview</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {documentOptions.length === 0
                ? "Convert a PNR to see the itinerary."
                : documentOptions.length > 1
                  ? `${documentOptions.length} options in one document.`
                  : "Exactly what the PDF, image and print will look like."}
              {openChecks > 0 && ` ${openChecks} item${openChecks === 1 ? "" : "s"} still to check.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!documentOptions.length || exporting !== null} onClick={() => void runExport("pdf")} className={primaryButtonClass}>
              {exporting === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {exporting === "pdf" ? "Creating PDF…" : "Download PDF"}
            </button>
            <button type="button" disabled={!documentOptions.length || exporting !== null} onClick={() => void runExport("image")} className={secondaryButtonClass}>
              {exporting === "image" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileImage className="h-4 w-4" />}
              {exporting === "image" ? "Creating image…" : "Download image"}
            </button>
            <button type="button" disabled={!documentOptions.length} onClick={printDocument} className={secondaryButtonClass}>
              <Printer className="h-4 w-4" /> Print
            </button>
          </div>
        </div>

        {exportError && (
          <p className="mb-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {exportError}
          </p>
        )}
        {multiple && missing.length > 0 && documentOptions.length > 0 && (
          <p className="mb-3 rounded-xl bg-white/70 px-3 py-2 text-xs text-slate-600">
            Option {missing.join(", ")} {missing.length === 1 ? "is" : "are"} not converted yet and {missing.length === 1 ? "is" : "are"} left out.
          </p>
        )}

        {documentOptions.length > 0 ? (
          <>
            <PreviewScaler>
              <ItineraryDocument ref={documentRef} id="pnr-itinerary-document" options={documentOptions} issuedOn={issuedOn} />
            </PreviewScaler>
            {createPortal(
              <div id="pnr-print-portal" aria-hidden="true">
                <ItineraryDocument options={documentOptions} issuedOn={issuedOn} />
              </div>,
              document.body,
            )}
          </>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white/70 p-10 text-center">
            <Plane className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-3 font-semibold text-slate-800">The itinerary will appear here</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">
              Only details in the PNR are used. Anything missing is left out and flagged for you to check.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
