import { useState, type FormEvent, type ReactNode } from "react";
import { CalendarClock, Loader2, Plus, X } from "lucide-react";
import { errorMessage } from "@/admin/api";
import { addInteraction } from "@/admin/enquiries";
import { ErrorBanner, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from "@/admin/enquiry-ui";
import { toDateTimeInput } from "@/admin/format";
import {
  INTERACTION_METHODS,
  type NewInteractionValues,
  type StaffMember,
} from "@/admin/types";
import { useToast } from "@/hooks/use-toast";

function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <label className={labelClass}>{label}</label>
      {children}
      {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}

export default function AddInteractionForm({
  token,
  enquiryId,
  staff,
  agents,
  isAdmin,
  onAdded,
}: {
  token: string;
  enquiryId: string;
  staff: StaffMember | null;
  agents: StaffMember[];
  isAdmin: boolean;
  onAdded: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const empty = (): NewInteractionValues => ({
    occurred_at: toDateTimeInput(new Date()),
    agent_id: staff?.user_id ?? "",
    method: "Phone Call",
    customer_statement: "",
    discussion: "",
    quoted_price: "",
    internal_cost: "",
    agreed_price: "",
    price_notes: "",
    notes: "",
    outcome: "",
    next_follow_up_at: "",
  });

  const [values, setValues] = useState<NewInteractionValues>(empty);

  function update<K extends keyof NewInteractionValues>(key: K, value: NewInteractionValues[K]) {
    setValues(current => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!values.customer_statement.trim() && !values.discussion.trim() && !values.notes.trim()) {
      setError("Record at least what the customer said, what was discussed, or your notes.");
      return;
    }
    setSaving(true);
    try {
      const created = await addInteraction(token, enquiryId, values);
      toast({ title: `Interaction ${created.interaction_no} saved`, description: "The record has been added to the history." });
      setValues(empty());
      setOpen(false);
      await onAdded();
    } catch (e) {
      setError(errorMessage(e, "Could not save the interaction."));
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={primaryButtonClass}>
        <Plus className="h-4 w-4" /> Add Interaction
      </button>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-2xl border border-emerald-200 bg-emerald-50/30 p-4">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="font-heading text-base font-semibold text-slate-900">New interaction</h3>
          <p className="text-xs text-slate-500">Saved as a permanent record — earlier entries are never changed.</p>
        </div>
        <button type="button" onClick={() => { setOpen(false); setError(""); }} aria-label="Close" className="text-slate-400 hover:text-slate-700">
          <X className="h-4 w-4" />
        </button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError("")} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date and time">
          <input type="datetime-local" className={inputClass} value={values.occurred_at} onChange={event => update("occurred_at", event.target.value)} />
        </Field>
        <Field label="Dealt with by" hint={isAdmin ? "Administrators can record an interaction on behalf of another agent." : "Taken from your signed-in account."}>
          {isAdmin ? (
            <select className={inputClass} value={values.agent_id} onChange={event => update("agent_id", event.target.value)}>
              {agents.map(member => (
                <option key={member.user_id} value={member.user_id}>
                  {member.full_name}{member.user_id === staff?.user_id ? " (you)" : ""}
                </option>
              ))}
            </select>
          ) : (
            <input className={inputClass} value={staff?.full_name ?? "You"} readOnly disabled />
          )}
        </Field>
        <Field label="Method">
          <select className={inputClass} value={values.method} onChange={event => update("method", event.target.value as NewInteractionValues["method"])}>
            {INTERACTION_METHODS.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </Field>
        <Field label="Next follow-up (optional)">
          <input type="datetime-local" className={inputClass} value={values.next_follow_up_at} onChange={event => update("next_follow_up_at", event.target.value)} />
        </Field>
        <Field label="What the customer said" wide>
          <textarea
            className={`${inputClass} min-h-[70px]`}
            value={values.customer_statement}
            onChange={event => update("customer_statement", event.target.value)}
            placeholder="e.g. Customer requested an Umrah package for February for two adults."
          />
        </Field>
        <Field label="What was discussed" wide>
          <textarea
            className={`${inputClass} min-h-[70px]`}
            value={values.discussion}
            onChange={event => update("discussion", event.target.value)}
            placeholder="e.g. Explained the hotel upgrade and sent further details."
          />
        </Field>
        <Field label="Fare / package quoted (£)">
          <input type="number" min="0" step="0.01" className={inputClass} value={values.quoted_price} onChange={event => update("quoted_price", event.target.value)} placeholder="2400.00" />
        </Field>
        <Field label="Internal cost (£)" hint="Private to staff — never shown to the customer.">
          <input type="number" min="0" step="0.01" className={inputClass} value={values.internal_cost} onChange={event => update("internal_cost", event.target.value)} placeholder="2100.00" />
        </Field>
        <Field label="Agreed price (£)" hint="Only when the customer has agreed a price.">
          <input type="number" min="0" step="0.01" className={inputClass} value={values.agreed_price} onChange={event => update("agreed_price", event.target.value)} placeholder="2650.00" />
        </Field>
        <Field label="Price change notes">
          <input className={inputClass} value={values.price_notes} onChange={event => update("price_notes", event.target.value)} placeholder="e.g. Added 5-star hotel upgrade" />
        </Field>
        <Field label="Agent notes" wide>
          <textarea className={`${inputClass} min-h-[60px]`} value={values.notes} onChange={event => update("notes", event.target.value)} placeholder="Anything the team should know." />
        </Field>
        <Field label="Outcome" wide>
          <input className={inputClass} value={values.outcome} onChange={event => update("outcome", event.target.value)} placeholder="e.g. Follow-up required / Awaiting customer decision / Booking confirmed" />
        </Field>
      </div>

      <div className="mt-4 flex flex-col-reverse justify-end gap-2 sm:flex-row">
        <button type="button" onClick={() => { setOpen(false); setError(""); }} className={secondaryButtonClass}>Cancel</button>
        <button type="submit" disabled={saving} className={primaryButtonClass}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />}
          {saving ? "Saving…" : "Save interaction"}
        </button>
      </div>
    </form>
  );
}
