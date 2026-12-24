# Enquiry Management database

The admin Enquiry Management section and the website enquiry forms use the
existing Supabase project. This folder holds the SQL that adds their tables,
access rules and audit triggers.

## Apply the migrations

Run the files in `migrations/` in date order:

1. `20261221120000_enquiry_management.sql`
2. `20261222120000_agent_profile.sql`
3. `20261223120000_enquiry_refinement.sql`

`setup_all.sql` is the three files joined together, so it can be pasted into
the SQL Editor in one go.

- **Supabase dashboard:** open *SQL Editor*, paste `setup_all.sql` and run it.
- **Supabase CLI:** `supabase db push`.

Every file is safe to re-run and keeps existing data. Each runs in a single
transaction: if anything fails, nothing is changed.

> The earlier `20261220120000_remove_earlier_setup.sql` has been withdrawn. It
> dropped or renamed tables, which is not acceptable on the live database. Do
> not run it, and do not re-run the old one-off `sunrise-travels-admin-setup.sql`.

### The live database

The live project also holds tables from the old one-off admin setup script
(`st_*` functions and triggers, older layouts of `enquiry_quotations`,
`enquiry_quotation_costs`, `enquiry_follow_ups`, `enquiry_issues`,
`enquiry_audit_log`, `retention_settings`). The refinement migration adapts
them in place:

- adds the new columns and copies the old values into them
  (`prepared_by` → `agent_id`, `item_details` → `details`,
  `assigned_to` → `responsible_agent_id`, `pending` → `open`, …);
- keeps the old columns and keeps them filled in on every new row;
- replaces the old triggers and policies that relied on the "admin" role or on
  columns that no longer exist;
- keeps the old lifecycle functions by name, but they only explain what
  replaced them and the app cannot call them.

Nothing is dropped, renamed or emptied. `docs/database-audit.md` explains every
change and why.

## Objects

| Object | Purpose |
| --- | --- |
| `enquiries` | One row per enquiry. Created By / Received By with name snapshots; booking, completion, closing and archiving recorded by `set_enquiry_stage`. |
| `enquiry_interactions` | Permanent interaction history. |
| `enquiry_quotations` | Quotes, numbered per enquiry, linked to the interaction they were given in. |
| `enquiry_quotation_costs` | Internal costs, readable only by cost-authorised agents. |
| `enquiry_pnrs` | Any number of PNRs per quote, each with who quoted it. Always the same enquiry as its quote. |
| `enquiry_follow_ups` | Follow-ups with a responsible agent; completing, rescheduling, handing over or cancelling keeps the history. |
| `enquiry_issues` | Issues on an enquiry. An unresolved issue blocks archiving. |
| `enquiry_audit` | Who did what and when. Append-only. |
| `enquiry_overview` | The list view; progress and next action are worked out from the activity. |
| `record_enquiry_interaction(...)` | Saves an interaction with its optional quote, PNRs, cost and next follow-up in one step, as the signed-in agent. |
| `add_quotation_pnr`, `create_enquiry_follow_up`, `update_enquiry_follow_up` | The other write actions. |
| `set_enquiry_stage(...)` | Book, undo booking, complete, close, reopen, archive, restore. |
| `submit_website_enquiry(payload)` | The only function the website can call. |

## Staff and cost access

Everyone signed in to the admin area is an agent and sees every enquiry. The
old `role` column is kept only for earlier data; nothing uses it.

Internal costs are visible only to accounts with
`admin_users.can_view_costs = true`. New agents start without it. Grant or
remove it in the SQL Editor — agents cannot change it themselves:

```sql
update public.admin_users set can_view_costs = true  where email = 'name@example.com';
update public.admin_users set can_view_costs = false where email = 'name@example.com';
```

On the live database, accounts with the old "admin" role could already see
costs, so the migration sets their flag once to keep that unchanged.

## What the database enforces (not just the interface)

- **Row Level Security** on every enquiry table, one policy per action. The
  website (anon role) has no direct table access at all.
- **Authorship** (creator, agent, recorder, actor) always comes from the
  signed-in session, never from the browser.
- **Permanent records**: interactions, quotations, costs, PNRs and audit rows
  cannot be edited or deleted from the app. A correction is a new record.
- **Follow-ups** change only through the follow-up actions, and every change
  is audited.
- **No deletion**: enquiries cannot be deleted from the app.
- **Numbering**: interaction and quotation numbers are allocated while the
  enquiry is locked, so simultaneous saves never clash.
- **Archiving is manual**: only after 90 days without activity
  (`retention_settings.archive_after_inactive_days`, never below 90), with no
  unresolved issue and no open follow-up. Archived enquiries are read-only
  until restored. Both are audited.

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
-- enquiries by progress
select progress, count(*) from public.enquiry_overview group by progress order by 1;

-- who can see internal costs
select full_name, email, can_view_costs from public.admin_users order by full_name;

-- who did what
select created_at, actor_name, action, details
from public.enquiry_audit order by created_at desc limit 20;

```
