/** Shown when the database has not had the latest enquiry update run on it yet. */
export function needsEnquiryUpdate(message: string) {
  return /enquiry_overview|enquiry_quotations|enquiry_follow_ups|enquiry_pnrs|record_enquiry_interaction|set_enquiry_stage|can_view_costs|received_by_id|schema cache/i.test(message);
}

export function SetupNotice({ onRetry, first }: { onRetry?: () => void; first?: boolean }) {
  return (
    <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-semibold">The enquiry database needs updating</p>
      <p className="mt-1 leading-6">
        In the Supabase SQL Editor, run{" "}
        {first && (
          <>
            <code className="rounded bg-white/70 px-1 py-0.5 text-xs">20261221120000_enquiry_management.sql</code>,{" "}
            <code className="rounded bg-white/70 px-1 py-0.5 text-xs">20261222120000_agent_profile.sql</code> and then{" "}
          </>
        )}
        <code className="rounded bg-white/70 px-1 py-0.5 text-xs">20261223120000_enquiry_refinement.sql</code> from{" "}
        <code className="rounded bg-white/70 px-1 py-0.5 text-xs">supabase/migrations</code>. Existing enquiries and their history are kept.
      </p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-2 text-xs font-semibold underline">
          Check again
        </button>
      )}
    </div>
  );
}
