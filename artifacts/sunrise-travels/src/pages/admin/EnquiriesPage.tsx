import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { AlertTriangle, ChevronRight, Plus, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import { useAdmin } from "@/admin/AdminProvider";
import { errorMessage } from "@/admin/api";
import { listEnquiries } from "@/admin/enquiries";
import {
  EmptyState, ErrorBanner, LoadingBlock, ProgressBadge, Tabs,
  inputClass, primaryButtonClass, quietButtonClass, secondaryButtonClass,
} from "@/admin/enquiry-ui";
import { followUpLabel, formatDateOnly, formatWhen, isOverdue } from "@/admin/format";
import { SetupNotice, needsEnquiryUpdate } from "@/admin/SetupNotice";
import {
  ENQUIRY_SOURCES, ENQUIRY_TYPES, PROGRESS_STAGES, methodLabel,
  type Enquiry, type EnquirySource, type EnquiryType, type Progress,
} from "@/admin/types";

type View = "all" | "created" | "handled" | "followups" | "archived";
type SortKey = "newest" | "oldest" | "activity" | "followup";
const ALL = "all";

const isOpen = (row: Enquiry) => !row.archived_at && !["Closed", "Completed", "Booked"].includes(row.progress);

export default function EnquiriesPage() {
  const { token, staff, setupRequired, reloadDirectory } = useAdmin();
  const [, navigate] = useLocation();
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [view, setView] = useState<View>("all");
  const [search, setSearch] = useState("");
  const [progress, setProgress] = useState<Progress | "open" | typeof ALL>(ALL);
  const [source, setSource] = useState<EnquirySource | typeof ALL>(ALL);
  const [type, setType] = useState<EnquiryType | typeof ALL>(ALL);
  const [sort, setSort] = useState<SortKey>("newest");
  const [showFilters, setShowFilters] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      setEnquiries((await listEnquiries(token)) ?? []);
      setError("");
    } catch (e) {
      setError(errorMessage(e, "Could not load enquiries."));
      setEnquiries([]);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const me = staff?.user_id ?? "";
  const inView = useCallback((row: Enquiry, which: View) => {
    if (which === "archived") return Boolean(row.archived_at);
    if (row.archived_at) return false;
    if (which === "created") return row.created_by === me;
    if (which === "handled") return row.handled_by_ids?.includes(me) || row.created_by === me;
    if (which === "followups") return row.next_follow_up_agent_id === me || row.follow_up_agent_ids?.includes(me);
    return true;
  }, [me]);

  const live = useMemo(() => enquiries.filter(row => !row.archived_at), [enquiries]);
  const figures = useMemo(() => {
    const due = live.filter(row => row.progress === "Follow-up due");
    return [
      { key: "open" as const, label: "Open", value: live.filter(isOpen).length },
      { key: "New enquiry" as const, label: "Not contacted yet", value: live.filter(row => row.progress === "New enquiry").length },
      {
        key: "Follow-up due" as const,
        label: "Follow-ups due",
        value: due.length,
        note: due.filter(row => isOverdue(row.next_follow_up_at)).length || undefined,
      },
      { key: "Awaiting customer" as const, label: "Awaiting customer", value: live.filter(row => row.progress === "Awaiting customer").length },
      { key: "Booked" as const, label: "Booked", value: live.filter(row => row.progress === "Booked").length },
    ];
  }, [live]);

  const counts = useMemo(() => ({
    all: enquiries.filter(row => inView(row, "all")).length,
    created: enquiries.filter(row => inView(row, "created")).length,
    handled: enquiries.filter(row => inView(row, "handled")).length,
    followups: enquiries.filter(row => inView(row, "followups")).length,
    archived: enquiries.filter(row => inView(row, "archived")).length,
  }), [enquiries, inView]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    const digits = term.replace(/[^0-9]/g, "");
    const rows = enquiries.filter(row => {
      if (!inView(row, view)) return false;
      if (progress === "open" && !isOpen(row)) return false;
      if (progress !== ALL && progress !== "open" && row.progress !== progress) return false;
      if (source !== ALL && row.source !== source) return false;
      if (type !== ALL && row.enquiry_type !== type) return false;
      if (!term) return true;
      const phone = `${row.phone} ${row.whatsapp_number ?? ""}`.replace(/[^0-9]/g, "");
      return (
        row.customer_name.toLowerCase().includes(term) ||
        row.reference.toLowerCase().includes(term) ||
        (digits.length >= 3 && phone.includes(digits)) ||
        (row.email ?? "").toLowerCase().includes(term)
      );
    });
    const time = (value: string | null) => (value ? new Date(value).getTime() : null);
    return rows.sort((a, b) => {
      if (sort === "oldest") return a.date_received.localeCompare(b.date_received);
      if (sort === "activity") {
        return (time(b.latest_interaction_at) ?? time(b.date_received)!) - (time(a.latest_interaction_at) ?? time(a.date_received)!);
      }
      if (sort === "followup") {
        const left = time(a.next_follow_up_at) ?? Number.POSITIVE_INFINITY;
        const right = time(b.next_follow_up_at) ?? Number.POSITIVE_INFINITY;
        if (left !== right) return left - right;
      }
      return b.date_received.localeCompare(a.date_received);
    });
  }, [enquiries, inView, progress, search, sort, source, type, view]);

  const filtersActive = progress !== ALL || source !== ALL || type !== ALL;
  const resetFilters = () => { setSearch(""); setProgress(ALL); setSource(ALL); setType(ALL); };
  const outdated = needsEnquiryUpdate(error);

  return (
    <div>
      <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="font-heading text-3xl font-semibold sm:text-4xl">Enquiries</h1>
          <p className="mt-1 text-sm text-slate-500">Every customer, what has happened and what needs doing next.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void load()} className={secondaryButtonClass} disabled={loading} aria-label="Refresh">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <Link href="/admin/enquiries/new" className={primaryButtonClass}>
            <Plus className="h-4 w-4" /> New enquiry
          </Link>
        </div>
      </div>

      {(setupRequired || outdated) && (
        <SetupNotice first={setupRequired} onRetry={() => { void reloadDirectory(); void load(); }} />
      )}
      {!outdated && <ErrorBanner message={error} onDismiss={() => setError("")} />}

      <div className="mb-5 grid grid-cols-2 divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white sm:grid-cols-5 sm:divide-x">
        {figures.map(figure => {
          const active = progress === figure.key;
          return (
            <button
              key={figure.key}
              type="button"
              onClick={() => setProgress(active ? ALL : figure.key)}
              className={`px-4 py-3 text-left transition-colors ${active ? "bg-emerald-50" : "hover:bg-slate-50"}`}
            >
              <span className="block text-2xl font-semibold tabular-nums text-slate-900">{figure.value}</span>
              <span className="block text-xs text-slate-500">
                {figure.label}
                {figure.note && <span className="ml-1 font-semibold text-rose-600">· {figure.note} overdue</span>}
              </span>
            </button>
          );
        })}
      </div>

      <Tabs<View>
        value={view}
        onChange={setView}
        tabs={[
          { id: "all", label: "All", count: counts.all },
          { id: "created", label: "Created by me", count: counts.created },
          { id: "handled", label: "Handled by me", count: counts.handled },
          { id: "followups", label: "My follow-ups", count: counts.followups },
          { id: "archived", label: "Archived", count: counts.archived },
        ]}
      />

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className={`${inputClass} pl-9`}
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Search name, reference, phone or email"
            aria-label="Search enquiries"
          />
        </div>
        <div className="flex gap-2">
          <select className={`${inputClass} sm:w-48`} value={sort} onChange={event => setSort(event.target.value as SortKey)} aria-label="Sort">
            <option value="newest">Newest first</option>
            <option value="activity">Latest activity</option>
            <option value="followup">Next follow-up</option>
            <option value="oldest">Oldest first</option>
          </select>
          <button
            type="button"
            onClick={() => setShowFilters(value => !value)}
            className={`${secondaryButtonClass} shrink-0 ${filtersActive ? "border-emerald-800 text-emerald-900" : ""}`}
          >
            <SlidersHorizontal className="h-4 w-4" /> Filters
          </button>
        </div>
      </div>

      {showFilters && (
        <div className="mt-2 grid gap-2 rounded-2xl border border-slate-200 bg-white p-3 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
          <select className={inputClass} value={progress} onChange={event => setProgress(event.target.value as typeof progress)} aria-label="Progress">
            <option value={ALL}>Any progress</option>
            <option value="open">Open (not booked or closed)</option>
            {PROGRESS_STAGES.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
          <select className={inputClass} value={type} onChange={event => setType(event.target.value as typeof type)} aria-label="Enquiry type">
            <option value={ALL}>Any type</option>
            {ENQUIRY_TYPES.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
          <select className={inputClass} value={source} onChange={event => setSource(event.target.value as typeof source)} aria-label="Source">
            <option value={ALL}>Any source</option>
            {ENQUIRY_SOURCES.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
          <button type="button" onClick={resetFilters} className={quietButtonClass}>Clear</button>
        </div>
      )}

      <div className="mt-4">
        {loading && !enquiries.length ? (
          <LoadingBlock label="Loading enquiries…" />
        ) : !visible.length ? (
          <div className="rounded-2xl border border-slate-200 bg-white">
            {enquiries.length ? (
              <EmptyState
                title="No enquiries match"
                description={view === "followups" ? "You have no follow-ups to do." : "Try a different search or clear the filters."}
                action={filtersActive || search ? <button type="button" onClick={resetFilters} className={secondaryButtonClass}>Clear filters</button> : undefined}
              />
            ) : (
              <EmptyState
                title="No enquiries yet"
                description="Website enquiries appear here automatically. Add phone, WhatsApp or walk-in enquiries yourself."
                action={<Link href="/admin/enquiries/new" className={primaryButtonClass}><Plus className="h-4 w-4" /> New enquiry</Link>}
              />
            )}
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <table className="hidden w-full text-left text-sm lg:table">
              <thead className="border-b border-slate-100 bg-slate-50/60 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Customer</th>
                  <th className="px-4 py-2.5 font-medium">Enquiry</th>
                  <th className="px-4 py-2.5 font-medium">Last contact</th>
                  <th className="px-4 py-2.5 font-medium">Next follow-up</th>
                  <th className="px-4 py-2.5 font-medium">Progress</th>
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map(row => (
                  <tr
                    key={row.id}
                    onClick={() => navigate(`/admin/enquiries/${row.id}`)}
                    className="cursor-pointer align-top transition-colors hover:bg-slate-50"
                  >
                    <td className="px-4 py-3">
                      <Link href={`/admin/enquiries/${row.id}`} className="font-semibold text-slate-900 hover:text-emerald-900" onClick={event => event.stopPropagation()}>
                        {row.customer_name}
                      </Link>
                      {row.possible_duplicate && (
                        <AlertTriangle className="ml-1.5 inline h-3.5 w-3.5 text-amber-500" aria-label="Possible duplicate" />
                      )}
                      <p className="text-xs text-slate-500">{row.reference} · {row.phone}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-slate-800">{row.enquiry_type}</p>
                      <p className="text-xs text-slate-500">{row.source} · {formatDateOnly(row.date_received)}</p>
                    </td>
                    <td className="px-4 py-3">
                      {row.latest_interaction_at ? (
                        <>
                          <p className="text-slate-800">{methodLabel(row.latest_interaction_method)} · {row.latest_interaction_agent}</p>
                          <p className="text-xs text-slate-500">{formatWhen(row.latest_interaction_at)}</p>
                        </>
                      ) : (
                        <span className="text-xs text-slate-400">No contact yet</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <FollowUpCell row={row} />
                    </td>
                    <td className="px-4 py-3">
                      <ProgressBadge progress={row.progress} followUpAt={row.next_follow_up_at} archived={Boolean(row.archived_at)} />
                    </td>
                    <td className="py-3 pr-3 text-slate-300"><ChevronRight className="h-4 w-4" /></td>
                  </tr>
                ))}
              </tbody>
            </table>

            <ul className="divide-y divide-slate-100 lg:hidden">
              {visible.map(row => (
                <li key={row.id}>
                  <Link href={`/admin/enquiries/${row.id}`} className="block px-4 py-3.5 active:bg-slate-50">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">
                          {row.customer_name}
                          {row.possible_duplicate && <AlertTriangle className="ml-1.5 inline h-3.5 w-3.5 text-amber-500" />}
                        </p>
                        <p className="text-xs text-slate-500">{row.reference} · {row.enquiry_type} · {row.source}</p>
                      </div>
                      <ProgressBadge progress={row.progress} followUpAt={row.next_follow_up_at} archived={Boolean(row.archived_at)} />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>
                        {row.latest_interaction_at
                          ? `${methodLabel(row.latest_interaction_method)} by ${row.latest_interaction_agent}, ${formatWhen(row.latest_interaction_at)}`
                          : `Received ${formatWhen(row.date_received)}`}
                      </span>
                      {row.next_follow_up_at && (
                        <span className={isOverdue(row.next_follow_up_at) ? "font-semibold text-rose-600" : "text-slate-700"}>
                          Next: {row.next_follow_up_action} · {followUpLabel(row.next_follow_up_at)}
                        </span>
                      )}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

function FollowUpCell({ row }: { row: Enquiry }) {
  if (!row.next_follow_up_at) return <span className="text-xs text-slate-400">—</span>;
  const overdue = isOverdue(row.next_follow_up_at);
  return (
    <>
      <p className="text-slate-800">{row.next_follow_up_action}</p>
      <p className={`text-xs ${overdue ? "font-semibold text-rose-600" : "text-slate-500"}`}>
        {followUpLabel(row.next_follow_up_at)} · {row.next_follow_up_agent_name}
      </p>
    </>
  );
}
