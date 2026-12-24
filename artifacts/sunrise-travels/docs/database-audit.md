# Sunrise Travels — database audit and migration notes

Audit of the live Supabase database (PostgreSQL 17.12) from the read-only
inspection export of 24 December 2026, and the reasoning behind the corrected
`supabase/migrations/20261223120000_enquiry_refinement.sql`.

At the time of the export the live database held 1 agent account, 4 retention
settings and no enquiries, interactions, quotations, costs, follow-ups, issues
or packages. Nothing in this migration depends on that: every data step is
written for tables that do hold rows.

## 1. Why the previous migration failed

The live database is a mix of three setups:

| Setup | What it left |
| --- | --- |
| First admin setup | `umrah_packages`, storage policies, `private.is_admin()` |
| One-off `sunrise-travels-admin-setup.sql` | `st_*` functions and triggers; old layouts of `enquiry_quotations`, `enquiry_quotation_costs`, `enquiry_follow_ups`, `enquiry_issues`, `enquiry_audit_log`, `retention_settings` |
| `20261221` / `20261222` migrations | `enquiries`, `enquiry_interactions`, `enquiry_audit`, `enquiry_whatsapp_messages`, `is_staff()`, `list_staff()`, `submit_website_enquiry()` |

`enquiries` and `enquiry_interactions` already have the current layout, but
the quotation, cost and follow-up tables still have the old one. The previous
refinement migration used `create table if not exists`, which skips a table
that already exists, so the new columns were never added and the script
stopped at `column "quotation_no" does not exist`. The withdrawn cleanup
migration (`20261220…`) looked only at `enquiries` to decide whether the old
setup was present, so it did nothing on this database except hit the old
admin-only guard.

Old → current column names:

| Table | Old | Current |
| --- | --- | --- |
| `enquiry_quotations` | `prepared_by`, `prepared_by_name`, `item_details` | `agent_id`, `agent_name`, `details` (+ `quotation_no`, `created_by`, `migrated`) |
| `enquiry_quotation_costs` | `recorded_by`, `recorded_by_name` | `created_by` |
| `enquiry_follow_ups` | `assigned_to`, `assigned_to_name`, `outcome`, `result_interaction_id`, status `pending` | `responsible_agent_id`, `responsible_agent_name`, `completion_outcome`, `completion_interaction_id`, status `open` (+ `interaction_id`, `action`, `migrated`) |

## 2. Findings

### Critical

1. **Old access rules refer to a column that no longer exists.**
   `st_can_access_enquiry()` reads `enquiries.assigned_to`, which was replaced
   by `assigned_agent_id`. Every policy built on it (quotations, costs,
   follow-ups, issues, old audit log) fails when used, so those tables are
   unusable from the app. *Fixed:* the function now checks `is_staff()`, and the
   policies are replaced.
2. **The migration could not run** (section 1). *Fixed:* columns are added and
   back-filled in place.

### High

3. **Old lifecycle functions bypass the current rules and are callable by any
   signed-in agent**: `archive_enquiry`, `complete_enquiry`, `keep_enquiry_open`,
   `reopen_enquiry`, `delete_enquiry_permanently`, plus `auto_archive_enquiries`.
   They refer to statuses and columns that no longer exist (`archived`,
   `completed`, `legal_hold`, `completion_checks`, …). *Fixed:* kept by name but
   they now only raise an explanation, and execute rights are removed. Any
   cron job that called `auto_archive_enquiries` is unscheduled (none was found).
4. **Internal costs were exposed to all agents in two ways**:
   `st_can_view_costs()` let any "admin" role through regardless of
   `can_view_costs`, and `enquiry_interactions.internal_cost` is readable by every
   agent. *Fixed:* cost access comes only from `can_view_costs`; costs on
   interactions are copied to the protected cost table, then cleared, and a
   check stops new ones.
5. **Old triggers would conflict with the new ones**: `st_quotations_before/after`,
   `st_costs_before`, `st_follow_ups_before/after` overwrite authorship, force the
   old `pending` status and write to a second audit log. `st_admin_users_guard`
   blocks the SQL Editor itself. *Fixed:* dropped and replaced (triggers hold no
   data).
