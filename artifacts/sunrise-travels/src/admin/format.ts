const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const timeFormatter = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

function parse(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** e.g. "12 Jan 2027, 10:30" */
export function formatDateTime(value: string | null | undefined) {
  const date = parse(value);
  return date ? dateTimeFormatter.format(date) : "—";
}

/** e.g. "12 Jan 2027" — dates stored as `YYYY-MM-DD` are read as calendar dates. */
export function formatDateOnly(value: string | null | undefined) {
  if (!value) return "—";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormatter.format(date);
}

export function formatTime(value: string | null | undefined) {
  const date = parse(value);
  return date ? timeFormatter.format(date) : "—";
}

export function formatMoney(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  return `£${Number(value).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** "YYYY-MM-DDTHH:mm" for a datetime-local input, in the browser's time zone. */
export function toDateTimeInput(value: Date | string | null | undefined) {
  const date = value === null || value === undefined ? null : typeof value === "string" ? parse(value) : value;
  if (!date) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromDateTimeInput(value: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function isOverdue(value: string | null | undefined) {
  const date = parse(value);
  return Boolean(date && date.getTime() < Date.now());
}

export function isDueSoon(value: string | null | undefined, withinDays = 2) {
  const date = parse(value);
  if (!date) return false;
  const limit = Date.now() + withinDays * 86_400_000;
  return date.getTime() >= Date.now() && date.getTime() <= limit;
}

export function daysFromNow(value: string | null | undefined) {
  const date = parse(value);
  if (!date) return null;
  return Math.round((date.getTime() - Date.now()) / 86_400_000);
}

/** Short "in 2 days" / "3 days overdue" label for a follow-up date. */
export function followUpLabel(value: string | null | undefined) {
  const days = daysFromNow(value);
  if (days === null) return "";
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "1 day overdue";
  if (days < 0) return `${Math.abs(days)} days overdue`;
  return `In ${days} days`;
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

const CURRENCY_SYMBOL: Record<string, string> = { GBP: "£", USD: "$", EUR: "€" };

/** "£650.00", or "SAR 2,400.00" for currencies without a common symbol. */
export function formatAmount(value: number | string | null | undefined, currency = "GBP") {
  if (value === null || value === undefined || value === "") return "—";
  const amount = Number(value).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const symbol = CURRENCY_SYMBOL[currency];
  return symbol ? `${symbol}${amount}` : `${currency} ${amount}`;
}

/** "Today, 14:30", "Yesterday, 09:10" or "12 Jan 2027, 10:30". */
export function formatWhen(value: string | null | undefined) {
  const date = parse(value);
  if (!date) return "—";
  const today = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((startOfDay(date) - startOfDay(today)) / 86_400_000);
  const time = timeFormatter.format(date);
  if (diff === 0) return `Today, ${time}`;
  if (diff === -1) return `Yesterday, ${time}`;
  if (diff === 1) return `Tomorrow, ${time}`;
  return dateTimeFormatter.format(date);
}
