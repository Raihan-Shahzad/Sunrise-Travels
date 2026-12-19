import { ChangeEvent, FormEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { DayPicker } from "react-day-picker";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Archive, ArrowLeft, ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Moon, PlaneLanding, PlaneTakeoff, Check, CircleAlert, Clock, Eye, EyeOff, FileEdit, ImagePlus, LogOut,
  Package, Pencil, Plus, RefreshCw, Search, ShieldCheck, Star, Trash2, Upload, X,
} from "lucide-react";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const SESSION_KEY = "sunrise_admin_access_token";
const IMAGE_BUCKET = "umrah-images";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

type Status = "draft" | "published" | "archived";
type UmrahPackage = {
  id: string; title: string; slug: string; subtitle: string | null;
  description: string | null; price_from: number; currency: string;
  duration_days: number | null; departure_date: string | null; return_date: string | null;
  airline: string | null; makkah_hotel: string | null; madinah_hotel: string | null;
  makkah_hotel_stars: number | null; madinah_hotel_stars: number | null;
  room_type: string | null; transport: string | null; inclusions: string[];
  exclusions: string[]; image_urls: string[]; featured: boolean; status: Status;
};
type PackageForm = Omit<UmrahPackage, "id">;

const blank: PackageForm = {
  title: "", slug: "", subtitle: "", description: "", price_from: 0, currency: "GBP",
  duration_days: 14, departure_date: "", return_date: "", airline: "",
  makkah_hotel: "", madinah_hotel: "", makkah_hotel_stars: null, madinah_hotel_stars: null,
  room_type: "", transport: "", inclusions: [], exclusions: [], image_urls: [], featured: false, status: "draft",
};