6. **Missing foreign keys**: `enquiry_quotations`, `enquiry_quotation_costs`,
   `enquiry_follow_ups` and `enquiry_issues` have no link to `enquiries`, and
   `enquiry_quotations.interaction_id` has no link to interactions. *Fixed:* added
   (existing rows are checked separately, so an orphan row is reported rather
   than blocking the update).

### Medium

7. **The website role has table rights it does not need.** `anon` has
   select/insert/update/delete on `enquiries`, `enquiry_interactions`,
   `enquiry_audit` and `enquiry_whatsapp_messages`. Row Level Security blocks it
   today, but one mistaken policy would expose everything. *Fixed:* revoked; the
   website only calls `submit_website_enquiry`.
8. **Several policy families overlap** (`is_staff`, `st_is_staff`, `is_admin`,
   `st_is_admin`). Permissive policies combine with OR, so the loosest wins.
   *Fixed:* every policy on the enquiry tables is replaced by exactly one per
   action.
9. **"admins can delete enquiries"** lets an "admin" account delete an enquiry
   and, by cascade, its whole history. The app has no delete button. *Fixed:*
   policy and delete right removed.
10. **History tables were writable by agents** (grants on `enquiry_audit`,
    quotations, follow-ups, settings). *Fixed:* read-only; writes go through the
    audited functions.
11. **Numbering race**: two interactions saved at the same moment could get the
    same number. *Fixed:* the enquiry row is locked while the number is taken;
    tested with 40 simultaneous saves.
12. **Archiving rules were not enforced in the database.** *Fixed:* archive needs
    90 days without activity, no unresolved issue and no open follow-up;
    archived enquiries are read-only until restored; both are audited.

### Low (left as they are)

- `umrah_packages` and storage have duplicate policies (`Admins can …` via
  `private.is_admin()` alongside `st_packages_*`). Both mean "any agent"; they
  work and are outside the enquiry system.
- Unused functions from the old script (`st_enquiries_before`,
  `st_interactions_before/after`, `st_sync_enquiry_date_received`, …) refer to
  old columns but are not attached to any table. Trigger functions can no
  longer be executed directly.
- `enquiry_audit_log` (old audit table, empty) is kept read-only. New entries
  go to `enquiry_audit`.
- `retention_settings.auto_archive_enabled` still reads 1 but nothing uses it.
- `admin_users.role` is kept; its default is now `agent`.

## 3. Things that change for you

- **Your own cost access stays as it is.** Your account has the old "admin"
  role, which could see costs. The migration sets `can_view_costs = true` for
  such accounts once; it never does so again on a re-run. New agents start
  with `false`.
- The SQL Editor can now correct records and grant permissions (the old guard
  blocked it).
- Enquiries cannot be deleted from the app.

## 4. Testing

Run against a replica built from the inspection export (same tables, columns,
constraints, indexes, functions, triggers, policies and grants):

- live layout, run twice: no errors; one trigger of each kind per table;
- live layout with sample old-format rows (old quotation, cost, done and
  pending follow-ups, interaction with an internal cost, old cron job):
  values carried over, quotations numbered in date order, cost moved off the
  interaction, `pending` → `open`, cron job removed;
- fresh project (`20261221` + `20261222` + this file), run twice;
- `setup_all.sql` on the live layout, run twice;
- as two agents (one with cost access): website form, create enquiry with
  Received By, interaction with quote and two PNRs, cost refused for the agent
  without access, follow-up handover and completion, booking and completion,
  archive refused (too recent, unresolved issue), archive allowed after 90
  days, archived enquiry read-only, restore, audit trail, direct table writes
  refused, old functions refused, anon reads refused;
- 40 simultaneous interaction + quotation saves on one enquiry: no gaps or
  duplicates.

Not tested: the real Supabase project and its API layer (PostgREST). Run the
checks in `supabase/README.md` after applying.

## 5. Rollback

The migration is one transaction: if any step fails, nothing changes. After a
successful run, the old data is still in the old columns, so a rollback means
restoring the previous function definitions from the inspection export. Take a
backup first (Supabase → Database → Backups) if your plan includes one.
