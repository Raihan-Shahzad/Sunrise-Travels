import { formatDateTime, formatMoney } from "@/admin/format";
import type { Interaction } from "@/admin/types";

export default function QuotationHistory({ interactions }: { interactions: Interaction[] }) {
  const priced = interactions
    .filter(item => item.quoted_price !== null || item.agreed_price !== null || item.internal_cost !== null)
    .sort((a, b) => a.interaction_no - b.interaction_no);

  if (!priced.length) {
    return (
      <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
        No quotations recorded yet. Add a fare when you record an interaction and it will appear here.
      </p>
    );
  }

  const latest = priced[priced.length - 1];
  const latestProfit =
    latest.internal_cost !== null && (latest.agreed_price ?? latest.quoted_price) !== null
      ? (latest.agreed_price ?? latest.quoted_price)! - latest.internal_cost
      : null;

  return (
    <div>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 p-3">
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">Latest quote</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{formatMoney(latest.agreed_price ?? latest.quoted_price)}</p>
          <p className="text-[11px] text-slate-500">Interaction {latest.interaction_no}</p>
        </div>
        <div className="rounded-xl border border-slate-200 p-3">
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">Internal cost</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{formatMoney(latest.internal_cost)}</p>
          <p className="text-[11px] text-slate-500">Staff only</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
          <p className="text-[10px] font-bold uppercase tracking-[.14em] text-amber-800">Estimated profit</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{formatMoney(latestProfit)}</p>
          <p className="text-[11px] text-slate-500">Agreed or quoted price minus cost</p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-[.14em] text-slate-500">
            <tr>
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Agent</th>
              <th className="px-3 py-2 text-right">Quoted</th>
              <th className="px-3 py-2 text-right">Agreed</th>
              <th className="px-3 py-2 text-right">Internal cost</th>
              <th className="px-3 py-2 text-right">Est. profit</th>
              <th className="px-3 py-2">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {priced.map(item => {
              const profit =
                item.internal_cost !== null && (item.agreed_price ?? item.quoted_price) !== null
                  ? (item.agreed_price ?? item.quoted_price)! - item.internal_cost
                  : null;
              return (
                <tr key={item.id} className="align-top">
                  <td className="px-3 py-2 font-mono text-xs text-slate-500">{item.interaction_no}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-slate-600">{formatDateTime(item.occurred_at)}</td>
                  <td className="px-3 py-2 text-xs text-slate-600">{item.agent_name}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{formatMoney(item.quoted_price)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{formatMoney(item.agreed_price)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-slate-500">{formatMoney(item.internal_cost)}</td>
                  <td className={`whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums ${profit !== null && profit < 0 ? "text-rose-700" : "text-emerald-800"}`}>
                    {formatMoney(profit)}
                  </td>
                  <td className="px-3 py-2 text-xs text-slate-600">{item.price_notes || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">
        Each row is the quotation at that moment. Later price changes never alter earlier entries.
      </p>
    </div>
  );
}
