import { useEffect, useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound, Loader2, Mail, Save, ShieldCheck } from "lucide-react";
import { useAdmin } from "@/admin/AdminProvider";
import { ApiError, errorMessage, requestAccessToken, rpc, updatePassword } from "@/admin/api";
import {
  ErrorBanner, SectionCard, SuccessBanner, inputClass, labelClass, primaryButtonClass,
} from "@/admin/enquiry-ui";
import { initials } from "@/admin/format";

function passwordProblem(password: string) {
  if (password.length < 8) return "Use at least 8 characters.";
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return "Include at least one letter and one number.";
  }
  return "";
}

function PasswordField({
  id, label, value, onChange, autoComplete, disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  disabled?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label className={labelClass} htmlFor={id}>{label}</label>
      <div className="relative">
        <input
          id={id}
          className={`${inputClass} pr-11`}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          required
          disabled={disabled}
          value={value}
          onChange={event => onChange(event.target.value)}
        />
        <button
          type="button"
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          onClick={() => setVisible(current => !current)}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}

export default function AgentProfilePage() {
  const { token, staff, isAdmin, refreshProfile } = useAdmin();

  const [fullName, setFullName] = useState(staff?.full_name ?? "");
  const [phone, setPhone] = useState(staff?.phone ?? "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileSaved, setProfileSaved] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSaved, setPasswordSaved] = useState("");

  useEffect(() => {
    setFullName(staff?.full_name ?? "");
    setPhone(staff?.phone ?? "");
  }, [staff?.full_name, staff?.phone]);

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setSavingProfile(true);
    setProfileError("");
    setProfileSaved("");
    try {
      await rpc("update_own_profile", { p_full_name: fullName.trim(), p_phone: phone.trim() || null }, token);
      await refreshProfile();
      setProfileSaved("Your profile has been updated.");
    } catch (e) {
      setProfileError(errorMessage(e, "Could not save your profile."));
    } finally {
      setSavingProfile(false);
    }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    setPasswordError("");
    setPasswordSaved("");

    if (!staff?.email) {
      setPasswordError("Your account has no email address on file, so the password cannot be verified here.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("The new passwords do not match.");
      return;
    }
    const problem = passwordProblem(newPassword);
    if (problem) {
      setPasswordError(problem);
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError("Choose a password that is different from your current one.");
      return;
    }

    setSavingPassword(true);
    try {
      // Verify the current password through Supabase Authentication before changing it.
      await requestAccessToken(staff.email, currentPassword);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 400 || e.status === 401)) {
        setPasswordError("Your current password is incorrect.");
      } else {
        setPasswordError(errorMessage(e, "Could not verify your current password."));
      }
      setSavingPassword(false);
      return;
    }

    try {
      await updatePassword(token, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSaved("Your password has been changed. Use the new password the next time you sign in.");
    } catch (e) {
      setPasswordError(errorMessage(e, "The password could not be changed."));
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div>
      <div className="mb-6">
        <p className="text-xs font-bold uppercase tracking-[.2em] text-emerald-800">Account</p>
        <h1 className="mt-1 font-heading text-3xl font-semibold sm:text-4xl">My profile</h1>
        <p className="mt-2 text-sm text-slate-500">
          Your details are used across enquiries, interactions and the audit trail.
        </p>
      </div>

      <section className="mb-5 flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-emerald-950 text-lg font-semibold text-amber-200">
          {initials(staff?.full_name ?? "Staff")}
        </span>
        <div className="min-w-0">
          <p className="font-heading text-xl font-semibold text-slate-900">{staff?.full_name ?? "Staff member"}</p>
          <p className="mt-0.5 text-sm text-slate-500">{staff?.email ?? "No email address on file"}</p>
        </div>
        <span className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
          <ShieldCheck className="h-3.5 w-3.5" /> {isAdmin ? "Administrator" : "Agent"}
        </span>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <SectionCard title="Your details" description="Shown wherever your name is recorded">
          <form onSubmit={saveProfile} className="space-y-4">
            <ErrorBanner message={profileError} onDismiss={() => setProfileError("")} />
            <SuccessBanner message={profileSaved} onDismiss={() => setProfileSaved("")} />

            <div>
              <label className={labelClass} htmlFor="profile-name">Full name</label>
              <input
                id="profile-name"
                className={inputClass}
                required
                maxLength={120}
                value={fullName}
                onChange={event => setFullName(event.target.value)}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="profile-phone">Phone number</label>
              <input
                id="profile-phone"
                className={inputClass}
                type="tel"
                autoComplete="tel"
                maxLength={40}
                placeholder="e.g. 07700 900123"
                value={phone}
                onChange={event => setPhone(event.target.value)}
              />
            </div>

            <div>
              <label className={labelClass} htmlFor="profile-email">Email address</label>
              <div className="relative">
                <input
                  id="profile-email"
                  className={`${inputClass} pl-9`}
                  value={staff?.email ?? ""}
                  readOnly
                  disabled
                />
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Your email address is managed by your login and can only be changed by an administrator.
              </p>
            </div>

            <p className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500">
              Changing your name updates it on new enquiries, interactions and audit entries. Records you have
              already saved keep the name they were saved with.
            </p>

            <button type="submit" className={primaryButtonClass} disabled={savingProfile}>
              {savingProfile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {savingProfile ? "Saving…" : "Save details"}
            </button>
          </form>
        </SectionCard>

        <SectionCard title="Change password" description="Use your current password to set a new one">
          <form onSubmit={changePassword} className="space-y-4">
            <ErrorBanner message={passwordError} onDismiss={() => setPasswordError("")} />
            <SuccessBanner message={passwordSaved} onDismiss={() => setPasswordSaved("")} />

            <PasswordField
              id="current-password"
              label="Current password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={setCurrentPassword}
            />
            <PasswordField
              id="new-password"
              label="New password"
              autoComplete="new-password"
              value={newPassword}
              onChange={setNewPassword}
            />
            <PasswordField
              id="confirm-password"
              label="Confirm new password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={setConfirmPassword}
            />

            <p className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-500">
              At least 8 characters, including a letter and a number. Passwords are held securely by your login
              provider — never in the agency database.
            </p>

            <button type="submit" className={primaryButtonClass} disabled={savingPassword}>
              {savingPassword ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              {savingPassword ? "Updating…" : "Save password"}
            </button>
          </form>
        </SectionCard>
      </div>

      <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-heading text-lg font-semibold text-slate-900">Forgotten your password?</h2>
        <p className="mt-1 text-sm text-slate-500">
          Sign out and choose <span className="font-medium text-slate-700">Forgot password?</span> on the sign-in
          screen. A secure, time-limited reset link is sent to your registered email address.
        </p>
      </section>
    </div>
  );
}
