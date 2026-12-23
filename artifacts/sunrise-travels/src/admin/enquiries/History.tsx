import { useState } from "react";
import { EmptyState, quietButtonClass } from "@/admin/enquiry-ui";
import { formatAmount, formatDateTime } from "@/admin/format";
import { AUDIT_LABEL, type AuditEntry } from "@/admin/types";

function text(value: unknown) {
  if (value === null || value === undefined || value === "") return "";
  if (Array.isArray(value)) return value.join(", ").replace(/_/g, " ");
  return String(value);
}

function describe(entry: AuditEntry) {
  const d = entry.details ?? {};
  const currency = text(d.currency) || "GBP";
  switch (entry.action) {
    case "created":
      return [d.source && `Source: ${text(d.source)}`, d.received_by && `Received by ${text(d.received_by)}`].filter(Boolean).join(" · ");
    case "interaction_added":
      return [text(d.method), d.outcome && `Outcome: ${text(d.outcome)}`].filter(Boolean).join(" · ");
    case "quotation_added":
      return [`Quotation ${text(d.quotation_no)}`, d.quoted_price != null && `quoted ${formatAmount(d.quoted_price as number, currency)}`, d.agreed_price != null && `agreed ${formatAmount(d.agreed_price as number, currency)}`].filter(Boolean).join(" · ");
    case "pnr_added":
      return [`PNR ${text(d.pnr)}`, d.airline && text(d.airline), d.quoted_price != null && formatAmount(d.quoted_price as number, currency), d.quotation_no && `on quotation ${text(d.quotation_no)}`].filter(Boolean).join(" · ");
    case "follow_up_created":
    case "follow_up_rescheduled":
    case "follow_up_reassigned":
      return [text(d.action), d.responsible && `responsible ${text(d.responsible)}`, d.due_at && `due ${formatDateTime(text(d.due_at))}`].filter(Boolean).join(" · ");
    case "follow_up_completed":
    case "follow_up_cancelled":
      return [text(d.action), text(d.outcome)].filter(Boolean).join(" · ");
    case "customer_details_updated":
      return d.fields ? `Changed: ${text(d.fields)}` : "";
    case "status_changed":
      return [text(d.from), text(d.to)].filter(Boolean).join(" → ");
    default:
      return text(d.note ?? d.reason ?? "");
  }
}

export default function History({ entries }: { entries: AuditEntry[] }) {
  const [oldestFirst, setOldestFirst] = useState(false);
  if (!entries.length) {
    return <div className="rounded-2xl border border-slate-200 bg-white"><EmptyState title="No history yet" description="Every change to this enquiry is recorded here." /></div>;
  }
  const rows = oldestFirst ? [...entries].reverse() : entries;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
        <p className="text-xs text-slate-500">{entries.length} entries · cannot be edited or removed</p>
        <button type="button" onClick={() => setOldestFirst(v => !v)} className={quietButtonClass}>{oldestFirst ? "Oldest first" : "Newest first"}</button>
      </div>
      <ol className="divide-y divide-slate-100">
        {rows.map(entry => {
          const detail = describe(entry);
          return (
            <li key={entry.id} className="grid gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm sm:grid-cols-[10.5rem_minmax(0,1fr)]">
              <time className="text-xs tabular-nums text-slate-500 sm:pt-0.5">{formatDateTime(entry.created_at)}</time>
              <div className="min-w-0">
                <p className="text-slate-900">
                  <span className="font-semibold">{AUDIT_LABEL[entry.action] ?? entry.action.replace(/_/g, " ")}</span>
                  <span className="text-slate-500"> · {entry.actor_name}</span>
                </p>
                {detail && <p className="break-words text-xs text-slate-600">{detail}</p>}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
