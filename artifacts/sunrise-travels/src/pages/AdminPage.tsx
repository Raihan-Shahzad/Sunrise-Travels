import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import {
  Archive, ArrowLeft, Check, CircleAlert, Eye, EyeOff, LogOut,
  Package, Pencil, Plus, RefreshCw, Search, ShieldCheck, Star, Trash2, X
} from "lucide-react";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const SESSION_KEY = "sunrise_admin_access_token";

type Status = "draft" | "published" | "archived";
type UmrahPackage = {
  id: string; title: string; slug: string; subtitle: string | null;
  description: string | null; price_from: number; currency: string;
  duration_days: number | null; departure_date: string | null; return_date: string | null;
  airline: string | null; makkah_hotel: string | null; madinah_hotel: string | null;
  room_type: string | null; transport: string | null; inclusions: string[];
  exclusions: string[]; image_urls: string[]; featured: boolean; status: Status;
};
type PackageForm = Omit<UmrahPackage, "id">;
const blank: PackageForm = {
  title: "", slug: "", subtitle: "", description: "", price_from: 0, currency: "GBP",
  duration_days: 14, departure_date: "", return_date: "", airline: "",
  makkah_hotel: "", madinah_hotel: "", room_type: "", transport: "",
  inclusions: [], exclusions: [], image_urls: [], featured: false, status: "draft",
};
const input = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-800 focus:ring-2 focus:ring-emerald-800/10";
const label = "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600";

