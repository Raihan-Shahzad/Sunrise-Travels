export const ENQUIRY_TYPES = ["Umrah", "Hajj", "Flights", "Other"] as const;
export const ENQUIRY_SOURCES = ["Online", "In Person", "Phone Call", "WhatsApp", "Email", "Referral", "Other"] as const;
export const ENQUIRY_STATUSES = ["New", "Pending", "Quoted", "Confirmed", "Lost"] as const;
export const INTERACTION_METHODS = ["In Person", "Phone Call", "WhatsApp", "Email", "Video Call", "Other"] as const;

export type EnquiryType = (typeof ENQUIRY_TYPES)[number];
export type EnquirySource = (typeof ENQUIRY_SOURCES)[number];
export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number];
export type InteractionMethod = (typeof INTERACTION_METHODS)[number];

export type Enquiry = {
  id: string;
  reference: string;
  customer_name: string;
  phone: string;
  whatsapp_number: string | null;
  email: string | null;
  enquiry_type: EnquiryType;
  source: EnquirySource;
  status: EnquiryStatus;
  departure_location: string | null;
  destination: string | null;
  departure_date: string | null;
  return_date: string | null;
  travellers: number | null;
  requirements: string | null;
  initial_message: string | null;
  assigned_agent_id: string | null;
  created_by: string | null;
  date_received: string;
  last_interaction_at: string | null;
  next_follow_up_at: string | null;
  status_outcome: string | null;
  possible_duplicate: boolean;
  duplicate_of: string | null;
  created_at: string;
  updated_at: string;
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
  quoted_price: number | null;
  internal_cost: number | null;
  agreed_price: number | null;
  price_notes: string | null;
  notes: string | null;
  outcome: string | null;
  next_follow_up_at: string | null;
  created_by: string | null;
  created_at: string;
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
  assigned_agent_id: string;
  date_received: string;
  status: EnquiryStatus;
};

export type NewInteractionValues = {
  occurred_at: string;
  agent_id: string;
  method: InteractionMethod;
  customer_statement: string;
  discussion: string;
  quoted_price: string;
  internal_cost: string;
  agreed_price: string;
  price_notes: string;
  notes: string;
  outcome: string;
  next_follow_up_at: string;
};

export const STATUS_BADGE: Record<EnquiryStatus, string> = {
  New: "bg-sky-50 text-sky-800 ring-1 ring-sky-200",
  Pending: "bg-amber-50 text-amber-900 ring-1 ring-amber-200",
  Quoted: "bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200",
  Confirmed: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
  Lost: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
};

export const STATUS_DOT: Record<EnquiryStatus, string> = {
  New: "bg-sky-500",
  Pending: "bg-amber-500",
  Quoted: "bg-indigo-500",
  Confirmed: "bg-emerald-600",
  Lost: "bg-slate-400",
};

export const TYPE_BADGE: Record<EnquiryType, string> = {
  Umrah: "bg-emerald-900 text-amber-200",
  Hajj: "bg-[#102c23] text-amber-200",
  Flights: "bg-slate-100 text-slate-700",
  Other: "bg-slate-100 text-slate-600",
};

export const SOURCE_LABEL: Record<EnquirySource, string> = {
  Online: "Online",
  "In Person": "In Person",
  "Phone Call": "Phone Call",
  WhatsApp: "WhatsApp",
  Email: "Email",
  Referral: "Referral",
  Other: "Other",
};

export const AUDIT_LABEL: Record<string, string> = {
  created: "Enquiry created",
  status_changed: "Status changed",
  reassigned: "Agent reassigned",
  customer_details_updated: "Customer details edited",
  follow_up_set: "Follow-up updated",
  follow_up_completed: "Follow-up completed",
  interaction_added: "Interaction added",
};