const STATUS_OPTIONS: { value: Status; label: string; hint: string; icon: typeof Eye; active: string; dot: string }[] = [
  { value: "draft", label: "Draft", hint: "Hidden — still working on it", icon: FileEdit, active: "border-amber-400 bg-amber-50 text-amber-900 ring-2 ring-amber-400/30", dot: "bg-amber-500" },
  { value: "published", label: "Published", hint: "Live on the Umrah page", icon: Eye, active: "border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-600/30", dot: "bg-emerald-600" },
  { value: "archived", label: "Archived", hint: "Hidden — kept for records", icon: Archive, active: "border-slate-500 bg-slate-100 text-slate-800 ring-2 ring-slate-500/25", dot: "bg-slate-500" },
];
const STATUS_BADGE: Record<Status, string> = {
  published: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
  draft: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  archived: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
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

async function uploadImage(file: File, token: string): Promise<string> {
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `packages/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${IMAGE_BUCKET}/${path}`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_KEY!,
      Authorization: `Bearer ${token}`,
      "Content-Type": file.type,
      "x-upsert": "false",
      "Cache-Control": "3600",
    },
    body: file,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Image upload failed (${res.status})`);
  }
  return `${SUPABASE_URL}/storage/v1/object/public/${IMAGE_BUCKET}/${path}`;
}

const PUBLIC_PREFIX = `/storage/v1/object/public/${IMAGE_BUCKET}/`;
function storagePath(url: string) {
  const i = url.indexOf(PUBLIC_PREFIX);
  return i === -1 ? null : decodeURIComponent(url.slice(i + PUBLIC_PREFIX.length).split("?")[0]);
}
// Removes images from the umrah-images bucket. Only files in this bucket are touched; failures are ignored
// so a storage hiccup never blocks saving or deleting a package.
async function deleteImages(urls: string[], token: string) {
  const paths = urls.map(storagePath).filter((p): p is string => !!p);
  if (!paths.length) return;
  try {
    await fetch(`${SUPABASE_URL}/storage/v1/object/${IMAGE_BUCKET}`, {
      method: "DELETE",
      headers: { apikey: SUPABASE_KEY!, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: paths }),
    });
  } catch { /* ignore */ }
}

function slugify(value: string) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
function uniqueSlug(title: string, taken: Set<string>) {
  const base = slugify(title) || "umrah-package";
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
function formFrom(pkg: UmrahPackage): PackageForm {
  const { id: _id, ...rest } = pkg;
  return {
    ...blank, ...rest,
    price_from: Number(pkg.price_from),
    inclusions: pkg.inclusions ?? [], exclusions: pkg.exclusions ?? [], image_urls: pkg.image_urls ?? [],
  };
}
function formatDate(value: string | null) {
  if (!value) return "";
  const d = new Date(`${value}T00:00:00`);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
function formatPrice(value: number) {
  return `£${Number(value || 0).toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;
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
  const [uploading, setUploading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  // Images the package had when the editor opened, and images uploaded during this edit session.
  const [savedImages, setSavedImages] = useState<string[]>([]);
  const [sessionUploads, setSessionUploads] = useState<string[]>([]);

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

  function startNew() { setEditing(null); setForm(blank); setSavedImages([]); setSessionUploads([]); setEditor(true); setError(""); setNotice(""); }
  function startEdit(pkg: UmrahPackage) {
    const f = formFrom(pkg);
    setEditing(pkg.id); setForm(f); setSavedImages(f.image_urls); setSessionUploads([]); setEditor(true); setError(""); setNotice("");
  }
  function cancelEdit() {
    void deleteImages(sessionUploads, token);
    setSessionUploads([]); setEditor(false);
  }
  function change<K extends keyof PackageForm>(key: K, value: PackageForm[K]) {
    setForm(current => ({ ...current, [key]: value }));
  }

  async function onPickImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) { setError("Please choose a JPG, PNG or WebP image."); return; }
    if (file.size > MAX_IMAGE_BYTES) { setError("That image is larger than 5 MB. Please choose a smaller one."); return; }
    setUploading(true);
    try {
      const url = await uploadImage(file, token);
      setSessionUploads(u => [...u, url]);
      setForm(f => ({ ...f, image_urls: [url, ...f.image_urls.slice(1)] }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image upload failed.");
    } finally { setUploading(false); }
  }

  async function save(e: FormEvent) {
    e.preventDefault(); setError(""); setNotice("");
    if (!form.title.trim()) { setError("Package name is required."); return; }
    if (form.departure_date && form.return_date && form.return_date < form.departure_date) {
      setError("Return date must be after the departure date."); return;
    }
    setBusy(true);
    const taken = new Set(packages.filter(p => p.id !== editing).map(p => p.slug));
    // Description and inclusions are no longer edited here, so leave any saved values untouched.
    const { description: _description, inclusions: _inclusions, ...editable } = form;
    const payload = {
      ...editable,
      title: form.title.trim(),
      slug: uniqueSlug(form.title, taken),
      subtitle: form.subtitle?.trim() || null,
      departure_date: form.departure_date || null, return_date: form.return_date || null,
      airline: form.airline || null, makkah_hotel: form.makkah_hotel?.trim() || null,
      madinah_hotel: form.madinah_hotel?.trim() || null, room_type: form.room_type || null,
      transport: form.transport || null, price_from: Number(form.price_from) || 0,
      duration_days: form.duration_days ? Number(form.duration_days) : null,
      makkah_hotel_stars: form.makkah_hotel_stars || null,
      madinah_hotel_stars: form.madinah_hotel_stars || null,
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
      // Clean up images that are no longer used by this package.
      const kept = new Set(form.image_urls);
      void deleteImages([...savedImages, ...sessionUploads].filter(u => !kept.has(u)), token);
      setSavedImages([]); setSessionUploads([]);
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
      await deleteImages(pkg.image_urls ?? [], token);
      setNotice("Package and its image deleted."); await loadPackages(token);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not delete package."); }
    finally { setBusy(false); }
  }

  const filtered = useMemo(() => packages.filter(p =>
    `${p.title} ${p.subtitle ?? ""}`.toLowerCase().includes(search.toLowerCase()) &&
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

  const image = form.image_urls[0];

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
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-emerald-800">Management</p><h1 className="mt-2 font-heading text-3xl font-semibold sm:text-4xl">{editor ? (editing ? "Edit package" : "Add a package") : "Umrah packages"}</h1><p className="mt-2 text-sm text-slate-500">{editor ? "Fill in the details — the preview shows exactly how it will look on the website." : "Create, edit and publish the offers on your website."}</p></div>{!editor && <button onClick={startNew} className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-950 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-900"><Plus className="h-4 w-4" /> Add package</button>}</div>
          {error && <div className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"><CircleAlert className="h-4 w-4 shrink-0" /><span className="break-words">{error}</span><button onClick={() => setError("")} className="ml-auto"><X className="h-4 w-4" /></button></div>}
          {notice && <div className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"><Check className="h-4 w-4" />{notice}<button onClick={() => setNotice("")} className="ml-auto"><X className="h-4 w-4" /></button></div>}
          {editor ? (
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
              <form onSubmit={save} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
                <div className="mb-6 flex items-center justify-between border-b border-slate-100 pb-4"><div><h2 className="font-heading text-xl font-semibold">Package details</h2><p className="mt-1 text-xs text-slate-500">Only the package name is required.</p></div><button type="button" aria-label="Close" onClick={cancelEdit}><X className="h-5 w-5 text-slate-400" /></button></div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <div className="sm:col-span-2"><label className={label}>Package name *</label><input required className={input} placeholder="e.g. 14 Night Ramadan Umrah" value={form.title} onChange={e => change("title", e.target.value)} /></div>
                  <div><label className={label}>Price from (£)</label><input min="0" type="number" step="1" className={input} value={form.price_from || ""} onChange={e => change("price_from", Number(e.target.value))} placeholder="1150" /></div>
                  <div><label className={label}>Duration (days)</label><input min="1" type="number" className={input} value={form.duration_days ?? ""} onChange={e => change("duration_days", e.target.value ? Number(e.target.value) : null)} /></div>
                  <div className="sm:col-span-2">
                    <label className={label}>Travel dates</label>
                    <TravelDates
                      departure={form.departure_date || ""}
                      returnDate={form.return_date || ""}
                      onDeparture={v => setForm(f => ({ ...f, departure_date: v, return_date: f.return_date && v && f.return_date < v ? "" : f.return_date }))}
                      onReturn={v => change("return_date", v)}
                    />
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                    <label className={label}>🕋 Makkah hotel</label>
                    <input className={input} placeholder="e.g. Swissotel Makkah" value={form.makkah_hotel || ""} onChange={e => change("makkah_hotel", e.target.value)} />
                    <p className="mb-1.5 mt-3 text-xs font-semibold text-slate-500">Star rating</p>
                    <StarPicker value={form.makkah_hotel_stars} onChange={v => change("makkah_hotel_stars", v)} />
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                    <label className={label}>🕌 Madinah hotel</label>
                    <input className={input} placeholder="e.g. Pullman Zamzam Madinah" value={form.madinah_hotel || ""} onChange={e => change("madinah_hotel", e.target.value)} />
                    <p className="mb-1.5 mt-3 text-xs font-semibold text-slate-500">Star rating</p>
                    <StarPicker value={form.madinah_hotel_stars} onChange={v => change("madinah_hotel_stars", v)} />
                  </div>

                  <div className="sm:col-span-2">
                    <label className={label}>Package image</label>
                    <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => void onPickImage(e)} />
                    {image ? (
                      <div className="flex items-center gap-4 rounded-xl border border-slate-200 p-3">
                        <img src={image} alt="" className="h-20 w-28 rounded-lg object-cover" />
                        <div className="flex flex-1 flex-wrap gap-2">
                          <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-60">{uploading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} {uploading ? "Uploading…" : "Replace"}</button>
                          <button type="button" onClick={() => change("image_urls", form.image_urls.slice(1))} className="inline-flex items-center gap-2 rounded-lg border border-red-100 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /> Remove</button>
                        </div>
                      </div>
                    ) : (
                      <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-200 px-4 py-8 text-sm text-slate-500 hover:border-emerald-700 hover:bg-emerald-50/40 disabled:opacity-60">
                        {uploading ? <RefreshCw className="h-6 w-6 animate-spin text-emerald-800" /> : <ImagePlus className="h-6 w-6 text-emerald-800" />}
                        <span className="font-semibold text-slate-700">{uploading ? "Uploading image…" : "Upload an image from this device"}</span>
                        <span className="text-xs">JPG, PNG or WebP · up to 5 MB</span>
                      </button>
                    )}
                  </div>

                  <div className="sm:col-span-2"><label className={label}>Short subtitle (optional)</label><input className={input} placeholder="e.g. Best Value, Most Popular" maxLength={40} value={form.subtitle || ""} onChange={e => change("subtitle", e.target.value)} /></div>

                  <div className="sm:col-span-2">
                    <label className={label}>Status</label>
                    <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Status">
                      {STATUS_OPTIONS.map(opt => {
                        const Icon = opt.icon; const on = form.status === opt.value;
                        return (
                          <button key={opt.value} type="button" role="radio" aria-checked={on} onClick={() => change("status", opt.value)}
                            className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${on ? opt.active : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"}`}>
                            <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${on ? "bg-white/80" : "bg-slate-100"}`}><Icon className="h-4 w-4" /></span>
                            <span className="min-w-0">
                              <span className="flex items-center gap-1.5 text-sm font-semibold"><span className={`h-2 w-2 rounded-full ${opt.dot}`} />{opt.label}</span>
                              <span className="mt-0.5 block text-xs opacity-80">{opt.hint}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <button type="button" role="switch" aria-checked={form.featured} onClick={() => change("featured", !form.featured)}
                      className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-colors ${form.featured ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}>
                      <Star className={`h-5 w-5 ${form.featured ? "fill-amber-400 text-amber-500" : "text-slate-400"}`} />
                      <span className="flex-1"><span className="block font-semibold">Featured package</span><span className="text-xs text-slate-500">Featured packages appear first on the website</span></span>
                      <span className={`relative h-6 w-11 rounded-full transition-colors ${form.featured ? "bg-emerald-800" : "bg-slate-300"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${form.featured ? "left-[22px]" : "left-0.5"}`} /></span>
                    </button>
                  </div>

                </div>

                <div className="mt-8 flex flex-col-reverse justify-end gap-3 border-t border-slate-100 pt-5 sm:flex-row"><button type="button" onClick={cancelEdit} className="rounded-xl border border-slate-200 px-5 py-3 text-sm font-semibold">Cancel</button><button disabled={busy || uploading} className="rounded-xl bg-emerald-950 px-6 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Saving…" : editing ? "Save changes" : "Create package"}</button></div>
              </form>

              <aside className="lg:sticky lg:top-6">
                <p className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[.2em] text-slate-500"><Eye className="h-4 w-4" /> Live website preview</p>
                <PreviewCard form={form} />
                <p className="mt-3 text-center text-xs text-slate-400">{form.status === "published" ? "This package will be visible on the Umrah page." : `This package is ${form.status} and hidden from visitors.`}</p>
              </aside>
            </div>
          ) : (
            <>
              <div className="mb-6 grid gap-4 sm:grid-cols-3">
                <Stat title="Total packages" value={packages.length} icon={<Package className="h-5 w-5" />} />
                <Stat title="Published" value={packages.filter(p => p.status === "published").length} icon={<Eye className="h-5 w-5" />} />
                <Stat title="Drafts" value={packages.filter(p => p.status === "draft").length} icon={<FileEdit className="h-5 w-5" />} />
              </div>
              <div className="mb-4 flex flex-col gap-3 sm:flex-row"><div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input className={`${input} pl-9`} placeholder="Search packages…" value={search} onChange={e => setSearch(e.target.value)} /></div><select className={`${input} sm:w-48`} value={filter} onChange={e => setFilter(e.target.value)}><option value="all">All statuses</option><option value="published">Published</option><option value="draft">Drafts</option><option value="archived">Archived</option></select></div>
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 className="font-semibold">Your packages</h2><p className="text-xs text-slate-500">{filtered.length} shown</p></div><button onClick={() => void loadPackages(token)} className="text-xs font-semibold text-emerald-900">Refresh</button></div>
                {busy && packages.length === 0 ? <p className="p-10 text-center text-sm text-slate-500">Loading packages…</p> : filtered.length === 0 ? <div className="p-12 text-center"><Package className="mx-auto mb-3 h-8 w-8 text-slate-300" /><p className="font-semibold">No packages found</p><p className="mt-1 text-sm text-slate-500">Add your first Umrah package.</p><button onClick={startNew} className="mt-4 text-sm font-semibold text-emerald-900">Add package</button></div> : <div className="divide-y divide-slate-100">{filtered.map(pkg => <div key={pkg.id} className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center">
                  {pkg.image_urls?.[0] ? <img src={pkg.image_urls[0]} alt="" className="h-12 w-16 shrink-0 rounded-xl object-cover" /> : <div className="grid h-12 w-16 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-900"><Package className="h-5 w-5" /></div>}
                  <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{pkg.title}</h3>{pkg.featured && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-700"><Star className="h-3 w-3" /> Featured</span>}<span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${STATUS_BADGE[pkg.status]}`}>{pkg.status}</span></div>{pkg.subtitle && <p className="mt-1 truncate text-xs text-slate-500">{pkg.subtitle}</p>}<p className="mt-2 text-sm font-semibold">{formatPrice(pkg.price_from)} <span className="font-normal text-slate-400">· {pkg.duration_days ? `${pkg.duration_days} days` : "Duration TBC"}{pkg.departure_date ? ` · ${formatDate(pkg.departure_date)}` : ""}</span></p></div>
                  <div className="flex gap-2"><button title="Edit" onClick={() => startEdit(pkg)} className="rounded-lg border border-slate-200 p-2.5 hover:bg-slate-50"><Pencil className="h-4 w-4" /></button>{pkg.status === "published" ? <button title="Unpublish" onClick={() => void setStatus(pkg, "draft")} className="rounded-lg border border-slate-200 p-2.5 hover:bg-slate-50"><EyeOff className="h-4 w-4" /></button> : <button title="Publish" onClick={() => void setStatus(pkg, "published")} className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-emerald-900 hover:bg-emerald-100"><Eye className="h-4 w-4" /></button>}<button title="Delete" onClick={() => void remove(pkg)} className="rounded-lg border border-red-100 p-2.5 text-red-600 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button></div>
                </div>)}</div>}
              </section>
            </>
          )}
          <p className="mt-8 text-center text-xs text-slate-400">Sunrise Travels · Admin workspace</p>
        </main>
      </div>
    </div>
  );
}

function toIso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fromIso(v: string) {
  if (!v) return undefined;
  const d = new Date(`${v}T00:00:00`);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

const calendarClasses = {
  root: "relative",
  months: "relative",
  month: "space-y-3",
  month_caption: "flex h-9 items-center justify-center",
  caption_label: "font-heading text-base font-semibold text-emerald-950",
  nav: "absolute inset-x-0 top-0 flex h-9 items-center justify-between",
  button_previous: "grid h-9 w-9 place-items-center rounded-full text-emerald-900 hover:bg-emerald-50 disabled:opacity-30",
  button_next: "grid h-9 w-9 place-items-center rounded-full text-emerald-900 hover:bg-emerald-50 disabled:opacity-30",
  month_grid: "w-full border-collapse",
  weekdays: "flex",
  weekday: "w-10 pb-1 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-400",
  week: "mt-1 flex",
  day: "h-10 w-10 p-0 text-center text-sm",
  day_button: "h-10 w-10 rounded-full font-medium text-slate-700 transition-colors hover:bg-emerald-50 hover:text-emerald-900 disabled:pointer-events-none",
  selected: "[&>button]:bg-emerald-900 [&>button]:text-white [&>button]:shadow-md [&>button]:hover:bg-emerald-800 [&>button]:hover:text-white",
  today: "[&>button]:font-bold [&>button]:text-amber-600 [&>button]:ring-1 [&>button]:ring-amber-300",
  outside: "[&>button]:text-slate-300",
  disabled: "[&>button]:text-slate-300 [&>button]:line-through",
  hidden: "invisible",
};

function DateTile({ kind, value, onChange, minDate }: { kind: "departure" | "return"; value: string; onChange: (v: string) => void; minDate?: Date }) {
  const [open, setOpen] = useState(false);
  const selected = fromIso(value);
  const Icon = kind === "departure" ? PlaneTakeoff : PlaneLanding;
  const title = kind === "departure" ? "Departure" : "Return";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={`group flex w-full items-center gap-3 rounded-xl border bg-white p-3 text-left transition-all hover:border-emerald-700 hover:shadow-sm ${open ? "border-emerald-700 ring-2 ring-emerald-800/10" : "border-slate-200"}`}>
          <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${selected ? "bg-emerald-900 text-amber-300" : "bg-emerald-50 text-emerald-800"}`}><Icon className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-bold uppercase tracking-[.18em] text-slate-400">{title}</span>
            {selected ? (
              <>
                <span className="block truncate font-heading text-base font-semibold text-slate-900">{selected.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</span>
                <span className="block text-xs text-slate-500">{selected.toLocaleDateString("en-GB", { weekday: "long" })}</span>
              </>
            ) : (
              <span className="block text-sm font-medium text-slate-400">Select a date</span>
            )}
          </span>
          <CalendarDays className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-emerald-700" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto rounded-2xl border-slate-200 bg-white p-0 shadow-xl">
        <div className="flex items-center gap-2 rounded-t-2xl bg-[#102c23] px-4 py-3 text-white">
          <Icon className="h-4 w-4 text-amber-300" />
          <span className="text-sm font-semibold">Choose {title.toLowerCase()} date</span>
        </div>
        <div className="p-3">
          <DayPicker
            mode="single"
            weekStartsOn={1}
            selected={selected}
            defaultMonth={selected ?? minDate}
            disabled={minDate ? { before: minDate } : undefined}
            onSelect={d => { onChange(d ? toIso(d) : ""); if (d) setOpen(false); }}
            classNames={calendarClasses}
            components={{ Chevron: ({ orientation }) => orientation === "left" ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" /> }}
          />
        </div>
        {value && (
          <div className="flex justify-end border-t border-slate-100 px-3 py-2">
            <button type="button" onClick={() => { onChange(""); setOpen(false); }} className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-50 hover:text-red-600">Clear date</button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function TravelDates({ departure, returnDate, onDeparture, onReturn }: { departure: string; returnDate: string; onDeparture: (v: string) => void; onReturn: (v: string) => void }) {
  const dep = fromIso(departure); const ret = fromIso(returnDate);
  const nights = dep && ret ? Math.round((ret.getTime() - dep.getTime()) / 86400000) : null;
  return (
    <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-emerald-50/60 to-amber-50/40 p-3">
      <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
        <DateTile kind="departure" value={departure} onChange={onDeparture} />
        <div className="flex items-center justify-center">
          {nights !== null && nights > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm"><Moon className="h-3.5 w-3.5 text-amber-300" />{nights} night{nights === 1 ? "" : "s"}</span>
          ) : (
            <span className="grid h-8 w-8 place-items-center rounded-full bg-white text-slate-400 shadow-sm"><ArrowRight className="h-4 w-4 rotate-90 sm:rotate-0" /></span>
          )}
        </div>
        <DateTile kind="return" value={returnDate} onChange={onReturn} minDate={dep} />
      </div>
    </div>
  );
}

function StarPicker({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map(n => (
        <button key={n} type="button" aria-label={`${n} star${n > 1 ? "s" : ""}`} onClick={() => onChange(value === n ? null : n)} className="rounded p-0.5 hover:scale-110">
          <Star className={`h-6 w-6 ${value && n <= value ? "fill-amber-400 text-amber-400" : "text-slate-300"}`} />
        </button>
      ))}
      <span className="ml-2 text-xs text-slate-500">{value ? `${value}-star` : "Not set"}</span>
    </div>
  );
}

function Stars({ count }: { count: number | null }) {
  if (!count) return null;
  return <span className="inline-flex gap-0.5 text-amber-400">{Array.from({ length: count }, (_, i) => <Star key={i} className="h-3 w-3 fill-current" />)}</span>;
}

function PreviewCard({ form }: { form: PackageForm }) {
  const image = form.image_urls[0];
  const dates = [formatDate(form.departure_date), formatDate(form.return_date)].filter(Boolean).join(" – ");
  return (
    <div className={`overflow-hidden rounded-2xl border-2 bg-white shadow-sm ${form.featured ? "border-amber-400" : "border-slate-200"}`}>
      {form.subtitle?.trim() && <div className="bg-amber-500 px-4 py-1.5 text-center text-xs font-bold uppercase tracking-wider text-[#0D2B1D]">✦ {form.subtitle}</div>}
      <div className="relative aspect-[16/9] bg-gradient-to-br from-emerald-900 to-[#0D2B1D]">
        {image ? <img src={image} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-emerald-200/60"><ImagePlus className="h-8 w-8" /></div>}
      </div>
      <div className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-heading text-lg font-bold text-slate-900">{form.title.trim() || "Package name"}</h3>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
              {form.duration_days ? <span className="flex items-center gap-1"><Clock className="h-3 w-3" />{form.duration_days} days</span> : null}
              {dates && <span className="flex items-center gap-1"><CalendarDays className="h-3 w-3" />{dates}</span>}
            </div>
          </div>
          <div className="shrink-0 text-right"><span className="text-[10px] text-slate-400">From</span><div className="text-xl font-bold text-emerald-700">{formatPrice(form.price_from)}</div><span className="text-[10px] text-slate-400">per person</span></div>
        </div>
        <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2 text-slate-700"><span>🕋</span><strong>Makkah:</strong><span>{form.makkah_hotel?.trim() || "Hotel TBC"}</span><Stars count={form.makkah_hotel_stars} /></div>
          <div className="flex flex-wrap items-center gap-2 text-slate-700"><span>🕌</span><strong>Madinah:</strong><span>{form.madinah_hotel?.trim() || "Hotel TBC"}</span><Stars count={form.madinah_hotel_stars} /></div>
        </div>
      </div>
    </div>
  );
}

function Stat({ title, value, icon }: { title: string; value: number; icon: ReactNode }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-5"><div className="flex items-center justify-between text-slate-500"><span className="text-xs font-semibold uppercase tracking-wide">{title}</span><span className="text-emerald-800">{icon}</span></div><p className="mt-3 text-3xl font-semibold">{value}</p></div>;
}
