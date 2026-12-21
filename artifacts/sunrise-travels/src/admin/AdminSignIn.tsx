import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { ArrowLeft, Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react";
import { useAdmin } from "@/admin/AdminProvider";
import { MISSING_CONFIG_MESSAGE, supabaseConfigured } from "@/lib/supabase-config";

const input = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-800 focus:ring-2 focus:ring-emerald-800/10";
const label = "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600";

export default function AdminSignIn() {
  const { signIn, error, clearError } = useAdmin();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    await signIn(email.trim(), password);
    setBusy(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f7f3] px-4 py-12">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-xl">
        <Link href="/" className="mb-8 inline-flex items-center gap-2 text-sm text-slate-500 hover:text-emerald-900">
          <ArrowLeft className="h-4 w-4" /> Back to website
        </Link>
        <div className="mb-6 grid h-14 w-14 place-items-center rounded-2xl bg-emerald-950 text-amber-300">
          <ShieldCheck className="h-7 w-7" />
        </div>
        <p className="text-xs font-bold uppercase tracking-[.2em] text-emerald-800">Sunrise Travels</p>
        <h1 className="mt-2 font-heading text-3xl font-semibold">Admin sign in</h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">Sign in with your authorised administrator account.</p>
        {(error || !supabaseConfigured) && (
          <p className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error || MISSING_CONFIG_MESSAGE}
          </p>
        )}
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className={label} htmlFor="admin-email">Email address</label>
            <input
              id="admin-email"
              className={input}
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={event => { clearError(); setEmail(event.target.value); }}
            />
          </div>
          <div>
            <label className={label} htmlFor="admin-password">Password</label>
            <div className="relative">
              <input
                id="admin-password"
                className={`${input} pr-11`}
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={event => { clearError(); setPassword(event.target.value); }}
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword(value => !value)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <button
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-950 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {busy ? "Signing in…" : "Sign in securely"}
          </button>
        </form>
        <p className="mt-6 text-center text-xs text-slate-400">Restricted administrator access</p>
      </section>
    </main>
  );
}
