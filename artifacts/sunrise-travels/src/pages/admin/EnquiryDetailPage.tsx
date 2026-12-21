import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import {
  AlertTriangle, ArrowLeft, CalendarClock, Check, Loader2, Mail, MessageCircle, Pencil,
  Phone, RefreshCw, Save, Trash2, UserRound, X,
} from "lucide-react";
import { useAdmin } from "@/admin/AdminProvider";
import { errorMessage } from "@/admin/api";
import { deleteEnquiry, getEnquiry, listAudit, listInteractions, updateEnquiry } from "@/admin/enquiries";
import {
  ErrorBanner, LoadingBlock, SectionCard, StatusBadge, SuccessBanner, TypeBadge,
  inputClass, labelClass, primaryButtonClass, secondaryButtonClass,
} from "@/admin/enquiry-ui";
import { followUpLabel, formatDateOnly, formatDateTime, fromDateTimeInput, isOverdue, toDateTimeInput } from "@/admin/format";
import { ENQUIRY_SOURCES, ENQUIRY_STATUSES, ENQUIRY_TYPES, type AuditEntry, type Enquiry, type EnquiryStatus, type Interaction } from "@/admin/types";
import AddInteractionForm from "@/admin/enquiries/AddInteractionForm";
import InteractionTimeline from "@/admin/enquiries/InteractionTimeline";
import QuotationHistory from "@/admin/enquiries/QuotationHistory";
import AuditTrail from "@/admin/enquiries/AuditTrail";
import { useToast } from "@/hooks/use-toast";

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <label className={labelClass}>{label}</label>
      {children}
    </div>
  );
}

function Meta({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">{label}</p>
      <p className="mt-0.5 text-sm font-medium text-slate-800">{value}</p>
    </div>
  );
}

