import { formatDateTime } from "@/admin/format";
import { AUDIT_LABEL, type AuditEntry } from "@/admin/types";

function describe(entry: AuditEntry) {
  const details = entry.details ?? {};
  const text = (key: string) => {
    const value = details[key];
    return typeof value === "string" || typeof value === "number" ? String(value) : "";
  };
  switch (entry.action) {
    case "status_changed": {
      const from = text("from");
      const to = text("to");
      const outcome = text("outcome");
      return `${from || "—"} → ${to || "—"}${outcome ? ` · ${outcome}` : ""}`;
    }
    case "reassigned":
      return `${text("from") || "Unassigned"} → ${text("to") || "Unassigned"}`;
    case "follow_up_set": {
      const to = text("to");
      return to ? `Set to ${formatDateTime(to)}` : "Follow-up cleared";
    }
    case "follow_up_completed": {
      const due = text("due_at");
      return due ? `Completed the follow-up due ${formatDateTime(due)}` : "Follow-up completed";
    }
    case "customer_details_updated": {
      const fields = Array.isArray(details.fields) ? (details.fields as string[]) : [];
      return fields.length ? `Changed: ${fields.join(", ").replace(/_/g, " ")}` : "";
    }
    case "interaction_added": {
      const number = text("interaction_no");
      const method = text("method");
      return [number && `Interaction ${number}`, method].filter(Boolean).join(" · ");
    }
    case "created": {
      const source = text("source");
      const reference = text("reference");
      return [reference, source && `Source: ${source}`].filter(Boolean).join(" · ");
    }
    default:
      return "";
  }
}

export default function AuditTrail({ entries }: { entries: AuditEntry[] }) {
  if (!entries.length) {
    return <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No recorded activity yet.</p>;
  }

  return (
    <ol className="space-y-3">
      {entries.map(entry => (
        <li key={entry.id} className="flex gap-3">
          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-slate-300" aria-hidden />
          <div className="min-w-0 flex-1 border-b border-slate-100 pb-3 last:border-0 last:pb-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-medium text-slate-800">{AUDIT_LABEL[entry.action] ?? entry.action.replace(/_/g, " ")}</p>
              <p className="text-[11px] text-slate-500">{formatDateTime(entry.created_at)}</p>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {entry.actor_name}
              {describe(entry) ? ` · ${describe(entry)}` : ""}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
