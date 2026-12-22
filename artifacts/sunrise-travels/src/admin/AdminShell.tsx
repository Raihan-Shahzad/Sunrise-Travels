import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import {
  ChevronRight, Inbox, LayoutDashboard, Loader2, LogOut, Package, Plane, ShieldCheck, UserRound, X,
} from "lucide-react";
import { useAdmin } from "@/admin/AdminProvider";
import AdminSignIn from "@/admin/AdminSignIn";
import { initials } from "@/admin/format";

type NavItem = {
  href: string;
  label: string;
  short: string;
  description: string;
  icon: typeof Inbox;
  match: (path: string) => boolean;
};

const NAV: NavItem[] = [
  {
    href: "/admin",
    label: "Dashboard",
    short: "Dashboard",
    description: "Your workspace at a glance",
    icon: LayoutDashboard,
    match: (path: string) => path === "/admin" || path === "/admin/",
  },
  {
    href: "/admin/packages",
    label: "Package Management",
    short: "Packages",
    description: "Umrah packages on the website",
    icon: Package,
    match: (path: string) => path.startsWith("/admin/packages"),
  },
  {
    href: "/admin/enquiries",
    label: "Enquiry Management",
    short: "Enquiries",
    description: "Customer enquiries and records",
    icon: Inbox,
    match: (path: string) => path.startsWith("/admin/enquiries"),
  },
  {
    href: "/admin/pnr-converter",
    label: "PNR Converter",
    short: "PNR",
    description: "Turn a Sabre PNR into a customer summary",
    icon: Plane,
    match: (path: string) => path.startsWith("/admin/pnr"),
  },
];

const PROFILE_SECTION: NavItem = {
  href: "/admin/profile",
  label: "My Profile",
  short: "Profile",
  description: "Your details and password",
  icon: UserRound,
  match: (path: string) => path.startsWith("/admin/profile"),
};

function NavLink({ item, active, compact }: { item: NavItem; active: boolean; compact?: boolean }) {
  const Icon = item.icon;
  if (compact) {
    return (
      <Link
        href={item.href}
        className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${
          active ? "bg-emerald-950 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"
        }`}
      >
        <Icon className={`h-4 w-4 ${active ? "text-amber-300" : "text-slate-400"}`} />
        {item.short}
      </Link>
    );
  }
  return (
    <Link
      href={item.href}
      className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm transition-colors ${
        active ? "bg-white/10 font-semibold text-white" : "text-emerald-100/80 hover:bg-white/5"
      }`}
    >
      <Icon className={`h-4 w-4 ${active ? "text-amber-300" : "text-emerald-200/70"}`} />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
    </Link>
  );
}

export default function AdminShell({ children }: { children: ReactNode }) {
  const { token, staff, checking, error, clearError, signOut, isAdmin } = useAdmin();
  const [path] = useLocation();

  if (checking && !token) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f7f8f5] text-sm text-slate-500">
        <p className="inline-flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Checking admin access…
        </p>
      </div>
    );
  }

  if (!token) return <AdminSignIn />;

  const section = [...NAV, PROFILE_SECTION].find(item => item.match(path)) ?? NAV[0];

  return (
    <div className="min-h-screen bg-[#f6f7f4] text-slate-900">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-[#102c23] text-white lg:flex">
        <div className="flex h-20 items-center gap-3 border-b border-white/10 px-6">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-amber-400 text-emerald-950">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="font-heading text-lg font-semibold">Sunrise Travels</p>
            <p className="text-[10px] uppercase tracking-[.2em] text-emerald-200/70">Admin workspace</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 p-4">
          <p className="px-3 py-4 text-[10px] font-bold uppercase tracking-[.2em] text-emerald-200/50">Workspace</p>
          {NAV.map(item => (
            <NavLink key={item.href} item={item} active={section.href === item.href} />
          ))}
          <Link href="/" className="mt-2 block rounded-xl px-3 py-3 text-sm text-emerald-100/80 hover:bg-white/5">
            View website
          </Link>
        </nav>
        <div className="border-t border-white/10 p-4">
          <Link
            href="/admin/profile"
            className={`flex items-center gap-3 rounded-xl px-2 py-2 transition-colors ${
              section.href === PROFILE_SECTION.href ? "bg-white/10" : "hover:bg-white/5"
            }`}
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-xs font-semibold text-amber-200">
              {initials(staff?.full_name ?? "Staff")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-white">{staff?.full_name ?? "Administrator"}</span>
              <span className="block text-[10px] uppercase tracking-[.16em] text-emerald-200/60">
                {isAdmin ? "Administrator" : "Agent"} · My profile
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-emerald-200/60" />
          </Link>
          <button
            onClick={signOut}
            className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-emerald-100/80 hover:bg-white/10"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-8">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{section.label}</p>
              <p className="truncate text-xs text-slate-500">{section.description}</p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <Link
                href="/admin/profile"
                className="inline-flex items-center gap-2 rounded-full bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
              >
                <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-950 text-[10px] font-semibold text-amber-200">
                  {initials(staff?.full_name ?? "Staff")}
                </span>
                <span className="max-w-[9rem] truncate">{staff?.full_name ?? "Administrator"}</span>
              </Link>
              <button
                onClick={signOut}
                className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-red-700"
              >
                <LogOut className="h-4 w-4" /> <span className="hidden sm:inline">Sign out</span>
              </button>
            </div>
          </div>
          <nav className="flex gap-2 overflow-x-auto px-4 pb-3 lg:hidden">
            {[...NAV, PROFILE_SECTION].map(item => (
              <NavLink key={item.href} item={item} active={section.href === item.href} compact />
            ))}
          </nav>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
          {error && (
            <div className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <span className="break-words">{error}</span>
              <button onClick={clearError} className="ml-auto shrink-0" aria-label="Dismiss">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
          {children}
          <p className="mt-10 text-center text-xs text-slate-400">Sunrise Travels · Admin workspace</p>
        </main>
      </div>
    </div>
  );
}