async function request(path: string, token: string, init: RequestInit = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SUPABASE_KEY!,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const body = await response.text();
  if (!response.ok) throw new Error(body || `Request failed (${response.status})`);
  return body ? JSON.parse(body) : null;
}
function slugify(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
function formFrom(pkg: UmrahPackage): PackageForm {
  const { id: _id, ...rest } = pkg;
  return { ...blank, ...rest, price_from: Number(pkg.price_from) };
}

export default function AdminPage() {
  const [token, setToken] = useState(() => localStorage.getItem(SESSION_KEY) || "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [packages, setPackages] = useState<UmrahPackage[]>([]);
  const [form, setForm] = useState<PackageForm>(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [editor, setEditor] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const signOut = useCallback(() => {
    localStorage.removeItem(SESSION_KEY);
    setToken(""); setPackages([]); setPassword("");
  }, []);

  const loadPackages = useCallback(async (accessToken: string) => {
    setBusy(true);
    try {
      const rows = await request("umrah_packages?select=*&order=created_at.desc", accessToken);
      setPackages(rows as UmrahPackage[]);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load packages.");
    } finally { setBusy(false); }
  }, []);

  const verify = useCallback(async (accessToken: string) => {
    if (!SUPABASE_URL || !SUPABASE_KEY) { setError("Add the two Supabase environment variables to Cloudflare Pages and redeploy."); setChecking(false); return; }
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error("Your session has expired. Please sign in again.");
      const user = await res.json();
      const admins = await request(`admin_users?user_id=eq.${encodeURIComponent(user.id)}&select=user_id`, accessToken);
      if (!admins?.length) throw new Error("This account is not authorised as a Sunrise Travels administrator.");
      setToken(accessToken);
      await loadPackages(accessToken);
    } catch (e) {
      localStorage.removeItem(SESSION_KEY); setToken("");
      setError(e instanceof Error ? e.message : "Could not verify admin access.");
    } finally { setChecking(false); }
  }, [loadPackages]);

  useEffect(() => {
    const saved = localStorage.getItem(SESSION_KEY);
    if (saved) void verify(saved); else setChecking(false);
  }, [verify]);

  async function login(e: FormEvent) {
    e.preventDefault(); setError(""); setBusy(true);
    if (!SUPABASE_URL || !SUPABASE_KEY) {
      setError("Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to Cloudflare Pages → Settings → Environment variables, then redeploy.");
      setBusy(false); return;
    }
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.msg || data.message || "Incorrect email or password.");
      const accessToken = data.access_token as string;
      const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${accessToken}` },
      });
      const user = await userRes.json();
      const admins = await request(`admin_users?user_id=eq.${encodeURIComponent(user.id)}&select=user_id`, accessToken);
      if (!admins?.length) throw new Error("This account is not listed in admin_users.");
      localStorage.setItem(SESSION_KEY, accessToken);
      setToken(accessToken); setPassword("");
      await loadPackages(accessToken);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign in failed.");
    } finally { setBusy(false); }
  }

  function startNew() { setEditing(null); setForm(blank); setEditor(true); setError(""); setNotice(""); }
  function startEdit(pkg: UmrahPackage) { setEditing(pkg.id); setForm(formFrom(pkg)); setEditor(true); setError(""); setNotice(""); }
  function change<K extends keyof PackageForm>(key: K, value: PackageForm[K]) {
    setForm(current => ({ ...current, [key]: value }));
  }
  async function save(e: FormEvent) {
    e.preventDefault(); setError(""); setNotice("");
    if (!form.title.trim() || !form.slug.trim()) { setError("Package name and slug are required."); return; }
    setBusy(true);
    const payload = {
      ...form,
      subtitle: form.subtitle || null, description: form.description || null,
      departure_date: form.departure_date || null, return_date: form.return_date || null,
      airline: form.airline || null, makkah_hotel: form.makkah_hotel || null,
      madinah_hotel: form.madinah_hotel || null, room_type: form.room_type || null,
      transport: form.transport || null, price_from: Number(form.price_from),
      duration_days: form.duration_days ? Number(form.duration_days) : null,
      updated_at: new Date().toISOString(),
    };
    try {
      if (editing) {
        await request(`umrah_packages?id=eq.${editing}`, token, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(payload) });
        setNotice("Package updated.");
      } else {
        await request("umrah_packages", token, { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(payload) });
        setNotice("Package created.");
      }
      setEditor(false); await loadPackages(token);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save package."); }
    finally { setBusy(false); }
  }
  async function setStatus(pkg: UmrahPackage, status: Status) {
    setBusy(true); setError(""); setNotice("");
    try {
      await request(`umrah_packages?id=eq.${pkg.id}`, token, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ status, updated_at: new Date().toISOString() }) });
      setNotice(`${pkg.title} is now ${status}.`); await loadPackages(token);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update status."); }
    finally { setBusy(false); }
  }
  async function remove(pkg: UmrahPackage) {
    if (!window.confirm(`Permanently delete "${pkg.title}"?`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await request(`umrah_packages?id=eq.${pkg.id}`, token, { method: "DELETE" });
      setNotice("Package deleted."); await loadPackages(token);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not delete package."); }
    finally { setBusy(false); }
  }

  const filtered = useMemo(() => packages.filter(p =>
    `${p.title} ${p.slug}`.toLowerCase().includes(search.toLowerCase()) &&
    (filter === "all" || p.status === filter)
  ), [packages, search, filter]);

  if (checking) return <div className="grid min-h-screen place-items-center bg-[#f7f8f5] text-sm text-slate-500"><RefreshCw className="mr-2 inline h-4 w-4 animate-spin" /> Checking admin access…</div>;

  if (!token) return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f7f3] px-4 py-12">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-xl">
        <Link href="/" className="mb-8 inline-flex items-center gap-2 text-sm text-slate-500 hover:text-emerald-900"><ArrowLeft className="h-4 w-4" /> Back to website</Link>
        <div className="mb-6 grid h-14 w-14 place-items-center rounded-2xl bg-emerald-950 text-amber-300"><ShieldCheck className="h-7 w-7" /></div>
        <p className="text-xs font-bold uppercase tracking-[.2em] text-emerald-800">Sunrise Travels</p>
        <h1 className="mt-2 font-heading text-3xl font-semibold">Admin sign in</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">Sign in with your authorised administrator account.</p>
        {error && <p className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <form onSubmit={login} className="mt-6 space-y-4">
          <div><label className={label}>Email address</label><input className={input} type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></div>
          <div><label className={label}>Password</label><input className={input} type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></div>
          <button disabled={busy} className="w-full rounded-xl bg-emerald-950 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60">{busy ? "Signing in…" : "Sign in securely"}</button>
        </form>
        <p className="mt-6 text-center text-xs text-slate-400">Restricted administrator access</p>
      </section>
    </main>
  );

  return (
    <div className="min-h-screen bg-[#f6f7f4] text-slate-900">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-[#102c23] text-white lg:flex">
        <div className="flex h-20 items-center gap-3 border-b border-white/10 px-6"><div className="grid h-10 w-10 place-items-center rounded-xl bg-amber-400 text-emerald-950"><Package className="h-5 w-5" /></div><div><p className="font-heading text-lg font-semibold">Sunrise Travels</p><p className="text-[10px] uppercase tracking-[.2em] text-emerald-200/70">Admin workspace</p></div></div>
        <nav className="flex-1 p-4"><p className="px-3 py-4 text-[10px] font-bold uppercase tracking-[.2em] text-emerald-200/50">Workspace</p><div className="flex items-center gap-3 rounded-xl bg-white/10 px-3 py-3 text-sm"><Package className="h-4 w-4 text-amber-300" /> Umrah packages</div><Link href="/" className="mt-2 block rounded-xl px-3 py-3 text-sm text-emerald-100/80 hover:bg-white/5">View website</Link></nav>
        <div className="border-t border-white/10 p-4"><p className="truncate px-3 pb-3 text-xs text-emerald-100/70">{email || "Administrator"}</p><button onClick={signOut} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-emerald-100/80 hover:bg-white/10"><LogOut className="h-4 w-4" /> Sign out</button></div>
      </aside>
      <div className="lg:pl-64">
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-5 sm:px-8"><div><p className="text-sm font-semibold">Admin workspace</p><p className="text-xs text-slate-500">Umrah package management</p></div><button onClick={signOut} className="flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-red-700"><LogOut className="h-4 w-4" /> Sign out</button></header>
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8">
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-emerald-800">Management</p><h1 className="mt-2 font-heading text-3xl font-semibold sm:text-4xl">{editor ? (editing ? "Edit package" : "Add a package") : "Umrah packages"}</h1><p className="mt-2 text-sm text-slate-500">{editor ? "Enter the package details below." : "Create, edit and publish the offers on your website."}</p></div>{!editor && <button onClick={startNew} className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-950 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900"><Plus className="h-4 w-4" /> Add package</button>}</div>
          {error && <div className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"><CircleAlert className="h-4 w-4 shrink-0" /><span className="break-words">{error}</span></div>}
          {notice && <div className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"><Check className="h-4 w-4" />{notice}<button onClick={() => setNotice("")} className="ml-auto"><X className="h-4 w-4" /></button></div>}
          {editor ? (
            <form onSubmit={save} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
              <div className="mb-6 flex items-center justify-between border-b border-slate-100 pb-4"><div><h2 className="font-heading text-xl font-semibold">Package information</h2><p className="mt-1 text-xs text-slate-500">Complete the details and choose whether to publish.</p></div><button type="button" onClick={() => setEditor(false)}><X className="h-5 w-5 text-slate-400" /></button></div>
              <div className="grid gap-5 md:grid-cols-2">
                <div><label className={label}>Package name *</label><input required className={input} value={form.title} onChange={e => { const title=e.target.value; setForm(f=>({...f,title,slug: editing ? f.slug : slugify(title)})); }} /></div>
                <div><label className={label}>URL slug *</label><input required className={input} value={form.slug} onChange={e => change("slug",slugify(e.target.value))} /></div>
                <div><label className={label}>Subtitle</label><input className={input} value={form.subtitle || ""} onChange={e => change("subtitle",e.target.value)} /></div>
                <div><label className={label}>Price from (£) *</label><input required min="0" type="number" step="0.01" className={input} value={form.price_from} onChange={e => change("price_from",Number(e.target.value))} /></div>
                <div><label className={label}>Duration (days)</label><input min="1" type="number" className={input} value={form.duration_days ?? ""} onChange={e => change("duration_days",e.target.value ? Number(e.target.value) : null)} /></div>
                <div><label className={label}>Airline</label><input className={input} value={form.airline || ""} onChange={e => change("airline",e.target.value)} /></div>
                <div><label className={label}>Departure date</label><input type="date" className={input} value={form.departure_date || ""} onChange={e => change("departure_date",e.target.value)} /></div>
                <div><label className={label}>Return date</label><input type="date" className={input} value={form.return_date || ""} onChange={e => change("return_date",e.target.value)} /></div>
                <div><label className={label}>Makkah hotel</label><input className={input} value={form.makkah_hotel || ""} onChange={e => change("makkah_hotel",e.target.value)} /></div>
                <div><label className={label}>Madinah hotel</label><input className={input} value={form.madinah_hotel || ""} onChange={e => change("madinah_hotel",e.target.value)} /></div>
                <div><label className={label}>Room type</label><input className={input} value={form.room_type || ""} onChange={e => change("room_type",e.target.value)} placeholder="Quad / Triple / Double" /></div>
                <div><label className={label}>Transport</label><input className={input} value={form.transport || ""} onChange={e => change("transport",e.target.value)} /></div>
                <div className="md:col-span-2"><label className={label}>Description</label><textarea rows={4} className={input} value={form.description || ""} onChange={e => change("description",e.target.value)} /></div>
                <div><label className={label}>Inclusions (one per line)</label><textarea rows={4} className={input} value={form.inclusions.join("\n")} onChange={e => change("inclusions",e.target.value.split("\n").map(s=>s.trim()).filter(Boolean))} /></div>
                <div><label className={label}>Exclusions (one per line)</label><textarea rows={4} className={input} value={form.exclusions.join("\n")} onChange={e => change("exclusions",e.target.value.split("\n").map(s=>s.trim()).filter(Boolean))} /></div>
                <div className="md:col-span-2"><label className={label}>Image URLs (one per line)</label><textarea rows={3} className={input} value={form.image_urls.join("\n")} onChange={e => change("image_urls",e.target.value.split("\n").map(s=>s.trim()).filter(Boolean))} /></div>
                <div><label className={label}>Status</label><select className={input} value={form.status} onChange={e => change("status",e.target.value as Status)}><option value="draft">Draft — hidden</option><option value="published">Published — public</option><option value="archived">Archived — hidden</option></select></div>
                <label className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm"><input type="checkbox" checked={form.featured} onChange={e => change("featured",e.target.checked)} className="h-4 w-4 accent-emerald-900" /> Feature this package <Star className="ml-auto h-4 w-4 text-amber-500" /></label>
              </div>
              <div className="mt-8 flex flex-col-reverse justify-end gap-3 border-t border-slate-100 pt-5 sm:flex-row"><button type="button" onClick={() => setEditor(false)} className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold">Cancel</button><button disabled={busy} className="rounded-xl bg-emerald-950 px-6 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Saving…" : editing ? "Save changes" : "Create package"}</button></div>
            </form>
          ) : (
            <>
              <div className="mb-6 grid gap-4 sm:grid-cols-3">
                <Stat title="Total packages" value={packages.length} icon={<Package className="h-5 w-5" />} />
                <Stat title="Published" value={packages.filter(p=>p.status==="published").length} icon={<Eye className="h-5 w-5" />} />
                <Stat title="Drafts" value={packages.filter(p=>p.status==="draft").length} icon={<Archive className="h-5 w-5" />} />
              </div>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input className={`${input} pl-9`} placeholder="Search packages…" value={search} onChange={e => setSearch(e.target.value)} /></div><select className={`${input} sm:w-48`} value={filter} onChange={e => setFilter(e.target.value)}><option value="all">All statuses</option><option value="published">Published</option><option value="draft">Drafts</option><option value="archived">Archived</option></select></div>
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 className="font-semibold">Your packages</h2><p className="text-xs text-slate-500">{filtered.length} shown</p></div><button onClick={() => void loadPackages(token)} className="text-xs font-semibold text-emerald-900">Refresh</button></div>
                {busy && packages.length===0 ? <p className="p-10 text-center text-sm text-slate-500">Loading packages…</p> : filtered.length===0 ? <div className="p-12 text-center"><Package className="mx-auto mb-3 h-8 w-8 text-slate-300" /><p className="font-semibold">No packages found</p><p className="mt-1 text-sm text-slate-500">Add your first Umrah package.</p><button onClick={startNew} className="mt-4 text-sm font-semibold text-emerald-900">Add package</button></div> : <div className="divide-y divide-slate-100">{filtered.map(pkg=><div key={pkg.id} className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center"><div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-900"><Package className="h-5 w-5" /></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{pkg.title}</h3>{pkg.featured&&<span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-700"><Star className="h-3 w-3" /> Featured</span>}<span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${pkg.status==="published"?"bg-emerald-50 text-emerald-800":pkg.status==="draft"?"bg-amber-50 text-amber-800":"bg-slate-100 text-slate-600"}`}>{pkg.status}</span></div><p className="mt-1 truncate text-xs text-slate-500">{pkg.subtitle || pkg.slug}</p><p className="mt-2 text-sm font-semibold">£{Number(pkg.price_from).toLocaleString("en-GB")} <span className="font-normal text-slate-400">· {pkg.duration_days ? `${pkg.duration_days} days` : "Duration TBC"}</span></p></div><div className="flex gap-2"><button title="Edit" onClick={()=>startEdit(pkg)} className="rounded-lg border border-slate-200 p-2.5 hover:bg-slate-50"><Pencil className="h-4 w-4" /></button>{pkg.status==="published"?<button title="Unpublish" onClick={()=>void setStatus(pkg,"draft")} className="rounded-lg border border-slate-200 p-2.5 hover:bg-slate-50"><EyeOff className="h-4 w-4" /></button>:<button title="Publish" onClick={()=>void setStatus(pkg,"published")} className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-900 hover:bg-emerald-100"><Eye className="h-4 w-4" /></button>}<button title="Delete" onClick={()=>void remove(pkg)} className="rounded-lg border border-red-100 p-2.5 text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button></div></div>)}</div>}
              </section>
            </>
          )}
          <p className="mt-8 text-center text-xs text-slate-400">Sunrise Travels · Admin workspace</p>
        </main>
      </div>
    </div>
  );
}

function Stat({ title, value, icon }: { title: string; value: number; icon: React.ReactNode }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between text-slate-500"><span className="text-xs font-semibold uppercase tracking-wide">{title}</span><span className="text-emerald-800">{icon}</span></div><p className="mt-3 text-3xl font-semibold">{value}</p></div>;
}
