import { useState, type FormEvent } from "react";
import { Loader2, Plus } from "lucide-react";
import { useAdmin } from "@/admin/AdminProvider";
import { errorMessage } from "@/admin/api";
import { addPnr } from "@/admin/enquiries";
import { EmptyState, ErrorBanner, primaryButtonClass, quietButtonClass, secondaryButtonClass } from "@/admin/enquiry-ui";
import { formatAmount, formatDateOnly, formatWhen } from "@/admin/format";
import { methodLabel, type Interaction, type PnrDraft, type Quotation } from "@/admin/types";
import { PnrRows, emptyPnr, pnrProblem } from "./RecordInteractionForm";

function AddPnr({ quotation, onSaved }: { quotation: Quotation; onSaved: () => void }) {
  const { token } = useAdmin();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<PnrDraft[]>([emptyPnr()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const filled = rows.filter(row => row.pnr.trim());
    const issue = pnrProblem(rows) || (filled.length ? "" : "Enter a PNR.");
    if (issue) { setError(issue); return; }
    setSaving(true);
    try {
      for (const row of filled) await addPnr(token, quotation.id, row);
      setRows([emptyPnr()]);
      setOpen(false);
      setError("");
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "The PNR could not be saved."));
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={quietButtonClass}>
        <Plus className="h-3.5 w-3.5" /> Add PNR
      </button>
    );
  }
  return (
    <form onSubmit={submit} className="mt-3 rounded-xl bg-slate-50 p-3">
      <ErrorBanner message={error} onDismiss={() => setError("")} />
      <PnrRows rows={rows} onChange={setRows} currency={quotation.currency} />
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className={secondaryButtonClass}>Cancel</button>
        <button type="submit" disabled={saving} className={primaryButtonClass}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save PNR
        </button>
      </div>
    </form>
  );
}

export default function QuotationHistory({
  quotations, interactions, costs, canViewCosts, readOnly, onChanged,
}: {
  quotations: Quotation[];
  interactions: Interaction[];
  costs: Map<string, number>;
  canViewCosts: boolean;
  readOnly: boolean;
  onChanged: () => void;
}) {
  if (!quotations.length) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white">
        <EmptyState title="No quotations yet" description="When you record an interaction, tick “A quotation was given” to add the price and PNRs." />
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {quotations.map(q => {
        const from = interactions.find(i => i.id === q.interaction_id);
        const cost = costs.get(q.id);
        const price = q.agreed_price ?? q.quoted_price;
        return (
          <article key={q.id} className="rounded-2xl border border-slate-200 bg-white px-4 py-4">
            <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3 className="text-sm font-semibold text-slate-900">Quotation {q.quotation_no}</h3>
              <p className="text-xs text-slate-500">
                {formatWhen(q.quoted_at)} · {q.agent_name}
                {from && <> · from {methodLabel(from.method)} #{from.interaction_no}</>}
              </p>
            </header>
            {q.details && <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-800">{q.details}</p>}
            <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <div><dt className="text-xs text-slate-500">Quoted</dt><dd className="font-semibold text-slate-900">{formatAmount(q.quoted_price, q.currency)}</dd></div>
              <div><dt className="text-xs text-slate-500">Agreed</dt><dd className="font-semibold text-emerald-800">{formatAmount(q.agreed_price, q.currency)}</dd></div>
              {canViewCosts && (
                <>
                  <div><dt className="text-xs text-slate-500">Internal cost</dt><dd className="text-slate-700">{formatAmount(cost, q.currency)}</dd></div>
                  <div>
                    <dt className="text-xs text-slate-500">Profit</dt>
                    <dd className="text-slate-700">{cost !== undefined && price !== null ? formatAmount(Number(price) - Number(cost), q.currency) : "—"}</dd>
                  </div>
                </>
              )}
            </dl>
            {q.notes && <p className="mt-2 text-sm text-slate-600">{q.notes}</p>}
            {q.migrated && <p className="mt-2 text-[11px] text-slate-400">Carried over from the earlier enquiry system.</p>}

            <div className="mt-3 border-t border-slate-100 pt-3">
              {q.enquiry_pnrs.length ? (
                <ul className="space-y-2">
                  {q.enquiry_pnrs.map(pnr => (
                    <li key={pnr.id} className="text-sm">
                      <p className="text-slate-800">
                        <span className="text-slate-500">{formatDateOnly(pnr.quoted_at)} – </span>
                        {pnr.agent_name} quoted PNR{" "}
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-slate-900">{pnr.pnr}</span>
                        {pnr.airline && <> with {pnr.airline}</>}
                        {pnr.quoted_price !== null && <> at <strong className="font-semibold">{formatAmount(pnr.quoted_price, pnr.currency)}</strong></>}
                      </p>
                      {(pnr.itinerary || pnr.notes) && (
                        <p className="mt-0.5 text-xs text-slate-500">{[pnr.itinerary, pnr.notes].filter(Boolean).join(" · ")}</p>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-400">No PNRs on this quotation.</p>
              )}
              {!readOnly && <div className="mt-2"><AddPnr quotation={q} onSaved={onChanged} /></div>}
            </div>
          </article>
        );
      })}
    </div>
  );
}
