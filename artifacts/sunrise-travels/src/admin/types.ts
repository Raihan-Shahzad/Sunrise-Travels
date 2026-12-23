export const ENQUIRY_TYPES = ["Umrah", "Hajj", "Flights", "Other"] as const;
export const ENQUIRY_SOURCES = ["Online", "In Person", "Phone Call", "WhatsApp", "Email", "Referral", "Other"] as const;
/** Interaction types agents can record. "In Person" is kept only for earlier records. */
export const INTERACTION_METHODS = ["Appointment", "Phone Call", "WhatsApp", "Email", "Video Call", "Other"] as const;
export const NEXT_ACTIONS = [
  "Call customer",
  "Send quotation",
  "Await customer response",
  "Arrange appointment",
  "Confirm booking",
  "Resolve an issue",
  "Other",
] as const;
export const CURRENCIES = ["GBP", "USD", "EUR", "SAR", "PKR"] as const;
export const PROGRESS_STAGES = [
  "New enquiry",
  "Contact made",
  "Quoted",
  "Awaiting customer",
  "Follow-up due",
  "Booked",
  "Completed",
  "Closed",
] as const;

export type EnquiryType = (typeof ENQUIRY_TYPES)[number];
export type EnquirySource = (typeof ENQUIRY_SOURCES)[number];
export type InteractionMethod = (typeof INTERACTION_METHODS)[number] | "In Person";
export type NextAction = (typeof NEXT_ACTIONS)[number];
export type Progress = (typeof PROGRESS_STAGES)[number];

/** One row of the `enquiry_overview` view: the enquiry plus what has happened on it. */
export type Enquiry = {
  id: string;
  reference: string;
  customer_name: string;
  phone: string;
  whatsapp_number: string | null;
  email: string | null;
  enquiry_type: EnquiryType;
  source: EnquirySource;
  departure_location: string | null;
  destination: string | null;
  departure_date: string | null;
  return_date: string | null;
  travellers: number | null;
  requirements: string | null;
  initial_message: string | null;
  created_by: string | null;
  created_by_name: string | null;
  received_by_id: string | null;
  received_by_name: string | null;
  date_received: string;
  created_at: string;
  updated_at: string;
  possible_duplicate: boolean;
  duplicate_of: string | null;
  booked_at: string | null;
  booked_by_name: string | null;
  booking_notes: string | null;
  completed_at: string | null;
  completed_by_name: string | null;
  completion_notes: string | null;
  closed_at: string | null;
  closed_by_name: string | null;
  closed_reason: string | null;
  archived_at: string | null;
  archived_by_name: string | null;
  latest_interaction_at: string | null;
  latest_interaction_method: InteractionMethod | null;
  latest_interaction_agent: string | null;
  latest_outcome: string | null;
  latest_awaits_customer: boolean;
  interaction_count: number;
  quotation_count: number;
  next_follow_up_id: string | null;
  next_follow_up_at: string | null;
  next_follow_up_action: NextAction | null;
  next_follow_up_agent_id: string | null;
  next_follow_up_agent_name: string | null;
  follow_up_agent_ids: string[];
  handled_by_ids: string[];
  progress: Progress;
};

export type Interaction = {
  id: string;
  enquiry_id: string;
  interaction_no: number;
  occurred_at: string;
  agent_id: string | null;
  agent_name: string;
  method: InteractionMethod;
  customer_statement: string | null;
  discussion: string | null;
  /** Earlier records only: prices now live on quotations. */
  quoted_price: number | null;
  internal_cost: number | null;
  agreed_price: number | null;
  price_notes: string | null;
  notes: string | null;
  outcome: string | null;
  awaits_customer: boolean;
  follow_up_id: string | null;
  created_at: string;
};

export type Pnr = {
  id: string;
  quotation_id: string;
  pnr: string;
  airline: string | null;
  itinerary: string | null;
  quoted_price: number | null;
  currency: string;
  quoted_at: string;
  agent_name: string;
  notes: string | null;
  created_at: string;
};

export type Quotation = {
  id: string;
  enquiry_id: string;
  interaction_id: string | null;
  quotation_no: number;
  details: string | null;
  quoted_price: number | null;
  agreed_price: number | null;
  currency: string;
  notes: string | null;
  quoted_at: string;
  agent_name: string;
  migrated: boolean;
  created_at: string;
  enquiry_pnrs: Pnr[];
};

export type QuotationCost = { quotation_id: string; internal_cost: number };

export type FollowUp = {
  id: string;
  enquiry_id: string;
  interaction_id: string | null;
  due_at: string;
  action: NextAction;
  notes: string | null;
  responsible_agent_id: string | null;
  responsible_agent_name: string;
  status: "open" | "done" | "cancelled";
  completed_at: string | null;
  completed_by_name: string | null;
  completion_outcome: string | null;
  completion_interaction_id: string | null;
  created_by_name: string;
  created_at: string;
  migrated: boolean;
};

export type AuditEntry = {
  id: number;
  enquiry_id: string;
  action: string;
  actor_id: string | null;
  actor_name: string;
  details: Record<string, unknown>;
  created_at: string;
};

export type StaffMember = {
  user_id: string;
  email: string | null;
  full_name: string;
  phone?: string | null;
  role: "admin" | "agent";
  can_view_costs?: boolean;
};

export type NewEnquiryValues = {
  customer_name: string;
  phone: string;
  whatsapp_number: string;
  email: string;
  enquiry_type: EnquiryType;
  source: EnquirySource;
  departure_location: string;
  destination: string;
  departure_date: string;
  return_date: string;
  travellers: string;
  requirements: string;
  initial_message: string;
  received_by_id: string;
  date_received: string;
};

export type PnrDraft = {
  pnr: string;
  airline: string;
  itinerary: string;
  quoted_price: string;
  notes: string;
};

export type QuotationDraft = {
  details: string;
  quoted_price: string;
  internal_cost: string;
  agreed_price: string;
  currency: string;
  notes: string;
  quoted_at: string;
  pnrs: PnrDraft[];
};

export type FollowUpDraft = {
  due_at: string;
  action: NextAction;
  responsible_agent_id: string;
  notes: string;
};

export type InteractionDraft = {
  method: (typeof INTERACTION_METHODS)[number];
  occurred_at: string;
  discussion: string;
  customer_statement: string;
  outcome: string;
  awaits_customer: boolean;
};

export const TYPE_LABEL: Record<EnquiryType, string> = { Umrah: "Umrah", Hajj: "Hajj", Flights: "Flights", Other: "Other" };

/** Earlier "In Person" interactions read as appointments. */
export function methodLabel(method: InteractionMethod | null | undefined) {
  if (!method) return "";
  return method === "In Person" ? "Appointment" : method;
}

export const AUDIT_LABEL: Record<string, string> = {
  created: "Enquiry received",
  customer_details_updated: "Customer details edited",
  interaction_added: "Interaction recorded",
  quotation_added: "Quotation given",
  pnr_added: "PNR recorded",
  follow_up_created: "Follow-up scheduled",
  follow_up_rescheduled: "Follow-up rescheduled",
  follow_up_reassigned: "Follow-up handed over",
  follow_up_completed: "Follow-up completed",
  follow_up_cancelled: "Follow-up cancelled",
  follow_up_set: "Follow-up date set",
  booking_confirmed: "Booking confirmed",
  booking_undone: "Booking undone",
  journey_completed: "Journey completed",
  closed: "Enquiry closed",
  reopened: "Enquiry reopened",
  archived: "Archived",
  restored: "Restored from archive",
  status_changed: "Status changed (earlier system)",
  reassigned: "Assignment changed (earlier system)",
};
