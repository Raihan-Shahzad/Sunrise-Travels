import { ApiError, rest, rpc } from "@/admin/api";
import { fromDateTimeInput } from "@/admin/format";
import type {
  AuditEntry, Enquiry, FollowUp, FollowUpDraft, Interaction, InteractionDraft, NewEnquiryValues,
  PnrDraft, Quotation, QuotationCost, QuotationDraft,
} from "@/admin/types";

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

const id = (value: string) => encodeURIComponent(value);

export async function listEnquiries(token: string) {
  return rest<Enquiry[]>("enquiry_overview?select=*&order=date_received.desc&limit=2000", token);
}

export async function getEnquiry(token: string, enquiryId: string) {
  const rows = await rest<Enquiry[]>(`enquiry_overview?id=eq.${id(enquiryId)}&select=*`, token);
  if (!rows?.length) {
    throw new ApiError("That enquiry could not be found, or your account does not have access to it.");
  }
  return rows[0];
}

export async function getEnquiryReference(token: string, enquiryId: string) {
  const rows = await rest<{ id: string; reference: string }[]>(`enquiries?id=eq.${id(enquiryId)}&select=id,reference`, token);
  return rows?.[0] ?? null;
}

export async function listInteractions(token: string, enquiryId: string) {
  return rest<Interaction[]>(
    `enquiry_interactions?enquiry_id=eq.${id(enquiryId)}&select=*&order=occurred_at.desc,interaction_no.desc`,
    token,
  );
}

export async function listQuotations(token: string, enquiryId: string) {
  return rest<Quotation[]>(
    `enquiry_quotations?enquiry_id=eq.${id(enquiryId)}&select=*,enquiry_pnrs(*)&order=quotation_no.desc&enquiry_pnrs.order=quoted_at.asc`,
    token,
  );
}

/** Rows are only returned for cost-authorised staff; others get an empty list. */
export async function listQuotationCosts(token: string, enquiryId: string) {
  // Row-level security returns no rows to agents without cost access, so any error here is real.
  return rest<QuotationCost[]>(
    `enquiry_quotation_costs?enquiry_id=eq.${id(enquiryId)}&select=quotation_id,internal_cost`,
    token,
  );
}

export async function listFollowUps(token: string, enquiryId: string) {
  return rest<FollowUp[]>(`enquiry_follow_ups?enquiry_id=eq.${id(enquiryId)}&select=*&order=due_at.asc`, token);
}

export async function listAudit(token: string, enquiryId: string) {
  return rest<AuditEntry[]>(
    `enquiry_audit?enquiry_id=eq.${id(enquiryId)}&select=*&order=created_at.desc,id.desc&limit=500`,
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
    departure_location: clean(values.departure_location),
    destination: clean(values.destination),
    departure_date: clean(values.departure_date),
    return_date: clean(values.return_date),
    travellers: numberOrNull(values.travellers),
    requirements: clean(values.requirements),
    initial_message: clean(values.initial_message),
    received_by_id: clean(values.received_by_id),
    date_received: fromDateTimeInput(values.date_received) ?? new Date().toISOString(),
  };
}

export async function createEnquiry(token: string, values: NewEnquiryValues) {
  const rows = await rest<{ id: string; reference: string; customer_name: string }[]>(
    "enquiries?select=id,reference,customer_name",
    token,
    {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(enquiryPayload(values)),
    },
  );
  if (!rows?.length) throw new ApiError("The enquiry was saved, but could not be read back.");
  return rows[0];
}

export type EnquiryPatch = Partial<Pick<Enquiry,
  | "customer_name" | "phone" | "whatsapp_number" | "email" | "enquiry_type" | "source"
  | "departure_location" | "destination" | "departure_date" | "return_date" | "travellers"
  | "requirements" | "initial_message" | "date_received">>;

