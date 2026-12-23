import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "wouter";
import {
  AlertTriangle, Archive, ArrowLeft, CalendarClock, CheckCircle2, Loader2, Mail, MessageCircle, MoreHorizontal,
  Pencil, Phone, Plus, RotateCcw, XCircle,
} from "lucide-react";
import { useAdmin } from "@/admin/AdminProvider";
import { errorMessage } from "@/admin/api";
import {
  getEnquiry, getEnquiryReference, listAudit, listFollowUps, listInteractions, listQuotationCosts, listQuotations,
  setStage, updateEnquiry, type StageAction,
} from "@/admin/enquiries";
import {
  Detail, ErrorBanner, LoadingBlock, Modal, ProgressBadge, SuccessBanner, Tabs,
  inputClass, primaryButtonClass, quietButtonClass, secondaryButtonClass,
} from "@/admin/enquiry-ui";
import { formatDateOnly, formatWhen } from "@/admin/format";
import { SetupNotice, needsEnquiryUpdate } from "@/admin/SetupNotice";
import {
  ENQUIRY_SOURCES, ENQUIRY_TYPES, methodLabel,
  type AuditEntry, type Enquiry, type FollowUp, type Interaction, type Quotation,
} from "@/admin/types";
import RecordInteractionForm, { Field } from "@/admin/enquiries/RecordInteractionForm";
import InteractionTimeline, { MethodIcon, QuotationSummary } from "@/admin/enquiries/InteractionTimeline";
import QuotationHistory from "@/admin/enquiries/QuotationHistory";
import FollowUps, { OpenFollowUp } from "@/admin/enquiries/FollowUps";
import History from "@/admin/enquiries/History";
import { useToast } from "@/hooks/use-toast";

type Tab = "overview" | "interactions" | "quotations" | "followups" | "history";