function waLink(value: string | null) {
  if (!value) return null;
  let digits = value.replace(/[^0-9]/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = `44${digits.slice(1)}`;
  return `https://wa.me/${digits}`;
}

type Draft = {
  customer_name: string;
  phone: string;
  whatsapp_number: string;
  email: string;
  enquiry_type: Enquiry["enquiry_type"];
  source: Enquiry["source"];
  departure_location: string;
  destination: string;
  departure_date: string;
  return_date: string;
  travellers: string;
  requirements: string;
  initial_message: string;
};

function toDraft(enquiry: Enquiry): Draft {
  return {
    customer_name: enquiry.customer_name,
    phone: enquiry.phone,
    whatsapp_number: enquiry.whatsapp_number ?? "",
    email: enquiry.email ?? "",
    enquiry_type: enquiry.enquiry_type,
    source: enquiry.source,
    departure_location: enquiry.departure_location ?? "",
    destination: enquiry.destination ?? "",
    departure_date: enquiry.departure_date ?? "",
    return_date: enquiry.return_date ?? "",
    travellers: enquiry.travellers ? String(enquiry.travellers) : "",
    requirements: enquiry.requirements ?? "",
    initial_message: enquiry.initial_message ?? "",
  };
}

export default function EnquiryDetailPage({ params }: { params: { id: string } }) {
  const { token, staff, agents, isAdmin } = useAdmin();
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const [enquiry, setEnquiry] = useState<Enquiry | null>(null);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [duplicateOf, setDuplicateOf] = useState<Enquiry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);

  const [statusDraft, setStatusDraft] = useState<EnquiryStatus>("New");
  const [statusOutcome, setStatusOutcome] = useState("");
  const [followUpDraft, setFollowUpDraft] = useState("");
  const [agentDraft, setAgentDraft] = useState("");

  const load = useCallback(async () => {
    if (!token || !params.id) return;
    setLoading(true);
    try {
      const record = await getEnquiry(token, params.id);
      const [history, trail] = await Promise.all([
        listInteractions(token, params.id),
        listAudit(token, params.id),
      ]);
      setEnquiry(record);
      setInteractions(history ?? []);
      setAudit(trail ?? []);
      setStatusDraft(record.status);
      setStatusOutcome(record.status_outcome ?? "");
      setFollowUpDraft(toDateTimeInput(record.next_follow_up_at));
      setAgentDraft(record.assigned_agent_id ?? "");
      setError("");
      if (record.duplicate_of) {
        try {
          setDuplicateOf(await getEnquiry(token, record.duplicate_of));
        } catch {
          setDuplicateOf(null);
        }
      } else {
        setDuplicateOf(null);
      }
    } catch (e) {
      setError(errorMessage(e, "Could not load this enquiry."));
    } finally {
      setLoading(false);
    }
  }, [params.id, token]);

  useEffect(() => { void load(); }, [load]);

  const staffName = useCallback(
    (id: string | null) => (id ? agents.find(member => member.user_id === id)?.full_name ?? "Another agent" : "Unassigned"),
    [agents],
  );

  const openEditor = () => {
    if (!enquiry) return;
    setDraft(toDraft(enquiry));
    setEditing(true);
  };

  async function saveDetails() {
    if (!enquiry || !draft) return;
    setError("");
    if (!draft.customer_name.trim()) { setError("The customer's name cannot be empty."); return; }
    const digits = draft.phone.replace(/[^0-9]/g, "");
    if (digits.length < 7 || digits.length > 15) { setError("Enter a contact number with a valid length."); return; }
    if (draft.departure_date && draft.return_date && draft.return_date < draft.departure_date) {
      setError("The return date must be on or after the departure date.");
      return;
    }
    setBusy(true);
    try {
      await updateEnquiry(token, enquiry.id, {
        customer_name: draft.customer_name.trim(),
        phone: draft.phone.trim(),
        whatsapp_number: draft.whatsapp_number.trim() || null,
        email: draft.email.trim() || null,
        enquiry_type: draft.enquiry_type,
        source: draft.source,
        departure_location: draft.departure_location.trim() || null,
        destination: draft.destination.trim() || null,
        departure_date: draft.departure_date || null,
        return_date: draft.return_date || null,
        travellers: draft.travellers.trim() ? Number(draft.travellers) : null,
        requirements: draft.requirements.trim() || null,
        initial_message: draft.initial_message.trim() || null,
      });
      setEditing(false);
      setNotice("Customer details updated. The change is recorded in the audit trail.");
      await load();
    } catch (e) {
      setError(errorMessage(e, "Could not save the customer details."));
    } finally {
      setBusy(false);
    }
  }

  async function saveStatus() {
    if (!enquiry) return;
    setBusy(true); setError("");
    try {
      await updateEnquiry(token, enquiry.id, { status: statusDraft, status_outcome: statusOutcome.trim() || null });
      setNotice(`Status updated to ${statusDraft}.`);
      await load();
    } catch (e) {
      setError(errorMessage(e, "Could not update the status."));
    } finally { setBusy(false); }
  }

  async function saveFollowUp(nextValue: string | null) {
    if (!enquiry) return;
    setBusy(true); setError("");
    try {
      await updateEnquiry(token, enquiry.id, { next_follow_up_at: nextValue });
      setNotice(
        nextValue
          ? "Follow-up scheduled."
          : `Follow-up marked complete and recorded against ${staff?.full_name ?? "your account"}.`,
      );
      await load();
    } catch (e) {
      setError(errorMessage(e, "Could not update the follow-up."));
    } finally { setBusy(false); }
  }

  async function saveAgent() {
    if (!enquiry) return;
    setBusy(true); setError("");
    try {
      await updateEnquiry(token, enquiry.id, { assigned_agent_id: agentDraft || null });
      setNotice("Enquiry reassigned.");
      await load();
    } catch (e) {
      setError(errorMessage(e, "Could not reassign the enquiry."));
    } finally { setBusy(false); }
  }

  async function removeEnquiry() {
    if (!enquiry) return;
    if (!window.confirm(`Permanently delete ${enquiry.reference} and its interaction history?`)) return;
    setBusy(true); setError("");
    try {
      await deleteEnquiry(token, enquiry.id);
      toast({ title: "Enquiry deleted", description: enquiry.reference });
      navigate("/admin/enquiries");
    } catch (e) {
      setError(errorMessage(e, "Could not delete the enquiry."));
      setBusy(false);
    }
  }

  const quotes = useMemo(() => interactions.filter(item => item.quoted_price !== null || item.agreed_price !== null || item.internal_cost !== null), [interactions]);

  if (loading && !enquiry) {
    return <LoadingBlock label="Loading enquiry…" />;
  }

  if (!enquiry) {
    return (
      <div>
        <ErrorBanner message={error || "This enquiry could not be found."} />
        <Link href="/admin/enquiries" className={secondaryButtonClass}><ArrowLeft className="h-4 w-4" /> Back to enquiries</Link>
      </div>
    );
  }

  const whatsapp = waLink(enquiry.whatsapp_number || enquiry.phone);
  const tel = enquiry.phone.replace(/[^0-9+]/g, "");

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin/enquiries" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to enquiries
        </Link>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void load()} className={secondaryButtonClass} disabled={loading || busy}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
          {isAdmin && (
            <button type="button" onClick={() => void removeEnquiry()} className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50">
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          )}
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError("")} />
      <SuccessBanner message={notice} onDismiss={() => setNotice("")} />

      {enquiry.possible_duplicate && (
        <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" /> Possible duplicate enquiry</p>
          <p className="mt-1 leading-6">
            The same number submitted a matching {enquiry.enquiry_type} enquiry recently
            {duplicateOf ? <> — compare with <Link href={`/admin/enquiries/${duplicateOf.id}`} className="font-semibold underline">{duplicateOf.reference}</Link></> : null}.
            Nothing has been merged automatically; review both records before deciding.
          </p>
        </div>
      )}

      <section className="mb-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="bg-gradient-to-br from-[#102c23] to-emerald-950 px-5 py-5 text-white sm:px-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-white/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-amber-200">{enquiry.reference}</span>
            <TypeBadge type={enquiry.enquiry_type} />
            <StatusBadge status={enquiry.status} />
            <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-100">
              {enquiry.source}
            </span>
          </div>
          <h1 className="mt-3 font-heading text-2xl font-semibold sm:text-3xl">{enquiry.customer_name}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <a href={`tel:${tel}`} className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 hover:bg-white/20">
              <Phone className="h-3.5 w-3.5 text-amber-300" /> {enquiry.phone}
            </a>
            {whatsapp && (
              <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 hover:bg-white/20">
                <MessageCircle className="h-3.5 w-3.5 text-emerald-300" /> WhatsApp
              </a>
            )}
            {enquiry.email && (
              <a href={`mailto:${enquiry.email}`} className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 hover:bg-white/20">
                <Mail className="h-3.5 w-3.5 text-emerald-300" /> {enquiry.email}
              </a>
            )}
          </div>
        </div>
        <div className="grid gap-4 px-5 py-4 sm:grid-cols-3 sm:px-7 lg:grid-cols-6">
          <Meta label="Assigned agent" value={<span className="inline-flex items-center gap-1"><UserRound className="h-3.5 w-3.5 text-slate-400" />{staffName(enquiry.assigned_agent_id)}</span>} />
          <Meta label="Created by" value={staffName(enquiry.created_by)} />
          <Meta label="Received" value={formatDateTime(enquiry.date_received)} />
          <Meta label="Last interaction" value={formatDateTime(enquiry.last_interaction_at)} />
          <Meta label="Travellers" value={enquiry.travellers ?? "—"} />
          <Meta
            label="Follow-up"
            value={
              enquiry.next_follow_up_at ? (
                <span className={isOverdue(enquiry.next_follow_up_at) ? "text-rose-700" : "text-slate-800"}>
                  {formatDateTime(enquiry.next_follow_up_at)} · {followUpLabel(enquiry.next_follow_up_at)}
                </span>
              ) : "Not scheduled"
            }
          />
        </div>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <SectionCard
            title="Customer details"
            description="Travel requirements and the original enquiry."
            action={
              editing ? (
                <div className="flex gap-2">
                  <button type="button" onClick={() => { setEditing(false); setDraft(null); }} className={secondaryButtonClass}>
                    <X className="h-4 w-4" /> Cancel
                  </button>
                  <button type="button" onClick={() => void saveDetails()} disabled={busy} className={primaryButtonClass}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
                  </button>
                </div>
              ) : (
                <button type="button" onClick={openEditor} className={secondaryButtonClass}>
                  <Pencil className="h-4 w-4" /> Edit details
                </button>
              )
            }
          >
            {editing && draft ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" wide>
                  <input className={inputClass} value={draft.customer_name} onChange={event => setDraft({ ...draft, customer_name: event.target.value })} />
                </Field>
                <Field label="Phone number">
                  <input className={inputClass} value={draft.phone} onChange={event => setDraft({ ...draft, phone: event.target.value })} />
                </Field>
                <Field label="WhatsApp number">
                  <input className={inputClass} value={draft.whatsapp_number} onChange={event => setDraft({ ...draft, whatsapp_number: event.target.value })} />
                </Field>
                <Field label="Email">
                  <input type="email" className={inputClass} value={draft.email} onChange={event => setDraft({ ...draft, email: event.target.value })} />
                </Field>
                <Field label="Enquiry type">
                  <select className={inputClass} value={draft.enquiry_type} onChange={event => setDraft({ ...draft, enquiry_type: event.target.value as Draft["enquiry_type"] })}>
                    {ENQUIRY_TYPES.map(value => <option key={value} value={value}>{value}</option>)}
                  </select>
                </Field>
                <Field label="Source">
                  <select className={inputClass} value={draft.source} onChange={event => setDraft({ ...draft, source: event.target.value as Draft["source"] })}>
                    {ENQUIRY_SOURCES.map(value => <option key={value} value={value}>{value}</option>)}
                  </select>
                </Field>
                <Field label="Departure location">
                  <input className={inputClass} value={draft.departure_location} onChange={event => setDraft({ ...draft, departure_location: event.target.value })} />
                </Field>
                <Field label="Destination">
                  <input className={inputClass} value={draft.destination} onChange={event => setDraft({ ...draft, destination: event.target.value })} />
                </Field>
                <Field label="Departure date">
                  <input type="date" className={inputClass} value={draft.departure_date} onChange={event => setDraft({ ...draft, departure_date: event.target.value })} />
                </Field>
                <Field label="Return date">
                  <input type="date" className={inputClass} value={draft.return_date} min={draft.departure_date || undefined} onChange={event => setDraft({ ...draft, return_date: event.target.value })} />
                </Field>
                <Field label="Travellers">
                  <input type="number" min={1} className={inputClass} value={draft.travellers} onChange={event => setDraft({ ...draft, travellers: event.target.value })} />
                </Field>
                <Field label="Additional requirements" wide>
                  <textarea className={`${inputClass} min-h-[70px]`} value={draft.requirements} onChange={event => setDraft({ ...draft, requirements: event.target.value })} />
                </Field>
                <Field label="Initial customer message" wide>
                  <textarea className={`${inputClass} min-h-[90px]`} value={draft.initial_message} onChange={event => setDraft({ ...draft, initial_message: event.target.value })} />
                </Field>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <Meta label="Phone" value={enquiry.phone} />
                <Meta label="WhatsApp" value={enquiry.whatsapp_number || "Same as phone"} />
                <Meta label="Email" value={enquiry.email || "Not provided"} />
                <Meta label="Enquiry type" value={enquiry.enquiry_type} />
                <Meta label="Departure location" value={enquiry.departure_location || "Not specified"} />
                <Meta label="Destination" value={enquiry.destination || "Not specified"} />
                <Meta label="Departure date" value={enquiry.departure_date ? formatDateOnly(enquiry.departure_date) : "Not specified"} />
                <Meta label="Return date" value={enquiry.return_date ? formatDateOnly(enquiry.return_date) : "Not specified"} />
                <Meta label="Travellers" value={enquiry.travellers ?? "Not specified"} />
                <div className="sm:col-span-2">
                  <Meta label="Additional requirements" value={<span className="whitespace-pre-line font-normal text-slate-700">{enquiry.requirements || "None recorded"}</span>} />
                </div>
                <div className="sm:col-span-2">
                  <Meta label="Initial customer message" value={<span className="whitespace-pre-line font-normal text-slate-700">{enquiry.initial_message || "None recorded"}</span>} />
                </div>
              </div>
            )}
          </SectionCard>

          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="font-heading text-lg font-semibold">Interaction history</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {interactions.length} recorded · newest first · earlier entries cannot be edited
                </p>
              </div>
            </div>
            <div className="px-5 py-4">
              <InteractionTimeline interactions={interactions} />
              <div className="mt-4">
                <AddInteractionForm
                  token={token}
                  enquiryId={enquiry.id}
                  staff={staff}
                  agents={agents}
                  isAdmin={isAdmin}
                  onAdded={load}
                />
              </div>
            </div>
          </section>

          <SectionCard title="Costing and quotation history" description="Internal costs and profit are staff-only.">
            <QuotationHistory interactions={quotes} />
          </SectionCard>

          <SectionCard title="Audit trail" description="Who did what, and when.">
            <AuditTrail entries={audit} />
          </SectionCard>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-24">
          <SectionCard title="Status">
            <label className={labelClass}>Current status</label>
            <select className={inputClass} value={statusDraft} onChange={event => setStatusDraft(event.target.value as EnquiryStatus)}>
              {ENQUIRY_STATUSES.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
            {(statusDraft === "Confirmed" || statusDraft === "Lost") && (
              <div className="mt-3">
                <label className={labelClass}>{statusDraft === "Confirmed" ? "Booking / confirmation notes" : "Reason the enquiry was lost"}</label>
                <textarea
                  className={`${inputClass} min-h-[70px]`}
                  value={statusOutcome}
                  onChange={event => setStatusOutcome(event.target.value)}
                  placeholder={statusDraft === "Confirmed" ? "e.g. Deposit taken, booking reference issued." : "e.g. Customer booked with another agency."}
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => void saveStatus()}
              disabled={busy || (statusDraft === enquiry.status && statusOutcome === (enquiry.status_outcome ?? ""))}
              className={`${primaryButtonClass} mt-3 w-full`}
            >
              <Check className="h-4 w-4" /> Update status
            </button>
            {enquiry.status_outcome && statusDraft === enquiry.status && (
              <p className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{enquiry.status_outcome}</p>
            )}
          </SectionCard>

          <SectionCard title="Assignment">
            <p className="text-xs text-slate-500">Assigned to</p>
            <p className="mt-0.5 text-sm font-semibold text-slate-900">{staffName(enquiry.assigned_agent_id)}</p>
            <p className="mt-2 text-xs text-slate-500">Created by {staffName(enquiry.created_by)}</p>
            {isAdmin ? (
              <>
                <label className={`${labelClass} mt-3`}>Reassign to</label>
                <select className={inputClass} value={agentDraft} onChange={event => setAgentDraft(event.target.value)}>
                  <option value="">Unassigned</option>
                  {agents.map(member => (
                    <option key={member.user_id} value={member.user_id}>{member.full_name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void saveAgent()}
                  disabled={busy || agentDraft === (enquiry.assigned_agent_id ?? "")}
                  className={`${secondaryButtonClass} mt-2 w-full`}
                >
                  Save assignment
                </button>
              </>
            ) : (
              <p className="mt-3 rounded-lg bg-slate-50 p-2 text-[11px] leading-5 text-slate-500">
                Only administrators can reassign an enquiry. The agent who dealt with each interaction is recorded on that
                interaction.
              </p>
            )}
          </SectionCard>

          <SectionCard title="Follow-up">
            <label className={labelClass}>Next follow-up</label>
            <input type="datetime-local" className={inputClass} value={followUpDraft} onChange={event => setFollowUpDraft(event.target.value)} />
            {enquiry.next_follow_up_at && (
              <p className={`mt-2 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold ${isOverdue(enquiry.next_follow_up_at) ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`}>
                <CalendarClock className="h-3 w-3" /> {followUpLabel(enquiry.next_follow_up_at)}
              </p>
            )}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => void saveFollowUp(fromDateTimeInput(followUpDraft))}
                disabled={busy}
                className={`${primaryButtonClass} flex-1`}
              >
                Save
              </button>
              {enquiry.next_follow_up_at && (
                <button
                  type="button"
                  onClick={() => { setFollowUpDraft(""); void saveFollowUp(null); }}
                  disabled={busy}
                  className={secondaryButtonClass}
                >
                  Mark complete
                </button>
              )}
            </div>
            <p className="mt-2 text-[11px] leading-5 text-slate-500">
              Completing a follow-up records it in the audit trail against your signed-in account
              {staff?.full_name ? ` (${staff.full_name})` : ""}. It also appears on the enquiry dashboard.
            </p>
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
