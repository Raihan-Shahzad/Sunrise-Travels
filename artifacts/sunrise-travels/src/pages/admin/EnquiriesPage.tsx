import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  AlertTriangle, CalendarClock, CheckCircle2, ChevronRight, CircleSlash, Clock3, Inbox,
  MessageSquareQuote, Phone, RefreshCw, Search, UserRound, Users,
} from "lucide-react";
import { useAdmin } from "@/admin/AdminProvider";
import { errorMessage } from "@/admin/api";
import { listEnquiries } from "@/admin/enquiries";
import {
  EmptyState, ErrorBanner, LoadingBlock, StatCard, StatusBadge, TypeBadge,
  inputClass, primaryButtonClass, secondaryButtonClass,
} from "@/admin/enquiry-ui";
import { followUpLabel, formatDateOnly, formatDateTime, isOverdue } from "@/admin/format";
import {
  ENQUIRY_SOURCES, ENQUIRY_STATUSES, ENQUIRY_TYPES,
  type Enquiry, type EnquirySource, type EnquiryStatus, type EnquiryType,
} from "@/admin/types";

type Scope = "mine" | "all";
type SortKey = "newest" | "oldest" | "followup";

const ALL = "all";

function followUpClasses(value: string | null) {
  if (!value) return "";
  if (isOverdue(value)) return "bg-rose-50 text-rose-700 ring-1 ring-rose-200";
  return "bg-amber-50 text-amber-800 ring-1 ring-amber-200";
}

