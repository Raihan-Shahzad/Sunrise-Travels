import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { ArrowLeft, Loader2, Save, ShieldCheck, Sparkles } from "lucide-react";
import { useAdmin } from "@/admin/AdminProvider";
import { errorMessage } from "@/admin/api";
import { createEnquiry } from "@/admin/enquiries";
import {
  ErrorBanner, SectionCard, inputClass, labelClass, primaryButtonClass, secondaryButtonClass,
} from "@/admin/enquiry-ui";
import { toDateTimeInput } from "@/admin/format";
import {
  ENQUIRY_SOURCES, ENQUIRY_STATUSES, ENQUIRY_TYPES,
  type NewEnquiryValues,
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

export default function NewEnquiryPage() {
  const { token, staff, agents, isAdmin } = useAdmin();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [values, setValues] = useState<NewEnquiryValues>(() => ({
    customer_name: "",
    phone: "",
    whatsapp_number: "",
    email: "",
    enquiry_type: "Umrah",
    source: "In Person",
    departure_location: "",
    destination: "",
    departure_date: "",
    return_date: "",
    travellers: "1",
    requirements: "",
    initial_message: "",
    assigned_agent_id: staff?.user_id ?? "",
    date_received: toDateTimeInput(new Date()),
    status: "New",
  }));

  function update<K extends keyof NewEnquiryValues>(key: K, value: NewEnquiryValues[K]) {
    setValues(current => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!values.customer_name.trim()) {
      setError("Enter the customer's full name.");
      return;
    }
    const digits = values.phone.replace(/[^0-9]/g, "");
    if (digits.length < 7 || digits.length > 15) {
      setError("Enter a contact number with a valid length for the country.");
      return;
    }
    if (values.departure_date && values.return_date && values.return_date < values.departure_date) {
      setError("The return date must be on or after the departure date.");
      return;
    }
    setSaving(true);
    try {
      const created = await createEnquiry(token, values);
      toast({ title: "Enquiry created", description: `${created.reference} · ${created.customer_name}` });
      navigate(`/admin/enquiries/${created.id}`);
    } catch (e) {
      setError(errorMessage(e, "Could not create the enquiry."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="mb-6">
        <Link href="/admin/enquiries" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-900">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to enquiries
        </Link>
        <h1 className="mt-2 font-heading text-3xl font-semibold sm:text-4xl">New enquiry</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">
          Use this for a phone call, a walk-in customer, a direct WhatsApp message or any other enquiry that did not come
          through the website.
        </p>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError("")} />

      <form onSubmit={handleSubmit} className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <SectionCard title="Customer information" description="Who is the enquiry for?">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name *" wide>
                <input
                  required
                  className={inputClass}
                  value={values.customer_name}
                  onChange={event => update("customer_name", event.target.value)}
                  placeholder="e.g. Mohammed Patel"
                  autoComplete="name"
                />
              </Field>
              <Field label="Phone number *">
                <input
                  required
                  className={inputClass}
                  value={values.phone}
                  onChange={event => update("phone", event.target.value)}
                  placeholder="e.g. 07777 123456"
                  inputMode="tel"
                  autoComplete="tel"
                />
              </Field>
              <Field label="WhatsApp number (optional)" hint="Leave blank if it is the same as the phone number.">
                <input
                  className={inputClass}
                  value={values.whatsapp_number}
                  onChange={event => update("whatsapp_number", event.target.value)}
                  placeholder="e.g. 07777 123456"
                  inputMode="tel"
                />
              </Field>
              <Field label="Email address (optional)" wide>
                <input
                  type="email"
                  className={inputClass}
                  value={values.email}
                  onChange={event => update("email", event.target.value)}
                  placeholder="e.g. name@example.com"
                  autoComplete="email"
                />
              </Field>
            </div>
          </SectionCard>

          <SectionCard title="Enquiry information" description="What has the customer asked for?">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Enquiry type *">
                <select className={inputClass} value={values.enquiry_type} onChange={event => update("enquiry_type", event.target.value as NewEnquiryValues["enquiry_type"])}>
                  {ENQUIRY_TYPES.map(value => <option key={value} value={value}>{value}</option>)}
                </select>
              </Field>
              <Field label="Source *">
                <select className={inputClass} value={values.source} onChange={event => update("source", event.target.value as NewEnquiryValues["source"])}>
                  {ENQUIRY_SOURCES.map(value => <option key={value} value={value}>{value}</option>)}
                </select>
              </Field>
              <Field label="Departure location">
                <input className={inputClass} value={values.departure_location} onChange={event => update("departure_location", event.target.value)} placeholder="e.g. London Heathrow" />
              </Field>
              <Field label="Destination">
                <input className={inputClass} value={values.destination} onChange={event => update("destination", event.target.value)} placeholder="e.g. Jeddah / Makkah" />
              </Field>
              <Field label="Departure date">
                <input type="date" className={inputClass} value={values.departure_date} onChange={event => update("departure_date", event.target.value)} />
              </Field>
              <Field label="Return date">
                <input type="date" className={inputClass} value={values.return_date} min={values.departure_date || undefined} onChange={event => update("return_date", event.target.value)} />
              </Field>
              <Field label="Number of travellers">
                <input type="number" min={1} className={inputClass} value={values.travellers} onChange={event => update("travellers", event.target.value)} />
              </Field>
              <Field label="Initial status">
                <select className={inputClass} value={values.status} onChange={event => update("status", event.target.value as NewEnquiryValues["status"])}>
                  {ENQUIRY_STATUSES.map(value => <option key={value} value={value}>{value}</option>)}
                </select>
              </Field>
              <Field label="Additional requirements" wide>
                <textarea
                  className={`${inputClass} min-h-[80px]`}
                  value={values.requirements}
                  onChange={event => update("requirements", event.target.value)}
                  placeholder="Hotel preference, room type, wheelchair access, dietary needs…"
                />
              </Field>
              <Field label="Initial customer message or enquiry description" wide>
                <textarea
                  className={`${inputClass} min-h-[110px]`}
                  value={values.initial_message}
                  onChange={event => update("initial_message", event.target.value)}
                  placeholder="What did the customer ask for in their own words?"
                />
              </Field>
            </div>
          </SectionCard>

          <SectionCard title="Assignment" description="Who is dealing with this enquiry?">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Assigned agent"
                hint={isAdmin ? "Administrators can reassign this later." : "New enquiries are assigned to your account automatically."}
              >
                {isAdmin ? (
                  <select className={inputClass} value={values.assigned_agent_id} onChange={event => update("assigned_agent_id", event.target.value)}>
                    <option value="">Unassigned</option>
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
              <Field label="Date received">
                <input
                  type="datetime-local"
                  className={inputClass}
                  value={values.date_received}
                  onChange={event => update("date_received", event.target.value)}
                />
              </Field>
            </div>
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-800" />
              Created by <strong className="font-semibold">{staff?.full_name ?? "your account"}</strong> — recorded automatically from
              your signed-in account.
            </p>
          </SectionCard>

          <div className="flex flex-col-reverse justify-end gap-3 sm:flex-row">
            <Link href="/admin/enquiries" className={secondaryButtonClass}>Cancel</Link>
            <button type="submit" disabled={saving} className={primaryButtonClass}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {saving ? "Saving…" : "Create enquiry"}
            </button>
          </div>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-24">
          <section className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-5">
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.16em] text-emerald-800">
              <Sparkles className="h-4 w-4" /> Good to know
            </p>
            <ul className="mt-3 space-y-2.5 text-xs leading-5 text-slate-600">
              <li>• A unique reference number is created automatically.</li>
              <li>• Only the name and phone number are required — you can add the rest later.</li>
              <li>• Interactions and quotations you add are kept permanently in the record.</li>
              <li>• Internal costs are never shown in customer messages.</li>
            </ul>
          </section>
          <section className="rounded-2xl border border-slate-200 bg-white p-5 text-xs leading-5 text-slate-500">
            <p className="font-semibold text-slate-700">Website enquiries</p>
            <p className="mt-1">
              Enquiries submitted on the website are saved automatically with the source “Online” and appear here without any
              action from you.
            </p>
          </section>
        </aside>
      </form>
    </div>
  );
}
