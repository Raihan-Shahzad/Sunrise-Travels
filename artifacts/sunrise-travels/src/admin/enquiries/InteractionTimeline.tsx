import { CalendarClock, Mail, MessageCircle, Phone, Users, Video, MoreHorizontal } from "lucide-react";
import { EmptyState } from "@/admin/enquiry-ui";
import { formatAmount, formatWhen } from "@/admin/format";
import { methodLabel, type FollowUp, type Interaction, type InteractionMethod, type Quotation } from "@/admin/types";

const METHOD_ICON: Record<string, typeof Phone> = {
  Appointment: Users, "In Person": Users, "Phone Call": Phone, WhatsApp: MessageCircle, Email: Mail, "Video Call": Video, Other: MoreHorizontal,
};

export function MethodIcon({ method, className = "h-4 w-4" }: { method: InteractionMethod; className?: string }) {
  const Icon = METHOD_ICON[method] ?? MoreHorizontal;
  return <Icon className={className} />;
}

export function QuotationSummary({ quotation, cost }: { quotation: Quotation; cost?: number | null }) {
  const price = quotation.agreed_price ?? quotation.quoted_price;
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-sm">
      <p className="text-xs font-semibold text-slate-500">Quotation {quotation.quotation_no}</p>
      {quotation.details && <p className="mt-1 whitespace-pre-wrap text-slate-800">{quotation.details}</p>}
      <p className="mt-1 text-slate-700">
        {quotation.quoted_price !== null && <>Quoted <strong className="font-semibold text-slate-900">{formatAmount(quotation.quoted_price, quotation.currency)}</strong></>}
        {quotation.agreed_price !== null && <>{quotation.quoted_price !== null && " · "}Agreed <strong className="font-semibold text-emerald-800">{formatAmount(quotation.agreed_price, quotation.currency)}</strong></>}
        {cost !== undefined && cost !== null && price !== null && (
          <span className="text-xs text-slate-500"> · cost {formatAmount(cost, quotation.currency)}, profit {formatAmount(Number(price) - Number(cost), quotation.currency)}</span>
        )}
      </p>
      {quotation.enquiry_pnrs.length > 0 && (
        <p className="mt-1.5 flex flex-wrap gap-1.5">
          {quotation.enquiry_pnrs.map(pnr => (
            <span key={pnr.id} className="rounded-md bg-white px-1.5 py-0.5 font-mono text-xs text-slate-700 ring-1 ring-slate-200">{pnr.pnr}</span>
          ))}
        </p>
      )}
    </div>
  );
}

export default function InteractionTimeline({
  interactions, quotations, followUps, costs,
}: {
  interactions: Interaction[];
  quotations: Quotation[];
  followUps: FollowUp[];
  costs: Map<string, number>;
}) {
  if (!interactions.length) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white">
        <EmptyState title="No contact recorded yet" description="Record each call, message and appointment so everyone can see what has been said." />
      </div>
    );
  }
  return (
    <ol className="relative space-y-3 before:absolute before:bottom-4 before:left-[19px] before:top-4 before:w-px before:bg-slate-200">
      {interactions.map(item => {
        const quotes = quotations.filter(q => q.interaction_id === item.id);
        const planned = followUps.filter(f => f.interaction_id === item.id);
        const completed = followUps.filter(f => f.completion_interaction_id === item.id);
        return (
          <li key={item.id} className="relative flex gap-3">
            <span className="relative z-10 grid h-10 w-10 shrink-0 place-items-center rounded-full border border-slate-200 bg-white text-emerald-900">
              <MethodIcon method={item.method} />
            </span>
            <article className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
              <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <h3 className="text-sm font-semibold text-slate-900">
                  {methodLabel(item.method)} <span className="font-normal text-slate-500">#{item.interaction_no}</span>
                </h3>
                <p className="text-xs text-slate-500">{formatWhen(item.occurred_at)} · {item.agent_name}</p>
              </header>
              {completed.map(f => (
                <p key={f.id} className="mt-1 text-xs text-slate-500">Completed follow-up: {f.action}</p>
              ))}
              {item.discussion && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-800">{item.discussion}</p>}
              {item.customer_statement && (
                <p className="mt-2 whitespace-pre-wrap border-l-2 border-amber-300 pl-3 text-sm italic leading-6 text-slate-700">{item.customer_statement}</p>
              )}
              {item.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{item.notes}</p>}
              {(item.outcome || item.awaits_customer) && (
                <p className="mt-2 text-sm">
                  <span className="text-slate-500">Outcome: </span>
                  <span className="font-medium text-slate-900">{item.outcome || "—"}</span>
                  {item.awaits_customer && <span className="ml-2 text-xs text-slate-500">· waiting on the customer</span>}
                </p>
              )}
              {quotes.length > 0 && (
                <div className="mt-3 space-y-2">
                  {quotes.map(q => <QuotationSummary key={q.id} quotation={q} cost={costs.get(q.id)} />)}
                </div>
              )}
              {planned.map(f => (
                <p key={f.id} className="mt-3 flex items-center gap-1.5 text-xs text-slate-600">
                  <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                  Next: {f.action} · {formatWhen(f.due_at)} · {f.responsible_agent_name}
                  {f.status !== "open" && <span className="text-slate-400">({f.status === "done" ? "done" : "cancelled"})</span>}
                </p>
              ))}
            </article>
          </li>
        );
      })}
    </ol>
  );
}
