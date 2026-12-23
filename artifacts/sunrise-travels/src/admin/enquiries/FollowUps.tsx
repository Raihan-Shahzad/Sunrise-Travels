import { useState, type FormEvent } from "react";
import { CalendarPlus, Loader2 } from "lucide-react";
import { useAdmin } from "@/admin/AdminProvider";
import { errorMessage } from "@/admin/api";
import { changeFollowUp, createFollowUp, type FollowUpChange } from "@/admin/enquiries";
import {
  EmptyState, ErrorBanner, Modal, inputClass, primaryButtonClass, quietButtonClass, secondaryButtonClass,
} from "@/admin/enquiry-ui";
import { followUpLabel, formatWhen, isOverdue, toDateTimeInput } from "@/admin/format";
import { NEXT_ACTIONS, type FollowUp, type FollowUpDraft } from "@/admin/types";
import { AgentSelect, Field } from "./RecordInteractionForm";

type Pending = { followUp: FollowUp; kind: "reschedule" | "reassign" | "cancel" };

export function NewFollowUpForm({ enquiryId, onSaved, onCancel }: { enquiryId: string; onSaved: () => void; onCancel: () => void }) {
  const { token, staff } = useAdmin();
  const [draft, setDraft] = useState<FollowUpDraft>({
    due_at: toDateTimeInput(new Date(Date.now() + 86_400_000)),
    action: "Call customer",
    responsible_agent_id: staff?.user_id ?? "",
    notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof FollowUpDraft>(key: K, value: FollowUpDraft[K]) => setDraft(c => ({ ...c, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.due_at || !draft.responsible_agent_id) { setError("Choose when it is due and who is responsible."); return; }
    setSaving(true);
    try {
      await createFollowUp(token, enquiryId, draft);
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "The follow-up could not be saved."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="rounded-2xl border border-emerald-900/15 bg-white p-4 shadow-sm">
      <h3 className="mb-3 font-heading text-lg font-semibold text-slate-900">Schedule a follow-up</h3>
      <ErrorBanner message={error} onDismiss={() => setError("")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Next action">
          <select className={inputClass} value={draft.action} onChange={event => set("action", event.target.value as FollowUpDraft["action"])}>
            {NEXT_ACTIONS.map(value => <option key={value}>{value}</option>)}
          </select>
        </Field>
        <Field label="Due">
          <input type="datetime-local" className={inputClass} value={draft.due_at} onChange={event => set("due_at", event.target.value)} />
        </Field>
        <Field label="Responsible">
          <AgentSelect value={draft.responsible_agent_id} onChange={value => set("responsible_agent_id", value)} />
        </Field>
        <Field label="Note">
          <input className={inputClass} value={draft.notes} onChange={event => set("notes", event.target.value)} placeholder="Optional" />
        </Field>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={secondaryButtonClass}>Cancel</button>
        <button type="submit" disabled={saving} className={primaryButtonClass}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save follow-up
        </button>
      </div>
    </form>
  );
}

function ChangeDialog({ pending, onClose, onSaved }: { pending: Pending; onClose: () => void; onSaved: () => void }) {
  const { token } = useAdmin();
  const { followUp, kind } = pending;
  const [due, setDue] = useState(toDateTimeInput(followUp.due_at));
  const [agent, setAgent] = useState(followUp.responsible_agent_id ?? "");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const change: FollowUpChange =
      kind === "reschedule" ? { action: "reschedule", due_at: due }
      : kind === "reassign" ? { action: "reassign", responsible_agent_id: agent }
      : { action: "cancel", note };
    if (kind === "cancel" && !note.trim()) { setError("Add a reason."); return; }
    setSaving(true);
    try {
      await changeFollowUp(token, followUp.id, change);
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "The follow-up could not be changed."));
      setSaving(false);
    }
  }

  const title = kind === "reschedule" ? "Reschedule follow-up" : kind === "reassign" ? "Hand over follow-up" : "Cancel follow-up";
  return (
    <Modal title={title} description={`${followUp.action} · ${formatWhen(followUp.due_at)}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <ErrorBanner message={error} />
        {kind === "reschedule" && (
          <Field label="New date and time"><input type="datetime-local" className={inputClass} value={due} onChange={event => setDue(event.target.value)} /></Field>
        )}
        {kind === "reassign" && <Field label="Responsible"><AgentSelect value={agent} onChange={setAgent} /></Field>}
        {kind === "cancel" && (
          <Field label="Reason" hint="The follow-up stays in the history with this reason.">
            <input className={inputClass} value={note} onChange={event => setNote(event.target.value)} placeholder="e.g. Customer said they will call us" autoFocus />
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButtonClass}>Back</button>
          <button type="submit" disabled={saving} className={primaryButtonClass}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} {kind === "cancel" ? "Cancel follow-up" : "Save"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function OpenFollowUp({ followUp, onDone, onChange, readOnly }: {
  followUp: FollowUp;
  onDone: (followUp: FollowUp) => void;
  onChange: (pending: Pending) => void;
  readOnly: boolean;
}) {
  const overdue = isOverdue(followUp.due_at);
  return (
    <li className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-900">{followUp.action}</p>
          <p className={`text-xs ${overdue ? "font-semibold text-rose-600" : "text-slate-500"}`}>
            {formatWhen(followUp.due_at)} · {followUpLabel(followUp.due_at)}
          </p>
        </div>
        <p className="text-xs text-slate-500">Responsible: <span className="font-semibold text-slate-800">{followUp.responsible_agent_name}</span></p>
      </div>
      {followUp.notes && <p className="mt-1.5 text-sm text-slate-700">{followUp.notes}</p>}
      <p className="mt-1 text-[11px] text-slate-400">Set by {followUp.created_by_name}</p>
      {!readOnly && (
        <div className="mt-2.5 flex flex-wrap gap-1">
          <button type="button" onClick={() => onDone(followUp)} className={`${quietButtonClass} bg-emerald-50 text-emerald-900 hover:bg-emerald-100`}>Log contact &amp; complete</button>
          <button type="button" onClick={() => onChange({ followUp, kind: "reschedule" })} className={quietButtonClass}>Reschedule</button>
          <button type="button" onClick={() => onChange({ followUp, kind: "reassign" })} className={quietButtonClass}>Hand over</button>
          <button type="button" onClick={() => onChange({ followUp, kind: "cancel" })} className={quietButtonClass}>Cancel</button>
        </div>
      )}
    </li>
  );
}

export default function FollowUps({ enquiryId, followUps, readOnly, onComplete, onChanged }: {
  enquiryId: string;
  followUps: FollowUp[];
  readOnly: boolean;
  onComplete: (followUp: FollowUp) => void;
  onChanged: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const open = followUps.filter(f => f.status === "open");
  const finished = followUps.filter(f => f.status !== "open").sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""));

  return (
    <div className="space-y-4">
      {!readOnly && !adding && (
        <button type="button" onClick={() => setAdding(true)} className={secondaryButtonClass}>
          <CalendarPlus className="h-4 w-4" /> Schedule a follow-up
        </button>
      )}
      {adding && <NewFollowUpForm enquiryId={enquiryId} onCancel={() => setAdding(false)} onSaved={() => { setAdding(false); onChanged(); }} />}

      {open.length ? (
        <ul className="space-y-2">
          {open.map(f => <OpenFollowUp key={f.id} followUp={f} onDone={onComplete} onChange={setPending} readOnly={readOnly} />)}
        </ul>
      ) : (
        !adding && (
          <div className="rounded-2xl border border-slate-200 bg-white">
            <EmptyState title="Nothing scheduled" description="Schedule a follow-up so the customer is not forgotten." />
          </div>
        )
      )}

      {finished.length > 0 && (
        <details className="group rounded-2xl border border-slate-200 bg-white">
          <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-slate-700">
            Earlier follow-ups ({finished.length})
          </summary>
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {finished.map(f => (
              <li key={f.id} className="px-4 py-3 text-sm">
                <p className="text-slate-800">
                  <span className={f.status === "done" ? "text-emerald-800" : "text-slate-500"}>{f.status === "done" ? "Done" : "Cancelled"}</span>
                  {" · "}{f.action} · due {formatWhen(f.due_at)}
                </p>
                <p className="text-xs text-slate-500">
                  Responsible {f.responsible_agent_name}
                  {f.completed_by_name && <> · {f.status === "done" ? "completed" : "cancelled"} by {f.completed_by_name}, {formatWhen(f.completed_at)}</>}
                </p>
                {f.completion_outcome && <p className="mt-0.5 text-xs text-slate-600">{f.completion_outcome}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {pending && <ChangeDialog pending={pending} onClose={() => setPending(null)} onSaved={() => { setPending(null); onChanged(); }} />}
    </div>
  );
}