export default function EnquiriesPage() {
  const { token, staff, isAdmin, agents, setupRequired, reloadDirectory } = useAdmin();
  const [, navigate] = useLocation();
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [scope, setScope] = useState<Scope>(isAdmin ? "all" : "mine");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<EnquiryStatus | typeof ALL>(ALL);
  const [source, setSource] = useState<EnquirySource | typeof ALL>(ALL);
  const [type, setType] = useState<EnquiryType | typeof ALL>(ALL);
  const [agent, setAgent] = useState<string>(ALL);
  const [sort, setSort] = useState<SortKey>("newest");

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const rows = await listEnquiries(token);
      setEnquiries(rows ?? []);
      setError("");
    } catch (e) {
      setError(errorMessage(e, "Could not load enquiries."));
      setEnquiries([]);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const staffName = useCallback(
    (id: string | null) => (id ? agents.find(member => member.user_id === id)?.full_name ?? "Another agent" : "Unassigned"),
    [agents],
  );

  const stats = useMemo(() => {
    const count = (value: EnquiryStatus) => enquiries.filter(row => row.status === value).length;
    const open = enquiries.filter(row => row.status !== "Confirmed" && row.status !== "Lost");
    const due = open.filter(row => row.next_follow_up_at && new Date(row.next_follow_up_at).getTime() <= Date.now());
    return {
      total: enquiries.length,
      new: count("New"),
      pending: count("Pending"),
      quoted: count("Quoted"),
      confirmed: count("Confirmed"),
      lost: count("Lost"),
      followUps: due.length,
      overdue: due.filter(row => row.next_follow_up_at && isOverdue(row.next_follow_up_at)).length,
    };
  }, [enquiries]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    const digits = term.replace(/[^0-9]/g, "");
    const rows = enquiries.filter(row => {
      if (scope === "mine" && staff && row.assigned_agent_id !== staff.user_id) return false;
      if (status !== ALL && row.status !== status) return false;
      if (source !== ALL && row.source !== source) return false;
      if (type !== ALL && row.enquiry_type !== type) return false;
      if (agent === "unassigned" && row.assigned_agent_id) return false;
      if (agent !== ALL && agent !== "unassigned" && row.assigned_agent_id !== agent) return false;
      if (!term) return true;
      const phone = row.phone.replace(/[^0-9]/g, "");
      return (
        row.customer_name.toLowerCase().includes(term) ||
        row.reference.toLowerCase().includes(term) ||
        row.phone.toLowerCase().includes(term) ||
        (digits.length >= 3 && phone.includes(digits)) ||
        (row.email ?? "").toLowerCase().includes(term)
      );
    });
    return rows.sort((a, b) => {
      if (sort === "oldest") return a.date_received.localeCompare(b.date_received);
      if (sort === "followup") {
        const left = a.next_follow_up_at ? new Date(a.next_follow_up_at).getTime() : Number.POSITIVE_INFINITY;
        const right = b.next_follow_up_at ? new Date(b.next_follow_up_at).getTime() : Number.POSITIVE_INFINITY;
        if (left !== right) return left - right;
      }
      return b.date_received.localeCompare(a.date_received);
    });
  }, [agent, enquiries, scope, search, sort, source, staff, status, type]);

  const dueFollowUps = useMemo(
    () => enquiries
      .filter(row => row.next_follow_up_at && row.status !== "Confirmed" && row.status !== "Lost")
      .sort((a, b) => (a.next_follow_up_at ?? "").localeCompare(b.next_follow_up_at ?? ""))
      .slice(0, 5),
    [enquiries],
  );

  const resetFilters = () => {
    setSearch(""); setStatus(ALL); setSource(ALL); setType(ALL); setAgent(ALL); setSort("newest");
  };

  return (
    <div>
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.2em] text-emerald-800">Enquiries</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold sm:text-4xl">Enquiry dashboard</h1>
          <p className="mt-2 text-sm text-slate-500">
            Every customer enquiry, its full interaction history and the quotations given.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void load()} className={secondaryButtonClass} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
          <Link href="/admin/enquiries/new" className={primaryButtonClass}>
            + New Enquiry
          </Link>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError("")} />

      {setupRequired && (
        <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">Enquiry database setup not detected</p>
          <p className="mt-1 leading-6">
            Run <code className="rounded bg-white/70 px-1 py-0.5 text-xs">supabase/migrations/20261221120000_enquiry_management.sql</code>{" "}
            in the Supabase SQL editor. Until then, enquiries cannot be saved and the staff list only shows your own account.
          </p>
          <button type="button" onClick={() => void reloadDirectory()} className="mt-2 text-xs font-semibold underline">
            Check again
          </button>
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <StatCard label="Total" value={stats.total} icon={<Inbox className="h-4 w-4" />} tone="neutral" active={status === ALL} onClick={() => setStatus(ALL)} />
        <StatCard label="New" value={stats.new} icon={<AlertTriangle className="h-4 w-4" />} tone="sky" active={status === "New"} onClick={() => setStatus("New")} />
        <StatCard label="Pending" value={stats.pending} icon={<Clock3 className="h-4 w-4" />} tone="amber" active={status === "Pending"} onClick={() => setStatus("Pending")} />
        <StatCard label="Quotes sent" value={stats.quoted} icon={<MessageSquareQuote className="h-4 w-4" />} tone="indigo" active={status === "Quoted"} onClick={() => setStatus("Quoted")} />
        <StatCard label="Confirmed" value={stats.confirmed} icon={<CheckCircle2 className="h-4 w-4" />} tone="emerald" active={status === "Confirmed"} onClick={() => setStatus("Confirmed")} />
        <StatCard label="Lost" value={stats.lost} icon={<CircleSlash className="h-4 w-4" />} tone="slate" active={status === "Lost"} onClick={() => setStatus("Lost")} />
        <StatCard
          label="Follow-ups due"
          value={stats.followUps}
          hint={stats.overdue ? `${stats.overdue} overdue` : undefined}
          icon={<CalendarClock className="h-4 w-4" />}
          tone="rose"
          onClick={() => setSort("followup")}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-4 py-4 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setScope("mine")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    scope === "mine" ? "bg-white text-emerald-950 shadow-sm" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  My enquiries
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setScope("all")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      scope === "all" ? "bg-white text-emerald-950 shadow-sm" : "text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    All enquiries
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500">
                {loading ? "Loading…" : `${visible.length} of ${enquiries.length} shown`}
              </p>
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <div className="relative sm:col-span-2 lg:col-span-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  className={`${inputClass} pl-9`}
                  placeholder="Name, phone or reference"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  aria-label="Search enquiries"
                />
              </div>
              <select className={inputClass} value={status} onChange={event => setStatus(event.target.value as EnquiryStatus | typeof ALL)} aria-label="Filter by status">
                <option value={ALL}>All statuses</option>
                {ENQUIRY_STATUSES.map(value => <option key={value} value={value}>{value}</option>)}
              </select>
              <select className={inputClass} value={source} onChange={event => setSource(event.target.value as EnquirySource | typeof ALL)} aria-label="Filter by source">
                <option value={ALL}>All sources</option>
                {ENQUIRY_SOURCES.map(value => <option key={value} value={value}>{value}</option>)}
              </select>
              <select className={inputClass} value={type} onChange={event => setType(event.target.value as EnquiryType | typeof ALL)} aria-label="Filter by type">
                <option value={ALL}>All types</option>
                {ENQUIRY_TYPES.map(value => <option key={value} value={value}>{value}</option>)}
              </select>
              {isAdmin && (
                <select className={inputClass} value={agent} onChange={event => setAgent(event.target.value)} aria-label="Filter by agent">
                  <option value={ALL}>All agents</option>
                  <option value="unassigned">Unassigned</option>
                  {agents.map(member => (
                    <option key={member.user_id} value={member.user_id}>{member.full_name}</option>
                  ))}
                </select>
              )}
              <select className={inputClass} value={sort} onChange={event => setSort(event.target.value as SortKey)} aria-label="Sort enquiries">
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="followup">Follow-up date</option>
              </select>
              <button type="button" onClick={resetFilters} className={`${secondaryButtonClass} w-full`}>
                Clear filters
              </button>
            </div>
          </div>

          {loading ? (
            <div className="p-5"><LoadingBlock label="Loading enquiries…" /></div>
          ) : visible.length === 0 ? (
            <EmptyState
              title={enquiries.length ? "No enquiries match these filters" : "No enquiries yet"}
              description={
                enquiries.length
                  ? "Try clearing the filters or searching for a different name, number or reference."
                  : "Website enquiries appear here automatically. You can also add an enquiry from a phone call, a walk-in or a WhatsApp message."
              }
              action={<Link href="/admin/enquiries/new" className={primaryButtonClass}>+ New Enquiry</Link>}
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {visible.map(row => (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => navigate(`/admin/enquiries/${row.id}`)}
                    className="flex w-full flex-col gap-3 px-4 py-4 text-left transition-colors hover:bg-slate-50/80 sm:flex-row sm:items-center sm:px-5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-slate-500">{row.reference}</span>
                        <TypeBadge type={row.enquiry_type} />
                        {row.possible_duplicate && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 ring-1 ring-rose-200">
                            <AlertTriangle className="h-3 w-3" /> Possible duplicate
                          </span>
                        )}
                      </div>
                      <p className="mt-1 truncate font-semibold text-slate-900">{row.customer_name}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" />{row.phone}</span>
                        <span className="text-slate-300">·</span>
                        <span>{row.source}</span>
                        <span className="text-slate-300">·</span>
                        <span>Received {formatDateOnly(row.date_received)}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:justify-end">
                      <div className="min-w-[110px]">
                        <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">Agent</p>
                        <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-slate-700">
                          <UserRound className="h-3 w-3 text-slate-400" />{staffName(row.assigned_agent_id)}
                        </p>
                      </div>
                      <div className="min-w-[120px]">
                        <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-400">Last contact</p>
                        <p className="mt-0.5 text-xs text-slate-700">{formatDateTime(row.last_interaction_at)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={row.status} />
                        <ChevronRight className="h-4 w-4 text-slate-300" />
                      </div>
                    </div>
                    {row.next_follow_up_at && row.status !== "Confirmed" && row.status !== "Lost" && (
                      <span className={`inline-flex w-fit items-center gap-1 rounded-full px-2 py-1 text-[10px] font-semibold sm:ml-2 ${followUpClasses(row.next_follow_up_at)}`}>
                        <CalendarClock className="h-3 w-3" />
                        {followUpLabel(row.next_follow_up_at)} · {formatDateTime(row.next_follow_up_at)}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-base font-semibold">Follow-ups</h2>
              <CalendarClock className="h-4 w-4 text-emerald-800" />
            </div>
            <p className="mt-1 text-xs text-slate-500">Scheduled and overdue follow-ups.</p>
            {dueFollowUps.length === 0 ? (
              <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
                Nothing scheduled. Add a follow-up date when you record an interaction.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {dueFollowUps.map(row => (
                  <li key={row.id}>
                    <Link
                      href={`/admin/enquiries/${row.id}`}
                      className="block rounded-xl border border-slate-100 p-3 transition-colors hover:border-emerald-200 hover:bg-emerald-50/40"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-sm font-semibold">{row.customer_name}</p>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${followUpClasses(row.next_follow_up_at)}`}>
                          {followUpLabel(row.next_follow_up_at)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">{formatDateTime(row.next_follow_up_at)} · {staffName(row.assigned_agent_id)}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-base font-semibold">Team</h2>
              <Users className="h-4 w-4 text-emerald-800" />
            </div>
            <p className="mt-1 text-xs text-slate-500">Staff who can be assigned enquiries.</p>
            <ul className="mt-3 space-y-2">
              {agents.map(member => {
                const count = enquiries.filter(row => row.assigned_agent_id === member.user_id && row.status !== "Confirmed" && row.status !== "Lost").length;
                return (
                  <li key={member.user_id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate text-slate-700">{member.full_name}</span>
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">{count} open</span>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-heading text-base font-semibold">Connections</h2>
            <ul className="mt-3 space-y-2 text-xs">
              <li className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Website enquiry form</span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">Saving online</span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span className="text-slate-600">WhatsApp Business inbox</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">Not connected</span>
              </li>
            </ul>
            <p className="mt-3 text-[11px] leading-5 text-slate-500">
              Opening WhatsApp from the website does not confirm the customer sent the message. Incoming WhatsApp messages need the
              WhatsApp Business webhook — see the setup notes.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
