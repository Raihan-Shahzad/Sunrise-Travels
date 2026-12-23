import { useEffect, type ReactNode } from "react";
import { AlertCircle, Inbox, Loader2, X } from "lucide-react";
import type { EnquiryType, Progress } from "@/admin/types";
import { isOverdue } from "@/admin/format";

export const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-emerald-800 focus:ring-2 focus:ring-emerald-800/10 disabled:bg-slate-50 disabled:text-slate-500";
export const labelClass = "mb-1.5 block text-xs font-semibold text-slate-600";
export const primaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-950 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:cursor-not-allowed disabled:opacity-60";
export const secondaryButtonClass =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60";
export const quietButtonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50";

const PROGRESS_STYLE: Record<Progress, { dot: string; text: string }> = {
  "New enquiry": { dot: "bg-sky-500", text: "text-sky-800" },
  "Contact made": { dot: "bg-slate-400", text: "text-slate-700" },
  Quoted: { dot: "bg-slate-400", text: "text-slate-700" },
  "Awaiting customer": { dot: "bg-slate-300 ring-2 ring-slate-200", text: "text-slate-600" },
  "Follow-up due": { dot: "bg-amber-500", text: "text-amber-800" },
  Booked: { dot: "bg-emerald-600", text: "text-emerald-800" },
  Completed: { dot: "bg-emerald-900", text: "text-emerald-900" },
  Closed: { dot: "bg-slate-300", text: "text-slate-500" },
};

/** Where an enquiry stands, worked out from what has been recorded on it. */
export function ProgressBadge({
  progress,
  followUpAt,
  archived,
}: {
  progress: Progress;
  followUpAt?: string | null;
  archived?: boolean;
}) {
  const overdue = progress === "Follow-up due" && isOverdue(followUpAt);
  const style = overdue ? { dot: "bg-rose-500", text: "text-rose-700" } : PROGRESS_STYLE[progress];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold ${style.text}`}>
      <span className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`} />
      {overdue ? "Follow-up overdue" : progress}
      {archived && <span className="font-medium text-slate-400">· Archived</span>}
    </span>
  );
}

export function TypeBadge({ type }: { type: EnquiryType }) {
  return <span className="text-xs font-medium text-slate-600">{type}</span>;
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: T; label: string; count?: number }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div role="tablist" className="flex min-w-max gap-1 border-b border-slate-200">
        {tabs.map(tab => {
          const active = tab.id === value;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => onChange(tab.id)}
              className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors ${
                active ? "border-emerald-900 text-emerald-950" : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {tab.label}
              {tab.count !== undefined && (
                <span
                  className={`rounded-full px-1.5 text-[11px] tabular-nums ${
                    active ? "bg-emerald-100 text-emerald-900" : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Modal({
  title,
  description,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:max-w-md sm:rounded-2xl"
        onClick={event => event.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg font-semibold text-slate-900">{title}</h2>
            {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Label/value pair for read-only details. */
export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-slate-900">{children || <span className="text-slate-400">—</span>}</dd>
    </div>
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
