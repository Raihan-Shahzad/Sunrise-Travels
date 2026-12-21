import { ApiError, rest } from "@/admin/api";
import { fromDateTimeInput } from "@/admin/format";
import type { AuditEntry, Enquiry, Interaction, NewEnquiryValues, NewInteractionValues } from "@/admin/types";

function clean(value: string | null | undefined) {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed : null;
}

function numberOrNull(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function listEnquiries(token: string) {
  return rest<Enquiry[]>("enquiries?select=*&order=date_received.desc&limit=1000", token);
}

export async function getEnquiry(token: string, id: string) {
  const rows = await rest<Enquiry[]>(`enquiries?id=eq.${encodeURIComponent(id)}&select=*`, token);
  if (!rows?.length) {
    throw new ApiError("That enquiry could not be found, or your account does not have access to it.");
  }
  return rows[0];
}

export async function listInteractions(token: string, enquiryId: string) {
  return rest<Interaction[]>(
    `enquiry_interactions?enquiry_id=eq.${encodeURIComponent(enquiryId)}&select=*&order=interaction_no.desc`,
    token,
  );
}

export async function listAudit(token: string, enquiryId: string) {
  return rest<AuditEntry[]>(
    `enquiry_audit?enquiry_id=eq.${encodeURIComponent(enquiryId)}&select=*&order=created_at.desc&limit=100`,
    token,
  );
}

export function enquiryPayload(values: NewEnquiryValues) {
  return {
    customer_name: values.customer_name.trim(),
    phone: values.phone.trim(),
    whatsapp_number: clean(values.whatsapp_number),
    email: clean(values.email),
    enquiry_type: values.enquiry_type,
    source: values.source,
    status: values.status,
    departure_location: clean(values.departure_location),
    destination: clean(values.destination),
    departure_date: clean(values.departure_date),
    return_date: clean(values.return_date),
    travellers: numberOrNull(values.travellers),
    requirements: clean(values.requirements),
    initial_message: clean(values.initial_message),
    assigned_agent_id: clean(values.assigned_agent_id),
    date_received: fromDateTimeInput(values.date_received) ?? new Date().toISOString(),
  };
}

export async function createEnquiry(token: string, values: NewEnquiryValues) {
  const rows = await rest<Enquiry[]>("enquiries?select=*", token, {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(enquiryPayload(values)),
  });
  if (!rows?.length) throw new ApiError("The enquiry was saved, but could not be read back.");
  return rows[0];
}

export type EnquiryPatch = Partial<Pick<Enquiry,
  | "customer_name" | "phone" | "whatsapp_number" | "email" | "enquiry_type" | "source"
  | "departure_location" | "destination" | "departure_date" | "return_date" | "travellers"
  | "requirements" | "initial_message" | "status" | "status_outcome"
  | "assigned_agent_id" | "next_follow_up_at" | "date_received">>;

export async function updateEnquiry(token: string, id: string, patch: EnquiryPatch) {
  const rows = await rest<Enquiry[]>(`enquiries?id=eq.${encodeURIComponent(id)}&select=*`, token, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(patch),
  });
  if (!rows?.length) throw new ApiError("The change was not saved. Check your access and try again.");
  return rows[0];
}

export async function deleteEnquiry(token: string, id: string) {
  await rest<null>(`enquiries?id=eq.${encodeURIComponent(id)}`, token, { method: "DELETE" });
}

export function interactionPayload(values: NewInteractionValues) {
  return {
    occurred_at: fromDateTimeInput(values.occurred_at) ?? new Date().toISOString(),
    agent_id: clean(values.agent_id),
    method: values.method,
    customer_statement: clean(values.customer_statement),
    discussion: clean(values.discussion),
    quoted_price: numberOrNull(values.quoted_price),
    internal_cost: numberOrNull(values.internal_cost),
    agreed_price: numberOrNull(values.agreed_price),
    price_notes: clean(values.price_notes),
    notes: clean(values.notes),
    outcome: clean(values.outcome),
    next_follow_up_at: fromDateTimeInput(values.next_follow_up_at),
  };
}

export async function addInteraction(token: string, enquiryId: string, values: NewInteractionValues) {
  const rows = await rest<Interaction[]>("enquiry_interactions?select=*", token, {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ ...interactionPayload(values), enquiry_id: enquiryId }),
  });
  if (!rows?.length) throw new ApiError("The interaction was not saved. Check your access and try again.");
  return rows[0];
}
