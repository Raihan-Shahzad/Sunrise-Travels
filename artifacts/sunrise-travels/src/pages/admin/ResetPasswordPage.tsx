import { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { errorMessage, fetchAuthUser, readRecoveryLink, updatePassword } from "@/admin/api";

const input = "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-800 focus:ring-2 focus:ring-emerald-800/10";
const label = "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600";

function passwordProblem(password: string) {
  if (password.length < 8) return "Use at least 8 characters.";
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return "Include at least one letter and one number.";
  }
  return "";
}

export default function ResetPasswordPage() {
  const [link] = useState(() => readRecoveryLink());
  const [status, setStatus] = useState<"checking" | "ready" | "invalid" | "done">(
    link.error || !link.accessToken ? "invalid" : "checking",
  );
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status !== "checking") return;
    let active = true;
    fetchAuthUser(link.accessToken)
      .then(() => { if (active) setStatus("ready"); })
      .catch(() => { if (active) setStatus("invalid"); });
    return () => { active = false; };
  }, [link.accessToken, status]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("The passwords do not match.");
      return;
    }
    const problem = passwordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    try {
      await updatePassword(link.accessToken, password);
      // Remove the one-time recovery tokens from the address bar.
      window.history.replaceState(null, "", window.location.pathname);
      setStatus("done");
    } catch (e) {
      setError(errorMessage(e, "The password could not be updated. Request a new reset link and try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f7f3] px-4 py-12">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-xl">
        <Link href="/" className="mb-8 inline-flex items-center gap-2 text-sm text-slate-500 hover:text-emerald-900">
          <ArrowLeft className="h-4 w-4" /> Back to website
        </Link>
        <div className="mb-6 grid h-14 w-14 place-items-center rounded-2xl bg-emerald-950 text-amber-300">
          {status === "done" ? <CheckCircle2 className="h-7 w-7" /> : <ShieldCheck className="h-7 w-7" />}
        </div>
        <p className="text-xs font-bold uppercase tracking-[.2em] text-emerald-800">Sunrise Travels</p>
        <h1 className="mt-2 font-heading text-3xl font-semibold">
          {status === "done" ? "Password updated" : "Set a new password"}
        </h1>

        {status === "checking" && (
          <p className="mt-4 inline-flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking your reset link…
          </p>
        )}

        {status === "invalid" && (
          <>
            <p className="mt-3 text-sm leading-6 text-slate-500">
              This password reset link is invalid or has expired. Reset links can only be used once.
            </p>
            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              Open the admin sign-in page and choose <span className="font-semibold">Forgot password?</span> to
              request a new link.
            </p>
            <Link
              href="/admin"
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-950 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-900"
            >
              Go to admin sign in
            </Link>
          </>
        )}

        {status === "ready" && (
          <>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Choose a new password for your Sunrise Travels admin account.
            </p>
            {error && (
              <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>
            )}
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label className={label} htmlFor="reset-password">New password</label>
                <div className="relative">
                  <input
                    id="reset-password"
                    className={`${input} pr-11`}
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    value={password}
                    onChange={event => { setError(""); setPassword(event.target.value); }}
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
              <div>
                <label className={label} htmlFor="reset-confirm">Confirm new password</label>
                <input
                  id="reset-confirm"
                  className={input}
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  value={confirm}
                  onChange={event => { setError(""); setConfirm(event.target.value); }}
                />
              </div>
              <p className="text-xs leading-5 text-slate-500">
                At least 8 characters, including a letter and a number.
              </p>
              <button
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-950 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                {busy ? "Updating…" : "Update password"}
              </button>
            </form>
          </>
        )}

        {status === "done" && (
          <>
            <p className="mt-3 text-sm leading-6 text-slate-500">
              Your password has been changed. Sign in with your new password.
            </p>
            <Link
              href="/admin"
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-950 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-900"
            >
              Go to admin sign in
            </Link>
          </>
        )}
      </section>
    </main>
  );
}
