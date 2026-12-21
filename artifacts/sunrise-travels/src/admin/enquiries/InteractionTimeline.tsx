import { CalendarClock, MessageSquare, Phone, UserRound } from "lucide-react";
import { formatDateTime, formatMoney, followUpLabel, isOverdue } from "@/admin/format";
import type { Interaction } from "@/admin/types";

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">{label}</p>
      <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700">{children}</p>
    </div>
  );
}

export default function InteractionTimeline({ interactions }: { interactions: Interaction[] }) {
  if (!interactions.length) {
    return (
      <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
        No interactions recorded yet. Use <strong className="font-semibold text-slate-700">+ Add Interaction</strong> to record the
        first conversation with this customer.
      </p>
    );
  }

  return (
    <ol className="space-y-4">
      {interactions.map((interaction, index) => {
        const newest = index === 0;
        return (
          <li key={interaction.id} className="relative pl-6">
            <span
              className={`absolute left-0 top-5 grid h-3 w-3 place-items-center rounded-full ring-4 ${
                newest ? "bg-emerald-700 ring-emerald-50" : "bg-slate-300 ring-white"
              }`}
              aria-hidden
            />
            <span className="absolute bottom-0 left-[5px] top-8 w-px bg-slate-200" aria-hidden />
            <article
              className={`rounded-2xl border p-4 shadow-sm transition-colors ${
                newest ? "border-emerald-200 bg-emerald-50/30" : "border-slate-200 bg-white"
              }`}
            >
              <header className="flex flex-wrap items-center gap-2">
                <h3 className="font-heading text-base font-semibold text-slate-900">
                  Interaction {interaction.interaction_no}
                </h3>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                  <MessageSquare className="h-3 w-3" /> {interaction.method}
                </span>
                {newest && (
                  <span className="rounded-full bg-emerald-900 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-200">
                    Latest
                  </span>
                )}
                <span className="ml-auto text-xs text-slate-500">{formatDateTime(interaction.occurred_at)}</span>
              </header>

              <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1"><UserRound className="h-3 w-3" /> {interaction.agent_name}</span>
                <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" /> {interaction.method}</span>
                {interaction.next_follow_up_at && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                      isOverdue(interaction.next_follow_up_at) ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"
                    }`}
                  >
                    <CalendarClock className="h-3 w-3" />
                    Follow-up {formatDateTime(interaction.next_follow_up_at)} · {followUpLabel(interaction.next_follow_up_at)}
                  </span>
                )}
              </p>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {interaction.customer_statement && <Detail label="What the customer said">{interaction.customer_statement}</Detail>}
                {interaction.discussion && <Detail label="What was discussed">{interaction.discussion}</Detail>}
                {interaction.notes && <Detail label="Agent notes">{interaction.notes}</Detail>}
                {interaction.outcome && <Detail label="Outcome">{interaction.outcome}</Detail>}
              </div>

              {(interaction.quoted_price !== null || interaction.internal_cost !== null || interaction.agreed_price !== null || interaction.price_notes) && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-[.14em] text-amber-800">Quotation at this point</p>
                  <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                    {interaction.quoted_price !== null && (
                      <p><span className="text-xs text-slate-500">Quoted </span><strong className="font-semibold text-slate-900">{formatMoney(interaction.quoted_price)}</strong></p>
                    )}
                    {interaction.agreed_price !== null && (
                      <p><span className="text-xs text-slate-500">Agreed </span><strong className="font-semibold text-slate-900">{formatMoney(interaction.agreed_price)}</strong></p>
                    )}
                    {interaction.internal_cost !== null && (
                      <p><span className="text-xs text-slate-500">Internal cost </span><strong className="font-semibold text-slate-900">{formatMoney(interaction.internal_cost)}</strong><span className="ml-1 text-[10px] font-semibold uppercase text-amber-700">staff only</span></p>
                    )}
                  </div>
                  {interaction.price_notes && <p className="mt-2 text-xs leading-5 text-slate-600">{interaction.price_notes}</p>}
                </div>
              )}
            </article>
          </li>
        );
      })}
    </ol>
  );
}
