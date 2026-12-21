import type { ReactNode } from "react";
import { AlertCircle, Inbox, Loader2 } from "lucide-react";
import type { EnquiryStatus, EnquiryType } from "@/admin/types";
import { STATUS_BADGE, STATUS_DOT, TYPE_BADGE } from "@/admin/types";

export const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition-colors focus:border-emerald-800 focus:ring-2 focus:ring-emerald-800/10 disabled:bg-slate-50 disabled:text-slate-500";
export const labelClass = "mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600";
export const primaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-950 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-60";
export const secondaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60";

export function StatusBadge({ status, size = "md" }: { status: EnquiryStatus; size?: "sm" | "md" }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-semibold ${STATUS_BADGE[status]} ${
        size === "sm" ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs"
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[status]}`} />
      {status}
    </span>
  );
}

export function TypeBadge({ type }: { type: EnquiryType }) {
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${TYPE_BADGE[type]}`}>
      {type}
    </span>
  );
}

export function SectionCard({
  title,
  description,
  action,
  children,
  tone = "plain",
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  tone?: "plain" | "warm";
}) {
  return (
    <section
      className={`rounded-2xl border border-slate-200 shadow-sm ${
        tone === "warm" ? "bg-gradient-to-br from-amber-50/60 to-white" : "bg-white"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="font-heading text-lg font-semibold text-slate-900">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
        </div>
        {action}
      </div>
      <div className="px-5 py-4">{children}</div>
    </section>
  );
}

export function StatCard({
  label,
  value,
  icon,
  tone = "neutral",
  hint,
  onClick,
  active,
}: {
  label: string;
  value: number | string;
  icon?: ReactNode;
  tone?: "neutral" | "sky" | "amber" | "indigo" | "emerald" | "slate" | "rose";
  hint?: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const tones: Record<string, string> = {
    neutral: "bg-emerald-50 text-emerald-900",
    sky: "bg-sky-50 text-sky-700",
    amber: "bg-amber-50 text-amber-700",
    indigo: "bg-indigo-50 text-indigo-700",
    emerald: "bg-emerald-50 text-emerald-700",
    slate: "bg-slate-100 text-slate-600",
    rose: "bg-rose-50 text-rose-700",
  };
  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-500">{label}</span>
        {icon && <span className={`grid h-7 w-7 place-items-center rounded-lg ${tones[tone]}`}>{icon}</span>}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p>}
    </>
  );
  const classes = `rounded-2xl border bg-white p-4 text-left shadow-sm transition-all ${
    active ? "border-emerald-800 ring-2 ring-emerald-800/15" : "border-slate-200"
  } ${onClick ? "hover:-translate-y-0.5 hover:shadow-md" : ""}`;
  if (!onClick) return <div className={classes}>{content}</div>;
  return (
    <button type="button" onClick={onClick} className={classes}>
      {content}
    </button>
  );
}

export function LoadingBlock({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-10 text-sm text-slate-500">
      <Loader2 className="h-4 w-4 animate-spin" /> {label}
    </div>
  );
}

export function ErrorBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  if (!message) return null;
  return (
    <div className="mb-5 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="break-words">{message}</span>
      {onDismiss && (
        <button onClick={onDismiss} className="ml-auto text-xs font-semibold uppercase tracking-wide">
          Dismiss
        </button>
      )}
    </div>
  );
}

export function SuccessBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  if (!message) return null;
  return (
    <div className="mb-5 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
      <span className="break-words">{message}</span>
      {onDismiss && (
        <button onClick={onDismiss} className="ml-auto text-xs font-semibold uppercase tracking-wide">
          Dismiss
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="px-6 py-14 text-center">
      <Inbox className="mx-auto mb-3 h-8 w-8 text-slate-300" />
      <p className="font-semibold text-slate-800">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{description}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
