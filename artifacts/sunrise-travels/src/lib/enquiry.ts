import { SUPABASE_KEY, SUPABASE_URL, supabaseConfigured } from "@/lib/supabase-config";
import { WHATSAPP_NUMBER } from "@/lib/site-config";

export type WebsiteEnquiry = {
  customer_name: string;
  phone: string;
  email?: string;
  whatsapp_number?: string;
  enquiry_type: "Umrah" | "Hajj" | "Flights" | "Other";
  departure_location?: string;
  destination?: string;
  departure_date?: string;
  return_date?: string;
  travellers?: number;
  requirements?: string;
  initial_message?: string;
};

export type SavedEnquiry = { id: string; reference: string; possible_duplicate: boolean };

/**
 * Records a website enquiry in the admin system before the customer is sent to
 * WhatsApp. The database sets the source to "Online", the status to "New" and
 * leaves it unassigned; it also flags a possible repeat submission.
 */
export async function saveWebsiteEnquiry(payload: WebsiteEnquiry): Promise<SavedEnquiry> {
  if (!supabaseConfigured) throw new Error("Enquiry saving is not configured.");
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/submit_website_enquiry`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ payload }),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(body || `Enquiry could not be saved (${response.status}).`);
  return JSON.parse(body) as SavedEnquiry;
}

export function whatsappUrl(message: string) {
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}