function waLink(value: string | null) {
  if (!value) return null;
  let digits = value.replace(/[^0-9]/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = `44${digits.slice(1)}`;
  return `https://wa.me/${digits}`;
}

type Draft = Record<
  "customer_name" | "phone" | "whatsapp_number" | "email" | "departure_location" | "destination"
  | "departure_date" | "return_date" | "travellers" | "requirements" | "initial_message", string
> & { enquiry_type: Enquiry["enquiry_type"]; source: Enquiry["source"] };

function toDraft(e: Enquiry): Draft {
  return {
    customer_name: e.customer_name, phone: e.phone, whatsapp_number: e.whatsapp_number ?? "", email: e.email ?? "",
    enquiry_type: e.enquiry_type, source: e.source, departure_location: e.departure_location ?? "",
    destination: e.destination ?? "", departure_date: e.departure_date ?? "", return_date: e.return_date ?? "",
    travellers: e.travellers ? String(e.travellers) : "", requirements: e.requirements ?? "", initial_message: e.initial_message ?? "",
  };
}

const STAGE_COPY: Record<StageAction, { title: string; description: string; note: string; required: boolean; button: string }> = {
  book: { title: "Confirm booking", description: "Mark that the customer has booked.", note: "Booking note", required: false, button: "Confirm booking" },
  unbook: { title: "Undo booking", description: "Use this if the booking was recorded by mistake or fell through.", note: "Reason", required: true, button: "Undo booking" },
  complete: { title: "Mark journey complete", description: "The customer has travelled and nothing else is outstanding.", note: "Note", required: false, button: "Mark complete" },
  close: { title: "Close enquiry", description: "The customer is not going ahead. All history is kept.", note: "Reason", required: true, button: "Close enquiry" },
  reopen: { title: "Reopen enquiry", description: "Bring this enquiry back into progress.", note: "Reason", required: true, button: "Reopen" },
  archive: { title: "Archive enquiry", description: "Moves it out of the main list. Nothing is deleted and it can be restored.", note: "Note", required: false, button: "Archive" },
  restore: { title: "Restore enquiry", description: "Bring it back from the archive.", note: "Note", required: false, button: "Restore" },
};

function StageDialog({ action, enquiry, onClose, onDone }: { action: StageAction; enquiry: Enquiry; onClose: () => void; onDone: (message: string) => void }) {
  const { token } = useAdmin();
  const copy = STAGE_COPY[action];
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (copy.required && !note.trim()) { setError(`Add a ${copy.note.toLowerCase()}.`); return; }
    setSaving(true);
    try {
      await setStage(token, enquiry.id, action, note);
      onDone(`${copy.title} — saved.`);
    } catch (e) {
      setError(errorMessage(e, "That could not be saved."));
      setSaving(false);
    }
  }
  return (
    <Modal title={copy.title} description={copy.description} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <ErrorBanner message={error} />
        <Field label={`${copy.note}${copy.required ? "" : " (optional)"}`}>
          <textarea className={`${inputClass} min-h-[80px]`} value={note} onChange={event => setNote(event.target.value)} autoFocus />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButtonClass}>Back</button>
          <button type="submit" disabled={saving} className={primaryButtonClass}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} {copy.button}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white px-4 py-4 sm:px-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function EnquiryDetailPage({ params }: { params: { id: string } }) {
  const { token, canViewCosts } = useAdmin();
  const { toast } = useToast();
  const enquiryId = params.id;

  const [enquiry, setEnquiry] = useState<Enquiry | null>(null);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [costs, setCosts] = useState<Map<string, number>>(new Map());
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [duplicateOf, setDuplicateOf] = useState<{ id: string; reference: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [tab, setTab] = useState<Tab>("overview");
  const [recording, setRecording] = useState(false);
  const [completing, setCompleting] = useState<FollowUp | null>(null);
  const [stage, setStageAction] = useState<StageAction | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [savingDetails, setSavingDetails] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const record = await getEnquiry(token, enquiryId);
      const [i, q, c, f, a] = await Promise.all([
        listInteractions(token, enquiryId), listQuotations(token, enquiryId), listQuotationCosts(token, enquiryId),
        listFollowUps(token, enquiryId), listAudit(token, enquiryId),
      ]);
      setEnquiry(record);
      setInteractions(i ?? []);
      setQuotations(q ?? []);
      setCosts(new Map((c ?? []).map(row => [row.quotation_id, Number(row.internal_cost)])));
      setFollowUps(f ?? []);
      setAudit(a ?? []);
      setDuplicateOf(record.duplicate_of ? await getEnquiryReference(token, record.duplicate_of).catch(() => null) : null);
      setError("");
    } catch (e) {
      setError(errorMessage(e, "Could not load this enquiry."));
    } finally {
      setLoading(false);
    }
  }, [enquiryId, token]);

  useEffect(() => { void load(); }, [load]);

  const openFollowUps = useMemo(() => followUps.filter(f => f.status === "open"), [followUps]);
  const readOnly = Boolean(enquiry?.archived_at);

  function startRecording(followUp: FollowUp | null = null) {
    setCompleting(followUp);
    setRecording(true);
    setTab("interactions");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveDetails() {
    if (!enquiry || !draft) return;
    if (!draft.customer_name.trim()) { setError("The customer's name cannot be empty."); return; }
    const digits = draft.phone.replace(/[^0-9]/g, "");
    if (digits.length < 7 || digits.length > 15) { setError("Enter a contact number with a valid length."); return; }
    if (draft.departure_date && draft.return_date && draft.return_date < draft.departure_date) {
      setError("The return date must be on or after the departure date."); return;
    }
    setSavingDetails(true);
    try {
      await updateEnquiry(token, enquiry.id, {
        customer_name: draft.customer_name.trim(), phone: draft.phone.trim(),
        whatsapp_number: draft.whatsapp_number.trim() || null, email: draft.email.trim() || null,
        enquiry_type: draft.enquiry_type, source: draft.source,
        departure_location: draft.departure_location.trim() || null, destination: draft.destination.trim() || null,
        departure_date: draft.departure_date || null, return_date: draft.return_date || null,
        travellers: draft.travellers.trim() ? Number(draft.travellers) : null,
        requirements: draft.requirements.trim() || null, initial_message: draft.initial_message.trim() || null,
      });
      setEditing(false);
      setNotice("Customer details updated.");
      await load();
    } catch (e) {
      setError(errorMessage(e, "Could not save the customer details."));
    } finally {
      setSavingDetails(false);
    }
  }

  if (loading && !enquiry) return <LoadingBlock label="Loading enquiry…" />;
  if (!enquiry) {
    return (
      <div>
        <Link href="/admin/enquiries" className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Enquiries
        </Link>
        {needsEnquiryUpdate(error) ? <SetupNotice onRetry={() => void load()} /> : <ErrorBanner message={error || "Enquiry not found."} />}
      </div>
    );
  }

  const e = enquiry;
  const wa = waLink(e.whatsapp_number || e.phone);
  const isClosed = Boolean(e.closed_at);
  const stageMenu: { action: StageAction; label: string; icon: typeof Archive; phoneOnly?: boolean }[] = [];
  if (!readOnly) {
    if (!isClosed && !e.booked_at) stageMenu.push({ action: "book", label: "Confirm booking", icon: CheckCircle2, phoneOnly: true });
    if (!isClosed && e.booked_at && !e.completed_at) stageMenu.push({ action: "complete", label: "Mark complete", icon: CheckCircle2, phoneOnly: true });
    if (!isClosed && e.booked_at && !e.completed_at) stageMenu.push({ action: "unbook", label: "Undo booking", icon: RotateCcw });
    if (!isClosed && !e.completed_at) stageMenu.push({ action: "close", label: "Close enquiry", icon: XCircle });
    if (isClosed || e.completed_at) stageMenu.push({ action: "reopen", label: "Reopen", icon: RotateCcw });
    stageMenu.push({ action: "archive", label: "Archive", icon: Archive });
  }

  const latestInteraction = interactions[0];
  const latestQuote = quotations[0];
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(c => (c ? { ...c, [key]: value } : c));

  return (
    <div>
      <Link href="/admin/enquiries" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-900">
        <ArrowLeft className="h-3.5 w-3.5" /> Enquiries
      </Link>

      <header className="mt-2 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="font-heading text-3xl font-semibold text-slate-900">{e.customer_name}</h1>
            <ProgressBadge progress={e.progress} followUpAt={e.next_follow_up_at} archived={readOnly} />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {e.reference} · {e.enquiry_type} · {e.source} · received {formatDateOnly(e.date_received)}
            {e.received_by_name && <> by {e.received_by_name}</>}
          </p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <a href={`tel:${e.phone.replace(/\s+/g, "")}`} className="inline-flex items-center gap-1.5 text-emerald-900 hover:underline"><Phone className="h-3.5 w-3.5" /> {e.phone}</a>
            {wa && <a href={wa} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-emerald-900 hover:underline"><MessageCircle className="h-3.5 w-3.5" /> WhatsApp</a>}
            {e.email && <a href={`mailto:${e.email}`} className="inline-flex items-center gap-1.5 break-all text-emerald-900 hover:underline"><Mail className="h-3.5 w-3.5" /> {e.email}</a>}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {readOnly ? (
            <button type="button" onClick={() => setStageAction("restore")} className={primaryButtonClass}><RotateCcw className="h-4 w-4" /> Restore</button>
          ) : (
            <>
              {!isClosed && !e.booked_at && <button type="button" onClick={() => setStageAction("book")} className={`${secondaryButtonClass} max-sm:hidden`}><CheckCircle2 className="h-4 w-4" /> Confirm booking</button>}
              {!isClosed && e.booked_at && !e.completed_at && <button type="button" onClick={() => setStageAction("complete")} className={`${secondaryButtonClass} max-sm:hidden`}><CheckCircle2 className="h-4 w-4" /> Mark complete</button>}
              <button type="button" onClick={() => startRecording()} className={`${primaryButtonClass} flex-1 sm:flex-none`}><Plus className="h-4 w-4" /> Record interaction</button>
            </>
          )}
          {stageMenu.length > 0 && (
            <div className="relative">
              <button type="button" onClick={() => setMenuOpen(v => !v)} className={`${secondaryButtonClass} px-3`} aria-label="More actions" aria-expanded={menuOpen}>
                <MoreHorizontal className="h-4 w-4" />
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} />
                  <ul className="absolute right-0 z-40 mt-1 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                    {stageMenu.map(item => (
                      <li key={item.action} className={item.phoneOnly ? "sm:hidden" : undefined}>
                        <button type="button" onClick={() => { setMenuOpen(false); setStageAction(item.action); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">
                          <item.icon className="h-4 w-4 text-slate-400" /> {item.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      <div className="mt-4 space-y-3">
        {needsEnquiryUpdate(error) ? <SetupNotice onRetry={() => void load()} /> : <ErrorBanner message={error} onDismiss={() => setError("")} />}
        <SuccessBanner message={notice} onDismiss={() => setNotice("")} />
        {e.possible_duplicate && (
          <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Possible duplicate — the same phone number enquired recently
              {duplicateOf && <> (<Link href={`/admin/enquiries/${duplicateOf.id}`} className="font-semibold underline">{duplicateOf.reference}</Link>)</>}.
            </span>
          </p>
        )}
        {readOnly && (
          <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
            Archived {formatWhen(e.archived_at)}{e.archived_by_name && <> by {e.archived_by_name}</>}. Restore it to record anything new.
          </p>
        )}
        {isClosed && !readOnly && (
          <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
            Closed {formatWhen(e.closed_at)}{e.closed_by_name && <> by {e.closed_by_name}</>}{e.closed_reason && <>: {e.closed_reason}</>}
          </p>
        )}
      </div>

      <div className="mt-5">
        <Tabs<Tab>
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "overview", label: "Overview" },
            { id: "interactions", label: "Interactions", count: interactions.length },
            { id: "quotations", label: "Quotations & PNRs", count: quotations.length },
            { id: "followups", label: "Follow-ups", count: openFollowUps.length },
            { id: "history", label: "History" },
          ]}
        />
      </div>

      <div className="mt-5">
        {tab === "overview" && (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
            <div className="space-y-4">
              <Card title="Next action">
                {openFollowUps.length ? (
                  <ul className="space-y-2">
                    {openFollowUps.slice(0, 2).map(f => (
                      <OpenFollowUp key={f.id} followUp={f} readOnly={readOnly} onDone={startRecording} onChange={() => setTab("followups")} />
                    ))}
                    {openFollowUps.length > 2 && (
                      <button type="button" onClick={() => setTab("followups")} className={quietButtonClass}>{openFollowUps.length - 2} more follow-ups</button>
                    )}
                  </ul>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
                    <span className="inline-flex items-center gap-2"><CalendarClock className="h-4 w-4 text-slate-400" />
                      {e.closed_at || e.completed_at ? "Nothing outstanding." : "No follow-up scheduled."}
                    </span>
                    {!readOnly && !e.closed_at && !e.completed_at && (
                      <button type="button" onClick={() => setTab("followups")} className={quietButtonClass}>Schedule one</button>
                    )}
                  </div>
                )}
              </Card>

              <Card
                title="Latest contact"
                action={interactions.length > 1 ? <button type="button" onClick={() => setTab("interactions")} className={quietButtonClass}>All {interactions.length}</button> : undefined}
              >
                {latestInteraction ? (
                  <div className="flex gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-900"><MethodIcon method={latestInteraction.method} /></span>
                    <div className="min-w-0 text-sm">
                      <p className="font-semibold text-slate-900">{methodLabel(latestInteraction.method)} · {latestInteraction.agent_name}</p>
                      <p className="text-xs text-slate-500">{formatWhen(latestInteraction.occurred_at)}</p>
                      {latestInteraction.discussion && <p className="mt-1.5 line-clamp-3 whitespace-pre-wrap text-slate-700">{latestInteraction.discussion}</p>}
                      {latestInteraction.outcome && <p className="mt-1 text-slate-600">Outcome: <span className="font-medium text-slate-900">{latestInteraction.outcome}</span></p>}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
                    <span>No one has contacted the customer yet.</span>
                    {!readOnly && <button type="button" onClick={() => startRecording()} className={quietButtonClass}>Record the first contact</button>}
                  </div>
                )}
              </Card>

              {latestQuote && (
                <Card
                  title="Latest quotation"
                  action={<button type="button" onClick={() => setTab("quotations")} className={quietButtonClass}>All quotations</button>}
                >
                  <QuotationSummary quotation={latestQuote} cost={canViewCosts ? costs.get(latestQuote.id) : undefined} />
                  <p className="mt-2 text-xs text-slate-500">{formatWhen(latestQuote.quoted_at)} · {latestQuote.agent_name}</p>
                </Card>
              )}

              {(e.booked_at || e.completed_at) && (
                <Card title="Booking">
                  <dl className="grid gap-3 sm:grid-cols-2">
                    {e.booked_at && <Detail label="Booked">{formatWhen(e.booked_at)} · {e.booked_by_name}</Detail>}
                    {e.booking_notes && <Detail label="Booking note">{e.booking_notes}</Detail>}
                    {e.completed_at && <Detail label="Completed">{formatWhen(e.completed_at)} · {e.completed_by_name}</Detail>}
                    {e.completion_notes && <Detail label="Completion note">{e.completion_notes}</Detail>}
                  </dl>
                </Card>
              )}
            </div>

            <Card
              title="Customer & travel"
              action={!editing && !readOnly ? (
                <button type="button" onClick={() => { setDraft(toDraft(e)); setEditing(true); }} className={quietButtonClass}><Pencil className="h-3.5 w-3.5" /> Edit</button>
              ) : undefined}
            >
              {editing && draft ? (
                <div className="grid gap-3">
                  <Field label="Full name"><input className={inputClass} value={draft.customer_name} onChange={ev => set("customer_name", ev.target.value)} /></Field>
                  <Field label="Phone"><input className={inputClass} value={draft.phone} onChange={ev => set("phone", ev.target.value)} inputMode="tel" /></Field>
                  <Field label="WhatsApp"><input className={inputClass} value={draft.whatsapp_number} onChange={ev => set("whatsapp_number", ev.target.value)} inputMode="tel" /></Field>
                  <Field label="Email"><input type="email" className={inputClass} value={draft.email} onChange={ev => set("email", ev.target.value)} /></Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Type">
                      <select className={inputClass} value={draft.enquiry_type} onChange={ev => set("enquiry_type", ev.target.value as Draft["enquiry_type"])}>
                        {ENQUIRY_TYPES.map(v => <option key={v}>{v}</option>)}
                      </select>
                    </Field>
                    <Field label="Source">
                      <select className={inputClass} value={draft.source} onChange={ev => set("source", ev.target.value as Draft["source"])}>
                        {ENQUIRY_SOURCES.map(v => <option key={v}>{v}</option>)}
                      </select>
                    </Field>
                    <Field label="From"><input className={inputClass} value={draft.departure_location} onChange={ev => set("departure_location", ev.target.value)} /></Field>
                    <Field label="To"><input className={inputClass} value={draft.destination} onChange={ev => set("destination", ev.target.value)} /></Field>
                    <Field label="Departure"><input type="date" className={inputClass} value={draft.departure_date} onChange={ev => set("departure_date", ev.target.value)} /></Field>
                    <Field label="Return"><input type="date" className={inputClass} value={draft.return_date} min={draft.departure_date || undefined} onChange={ev => set("return_date", ev.target.value)} /></Field>
                    <Field label="Travellers"><input type="number" min={1} className={inputClass} value={draft.travellers} onChange={ev => set("travellers", ev.target.value)} /></Field>
                  </div>
                  <Field label="Requirements"><textarea className={`${inputClass} min-h-[70px]`} value={draft.requirements} onChange={ev => set("requirements", ev.target.value)} /></Field>
                  <Field label="Original enquiry"><textarea className={`${inputClass} min-h-[70px]`} value={draft.initial_message} onChange={ev => set("initial_message", ev.target.value)} /></Field>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setEditing(false)} className={secondaryButtonClass}>Cancel</button>
                    <button type="button" onClick={() => void saveDetails()} disabled={savingDetails} className={primaryButtonClass}>
                      {savingDetails && <Loader2 className="h-4 w-4 animate-spin" />} Save
                    </button>
                  </div>
                </div>
              ) : (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                  <Detail label="From">{e.departure_location}</Detail>
                  <Detail label="To">{e.destination}</Detail>
                  <Detail label="Departure">{e.departure_date && formatDateOnly(e.departure_date)}</Detail>
                  <Detail label="Return">{e.return_date && formatDateOnly(e.return_date)}</Detail>
                  <Detail label="Travellers">{e.travellers}</Detail>
                  <Detail label="WhatsApp">{e.whatsapp_number}</Detail>
                  <div className="col-span-2"><Detail label="Requirements">{e.requirements && <span className="whitespace-pre-wrap">{e.requirements}</span>}</Detail></div>
                  <div className="col-span-2"><Detail label="Original enquiry">{e.initial_message && <span className="whitespace-pre-wrap">{e.initial_message}</span>}</Detail></div>
                  <div className="col-span-2 border-t border-slate-100 pt-3" />
                  <Detail label="Created by">{e.created_by_name}</Detail>
                  <Detail label="Received by">{e.received_by_name}</Detail>
                </dl>
              )}
            </Card>
          </div>
        )}

        {tab === "interactions" && (
          <div className="space-y-4">
            {recording ? (
              <RecordInteractionForm
                enquiryId={e.id}
                completes={completing}
                onCancel={() => { setRecording(false); setCompleting(null); }}
                onSaved={result => {
                  setRecording(false);
                  setCompleting(null);
                  toast({
                    title: "Interaction saved",
                    description: result.quotation_no ? `Quotation ${result.quotation_no} added.` : `Interaction #${result.interaction_no}`,
                  });
                  void load();
                }}
              />
            ) : (
              !readOnly && <button type="button" onClick={() => startRecording()} className={secondaryButtonClass}><Plus className="h-4 w-4" /> Record interaction</button>
            )}
            <InteractionTimeline interactions={interactions} quotations={quotations} followUps={followUps} costs={canViewCosts ? costs : new Map()} />
          </div>
        )}

        {tab === "quotations" && (
          <QuotationHistory
            quotations={quotations}
            interactions={interactions}
            costs={costs}
            canViewCosts={canViewCosts}
            readOnly={readOnly}
            onChanged={() => void load()}
          />
        )}

        {tab === "followups" && (
          <FollowUps enquiryId={e.id} followUps={followUps} readOnly={readOnly} onComplete={startRecording} onChanged={() => void load()} />
        )}

        {tab === "history" && <History entries={audit} />}
      </div>

      {stage && (
        <StageDialog
          action={stage}
          enquiry={e}
          onClose={() => setStageAction(null)}
          onDone={message => { setStageAction(null); setNotice(message); void load(); }}
        />
      )}
    </div>
  );
}
