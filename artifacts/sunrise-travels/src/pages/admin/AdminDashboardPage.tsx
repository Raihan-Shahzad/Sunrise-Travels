import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { CalendarClock, CheckCircle2, ChevronRight, Hourglass, Inbox, Package, Plane, Plus, RefreshCw, Sparkles } from "lucide-react";
import { useAdmin } from "@/admin/AdminProvider";
import { errorMessage, rest } from "@/admin/api";
import { listEnquiries } from "@/admin/enquiries";
import {
  EmptyState, ErrorBanner, LoadingBlock, ProgressBadge, SectionCard, StatCard,
  primaryButtonClass, secondaryButtonClass,
} from "@/admin/enquiry-ui";
import { followUpLabel, formatDateOnly, formatDateTime, isOverdue } from "@/admin/format";
import { SetupNotice, needsEnquiryUpdate } from "@/admin/SetupNotice";
import type { Enquiry } from "@/admin/types";

type PackageRow = { id: string; status: string };

export default function AdminDashboardPage() {
  const { token, staff } = useAdmin();
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [packages, setPackages] = useState<PackageRow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const rows = await listEnquiries(token);
      setEnquiries(rows ?? []);
      setError("");
    } catch (e) {
      setError(errorMessage(e, "Could not load the dashboard."));
      setEnquiries([]);
    }
    try {
      setPackages(await rest<PackageRow[]>("umrah_packages?select=id,status", token));
    } catch {
      setPackages(null);
    }
    setLoading(false);
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  const live = useMemo(() => enquiries.filter(row => !row.archived_at), [enquiries]);
  const stats = useMemo(() => {
    const count = (value: Enquiry["progress"]) => live.filter(row => row.progress === value).length;
    const due = live.filter(row => row.progress === "Follow-up due");
    return {
      open: live.filter(row => !["Closed", "Completed", "Booked"].includes(row.progress)).length,
      new: count("New enquiry"),
      awaiting: count("Awaiting customer"),
      booked: count("Booked"),
      followUps: due.length,
      overdue: due.filter(row => isOverdue(row.next_follow_up_at)).length,
    };
  }, [live]);

  const me = staff?.user_id;
  const followUps = useMemo(
    () => live
      .filter(row => row.next_follow_up_at && row.next_follow_up_agent_id === me)
      .sort((a, b) => (a.next_follow_up_at ?? "").localeCompare(b.next_follow_up_at ?? ""))
      .slice(0, 6),
    [live, me],
  );

  const recent = useMemo(
    () => [...live].sort((a, b) => b.date_received.localeCompare(a.date_received)).slice(0, 6),
    [enquiries],
  );

  const published = packages ? packages.filter(row => row.status === "published").length : null;
  const firstName = (staff?.full_name ?? "there").trim().split(/\s+/)[0];

  return (
    <div>
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.2em] text-emerald-800">Dashboard</p>
          <h1 className="mt-1 font-heading text-3xl font-semibold sm:text-4xl">Welcome back, {firstName}</h1>
          <p className="mt-2 text-sm text-slate-500">
            Your follow-ups, the latest enquiries and the agency tools you need.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void load()} className={secondaryButtonClass} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
          <Link href="/admin/enquiries/new" className={primaryButtonClass}>
            <Plus className="h-4 w-4" /> New enquiry
          </Link>
        </div>
      </div>

      {needsEnquiryUpdate(error) ? <SetupNotice onRetry={() => void load()} /> : <ErrorBanner message={error} onDismiss={() => setError("")} />}

      {loading && !enquiries.length ? (
        <LoadingBlock label="Loading your dashboard…" />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <StatCard label="Open enquiries" value={stats.open} icon={<Inbox className="h-4 w-4" />} tone="neutral" />
            <StatCard label="Not contacted yet" value={stats.new} icon={<Sparkles className="h-4 w-4" />} tone="sky" />
            <StatCard
              label="Follow-ups due"
              value={stats.followUps}
              hint={stats.overdue ? `${stats.overdue} overdue` : undefined}
              icon={<CalendarClock className="h-4 w-4" />}
              tone="amber"
            />
            <StatCard label="Awaiting customer" value={stats.awaiting} icon={<Hourglass className="h-4 w-4" />} tone="slate" />
            <StatCard label="Booked" value={stats.booked} icon={<CheckCircle2 className="h-4 w-4" />} tone="emerald" />
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <SectionCard
              title="My follow-ups"
              description="Customers you are responsible for contacting next"
              action={
                <Link href="/admin/enquiries" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:text-emerald-950">
                  All enquiries <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              {followUps.length ? (
                <ul className="space-y-2">
                  {followUps.map(row => (
                    <li key={row.id}>
                      <Link
                        href={`/admin/enquiries/${row.id}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 px-3 py-2.5 transition-colors hover:border-emerald-200 hover:bg-emerald-50/40"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-slate-900">{row.customer_name}</span>
                          <span className="block text-xs text-slate-500">
                            {row.next_follow_up_action} · {formatDateTime(row.next_follow_up_at)}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            isOverdue(row.next_follow_up_at)
                              ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                              : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                          }`}
                        >
                          {followUpLabel(row.next_follow_up_at)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  title="Nothing for you to follow up"
                  description="Follow-ups you are responsible for appear here."
                />
              )}
            </SectionCard>

            <SectionCard
              title="Recent enquiries"
              description="The latest customers to get in touch"
              action={
                <Link href="/admin/enquiries" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:text-emerald-950">
                  View all <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              {recent.length ? (
                <ul className="space-y-2">
                  {recent.map(row => (
                    <li key={row.id}>
                      <Link
                        href={`/admin/enquiries/${row.id}`}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 px-3 py-2.5 transition-colors hover:border-emerald-200 hover:bg-emerald-50/40"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-slate-900">{row.customer_name}</span>
                          <span className="block text-xs text-slate-500">
                            {row.reference} · {row.enquiry_type} · {formatDateOnly(row.date_received)}
                          </span>
                        </span>
                        <ProgressBadge progress={row.progress} followUpAt={row.next_follow_up_at} />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  title="No enquiries yet"
                  description="Website enquiries and manual enquiries will appear here."
                  action={<Link href="/admin/enquiries/new" className={primaryButtonClass}>+ New enquiry</Link>}
                />
              )}
            </SectionCard>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <Link
              href="/admin/packages"
              className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
            >
              <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.14em] text-slate-500">
                <Package className="h-4 w-4 text-emerald-800" /> Packages
              </span>
              <p className="mt-2 text-sm font-semibold text-slate-900">Package management</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {published === null ? "Umrah packages on the website" : `${published} published of ${packages?.length ?? 0} packages`}
              </p>
            </Link>
            <Link
              href="/admin/enquiries"
              className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
            >
              <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.14em] text-slate-500">
                <Inbox className="h-4 w-4 text-emerald-800" /> Enquiries
              </span>
              <p className="mt-2 text-sm font-semibold text-slate-900">Enquiry management</p>
              <p className="mt-0.5 text-xs text-slate-500">Search, filter and record every conversation</p>
            </Link>
            <Link
              href="/admin/pnr"
              className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
            >
              <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.14em] text-slate-500">
                <Plane className="h-4 w-4 text-emerald-800" /> Flights
              </span>
              <p className="mt-2 text-sm font-semibold text-slate-900">PNR converter</p>
              <p className="mt-0.5 text-xs text-slate-500">Turn Sabre PNRs into a branded itinerary</p>
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
