/** Shown when the database has not had the latest enquiry update run on it yet. */
export function needsEnquiryUpdate(message: string) {
  return /enquiry_overview|enquiry_quotations|enquiry_follow_ups|enquiry_pnrs|record_enquiry_interaction|set_enquiry_stage|can_view_costs|received_by_id|assigned_agent_id|schema cache/i.test(message);
}

export function SetupNotice({ onRetry, first }: { onRetry?: () => void; first?: boolean }) {
  return (
    <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-semibold">The enquiry database needs updating</p>
      <p className="mt-1 leading-6">
        In the Supabase SQL Editor, paste and run{" "}
        <code className="rounded bg-white/70 px-1 py-0.5 text-xs">supabase/setup_all.sql</code>
        {first ? " (every enquiry migration in one file)" : ""}. It is safe to re-run, and existing enquiries and their history are kept.
      </p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-2 text-xs font-semibold underline">
          Check again
        </button>
      )}
    </div>
  );
}
