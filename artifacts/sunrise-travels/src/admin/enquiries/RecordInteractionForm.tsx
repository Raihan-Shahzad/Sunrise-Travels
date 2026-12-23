import { useState, type FormEvent, type ReactNode } from "react";
import { CalendarPlus, Loader2, Plus, ReceiptText, Trash2 } from "lucide-react";
import { useAdmin } from "@/admin/AdminProvider";
import { errorMessage } from "@/admin/api";
import { recordInteraction, type RecordedInteraction } from "@/admin/enquiries";
import { ErrorBanner, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/admin/enquiry-ui";
import { formatWhen, toDateTimeInput } from "@/admin/format";
import {
  CURRENCIES, INTERACTION_METHODS, NEXT_ACTIONS,
  type FollowUp, type FollowUpDraft, type InteractionDraft, type PnrDraft, type QuotationDraft,
} from "@/admin/types";

export const emptyPnr = (): PnrDraft => ({ pnr: "", airline: "", itinerary: "", quoted_price: "", notes: "" });

export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <label className={labelClass}>{label}</label>
      {children}
      {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}

function Toggle({ checked, onChange, icon, title, description }: {
  checked: boolean; onChange: (value: boolean) => void; icon: ReactNode; title: string; description: string;
}) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors ${checked ? "border-emerald-800/40 bg-emerald-50/50" : "border-slate-200 hover:bg-slate-50"}`}>
      <input type="checkbox" className="mt-1 h-4 w-4 accent-emerald-900" checked={checked} onChange={event => onChange(event.target.checked)} />
      <span className="text-slate-500">{icon}</span>
      <span>
        <span className="block text-sm font-semibold text-slate-900">{title}</span>
        <span className="block text-xs text-slate-500">{description}</span>
      </span>
    </label>
  );
}

const PRICE = /^\d+(\.\d{1,2})?$/;

export function PnrRows({ rows, onChange, currency }: { rows: PnrDraft[]; onChange: (rows: PnrDraft[]) => void; currency: string }) {
  const set = (index: number, key: keyof PnrDraft, value: string) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, [key]: key === "pnr" ? value.toUpperCase() : value } : row)));
  return (
    <div className="space-y-2">
      {rows.map((row, index) => (
        <div key={index} className="grid grid-cols-[minmax(0,1fr)_7rem_2.5rem] gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-[8rem_minmax(0,1fr)_8rem_2.5rem]">
          <input className={`${inputClass} order-1 font-mono uppercase sm:order-none`} value={row.pnr} onChange={event => set(index, "pnr", event.target.value)} placeholder="PNR" aria-label="PNR" maxLength={12} />
          <input className={`${inputClass} order-4 col-span-3 sm:order-none sm:col-span-1`} value={row.itinerary} onChange={event => set(index, "itinerary", event.target.value)} placeholder="Flights, e.g. SV116 LHR–JED 10 Feb" aria-label="Itinerary" />
          <input className={`${inputClass} order-2 sm:order-none`} value={row.quoted_price} onChange={event => set(index, "quoted_price", event.target.value)} placeholder={`Price (${currency})`} inputMode="decimal" aria-label="PNR price" />
          <button
            type="button"
            onClick={() => onChange(rows.length > 1 ? rows.filter((_, i) => i !== index) : [emptyPnr()])}
            className="order-3 grid h-10 w-10 place-items-center justify-self-end rounded-lg sm:order-none text-slate-400 hover:bg-rose-50 hover:text-rose-600"
            aria-label="Remove PNR"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <input className={`${inputClass} order-5 col-span-3 sm:order-none sm:col-span-2`} value={row.airline} onChange={event => set(index, "airline", event.target.value)} placeholder="Airline (optional)" aria-label="Airline" />
          <input className={`${inputClass} order-6 col-span-3 sm:order-none sm:col-span-2`} value={row.notes} onChange={event => set(index, "notes", event.target.value)} placeholder="Note (optional)" aria-label="PNR note" />
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, emptyPnr()])} className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900 hover:text-emerald-700">
        <Plus className="h-3.5 w-3.5" /> Add another PNR
      </button>
    </div>
  );
}

export function pnrProblem(rows: PnrDraft[]) {
  for (const row of rows) {
    const filled = row.itinerary || row.airline || row.quoted_price || row.notes;
    if (!row.pnr.trim() && filled) return "Enter the PNR for each flight option you have filled in.";
    if (row.pnr.trim() && !/^[A-Z0-9 ]{5,12}$/.test(row.pnr.trim())) return `“${row.pnr}” does not look like a PNR. Use letters and numbers only.`;
    if (row.quoted_price.trim() && !PRICE.test(row.quoted_price.trim())) return "Enter PNR prices as numbers, e.g. 650 or 650.50.";
  }
  return "";
}

export default function RecordInteractionForm({
  enquiryId,
  completes,
  onSaved,
  onCancel,
}: {
  enquiryId: string;
  completes: FollowUp | null;
  onSaved: (result: RecordedInteraction) => void;
  onCancel: () => void;
}) {
  const { token, staff, agents, canViewCosts } = useAdmin();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [interaction, setInteraction] = useState<InteractionDraft>({
    method: "Phone Call",
    occurred_at: toDateTimeInput(new Date()),
    discussion: "",
    customer_statement: "",
    outcome: "",
    awaits_customer: false,
  });
  const [withQuote, setWithQuote] = useState(false);
  const [quote, setQuote] = useState<QuotationDraft>({
    details: "", quoted_price: "", internal_cost: "", agreed_price: "", currency: "GBP", notes: "", quoted_at: "", pnrs: [emptyPnr()],
  });
  const [withFollowUp, setWithFollowUp] = useState(false);
  const [followUp, setFollowUp] = useState<FollowUpDraft>({
    due_at: toDateTimeInput(new Date(Date.now() + 2 * 86_400_000)),
    action: "Call customer",
    responsible_agent_id: staff?.user_id ?? "",
    notes: "",
  });

  const setI = <K extends keyof InteractionDraft>(key: K, value: InteractionDraft[K]) => setInteraction(c => ({ ...c, [key]: value }));
  const setQ = <K extends keyof QuotationDraft>(key: K, value: QuotationDraft[K]) => setQuote(c => ({ ...c, [key]: value }));
  const setF = <K extends keyof FollowUpDraft>(key: K, value: FollowUpDraft[K]) => setFollowUp(c => ({ ...c, [key]: value }));

  function problem() {
    if (!interaction.discussion.trim() && !interaction.customer_statement.trim() && !interaction.outcome.trim() && !withQuote) {
      return "Add a note about what was discussed.";
    }
    if (interaction.occurred_at && new Date(interaction.occurred_at).getTime() > Date.now() + 5 * 60_000) {
      return "The interaction cannot be in the future. Schedule a follow-up for planned contact.";
    }
    if (withQuote) {
      for (const [label, value] of [["quoted price", quote.quoted_price], ["agreed price", quote.agreed_price], ["internal cost", quote.internal_cost]]) {
        if (value.trim() && !PRICE.test(value.trim())) return `Enter the ${label} as a number, e.g. 2450 or 2450.50.`;
      }
      const pnrs = quote.pnrs.filter(row => row.pnr.trim());
      if (!quote.details.trim() && !quote.quoted_price.trim() && !quote.agreed_price.trim() && !pnrs.length) {
        return "Add the quotation details, a price or a PNR.";
      }
      const pnrIssue = pnrProblem(quote.pnrs);
      if (pnrIssue) return pnrIssue;
    }
    if (withFollowUp) {
      if (!followUp.due_at) return "Choose when the follow-up is due.";
      if (!followUp.responsible_agent_id) return "Choose who is responsible for the follow-up.";
    }
    return "";
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const issue = problem();
    if (issue) { setError(issue); return; }
    setSaving(true);
    setError("");
    try {
      const result = await recordInteraction(
        token, enquiryId, interaction,
        withQuote ? { ...quote, internal_cost: canViewCosts ? quote.internal_cost : "" } : null,
        withFollowUp ? followUp : null,
        completes?.id ?? null,
      );
      onSaved(result);
    } catch (e) {
      setError(errorMessage(e, "The interaction could not be saved."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-emerald-900/15 bg-white p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-heading text-lg font-semibold text-slate-900">Record an interaction</h3>
        <p className="text-xs text-slate-500">Handled by <span className="font-semibold text-slate-700">{staff?.full_name ?? "you"}</span></p>
      </div>

      {completes && (
        <p className="mb-4 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          Saving this completes the follow-up <strong className="font-semibold">{completes.action}</strong> due {formatWhen(completes.due_at)}.
        </p>
      )}
      <ErrorBanner message={error} onDismiss={() => setError("")} />

      <div className="space-y-4">
        <div>
          <span className={labelClass}>Type</span>
          <div className="flex flex-wrap gap-1.5">
            {INTERACTION_METHODS.map(method => (
              <button
                key={method}
                type="button"
                onClick={() => setI("method", method)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  interaction.method === method ? "border-emerald-900 bg-emerald-950 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {method}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="When">
            <input type="datetime-local" className={inputClass} value={interaction.occurred_at} max={toDateTimeInput(new Date())} onChange={event => setI("occurred_at", event.target.value)} />
          </Field>
          <Field label="Outcome">
            <input className={inputClass} value={interaction.outcome} onChange={event => setI("outcome", event.target.value)} placeholder="e.g. Interested, wants to check dates with family" />
          </Field>
          <Field label="What was discussed" wide>
            <textarea className={`${inputClass} min-h-[90px]`} value={interaction.discussion} onChange={event => setI("discussion", event.target.value)} placeholder="Options explained, questions answered, anything agreed…" />
          </Field>
          <Field label="Customer requirements or feedback" wide>
            <textarea className={`${inputClass} min-h-[64px]`} value={interaction.customer_statement} onChange={event => setI("customer_statement", event.target.value)} placeholder="What the customer asked for or said, in their words" />
          </Field>
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" className="h-4 w-4 accent-emerald-900" checked={interaction.awaits_customer} onChange={event => setI("awaits_customer", event.target.checked)} />
          We are waiting for the customer to get back to us
        </label>

        <Toggle
          checked={withQuote}
          onChange={setWithQuote}
          icon={<ReceiptText className="h-4 w-4" />}
          title="A quotation was given"
          description="Record the price and any PNRs quoted in this interaction."
        />
        {withQuote && (
          <div className="grid gap-4 rounded-xl bg-slate-50 p-3.5 sm:grid-cols-2">
            <Field label="Package or flight details" wide>
              <textarea className={`${inputClass} min-h-[64px]`} value={quote.details} onChange={event => setQ("details", event.target.value)} placeholder="e.g. 10 nights Makkah, 4 nights Madinah, 5-star, Saudia from Heathrow" />
            </Field>
            <Field label="Price quoted">
              <div className="flex gap-2">
                <select className={`${inputClass.replace("w-full ", "")} w-24 shrink-0`} value={quote.currency} onChange={event => setQ("currency", event.target.value)} aria-label="Currency">
                  {CURRENCIES.map(value => <option key={value}>{value}</option>)}
                </select>
                <input className={`${inputClass} min-w-0 flex-1`} value={quote.quoted_price} onChange={event => setQ("quoted_price", event.target.value)} inputMode="decimal" placeholder="0.00" />
              </div>
            </Field>
            <Field label="Agreed price" hint="If the customer agreed a price.">
              <input className={inputClass} value={quote.agreed_price} onChange={event => setQ("agreed_price", event.target.value)} inputMode="decimal" placeholder="0.00" />
            </Field>
            {canViewCosts && (
              <Field label="Internal cost" hint="Staff only. Never shown to customers.">
                <input className={inputClass} value={quote.internal_cost} onChange={event => setQ("internal_cost", event.target.value)} inputMode="decimal" placeholder="0.00" />
              </Field>
            )}
            <Field label="Quoted at" hint="Leave blank if it was during this interaction.">
              <input type="datetime-local" className={inputClass} value={quote.quoted_at} max={toDateTimeInput(new Date())} onChange={event => setQ("quoted_at", event.target.value)} />
            </Field>
            <Field label="Quotation notes" wide>
              <input className={inputClass} value={quote.notes} onChange={event => setQ("notes", event.target.value)} placeholder="e.g. Price held until Friday" />
            </Field>
            <div className="sm:col-span-2">
              <span className={labelClass}>Flight PNRs</span>
              <PnrRows rows={quote.pnrs} onChange={rows => setQ("pnrs", rows)} currency={quote.currency} />
            </div>
          </div>
        )}

        <Toggle
          checked={withFollowUp}
          onChange={setWithFollowUp}
          icon={<CalendarPlus className="h-4 w-4" />}
          title="Schedule the next follow-up"
          description="Who should contact the customer next, and when."
        />
        {withFollowUp && (
          <div className="grid gap-4 rounded-xl bg-slate-50 p-3.5 sm:grid-cols-2">
            <Field label="Next action">
              <select className={inputClass} value={followUp.action} onChange={event => setF("action", event.target.value as FollowUpDraft["action"])}>
                {NEXT_ACTIONS.map(value => <option key={value}>{value}</option>)}
              </select>
            </Field>
            <Field label="Due">
              <input type="datetime-local" className={inputClass} value={followUp.due_at} onChange={event => setF("due_at", event.target.value)} />
            </Field>
            <Field label="Responsible">
              <AgentSelect value={followUp.responsible_agent_id} onChange={value => setF("responsible_agent_id", value)} />
            </Field>
            <Field label="Note">
              <input className={inputClass} value={followUp.notes} onChange={event => setF("notes", event.target.value)} placeholder="Optional" />
            </Field>
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-col-reverse justify-end gap-2 sm:flex-row">
        <button type="button" onClick={onCancel} className={secondaryButtonClass}>Cancel</button>
        <button type="submit" disabled={saving} className={primaryButtonClass}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {saving ? "Saving…" : "Save interaction"}
        </button>
      </div>
    </form>
  );
}

export function AgentSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { agents, staff } = useAdmin();
  const list = agents.some(member => member.user_id === staff?.user_id) || !staff ? agents : [staff, ...agents];
  return (
    <select className={inputClass} value={value} onChange={event => onChange(event.target.value)}>
      <option value="" disabled>Choose an agent</option>
      {list.map(member => (
        <option key={member.user_id} value={member.user_id}>
          {member.full_name}{member.user_id === staff?.user_id ? " (you)" : ""}
        </option>
      ))}
    </select>
  );
}
