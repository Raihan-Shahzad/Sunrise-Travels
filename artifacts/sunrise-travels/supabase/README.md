# Enquiry Management database

The admin Enquiry Management section and the website enquiry forms use the
existing Supabase project. This folder holds the SQL that adds their tables,
access rules and audit triggers.

## Apply the migration

Run `migrations/20261221120000_enquiry_management.sql` once against the project:

- **Supabase dashboard:** open *SQL Editor*, paste the whole file and run it.
- **Supabase CLI:** `supabase db push` (or `psql "$DATABASE_URL" -f migrations/20261221120000_enquiry_management.sql`).

The script is safe to re-run. Until it has been applied:

- the enquiry screens show a setup warning instead of data;
- the website forms cannot save an enquiry (the customer is offered the
  WhatsApp link instead);
- the staff picker only shows the signed-in account.

## What it adds

| Object | Purpose |
| --- | --- |
| `public.enquiries` | One row per customer enquiry, with its travel requirements, status, assigned agent and follow-up date. |
| `public.enquiry_interactions` | The permanent interaction history (each conversation, quotation and outcome). |
| `public.enquiry_audit` | Who created, edited, reassigned, re-statused or added an interaction, and when. |
| `public.enquiry_whatsapp_messages` | Reserved for inbound WhatsApp messages once the WhatsApp Business webhook is configured. Nothing writes to it today. |
| `public.submit_website_enquiry(payload)` | The only anonymous database function: records a website enquiry and returns its reference. |
| `public.list_staff()` | Staff picker used by the assignment controls. |

Money is stored as `numeric(12,2)`; dates as `date`; timestamps as `timestamptz`.

## Staff roles

`public.admin_users` gains `full_name`, `email` and `role` columns. Existing
rows are set to `admin`, so current access keeps working.

```sql
-- make someone an agent: they only see enquiries assigned to them or created by them
update public.admin_users set role = 'agent', full_name = 'Bilal Ahmed' where user_id = '<uuid>';
```

Administrators can see every enquiry, reassign enquiries and delete them.
Agents can see, update and add interactions to their own enquiries only.

## What the database enforces (not just the interface)

- **Row Level Security** on every new table. An anonymous visitor cannot read
  any enquiry; the website function can only insert one enquiry and returns just
  its reference.
- **Creator identity** is taken from the signed-in session on insert, so it
  cannot be spoofed from the browser.
- **Automatic assignment**: a manual enquiry created by an agent is assigned to
  that agent by a trigger, even if the request asks for someone else. Only an
  administrator can create an enquiry assigned to another agent or left
  unassigned.
- **Audit actors** are always the authenticated account that performed the
  action, never a user ID sent by the browser. An administrator who records an
  interaction on behalf of a colleague is the recorded actor; the colleague is
  named in the entry's details.
- **Follow-ups** are completed by clearing the date, which records the
  signed-in agent as the one who completed it (`follow_up_completed`).
- **Interaction authorship**: agents always record themselves; only an
  administrator may record an interaction on behalf of another staff member.
- **Interactions are append-only**: once saved, a trigger rejects any change to
  the timestamp, author, number or content, and Row Level Security refuses to
  delete one on its own. A correction is a new interaction. An interaction is
  only removed when an administrator deletes the whole enquiry.
- **Reassignment** is rejected for anyone who is not an administrator.
- **Audit rows** are written by triggers, not by the browser.
- **Enquiry references** (`ST-2026-00001`) come from a database sequence.

## Website enquiries

`ContactForm` and `FlightEnquiryForm` call `submit_website_enquiry` *before*
opening WhatsApp, so the enquiry is in the admin dashboard even if the customer
never presses send in WhatsApp. Those enquiries are always:

- source **Online**;
- status **New**;
- **unassigned** (no assignment rule is configured);
- flagged `possible_duplicate` when the same phone number submits the same
  enquiry type within 24 hours — the agent decides whether to merge or ignore.

The saved record is a website submission, not proof of a WhatsApp conversation.
If saving fails, the customer sees a message with a "Continue to WhatsApp" link
so an enquiry is never lost.

## WhatsApp Business integration — not connected

Inbound WhatsApp messages are **not** wired up. The interface says so
("WhatsApp Business inbox — Not connected") and no code pretends otherwise.
Connecting it needs, outside this repository:

1. A Meta WhatsApp Business account, a verified business and a phone number ID.
2. A webhook endpoint that Meta can call (for example a Supabase Edge Function),
   with the app secret and a verify token stored as server-side secrets — never
   in this frontend.
3. On `messages` events, insert into `public.enquiry_whatsapp_messages` using the
   service-role key: `wa_message_id`, `from_phone`, `profile_name`, `body`,
   `received_at`, `raw`.
4. A matching rule that links a message to an existing enquiry by phone number
   (`linked_automatically = true`) or leaves it unlinked for an agent to review.

Until those exist, no WhatsApp message reaches this system.

## PNR Converter

The PNR Converter never writes to Supabase, storage or logs. Parsing happens in
the browser (`src/lib/pnr/`) and the pasted PNR and its result live only in the
page's memory; "Clear" or leaving the page discards them.

It reads Sabre cryptic display text (numbered name, flight, phone, ticketing and
baggage lines) and reports anything it cannot read. Terminal numbers are not
shown: a Sabre segment line does not carry them reliably, and the converter is
not allowed to guess. The same applies to baggage or ticket details the PNR does
not state.

## Useful checks

```sql
-- enquiry counts by status
select status, count(*) from public.enquiries group by status order by 1;

-- who did what
select created_at, actor_name, action, details
from public.enquiry_audit order by created_at desc limit 20;

-- confirm interactions cannot be changed (this should fail)
update public.enquiry_interactions set notes = 'test' where id = '<uuid>';
```