export async function updateEnquiry(token: string, enquiryId: string, patch: EnquiryPatch) {
  const rows = await rest<{ id: string }[]>(`enquiries?id=eq.${id(enquiryId)}&select=id`, token, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(patch),
  });
  if (!rows?.length) throw new ApiError("The change was not saved. Check your access and try again.");
}

export async function deleteEnquiry(token: string, enquiryId: string) {
  await rest<null>(`enquiries?id=eq.${id(enquiryId)}`, token, { method: "DELETE" });
}

function pnrPayload(draft: PnrDraft) {
  return {
    pnr: draft.pnr.trim(),
    airline: clean(draft.airline),
    itinerary: clean(draft.itinerary),
    quoted_price: clean(draft.quoted_price),
    notes: clean(draft.notes),
  };
}

export function quotationPayload(draft: QuotationDraft) {
  return {
    details: clean(draft.details),
    quoted_price: clean(draft.quoted_price),
    internal_cost: clean(draft.internal_cost),
    agreed_price: clean(draft.agreed_price),
    currency: draft.currency,
    notes: clean(draft.notes),
    quoted_at: fromDateTimeInput(draft.quoted_at),
    pnrs: draft.pnrs.filter(row => row.pnr.trim()).map(pnrPayload),
  };
}

function followUpPayload(draft: FollowUpDraft) {
  return {
    due_at: fromDateTimeInput(draft.due_at),
    action: draft.action,
    responsible_agent_id: clean(draft.responsible_agent_id),
    notes: clean(draft.notes),
  };
}

export type RecordedInteraction = {
  interaction_id: string;
  interaction_no: number;
  quotation_id: string | null;
  quotation_no: number | null;
  follow_up_id: string | null;
};

/** Saves an interaction, the quotation given in it, its PNRs and the next follow-up in one step. */
export async function recordInteraction(
  token: string,
  enquiryId: string,
  interaction: InteractionDraft,
  quotation: QuotationDraft | null,
  followUp: FollowUpDraft | null,
  completesFollowUpId: string | null,
) {
  return rpc<RecordedInteraction>(
    "record_enquiry_interaction",
    {
      p_enquiry: enquiryId,
      p_interaction: {
        method: interaction.method,
        occurred_at: fromDateTimeInput(interaction.occurred_at),
        discussion: clean(interaction.discussion),
        customer_statement: clean(interaction.customer_statement),
        outcome: clean(interaction.outcome),
        awaits_customer: interaction.awaits_customer,
      },
      p_quotation: quotation ? quotationPayload(quotation) : null,
      p_follow_up: followUp ? followUpPayload(followUp) : null,
      p_completes_follow_up: completesFollowUpId,
    },
    token,
  );
}

export async function addPnr(token: string, quotationId: string, draft: PnrDraft) {
  return rpc<string>("add_quotation_pnr", { p_quotation: quotationId, p_pnr: pnrPayload(draft) }, token);
}

export async function createFollowUp(token: string, enquiryId: string, draft: FollowUpDraft) {
  return rpc<string>("create_enquiry_follow_up", { p_enquiry: enquiryId, p_follow_up: followUpPayload(draft) }, token);
}

export type FollowUpChange =
  | { action: "complete"; note: string }
  | { action: "cancel"; note: string }
  | { action: "reassign"; responsible_agent_id: string }
  | { action: "reschedule"; due_at: string };

export async function changeFollowUp(token: string, followUpId: string, change: FollowUpChange) {
  const { action, ...rest } = change;
  const payload = "due_at" in rest ? { due_at: fromDateTimeInput(rest.due_at) } : rest;
  await rpc<null>("update_enquiry_follow_up", { p_follow_up: followUpId, p_action: action, p_payload: payload }, token);
}

export type StageAction = "book" | "unbook" | "complete" | "close" | "reopen" | "archive" | "restore";

export async function setStage(token: string, enquiryId: string, action: StageAction, note?: string) {
  await rpc<null>("set_enquiry_stage", { p_enquiry: enquiryId, p_action: action, p_note: clean(note) }, token);
}
