-- Sunrise Travels: every migration in order, for one paste into the Supabase SQL Editor.
-- Generated from supabase/migrations/. Safe to re-run.

-- ===== 20261220120000_remove_earlier_setup.sql =====
-- ============================================================================
-- Sunrise Travels — remove the earlier admin setup script's enquiry tables
--
-- An earlier one-off script (sunrise-travels-admin-setup.sql) created
-- enquiry tables with different column names (assigned_to, received_by, …).
-- The enquiry migrations use "create table if not exists", so when those old
-- tables were present they were skipped and the migrations failed with
-- errors such as: column "assigned_agent_id" does not exist.
--
-- Run this first, then the other migrations in date order. It is safe to
-- re-run and does nothing on a database that never had the old script.
--
--   * Old enquiry tables are dropped when they are empty. If any of them hold
--     rows they are kept, renamed to legacy_<name>, so nothing is lost.
--   * The old enquiry functions, views and nightly archive job are removed.
--   * The old "only an administrator" guard on admin_users is removed.
--   * admin_users rows, umrah_packages, storage buckets and their access
--     rules are left as they are.
-- ============================================================================

do $$
declare
  v_tables text[] := array[
    'enquiry_audit_log', 'enquiry_issues', 'enquiry_follow_ups',
    'enquiry_quotation_costs', 'enquiry_quotations', 'enquiry_interactions',
    'enquiries', 'retention_settings'];
  v_funcs text[] := array[
    'st_setting', 'st_actor_name', 'st_log', 'st_open_issue_count',
    'st_can_access_enquiry', 'st_enquiries_before', 'st_enquiries_audit',
    'st_interactions_before', 'st_interactions_after', 'st_quotations_before',
    'st_quotations_after', 'st_costs_before', 'st_follow_ups_before',
    'st_follow_ups_after', 'st_issues_before', 'st_issues_after',
    'complete_enquiry', 'keep_enquiry_open', 'archive_enquiry',
    'reopen_enquiry', 'auto_archive_enquiries', 'delete_enquiry_permanently'];
  v_has_rows boolean := false;
  v_count bigint;
  t text;
  f record;
begin
  -- Only act when the old layout is present: enquiries exists but lacks the
  -- column the current migrations use.
  if to_regclass('public.enquiries') is null
     or exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'enquiries'
                  and column_name = 'assigned_agent_id') then
    raise notice 'No earlier setup tables found; nothing to remove.';
    return;
  end if;

  -- Nightly archive job from the old script.
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'sunrise-auto-archive';
  end if;

  drop view if exists public.enquiry_report_monthly;
  drop view if exists public.enquiry_report_agents;

  -- Old website form function (12 text arguments). The current one takes a
  -- single jsonb payload and is created by the enquiry migration.
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and (p.proname = any(v_funcs)
           or (p.proname = 'submit_website_enquiry'
               and pg_get_function_identity_arguments(p.oid) <> 'payload jsonb'))
  loop
    execute format('drop function if exists %s cascade', f.sig);
  end loop;

  -- retention_settings only holds the old script's default settings, so it
  -- does not count as data.
  foreach t in array v_tables loop
    if t <> 'retention_settings' and to_regclass('public.' || t) is not null then
      execute format('select count(*) from public.%I', t) into v_count;
      if v_count > 0 then v_has_rows := true; end if;
    end if;
  end loop;

  foreach t in array v_tables loop
    if to_regclass('public.' || t) is not null then
      if v_has_rows and t <> 'retention_settings' then
        -- Index names are shared across the schema, so rename them too;
        -- otherwise the new tables could not create indexes of the same name.
        for f in
          select i.relname as idx
          from pg_index x
          join pg_class i on i.oid = x.indexrelid
          where x.indrelid = ('public.' || t)::regclass
            and i.relname not like 'legacy\_%'
        loop
          execute format('alter index public.%I rename to %I', f.idx, left('legacy_' || f.idx, 63));
        end loop;
        execute format('alter table public.%I rename to %I', t, 'legacy_' || t);
      else
        execute format('drop table public.%I cascade', t);
      end if;
    end if;
  end loop;

  if not v_has_rows then
    drop sequence if exists public.st_enquiry_ref_seq;
  end if;

  if v_has_rows then
    raise notice 'Old enquiry tables held data and were renamed to legacy_*.';
  else
    raise notice 'Old (empty) enquiry tables removed.';
  end if;
end
$$;

-- The old script also put an "only an administrator" guard on admin_users.
-- There are no administrators (everyone is an agent), and that guard blocks
-- the SQL Editor itself, so remove it along with its admin-only rule. The
-- enquiry refinement migration adds the current guard, which still stops
-- agents changing permissions from the app but lets the dashboard do it.
drop trigger if exists st_admin_users_guard on public.admin_users;
drop function if exists public.st_admin_users_guard();
do $$
begin
  if to_regclass('public.admin_users') is not null then
    drop policy if exists st_admin_users_admin_all on public.admin_users;
  end if;
end
$$;

-- The old script created can_view_costs with default false, so the current
-- migration's default (true) never applied. Everyone is an agent, so give
-- every existing agent the intended default.
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'admin_users'
               and column_name = 'can_view_costs') then
    alter table public.admin_users alter column can_view_costs set default true;
    update public.admin_users set can_view_costs = true where can_view_costs is distinct from true;
  end if;
end
$$;

-- ===== 20261221120000_enquiry_management.sql =====
-- ============================================================================
-- Sunrise Travels — Enquiry Management
--
-- Adds the enquiry, interaction, follow-up and audit records behind the admin
-- Enquiry Management section, plus the function the public website uses to
-- record an enquiry before it opens WhatsApp.
--
-- Apply with the Supabase SQL editor (paste this whole file and run it) or with
-- `supabase db push`. The script is written to be safe to re-run.
--
-- Access model (enforced in the database, not just in the interface):
--   * Every staff member is a row in public.admin_users (existing table).
--     A new `role` column distinguishes 'admin' from 'agent'; existing rows
--     default to 'admin' so current access keeps working.
--   * Agents can read enquiries they are assigned to or created.
--   * Administrators can read every enquiry and are the only staff who can
--     reassign one.
--   * Interaction records are append-only: once saved, their timestamp,
--     author, number and content cannot be edited or deleted.
--   * Internal cost and quoted prices are only readable through the same
--     enquiry access rules; nothing here is exposed to the public website.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Staff directory additions
-- ---------------------------------------------------------------------------

alter table public.admin_users add column if not exists full_name text;
alter table public.admin_users add column if not exists email text;
alter table public.admin_users add column if not exists role text;

update public.admin_users set role = 'admin' where role is null;

alter table public.admin_users alter column role set default 'admin';
alter table public.admin_users alter column role set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.admin_users'::regclass
      and conname = 'admin_users_role_check'
  ) then
    alter table public.admin_users
      add constraint admin_users_role_check check (role in ('admin', 'agent')) not valid;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 2. Helpers
-- ---------------------------------------------------------------------------

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.admin_users
    where user_id = auth.uid() and role = 'admin'
  );
$$;

-- Display name for a staff account: full name when set, otherwise the email.
create or replace function public.staff_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    nullif(trim(au.full_name), ''),
    nullif(trim(coalesce(au.email, u.email)), ''),
    'Staff member'
  )
  from public.admin_users au
  left join auth.users u on u.id = au.user_id
  where au.user_id = p_user;
$$;

-- Name recorded on audit rows. Website submissions have no signed-in account.
create or replace function public.actor_name()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when auth.uid() is null then 'Website'
    else coalesce(public.staff_name(auth.uid()), 'Staff member')
  end;
$$;

-- Staff picker used by the assignment controls. Only visible to staff.
create or replace function public.list_staff()
returns table (user_id uuid, email text, full_name text, role text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    au.user_id,
    coalesce(nullif(trim(au.email), ''), u.email) as email,
    coalesce(
      nullif(trim(au.full_name), ''),
      split_part(coalesce(nullif(trim(au.email), ''), u.email, 'staff'), '@', 1)
    ) as full_name,
    au.role
  from public.admin_users au
  left join auth.users u on u.id = au.user_id
  where public.is_staff()
  order by 3 nulls last;
$$;

-- Supabase grants EXECUTE on new functions to anon by default, so the
-- anonymous role is revoked explicitly: only signed-in staff may call these.
revoke all on function public.is_staff() from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.staff_name(uuid) from public, anon;
revoke all on function public.actor_name() from public, anon;
revoke all on function public.list_staff() from public, anon;

grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.staff_name(uuid) to authenticated;
grant execute on function public.actor_name() to authenticated;
grant execute on function public.list_staff() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Tables
-- ---------------------------------------------------------------------------

create sequence if not exists public.enquiry_reference_seq;

create table if not exists public.enquiries (
  id                 uuid primary key default gen_random_uuid(),
  reference          text not null unique,
  customer_name      text not null,
  phone              text not null,
  whatsapp_number    text,
  email              text,
  enquiry_type       text not null check (enquiry_type in ('Umrah', 'Hajj', 'Flights', 'Other')),
  source             text not null check (source in ('Online', 'In Person', 'Phone Call', 'WhatsApp', 'Email', 'Referral', 'Other')),
  status             text not null default 'New' check (status in ('New', 'Pending', 'Quoted', 'Confirmed', 'Lost')),
  departure_location text,
  destination        text,
  departure_date     date,
  return_date        date,
  travellers         integer check (travellers is null or travellers > 0),
  requirements       text,
  initial_message    text,
  assigned_agent_id  uuid references public.admin_users(user_id) on delete set null,
  created_by         uuid references public.admin_users(user_id) on delete set null,
  date_received      timestamptz not null default now(),
  last_interaction_at timestamptz,
  next_follow_up_at  timestamptz,
  status_outcome     text,
  possible_duplicate boolean not null default false,
  duplicate_of       uuid references public.enquiries(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists public.enquiry_interactions (
  id                 uuid primary key default gen_random_uuid(),
  enquiry_id         uuid not null references public.enquiries(id) on delete cascade,
  interaction_no     integer not null,
  occurred_at        timestamptz not null default now(),
  agent_id           uuid references public.admin_users(user_id) on delete set null,
  agent_name         text not null,
  method             text not null check (method in ('In Person', 'Phone Call', 'WhatsApp', 'Email', 'Video Call', 'Other')),
  customer_statement text,
  discussion         text,
  quoted_price       numeric(12, 2) check (quoted_price is null or quoted_price >= 0),
  internal_cost      numeric(12, 2) check (internal_cost is null or internal_cost >= 0),
  agreed_price       numeric(12, 2) check (agreed_price is null or agreed_price >= 0),
  price_notes        text,
  notes              text,
  outcome            text,
  next_follow_up_at  timestamptz,
  created_by         uuid,
  created_at         timestamptz not null default now(),
  unique (enquiry_id, interaction_no)
);

create table if not exists public.enquiry_audit (
  id         bigserial primary key,
  enquiry_id uuid not null references public.enquiries(id) on delete cascade,
  action     text not null,
  actor_id   uuid,
  actor_name text not null,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Inbound WhatsApp messages. Nothing writes here until the WhatsApp Business
-- Platform webhook is configured (see supabase/README.md); the table exists so
-- a webhook can link a customer message to an existing enquiry.
create table if not exists public.enquiry_whatsapp_messages (
  id                   uuid primary key default gen_random_uuid(),
  enquiry_id           uuid references public.enquiries(id) on delete set null,
  wa_message_id        text unique,
  from_phone           text not null,
  profile_name         text,
  body                 text,
  received_at          timestamptz not null default now(),
  linked_automatically boolean not null default false,
  raw                  jsonb
);

create index if not exists enquiries_assigned_idx on public.enquiries (assigned_agent_id);
create index if not exists enquiries_status_idx on public.enquiries (status);
create index if not exists enquiries_received_idx on public.enquiries (date_received desc);
create index if not exists enquiries_follow_up_idx on public.enquiries (next_follow_up_at);
create index if not exists enquiries_phone_idx on public.enquiries (regexp_replace(phone, '[^0-9]', '', 'g'));
create index if not exists enquiry_interactions_enquiry_idx on public.enquiry_interactions (enquiry_id, interaction_no);
create index if not exists enquiry_audit_enquiry_idx on public.enquiry_audit (enquiry_id, created_at desc);
create index if not exists enquiry_whatsapp_enquiry_idx on public.enquiry_whatsapp_messages (enquiry_id);

-- ---------------------------------------------------------------------------
-- 4. Enquiry reference, origin and integrity triggers
-- ---------------------------------------------------------------------------

create or replace function public.enquiries_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.reference is null or trim(new.reference) = '' then
    new.reference := 'ST-' || to_char(coalesce(new.date_received, now()), 'YYYY')
      || '-' || lpad(nextval('public.enquiry_reference_seq')::text, 5, '0');
  end if;

  -- The creating account is taken from the signed-in session, never from the
  -- request body, so it cannot be spoofed. Website submissions have no account.
  if auth.uid() is not null then
    new.created_by := auth.uid();
  else
    new.created_by := null;
  end if;

  -- A manual enquiry belongs to the agent who created it. Only an
  -- administrator may start an enquiry assigned to someone else, or leave it
  -- unassigned for later.
  if auth.uid() is not null and not public.is_admin() then
    new.assigned_agent_id := auth.uid();
  end if;

  new.last_interaction_at := coalesce(new.last_interaction_at, new.date_received, now());
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.enquiries_guard_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.reference is distinct from old.reference
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'The enquiry reference, creator and creation time cannot be changed.'
      using errcode = '42501';
  end if;

  if new.assigned_agent_id is distinct from old.assigned_agent_id and not public.is_admin() then
    raise exception 'Only administrators can reassign an enquiry.'
      using errcode = '42501';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.enquiries_after_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_changed text[] := '{}';
begin
  if tg_op = 'INSERT' then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (
      new.id, 'created', auth.uid(), public.actor_name(),
      jsonb_build_object('reference', new.reference, 'source', new.source, 'status', new.status)
    );
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (
      new.id, 'status_changed', auth.uid(), public.actor_name(),
      jsonb_build_object('from', old.status, 'to', new.status, 'outcome', new.status_outcome)
    );
  end if;

  if new.assigned_agent_id is distinct from old.assigned_agent_id then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (
      new.id, 'reassigned', auth.uid(), public.actor_name(),
      jsonb_build_object(
        'from', public.staff_name(old.assigned_agent_id),
        'to', public.staff_name(new.assigned_agent_id)
      )
    );
  end if;

  if new.next_follow_up_at is distinct from old.next_follow_up_at then
    if new.next_follow_up_at is null and old.next_follow_up_at is not null then
      -- Clearing the follow-up means it was dealt with, so the signed-in agent
      -- is recorded as the one who completed it.
      insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
      values (
        new.id, 'follow_up_completed', auth.uid(), public.actor_name(),
        jsonb_build_object('due_at', old.next_follow_up_at)
      );
    else
      insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
      values (
        new.id, 'follow_up_set', auth.uid(), public.actor_name(),
        jsonb_build_object('from', old.next_follow_up_at, 'to', new.next_follow_up_at)
      );
    end if;
  end if;

  if new.customer_name is distinct from old.customer_name then v_changed := v_changed || 'name'; end if;
  if new.phone is distinct from old.phone then v_changed := v_changed || 'phone'; end if;
  if new.whatsapp_number is distinct from old.whatsapp_number then v_changed := v_changed || 'whatsapp'; end if;
  if new.email is distinct from old.email then v_changed := v_changed || 'email'; end if;
  if new.departure_location is distinct from old.departure_location then v_changed := v_changed || 'departure_location'; end if;
  if new.destination is distinct from old.destination then v_changed := v_changed || 'destination'; end if;
  if new.departure_date is distinct from old.departure_date then v_changed := v_changed || 'departure_date'; end if;
  if new.return_date is distinct from old.return_date then v_changed := v_changed || 'return_date'; end if;
  if new.travellers is distinct from old.travellers then v_changed := v_changed || 'travellers'; end if;
  if new.requirements is distinct from old.requirements then v_changed := v_changed || 'requirements'; end if;
  if new.initial_message is distinct from old.initial_message then v_changed := v_changed || 'initial_message'; end if;
  if new.enquiry_type is distinct from old.enquiry_type then v_changed := v_changed || 'enquiry_type'; end if;

  if array_length(v_changed, 1) is not null then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (
      new.id, 'customer_details_updated', auth.uid(), public.actor_name(),
      jsonb_build_object('fields', to_jsonb(v_changed))
    );
  end if;

  return new;
end;
$$;

drop trigger if exists enquiries_before_insert on public.enquiries;
create trigger enquiries_before_insert
  before insert on public.enquiries
  for each row execute function public.enquiries_before_insert();

drop trigger if exists enquiries_guard_update on public.enquiries;
create trigger enquiries_guard_update
  before update on public.enquiries
  for each row execute function public.enquiries_guard_update();

drop trigger if exists enquiries_after_change on public.enquiries;
create trigger enquiries_after_change
  after insert or update on public.enquiries
  for each row execute function public.enquiries_after_change();

-- ---------------------------------------------------------------------------
-- 5. Interaction triggers: numbering, authorship, append-only history
-- ---------------------------------------------------------------------------

create or replace function public.enquiry_interactions_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Authorship comes from the session. Administrators may record an
  -- interaction on behalf of another staff member; agents may not.
  if public.is_admin() and new.agent_id is not null then
    new.agent_name := coalesce(public.staff_name(new.agent_id), new.agent_name);
    new.created_by := auth.uid();
  elsif auth.uid() is not null then
    new.agent_id := auth.uid();
    new.agent_name := coalesce(public.staff_name(auth.uid()), new.agent_name);
    new.created_by := auth.uid();
  end if;

  if new.agent_name is null or trim(new.agent_name) = '' then
    raise exception 'An interaction needs the staff member who dealt with the customer.'
      using errcode = '22023';
  end if;

  select coalesce(max(interaction_no), 0) + 1
    into new.interaction_no
    from public.enquiry_interactions
   where enquiry_id = new.enquiry_id;

  return new;
end;
$$;

create or replace function public.enquiry_interactions_immutable()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text := coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '');
begin
  -- Only direct database maintenance (service_role) may change a saved record.
  if v_role <> 'service_role' then
    raise exception 'Interaction records are permanent. Add a new interaction instead.'
      using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create or replace function public.enquiry_interactions_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.enquiries
     set last_interaction_at = greatest(coalesce(last_interaction_at, new.occurred_at), new.occurred_at),
         next_follow_up_at = coalesce(new.next_follow_up_at, next_follow_up_at)
   where id = new.enquiry_id;

  -- The audit actor is the authenticated account that wrote the record, taken
  -- from the session. The agent the customer dealt with is kept in the details,
  -- so recording on behalf of a colleague never attributes the audit entry to
  -- that colleague.
  insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
  values (
    new.enquiry_id, 'interaction_added', new.created_by,
    coalesce(public.staff_name(new.created_by), new.agent_name),
    jsonb_build_object(
      'interaction_no', new.interaction_no,
      'method', new.method,
      'outcome', new.outcome,
      'quoted_price', new.quoted_price,
      'agent', new.agent_name
    )
  );

  return new;
end;
$$;

drop trigger if exists enquiry_interactions_before_insert on public.enquiry_interactions;
create trigger enquiry_interactions_before_insert
  before insert on public.enquiry_interactions
  for each row execute function public.enquiry_interactions_before_insert();

-- Saved interactions cannot be edited. Deleting an individual interaction is
-- blocked by Row Level Security (there is no delete policy); the only way one is
-- removed is when an administrator deletes the whole enquiry.
drop trigger if exists enquiry_interactions_immutable on public.enquiry_interactions;
create trigger enquiry_interactions_immutable
  before update on public.enquiry_interactions
  for each row execute function public.enquiry_interactions_immutable();

drop trigger if exists enquiry_interactions_after_insert on public.enquiry_interactions;
create trigger enquiry_interactions_after_insert
  after insert on public.enquiry_interactions
  for each row execute function public.enquiry_interactions_after_insert();

-- ---------------------------------------------------------------------------
-- 6. Row Level Security
-- ---------------------------------------------------------------------------

alter table public.enquiries enable row level security;
alter table public.enquiry_interactions enable row level security;
alter table public.enquiry_audit enable row level security;
alter table public.enquiry_whatsapp_messages enable row level security;

drop policy if exists "staff can read enquiries" on public.enquiries;
create policy "staff can read enquiries" on public.enquiries
  for select to authenticated
  using (public.is_admin() or assigned_agent_id = auth.uid() or created_by = auth.uid());

drop policy if exists "staff can create enquiries" on public.enquiries;
create policy "staff can create enquiries" on public.enquiries
  for insert to authenticated
  with check (public.is_staff());

drop policy if exists "staff can update visible enquiries" on public.enquiries;
create policy "staff can update visible enquiries" on public.enquiries
  for update to authenticated
  using (public.is_admin() or assigned_agent_id = auth.uid() or created_by = auth.uid())
  with check (public.is_admin() or assigned_agent_id = auth.uid() or created_by = auth.uid());

drop policy if exists "admins can delete enquiries" on public.enquiries;
create policy "admins can delete enquiries" on public.enquiries
  for delete to authenticated
  using (public.is_admin());

drop policy if exists "staff can read interactions" on public.enquiry_interactions;
create policy "staff can read interactions" on public.enquiry_interactions
  for select to authenticated
  using (exists (select 1 from public.enquiries e where e.id = enquiry_id));

drop policy if exists "staff can add interactions" on public.enquiry_interactions;
create policy "staff can add interactions" on public.enquiry_interactions
  for insert to authenticated
  with check (exists (select 1 from public.enquiries e where e.id = enquiry_id));

drop policy if exists "staff can read audit" on public.enquiry_audit;
create policy "staff can read audit" on public.enquiry_audit
  for select to authenticated
  using (exists (select 1 from public.enquiries e where e.id = enquiry_id));

drop policy if exists "staff can read whatsapp messages" on public.enquiry_whatsapp_messages;
create policy "staff can read whatsapp messages" on public.enquiry_whatsapp_messages
  for select to authenticated
  using (enquiry_id is not null and exists (select 1 from public.enquiries e where e.id = enquiry_id));

grant select, insert, update, delete on public.enquiries to authenticated;
grant select, insert on public.enquiry_interactions to authenticated;
grant select on public.enquiry_audit to authenticated;
grant select on public.enquiry_whatsapp_messages to authenticated;
grant usage on sequence public.enquiry_reference_seq to authenticated;
grant usage on sequence public.enquiry_audit_id_seq to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Public website enquiries
--
-- The website records the enquiry first, then opens WhatsApp. This function is
-- the only anonymous database access: it can insert one enquiry, forces the
-- source to 'Online' and the status to 'New', leaves the enquiry unassigned,
-- and returns only the reference plus a possible-duplicate flag.
-- ---------------------------------------------------------------------------

create or replace function public.submit_website_enquiry(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := nullif(trim(payload ->> 'customer_name'), '');
  v_phone text := nullif(trim(payload ->> 'phone'), '');
  v_type text := nullif(trim(payload ->> 'enquiry_type'), '');
  v_id uuid;
  v_reference text;
  v_duplicate_of uuid;
  v_travellers integer;
begin
  if v_name is null then
    raise exception 'A customer name is required.' using errcode = '22023';
  end if;
  if v_phone is null then
    raise exception 'A contact number is required.' using errcode = '22023';
  end if;

  if v_type is null or v_type not in ('Umrah', 'Hajj', 'Flights', 'Other') then
    v_type := 'Other';
  end if;

  begin
    v_travellers := nullif(payload ->> 'travellers', '')::integer;
  exception when others then
    v_travellers := null;
  end;

  -- Flag a possible repeat submission from the same number, same enquiry type,
  -- in the last 24 hours. The agent decides whether to merge or ignore it.
  select id into v_duplicate_of
    from public.enquiries
   where regexp_replace(phone, '[^0-9]', '', 'g') = regexp_replace(v_phone, '[^0-9]', '', 'g')
     and enquiry_type = v_type
     and created_at > now() - interval '24 hours'
   order by created_at desc
   limit 1;

  insert into public.enquiries (
    customer_name, phone, whatsapp_number, email, enquiry_type, source, status,
    departure_location, destination, departure_date, return_date, travellers,
    requirements, initial_message, assigned_agent_id, created_by,
    possible_duplicate, duplicate_of
  ) values (
    v_name,
    v_phone,
    nullif(trim(payload ->> 'whatsapp_number'), ''),
    nullif(trim(payload ->> 'email'), ''),
    v_type,
    'Online',
    'New',
    nullif(trim(payload ->> 'departure_location'), ''),
    nullif(trim(payload ->> 'destination'), ''),
    nullif(trim(payload ->> 'departure_date'), '')::date,
    nullif(trim(payload ->> 'return_date'), '')::date,
    v_travellers,
    nullif(trim(payload ->> 'requirements'), ''),
    nullif(trim(payload ->> 'initial_message'), ''),
    null,
    null,
    v_duplicate_of is not null,
    v_duplicate_of
  )
  returning id, reference into v_id, v_reference;

  return jsonb_build_object(
    'id', v_id,
    'reference', v_reference,
    'possible_duplicate', v_duplicate_of is not null
  );
end;
$$;

revoke all on function public.submit_website_enquiry(jsonb) from public;
grant execute on function public.submit_website_enquiry(jsonb) to anon, authenticated;

-- ===== 20261222120000_agent_profile.sql =====
-- ============================================================================
-- Sunrise Travels — Agent profiles
--
-- Adds the phone number to the staff profile and the function each agent uses
-- to update their own name and phone number.
--
-- Apply with the Supabase SQL editor (paste this whole file and run it) or with
-- `supabase db push`. The script is written to be safe to re-run.
--
-- Access model:
--   * The account is taken from the signed-in session (auth.uid()), never from
--     the request, so an agent can only edit their own profile row.
--   * Only the full name and phone number can be changed. Role, email and the
--     account link stay under administrator / authentication control.
--   * Passwords are never stored here — Supabase Authentication holds them.
-- ============================================================================

alter table public.admin_users add column if not exists phone text;

create or replace function public.update_own_profile(p_full_name text, p_phone text)
returns public.admin_users
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text := nullif(btrim(coalesce(p_full_name, '')), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_row public.admin_users;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to update your profile.' using errcode = '42501';
  end if;

  if v_name is null then
    raise exception 'A full name is required.' using errcode = '22023';
  end if;

  if char_length(v_name) > 120 then
    raise exception 'That full name is too long (120 characters maximum).' using errcode = '22023';
  end if;

  if v_phone is not null and char_length(v_phone) > 40 then
    raise exception 'That phone number is too long (40 characters maximum).' using errcode = '22023';
  end if;

  update public.admin_users
     set full_name = v_name,
         phone = v_phone
   where user_id = auth.uid()
   returning * into v_row;

  if v_row.user_id is null then
    raise exception 'Your staff profile could not be found.' using errcode = '42501';
  end if;

  return v_row;
end;
$$;

revoke all on function public.update_own_profile(text, text) from public;
grant execute on function public.update_own_profile(text, text) to authenticated;

-- ===== 20261223120000_enquiry_refinement.sql =====
-- ============================================================================
-- Sunrise Travels — Enquiry Manager refinement
--
-- Run AFTER 20261221120000_enquiry_management.sql and
-- 20261222120000_agent_profile.sql. Safe to re-run. Nothing is deleted:
-- every existing enquiry, interaction, price, follow-up date and audit row is
-- kept, and the old columns stay in place for compatibility.
--
-- What changes:
--   * No overall "assigned agent". Every staff member can see every enquiry;
--     each interaction, quotation, PNR and follow-up records the signed-in
--     agent who handled it, with a name snapshot.
--   * Created By / Received By are kept separately from who handled each step.
--   * Quotations become their own permanent records, linked to the
--     interaction they were given in, with any number of PNRs each.
--     Internal costs live in a separate table only cost-authorised staff read.
--   * Follow-ups become their own records, each with a responsible agent.
--   * The manual status dropdown is replaced by explicit, audited lifecycle
--     actions (booked, completed, closed, archived, reopened). Progress is
--     worked out from the records in the enquiry_overview view. The old
--     `status` column is kept and maintained automatically.
--
-- Existing data is migrated as follows:
--   * interaction prices  -> one quotation per priced interaction (+ cost)
--   * next follow-up date -> one open follow-up (responsible: the agent the
--                            enquiry was assigned to, else its creator)
--   * status Confirmed    -> booked;  status Lost -> closed (reason kept)
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------------

-- Who may see internal costs and profit. Everyone keeps access by default;
-- set to false for any account that should not see them.
alter table public.admin_users add column if not exists can_view_costs boolean not null default true;

-- Agents may never grant themselves cost access (or change any role) from the app,
-- whatever policies the original admin_users table has. Only the dashboard /
-- SQL Editor (postgres or service_role) can change these columns.
create or replace function public.guard_admin_user_permissions()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.can_view_costs is distinct from old.can_view_costs
          or new.role is distinct from old.role
          or new.user_id is distinct from old.user_id) then
    raise exception 'Permissions can only be changed in the Supabase dashboard';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_admin_user_permissions on public.admin_users;
create trigger guard_admin_user_permissions
  before update on public.admin_users
  for each row execute function public.guard_admin_user_permissions();

alter table public.enquiries add column if not exists created_by_name   text;
alter table public.enquiries add column if not exists received_by_id    uuid;
alter table public.enquiries add column if not exists received_by_name  text;
alter table public.enquiries add column if not exists booked_at         timestamptz;
alter table public.enquiries add column if not exists booked_by         uuid;
alter table public.enquiries add column if not exists booked_by_name    text;
alter table public.enquiries add column if not exists booking_notes     text;
alter table public.enquiries add column if not exists completed_at      timestamptz;
alter table public.enquiries add column if not exists completed_by      uuid;
alter table public.enquiries add column if not exists completed_by_name text;
alter table public.enquiries add column if not exists completion_notes  text;
alter table public.enquiries add column if not exists closed_at         timestamptz;
alter table public.enquiries add column if not exists closed_by         uuid;
alter table public.enquiries add column if not exists closed_by_name    text;
alter table public.enquiries add column if not exists closed_reason     text;
alter table public.enquiries add column if not exists archived_at       timestamptz;
alter table public.enquiries add column if not exists archived_by       uuid;
alter table public.enquiries add column if not exists archived_by_name  text;

comment on column public.enquiries.assigned_agent_id is
  'Retired. Kept only so earlier records and audit entries stay intact; the app no longer reads or writes it.';
comment on column public.enquiries.status is
  'Maintained automatically for compatibility (New / Pending / Quoted / Confirmed / Lost). Use enquiry_overview.progress instead.';

alter table public.enquiry_interactions add column if not exists awaits_customer boolean not null default false;
alter table public.enquiry_interactions add column if not exists follow_up_id uuid;

alter table public.enquiry_interactions drop constraint if exists enquiry_interactions_method_check;
alter table public.enquiry_interactions add constraint enquiry_interactions_method_check
  check (method in ('Appointment', 'In Person', 'Phone Call', 'WhatsApp', 'Email', 'Video Call', 'Other'));

-- ---------------------------------------------------------------------------
-- 2. New tables
-- ---------------------------------------------------------------------------

create table if not exists public.enquiry_quotations (
  id             uuid primary key default gen_random_uuid(),
  enquiry_id     uuid not null references public.enquiries(id) on delete cascade,
  interaction_id uuid references public.enquiry_interactions(id) on delete cascade,
  quotation_no   integer not null,
  details        text,
  quoted_price   numeric(12, 2) check (quoted_price is null or quoted_price >= 0),
  agreed_price   numeric(12, 2) check (agreed_price is null or agreed_price >= 0),
  currency       text not null default 'GBP' check (currency ~ '^[A-Z]{3}$'),
  notes          text,
  quoted_at      timestamptz not null default now(),
  agent_id       uuid,
  agent_name     text not null,
  created_by     uuid,
  created_at     timestamptz not null default now(),
  migrated       boolean not null default false,
  unique (enquiry_id, quotation_no)
);

-- Internal cost is split out so Row Level Security can hide it from staff who
-- are not cost-authorised. It is never part of any customer-facing view.
create table if not exists public.enquiry_quotation_costs (
  quotation_id  uuid primary key references public.enquiry_quotations(id) on delete cascade,
  enquiry_id    uuid not null references public.enquiries(id) on delete cascade,
  internal_cost numeric(12, 2) not null check (internal_cost >= 0),
  created_by    uuid,
  created_at    timestamptz not null default now()
);

create table if not exists public.enquiry_pnrs (
  id           uuid primary key default gen_random_uuid(),
  enquiry_id   uuid not null references public.enquiries(id) on delete cascade,
  quotation_id uuid not null references public.enquiry_quotations(id) on delete cascade,
  pnr          text not null check (char_length(pnr) between 1 and 20),
  airline      text,
  itinerary    text,
  quoted_price numeric(12, 2) check (quoted_price is null or quoted_price >= 0),
  currency     text not null default 'GBP' check (currency ~ '^[A-Z]{3}$'),
  quoted_at    timestamptz not null default now(),
  agent_id     uuid,
  agent_name   text not null,
  notes        text,
  created_by   uuid,
  created_at   timestamptz not null default now()
);

create table if not exists public.enquiry_follow_ups (
  id                        uuid primary key default gen_random_uuid(),
  enquiry_id                uuid not null references public.enquiries(id) on delete cascade,
  interaction_id            uuid references public.enquiry_interactions(id) on delete cascade,
  due_at                    timestamptz not null,
  action                    text not null check (action in (
                              'Call customer', 'Send quotation', 'Await customer response',
                              'Arrange appointment', 'Confirm booking', 'Resolve an issue', 'Other')),
  notes                     text,
  responsible_agent_id      uuid,
  responsible_agent_name    text not null,
  status                    text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  completed_at              timestamptz,
  completed_by              uuid,
  completed_by_name         text,
  completion_outcome        text,
  completion_interaction_id uuid references public.enquiry_interactions(id) on delete cascade,
  created_by                uuid,
  created_by_name           text not null,
  created_at                timestamptz not null default now(),
  migrated                  boolean not null default false
);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.enquiry_interactions'::regclass and conname = 'enquiry_interactions_follow_up_fk'
  ) then
    alter table public.enquiry_interactions
      add constraint enquiry_interactions_follow_up_fk
      foreign key (follow_up_id) references public.enquiry_follow_ups(id) on delete cascade;
  end if;
end
$$;

create index if not exists enquiry_quotations_enquiry_idx on public.enquiry_quotations (enquiry_id, quotation_no);
create index if not exists enquiry_quotations_interaction_idx on public.enquiry_quotations (interaction_id);
create index if not exists enquiry_pnrs_quotation_idx on public.enquiry_pnrs (quotation_id, quoted_at);
create index if not exists enquiry_pnrs_enquiry_idx on public.enquiry_pnrs (enquiry_id);
create index if not exists enquiry_follow_ups_enquiry_idx on public.enquiry_follow_ups (enquiry_id, status, due_at);
create index if not exists enquiry_follow_ups_agent_idx on public.enquiry_follow_ups (responsible_agent_id, status, due_at);
create index if not exists enquiry_interactions_agent_idx on public.enquiry_interactions (agent_id);
create index if not exists enquiries_created_by_idx on public.enquiries (created_by);
create index if not exists enquiries_archived_idx on public.enquiries (archived_at);

-- ---------------------------------------------------------------------------
-- 3. Carry existing data over (triggers paused so nothing is re-audited or
--    recalculated mid-way; every step skips rows already migrated)
-- ---------------------------------------------------------------------------

alter table public.enquiries disable trigger user;
alter table public.enquiry_quotations disable trigger user;
alter table public.enquiry_quotation_costs disable trigger user;
alter table public.enquiry_follow_ups disable trigger user;

update public.enquiries e
   set created_by_name = case
         when e.created_by is null then 'Website'
         else coalesce(public.staff_name(e.created_by), 'Staff member')
       end
 where e.created_by_name is null;

update public.enquiries e
   set received_by_id   = e.created_by,
       received_by_name = case
         when e.created_by is null then 'Website enquiry form'
         else coalesce(public.staff_name(e.created_by), 'Staff member')
       end
 where e.received_by_name is null;

update public.enquiries e
   set booked_at = e.updated_at,
       booked_by_name = 'Earlier status: Confirmed',
       booking_notes = e.status_outcome
 where e.status = 'Confirmed' and e.booked_at is null;

update public.enquiries e
   set closed_at = e.updated_at,
       closed_by_name = 'Earlier status: Lost',
       closed_reason = coalesce(nullif(trim(e.status_outcome), ''), 'Marked as Lost before this update')
 where e.status = 'Lost' and e.closed_at is null;

insert into public.enquiry_follow_ups (
  enquiry_id, due_at, action, notes, responsible_agent_id, responsible_agent_name,
  created_by, created_by_name, created_at, migrated
)
select e.id,
       e.next_follow_up_at,
       'Call customer',
       'Carried over from the earlier follow-up date.',
       coalesce(e.assigned_agent_id, e.created_by),
       coalesce(public.staff_name(coalesce(e.assigned_agent_id, e.created_by)), 'Not set'),
       null,
       'Earlier follow-up date',
       now(),
       true
  from public.enquiries e
 where e.next_follow_up_at is not null
   and e.closed_at is null
   and not exists (select 1 from public.enquiry_follow_ups f where f.enquiry_id = e.id);

insert into public.enquiry_quotations (
  enquiry_id, interaction_id, quotation_no, quoted_price, agreed_price, currency, notes,
  quoted_at, agent_id, agent_name, created_by, created_at, migrated
)
select i.enquiry_id,
       i.id,
       coalesce((select max(q.quotation_no) from public.enquiry_quotations q where q.enquiry_id = i.enquiry_id), 0)
         + row_number() over (partition by i.enquiry_id order by i.interaction_no),
       i.quoted_price,
       i.agreed_price,
       'GBP',
       i.price_notes,
       i.occurred_at,
       i.agent_id,
       i.agent_name,
       i.created_by,
       i.created_at,
       true
  from public.enquiry_interactions i
 where (i.quoted_price is not null or i.agreed_price is not null or i.internal_cost is not null)
   and not exists (select 1 from public.enquiry_quotations q where q.interaction_id = i.id);

insert into public.enquiry_quotation_costs (quotation_id, enquiry_id, internal_cost, created_by, created_at)
select q.id, q.enquiry_id, i.internal_cost, i.created_by, i.created_at
  from public.enquiry_quotations q
  join public.enquiry_interactions i on i.id = q.interaction_id
 where q.migrated and i.internal_cost is not null
on conflict (quotation_id) do nothing;

alter table public.enquiries enable trigger user;
alter table public.enquiry_quotations enable trigger user;
alter table public.enquiry_quotation_costs enable trigger user;
alter table public.enquiry_follow_ups enable trigger user;

-- ---------------------------------------------------------------------------
-- 4. Helpers
-- ---------------------------------------------------------------------------

create or replace function public.can_view_costs()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid() and can_view_costs);
$$;

-- Lifecycle columns may only change inside the functions below, which switch
-- this transaction-local flag on. A browser request cannot set it.
create or replace function public.enquiry_internal_write()
returns boolean
language sql
stable
as $$
  select coalesce(current_setting('sunrise.internal_write', true), '') = 'on';
$$;

create or replace function public.enquiry_require_staff()
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not public.is_staff() then
    raise exception 'You must be signed in as Sunrise Travels staff.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.enquiry_clean(p_value text)
returns text
language sql
immutable
as $$
  select nullif(btrim(coalesce(p_value, '')), '');
$$;

create or replace function public.enquiry_money(p_value text)
returns numeric
language plpgsql
immutable
as $$
declare
  v numeric;
begin
  if public.enquiry_clean(p_value) is null then return null; end if;
  v := round(p_value::numeric, 2);
  if v < 0 then
    raise exception 'Prices cannot be negative.' using errcode = '22023';
  end if;
  return v;
exception when invalid_text_representation then
  raise exception 'Enter prices as numbers, for example 650 or 650.00.' using errcode = '22023';
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Enquiry triggers
-- ---------------------------------------------------------------------------

create or replace function public.enquiries_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.reference is null or trim(new.reference) = '' then
    new.reference := 'ST-' || to_char(coalesce(new.date_received, now()), 'YYYY')
      || '-' || lpad(nextval('public.enquiry_reference_seq')::text, 5, '0');
  end if;

  -- Creator comes from the session, never from the request body.
  if auth.uid() is not null then
    new.created_by := auth.uid();
    new.created_by_name := public.actor_name();
    -- Received By defaults to the creator; it may name a colleague who took
    -- the call, but only someone in the staff directory.
    if new.received_by_id is null
       or not exists (select 1 from public.admin_users where user_id = new.received_by_id) then
      new.received_by_id := auth.uid();
    end if;
    new.received_by_name := coalesce(public.staff_name(new.received_by_id), new.created_by_name);
  else
    new.created_by := null;
    new.created_by_name := 'Website';
    new.received_by_id := null;
    new.received_by_name := 'Website enquiry form';
  end if;

  -- There is no overall assignee, and an enquiry starts with no lifecycle.
  new.assigned_agent_id := null;
  new.status := 'New';
  new.status_outcome := null;
  new.next_follow_up_at := null;
  new.booked_at := null;    new.booked_by := null;    new.booked_by_name := null;    new.booking_notes := null;
  new.completed_at := null; new.completed_by := null; new.completed_by_name := null; new.completion_notes := null;
  new.closed_at := null;    new.closed_by := null;    new.closed_by_name := null;    new.closed_reason := null;
  new.archived_at := null;  new.archived_by := null;  new.archived_by_name := null;

  new.last_interaction_at := coalesce(new.last_interaction_at, new.date_received, now());
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.enquiries_guard_update()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.reference is distinct from old.reference
     or new.created_by is distinct from old.created_by
     or new.created_by_name is distinct from old.created_by_name
     or new.received_by_id is distinct from old.received_by_id
     or new.received_by_name is distinct from old.received_by_name
     or new.created_at is distinct from old.created_at then
    raise exception 'The reference, Created By, Received By and creation time cannot be changed.'
      using errcode = '42501';
  end if;

  if not public.enquiry_internal_write() and (
       new.booked_at is distinct from old.booked_at or new.booked_by is distinct from old.booked_by
    or new.booked_by_name is distinct from old.booked_by_name or new.booking_notes is distinct from old.booking_notes
    or new.completed_at is distinct from old.completed_at or new.completed_by is distinct from old.completed_by
    or new.completed_by_name is distinct from old.completed_by_name or new.completion_notes is distinct from old.completion_notes
    or new.closed_at is distinct from old.closed_at or new.closed_by is distinct from old.closed_by
    or new.closed_by_name is distinct from old.closed_by_name or new.closed_reason is distinct from old.closed_reason
    or new.archived_at is distinct from old.archived_at or new.archived_by is distinct from old.archived_by
    or new.archived_by_name is distinct from old.archived_by_name
    or new.assigned_agent_id is distinct from old.assigned_agent_id
    or new.status is distinct from old.status
    or new.status_outcome is distinct from old.status_outcome
  ) then
    raise exception 'Booking, completion, closing and archiving are recorded with the enquiry actions, not edited directly.'
      using errcode = '42501';
  end if;

  -- Derived values are always recalculated from the records themselves.
  new.next_follow_up_at := (
    select min(f.due_at) from public.enquiry_follow_ups f
     where f.enquiry_id = new.id and f.status = 'open'
  );
  new.status := case
    when new.closed_at is not null then 'Lost'
    when new.booked_at is not null or new.completed_at is not null then 'Confirmed'
    when exists (select 1 from public.enquiry_quotations q where q.enquiry_id = new.id) then 'Quoted'
    when exists (select 1 from public.enquiry_interactions i where i.enquiry_id = new.id) then 'Pending'
    else 'New'
  end;
  new.status_outcome := coalesce(new.closed_reason, new.booking_notes);

  new.updated_at := now();
  return new;
end;
$$;

-- Status, assignment and follow-up dates are no longer audited from here:
-- lifecycle actions and follow-up records write their own audit entries.
create or replace function public.enquiries_after_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_changed text[] := '{}';
begin
  if tg_op = 'INSERT' then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (
      new.id, 'created', auth.uid(), public.actor_name(),
      jsonb_build_object('reference', new.reference, 'source', new.source, 'received_by', new.received_by_name)
    );
    return new;
  end if;

  if new.customer_name is distinct from old.customer_name then v_changed := array_append(v_changed, 'name'); end if;
  if new.phone is distinct from old.phone then v_changed := array_append(v_changed, 'phone'); end if;
  if new.whatsapp_number is distinct from old.whatsapp_number then v_changed := array_append(v_changed, 'whatsapp'); end if;
  if new.email is distinct from old.email then v_changed := array_append(v_changed, 'email'); end if;
  if new.source is distinct from old.source then v_changed := array_append(v_changed, 'source'); end if;
  if new.date_received is distinct from old.date_received then v_changed := array_append(v_changed, 'date_received'); end if;
  if new.departure_location is distinct from old.departure_location then v_changed := array_append(v_changed, 'departure_location'); end if;
  if new.destination is distinct from old.destination then v_changed := array_append(v_changed, 'destination'); end if;
  if new.departure_date is distinct from old.departure_date then v_changed := array_append(v_changed, 'departure_date'); end if;
  if new.return_date is distinct from old.return_date then v_changed := array_append(v_changed, 'return_date'); end if;
  if new.travellers is distinct from old.travellers then v_changed := array_append(v_changed, 'travellers'); end if;
  if new.requirements is distinct from old.requirements then v_changed := array_append(v_changed, 'requirements'); end if;
  if new.initial_message is distinct from old.initial_message then v_changed := array_append(v_changed, 'initial_message'); end if;
  if new.enquiry_type is distinct from old.enquiry_type then v_changed := array_append(v_changed, 'enquiry_type'); end if;

  if array_length(v_changed, 1) is not null then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (
      new.id, 'customer_details_updated', auth.uid(), public.actor_name(),
      jsonb_build_object('fields', to_jsonb(v_changed))
    );
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Interaction triggers (authorship always from the session)
-- ---------------------------------------------------------------------------

create or replace function public.enquiry_interactions_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null then
    new.agent_id := auth.uid();
    new.agent_name := coalesce(public.staff_name(auth.uid()), new.agent_name, 'Staff member');
    new.created_by := auth.uid();
  end if;

  if new.agent_name is null or trim(new.agent_name) = '' then
    raise exception 'An interaction needs the staff member who dealt with the customer.'
      using errcode = '22023';
  end if;

  select coalesce(max(interaction_no), 0) + 1
    into new.interaction_no
    from public.enquiry_interactions
   where enquiry_id = new.enquiry_id;

  return new;
end;
$$;

create or replace function public.enquiry_interactions_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.enquiries
     set last_interaction_at = greatest(coalesce(last_interaction_at, new.occurred_at), new.occurred_at)
   where id = new.enquiry_id;

  insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
  values (
    new.enquiry_id, 'interaction_added', new.created_by,
    coalesce(public.staff_name(new.created_by), new.agent_name),
    jsonb_build_object(
      'interaction_no', new.interaction_no,
      'method', new.method,
      'occurred_at', new.occurred_at,
      'outcome', new.outcome,
      'agent', new.agent_name
    )
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Quotation, PNR and follow-up triggers
-- ---------------------------------------------------------------------------

create or replace function public.enquiry_permanent_record()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text := coalesce(current_setting('request.jwt.claims', true)::jsonb ->> 'role', '');
begin
  if v_role <> 'service_role' then
    raise exception 'Quotations and PNR records are permanent. Add a new one instead.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.enquiry_quotations_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  select coalesce(max(quotation_no), 0) + 1 into new.quotation_no
    from public.enquiry_quotations where enquiry_id = new.enquiry_id;
  return new;
end;
$$;

create or replace function public.enquiry_quotations_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.enquiries set updated_at = now() where id = new.enquiry_id;
  if not new.migrated then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (
      new.enquiry_id, 'quotation_added', auth.uid(), public.actor_name(),
      jsonb_build_object(
        'quotation_no', new.quotation_no,
        'quoted_price', new.quoted_price,
        'agreed_price', new.agreed_price,
        'currency', new.currency,
        'quoted_at', new.quoted_at,
        'agent', new.agent_name,
        'interaction_no', (select i.interaction_no from public.enquiry_interactions i where i.id = new.interaction_id)
      )
    );
  end if;
  return new;
end;
$$;

create or replace function public.enquiry_pnrs_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
  values (
    new.enquiry_id, 'pnr_added', auth.uid(), public.actor_name(),
    jsonb_build_object(
      'pnr', new.pnr,
      'airline', new.airline,
      'quoted_price', new.quoted_price,
      'currency', new.currency,
      'quoted_at', new.quoted_at,
      'agent', new.agent_name,
      'quotation_no', (select q.quotation_no from public.enquiry_quotations q where q.id = new.quotation_id)
    )
  );
  return new;
end;
$$;

create or replace function public.enquiry_follow_ups_after_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Recalculates the enquiry's next follow-up date.
  update public.enquiries set updated_at = now() where id = new.enquiry_id;

  if tg_op = 'INSERT' then
    if not new.migrated then
      insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
      values (
        new.enquiry_id, 'follow_up_created', auth.uid(), public.actor_name(),
        jsonb_build_object('action', new.action, 'due_at', new.due_at, 'responsible', new.responsible_agent_name)
      );
    end if;
    return new;
  end if;

  if new.status is distinct from old.status and new.status = 'done' then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (
      new.enquiry_id, 'follow_up_completed', auth.uid(), public.actor_name(),
      jsonb_build_object(
        'action', new.action, 'due_at', new.due_at, 'outcome', new.completion_outcome,
        'responsible', new.responsible_agent_name,
        'interaction_no', (select i.interaction_no from public.enquiry_interactions i where i.id = new.completion_interaction_id)
      )
    );
  elsif new.status is distinct from old.status and new.status = 'cancelled' then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (
      new.enquiry_id, 'follow_up_cancelled', auth.uid(), public.actor_name(),
      jsonb_build_object('action', new.action, 'due_at', new.due_at, 'reason', new.completion_outcome)
    );
  end if;

  if new.responsible_agent_id is distinct from old.responsible_agent_id then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (
      new.enquiry_id, 'follow_up_reassigned', auth.uid(), public.actor_name(),
      jsonb_build_object('action', new.action, 'from', old.responsible_agent_name, 'to', new.responsible_agent_name)
    );
  end if;

  if new.due_at is distinct from old.due_at then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (
      new.enquiry_id, 'follow_up_rescheduled', auth.uid(), public.actor_name(),
      jsonb_build_object('action', new.action, 'from', old.due_at, 'to', new.due_at)
    );
  end if;
  return new;
end;
$$;

create or replace function public.enquiry_follow_ups_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.enquiry_internal_write() then
    raise exception 'Follow-ups are updated with the follow-up actions.' using errcode = '42501';
  end if;
  if old.status <> 'open' and (new.status is distinct from old.status
       or new.due_at is distinct from old.due_at
       or new.responsible_agent_id is distinct from old.responsible_agent_id) then
    raise exception 'This follow-up is already finished. Create a new one instead.' using errcode = '22023';
  end if;
  if new.enquiry_id is distinct from old.enquiry_id or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at or new.action is distinct from old.action then
    raise exception 'A follow-up''s enquiry, action and creator cannot be changed.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists enquiry_quotations_before_insert on public.enquiry_quotations;
create trigger enquiry_quotations_before_insert before insert on public.enquiry_quotations
  for each row execute function public.enquiry_quotations_before_insert();
drop trigger if exists enquiry_quotations_after_insert on public.enquiry_quotations;
create trigger enquiry_quotations_after_insert after insert on public.enquiry_quotations
  for each row execute function public.enquiry_quotations_after_insert();
drop trigger if exists enquiry_quotations_permanent on public.enquiry_quotations;
create trigger enquiry_quotations_permanent before update on public.enquiry_quotations
  for each row execute function public.enquiry_permanent_record();

drop trigger if exists enquiry_quotation_costs_permanent on public.enquiry_quotation_costs;
create trigger enquiry_quotation_costs_permanent before update on public.enquiry_quotation_costs
  for each row execute function public.enquiry_permanent_record();

drop trigger if exists enquiry_pnrs_after_insert on public.enquiry_pnrs;
create trigger enquiry_pnrs_after_insert after insert on public.enquiry_pnrs
  for each row execute function public.enquiry_pnrs_after_insert();
drop trigger if exists enquiry_pnrs_permanent on public.enquiry_pnrs;
create trigger enquiry_pnrs_permanent before update on public.enquiry_pnrs
  for each row execute function public.enquiry_permanent_record();

drop trigger if exists enquiry_follow_ups_guard on public.enquiry_follow_ups;
create trigger enquiry_follow_ups_guard before update on public.enquiry_follow_ups
  for each row execute function public.enquiry_follow_ups_guard();
drop trigger if exists enquiry_follow_ups_after_change on public.enquiry_follow_ups;
create trigger enquiry_follow_ups_after_change after insert or update on public.enquiry_follow_ups
  for each row execute function public.enquiry_follow_ups_after_change();

-- ---------------------------------------------------------------------------
-- 8. Actions the app calls
-- ---------------------------------------------------------------------------

create or replace function public.enquiry_insert_follow_up(
  p_enquiry uuid, p_interaction uuid, p_payload jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_due timestamptz;
  v_agent uuid;
  v_action text := coalesce(public.enquiry_clean(p_payload ->> 'action'), 'Call customer');
  v_id uuid;
begin
  begin
    v_due := (p_payload ->> 'due_at')::timestamptz;
  exception when others then
    v_due := null;
  end;
  if v_due is null then
    raise exception 'Choose when the follow-up is due.' using errcode = '22023';
  end if;

  v_agent := coalesce(nullif(p_payload ->> 'responsible_agent_id', '')::uuid, auth.uid());
  if not exists (select 1 from public.admin_users where user_id = v_agent) then
    raise exception 'The responsible agent must be a member of staff.' using errcode = '22023';
  end if;

  insert into public.enquiry_follow_ups (
    enquiry_id, interaction_id, due_at, action, notes,
    responsible_agent_id, responsible_agent_name, created_by, created_by_name
  ) values (
    p_enquiry, p_interaction, v_due, v_action, public.enquiry_clean(p_payload ->> 'notes'),
    v_agent, coalesce(public.staff_name(v_agent), 'Staff member'), auth.uid(), public.actor_name()
  ) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.enquiry_insert_pnr(
  p_enquiry uuid, p_quotation uuid, p_payload jsonb, p_default_time timestamptz, p_default_currency text
) returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pnr text := upper(regexp_replace(coalesce(p_payload ->> 'pnr', ''), '\s', '', 'g'));
  v_at timestamptz;
  v_id uuid;
begin
  if v_pnr = '' then
    raise exception 'Enter the PNR or booking reference.' using errcode = '22023';
  end if;
  begin
    v_at := coalesce(nullif(p_payload ->> 'quoted_at', '')::timestamptz, p_default_time, now());
  exception when others then
    v_at := coalesce(p_default_time, now());
  end;
  insert into public.enquiry_pnrs (
    enquiry_id, quotation_id, pnr, airline, itinerary, quoted_price, currency, quoted_at,
    agent_id, agent_name, notes, created_by
  ) values (
    p_enquiry, p_quotation, v_pnr,
    public.enquiry_clean(p_payload ->> 'airline'),
    public.enquiry_clean(p_payload ->> 'itinerary'),
    public.enquiry_money(p_payload ->> 'quoted_price'),
    coalesce(upper(public.enquiry_clean(p_payload ->> 'currency')), p_default_currency, 'GBP'),
    v_at, auth.uid(), public.actor_name(),
    public.enquiry_clean(p_payload ->> 'notes'), auth.uid()
  ) returning id into v_id;
  return v_id;
end;
$$;

-- Records one interaction and, in the same transaction, the quotation given
-- in it (with its PNRs and internal cost), a next follow-up, and the follow-up
-- this conversation completes.
create or replace function public.record_enquiry_interaction(
  p_enquiry uuid,
  p_interaction jsonb,
  p_quotation jsonb default null,
  p_follow_up jsonb default null,
  p_completes_follow_up uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_enquiry public.enquiries;
  v_at timestamptz;
  v_interaction public.enquiry_interactions;
  v_quotation public.enquiry_quotations;
  v_cost numeric;
  v_pnr jsonb;
  v_follow_up uuid;
  v_quoted_at timestamptz;
begin
  perform public.enquiry_require_staff();

  select * into v_enquiry from public.enquiries where id = p_enquiry;
  if v_enquiry.id is null then
    raise exception 'That enquiry could not be found.' using errcode = '22023';
  end if;
  if v_enquiry.archived_at is not null then
    raise exception 'This enquiry is archived. Restore it before recording anything new.' using errcode = '22023';
  end if;

  begin
    v_at := coalesce(nullif(p_interaction ->> 'occurred_at', '')::timestamptz, now());
  exception when others then
    raise exception 'Enter a valid date and time for the interaction.' using errcode = '22023';
  end;
  if v_at > now() + interval '10 minutes' then
    raise exception 'An interaction cannot be in the future. Use a follow-up to plan the next contact.' using errcode = '22023';
  end if;

  if public.enquiry_clean(p_interaction ->> 'discussion') is null
     and public.enquiry_clean(p_interaction ->> 'customer_statement') is null
     and public.enquiry_clean(p_interaction ->> 'outcome') is null then
    raise exception 'Add the discussion notes, the customer''s requirements or the outcome.' using errcode = '22023';
  end if;

  insert into public.enquiry_interactions (
    enquiry_id, occurred_at, agent_name, method, customer_statement, discussion, outcome,
    awaits_customer, follow_up_id
  ) values (
    p_enquiry, v_at, public.actor_name(),
    coalesce(public.enquiry_clean(p_interaction ->> 'method'), 'Phone Call'),
    public.enquiry_clean(p_interaction ->> 'customer_statement'),
    public.enquiry_clean(p_interaction ->> 'discussion'),
    public.enquiry_clean(p_interaction ->> 'outcome'),
    coalesce((p_interaction ->> 'awaits_customer')::boolean, false),
    p_completes_follow_up
  ) returning * into v_interaction;

  if p_quotation is not null and jsonb_typeof(p_quotation) = 'object' then
    begin
      v_quoted_at := coalesce(nullif(p_quotation ->> 'quoted_at', '')::timestamptz, v_at);
    exception when others then
      v_quoted_at := v_at;
    end;

    insert into public.enquiry_quotations (
      enquiry_id, interaction_id, quotation_no, details, quoted_price, agreed_price, currency, notes,
      quoted_at, agent_id, agent_name, created_by
    ) values (
      p_enquiry, v_interaction.id, 0,
      public.enquiry_clean(p_quotation ->> 'details'),
      public.enquiry_money(p_quotation ->> 'quoted_price'),
      public.enquiry_money(p_quotation ->> 'agreed_price'),
      coalesce(upper(public.enquiry_clean(p_quotation ->> 'currency')), 'GBP'),
      public.enquiry_clean(p_quotation ->> 'notes'),
      v_quoted_at, auth.uid(), public.actor_name(), auth.uid()
    ) returning * into v_quotation;

    if v_quotation.details is null and v_quotation.quoted_price is null and v_quotation.agreed_price is null then
      raise exception 'Add the package or flight details, or the quoted price.' using errcode = '22023';
    end if;

    v_cost := public.enquiry_money(p_quotation ->> 'internal_cost');
    if v_cost is not null then
      if not public.can_view_costs() then
        raise exception 'Your account is not authorised to record internal costs.' using errcode = '42501';
      end if;
      insert into public.enquiry_quotation_costs (quotation_id, enquiry_id, internal_cost, created_by)
      values (v_quotation.id, p_enquiry, v_cost, auth.uid());
    end if;

    if jsonb_typeof(p_quotation -> 'pnrs') = 'array' then
      for v_pnr in select * from jsonb_array_elements(p_quotation -> 'pnrs') loop
        if public.enquiry_clean(v_pnr ->> 'pnr') is not null then
          perform public.enquiry_insert_pnr(p_enquiry, v_quotation.id, v_pnr, v_quotation.quoted_at, v_quotation.currency);
        end if;
      end loop;
    end if;
  end if;

  if p_completes_follow_up is not null then
    perform set_config('sunrise.internal_write', 'on', true);
    update public.enquiry_follow_ups
       set status = 'done', completed_at = now(), completed_by = auth.uid(),
           completed_by_name = public.actor_name(),
           completion_outcome = coalesce(v_interaction.outcome, 'Customer contacted'),
           completion_interaction_id = v_interaction.id
     where id = p_completes_follow_up and enquiry_id = p_enquiry and status = 'open';
    if not found then
      raise exception 'That follow-up is no longer open.' using errcode = '22023';
    end if;
    perform set_config('sunrise.internal_write', 'off', true);
  end if;

  if p_follow_up is not null and jsonb_typeof(p_follow_up) = 'object' then
    v_follow_up := public.enquiry_insert_follow_up(p_enquiry, v_interaction.id, p_follow_up);
  end if;

  return jsonb_build_object(
    'interaction_id', v_interaction.id,
    'interaction_no', v_interaction.interaction_no,
    'quotation_id', v_quotation.id,
    'quotation_no', v_quotation.quotation_no,
    'follow_up_id', v_follow_up
  );
end;
$$;

create or replace function public.add_quotation_pnr(p_quotation uuid, p_pnr jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_quotation public.enquiry_quotations;
begin
  perform public.enquiry_require_staff();
  select * into v_quotation from public.enquiry_quotations where id = p_quotation;
  if v_quotation.id is null then
    raise exception 'That quotation could not be found.' using errcode = '22023';
  end if;
  return public.enquiry_insert_pnr(v_quotation.enquiry_id, v_quotation.id, p_pnr, now(), v_quotation.currency);
end;
$$;

create or replace function public.create_enquiry_follow_up(p_enquiry uuid, p_follow_up jsonb)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.enquiry_require_staff();
  if not exists (select 1 from public.enquiries where id = p_enquiry and archived_at is null) then
    raise exception 'That enquiry could not be found, or it is archived.' using errcode = '22023';
  end if;
  return public.enquiry_insert_follow_up(p_enquiry, null, p_follow_up);
end;
$$;

-- p_action: 'complete' (outcome required), 'cancel' (reason required),
-- 'reassign' (responsible_agent_id), 'reschedule' (due_at).
create or replace function public.update_enquiry_follow_up(p_follow_up uuid, p_action text, p_payload jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row public.enquiry_follow_ups;
  v_note text := public.enquiry_clean(p_payload ->> 'note');
  v_agent uuid;
  v_due timestamptz;
begin
  perform public.enquiry_require_staff();
  select * into v_row from public.enquiry_follow_ups where id = p_follow_up;
  if v_row.id is null then
    raise exception 'That follow-up could not be found.' using errcode = '22023';
  end if;
  if v_row.status <> 'open' then
    raise exception 'This follow-up is already finished.' using errcode = '22023';
  end if;

  perform set_config('sunrise.internal_write', 'on', true);
  if p_action = 'complete' then
    if v_note is null then
      raise exception 'Add the outcome of the follow-up.' using errcode = '22023';
    end if;
    update public.enquiry_follow_ups
       set status = 'done', completed_at = now(), completed_by = auth.uid(),
           completed_by_name = public.actor_name(), completion_outcome = v_note
     where id = p_follow_up;
  elsif p_action = 'cancel' then
    if v_note is null then
      raise exception 'Add a reason for cancelling the follow-up.' using errcode = '22023';
    end if;
    update public.enquiry_follow_ups
       set status = 'cancelled', completed_at = now(), completed_by = auth.uid(),
           completed_by_name = public.actor_name(), completion_outcome = v_note
     where id = p_follow_up;
  elsif p_action = 'reassign' then
    v_agent := nullif(p_payload ->> 'responsible_agent_id', '')::uuid;
    if v_agent is null or not exists (select 1 from public.admin_users where user_id = v_agent) then
      raise exception 'Choose a member of staff.' using errcode = '22023';
    end if;
    update public.enquiry_follow_ups
       set responsible_agent_id = v_agent, responsible_agent_name = coalesce(public.staff_name(v_agent), 'Staff member')
     where id = p_follow_up;
  elsif p_action = 'reschedule' then
    begin
      v_due := (p_payload ->> 'due_at')::timestamptz;
    exception when others then
      v_due := null;
    end;
    if v_due is null then
      raise exception 'Choose the new date and time.' using errcode = '22023';
    end if;
    update public.enquiry_follow_ups set due_at = v_due where id = p_follow_up;
  else
    raise exception 'Unknown follow-up action.' using errcode = '22023';
  end if;
  perform set_config('sunrise.internal_write', 'off', true);
end;
$$;

-- p_action: 'book', 'unbook', 'complete', 'close', 'archive', 'restore', 'reopen'.
-- Booking and completion are only ever recorded by an agent here — nothing
-- sets them automatically.
create or replace function public.set_enquiry_stage(p_enquiry uuid, p_action text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v public.enquiries;
  v_note text := public.enquiry_clean(p_note);
  v_name text;
begin
  perform public.enquiry_require_staff();
  select * into v from public.enquiries where id = p_enquiry for update;
  if v.id is null then
    raise exception 'That enquiry could not be found.' using errcode = '22023';
  end if;
  v_name := public.actor_name();

  if p_action <> 'restore' and v.archived_at is not null then
    raise exception 'This enquiry is archived. Restore it first.' using errcode = '22023';
  end if;

  perform set_config('sunrise.internal_write', 'on', true);

  if p_action = 'book' then
    if v.closed_at is not null then raise exception 'Reopen the enquiry before confirming a booking.' using errcode = '22023'; end if;
    if v.booked_at is not null then raise exception 'The booking is already confirmed.' using errcode = '22023'; end if;
    update public.enquiries set booked_at = now(), booked_by = auth.uid(), booked_by_name = v_name, booking_notes = v_note
     where id = p_enquiry;
  elsif p_action = 'unbook' then
    if v.booked_at is null then raise exception 'There is no confirmed booking to undo.' using errcode = '22023'; end if;
    if v_note is null then raise exception 'Add a reason for undoing the booking.' using errcode = '22023'; end if;
    update public.enquiries set booked_at = null, booked_by = null, booked_by_name = null, booking_notes = null,
           completed_at = null, completed_by = null, completed_by_name = null, completion_notes = null
     where id = p_enquiry;
  elsif p_action = 'complete' then
    if v.booked_at is null then raise exception 'Confirm the booking before marking the journey complete.' using errcode = '22023'; end if;
    if v.completed_at is not null then raise exception 'The journey is already marked complete.' using errcode = '22023'; end if;
    update public.enquiries set completed_at = now(), completed_by = auth.uid(), completed_by_name = v_name, completion_notes = v_note
     where id = p_enquiry;
  elsif p_action = 'close' then
    if v.closed_at is not null then raise exception 'The enquiry is already closed.' using errcode = '22023'; end if;
    if v_note is null then raise exception 'Add a reason for closing the enquiry.' using errcode = '22023'; end if;
    update public.enquiries set closed_at = now(), closed_by = auth.uid(), closed_by_name = v_name, closed_reason = v_note
     where id = p_enquiry;
  elsif p_action = 'reopen' then
    if v.closed_at is null and v.completed_at is null then raise exception 'The enquiry is already open.' using errcode = '22023'; end if;
    if v_note is null then raise exception 'Add a reason for reopening the enquiry.' using errcode = '22023'; end if;
    update public.enquiries set closed_at = null, closed_by = null, closed_by_name = null, closed_reason = null,
           completed_at = null, completed_by = null, completed_by_name = null, completion_notes = null
     where id = p_enquiry;
  elsif p_action = 'archive' then
    update public.enquiries set archived_at = now(), archived_by = auth.uid(), archived_by_name = v_name where id = p_enquiry;
  elsif p_action = 'restore' then
    if v.archived_at is null then raise exception 'The enquiry is not archived.' using errcode = '22023'; end if;
    update public.enquiries set archived_at = null, archived_by = null, archived_by_name = null where id = p_enquiry;
  else
    raise exception 'Unknown enquiry action.' using errcode = '22023';
  end if;

  perform set_config('sunrise.internal_write', 'off', true);

  insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
  values (
    p_enquiry,
    case p_action
      when 'book' then 'booking_confirmed' when 'unbook' then 'booking_undone'
      when 'complete' then 'journey_completed' when 'close' then 'closed'
      when 'reopen' then 'reopened' when 'archive' then 'archived' else 'restored' end,
    auth.uid(), v_name,
    jsonb_strip_nulls(jsonb_build_object('note', v_note))
  );
end;
$$;

revoke all on function public.can_view_costs() from public, anon;
revoke all on function public.enquiry_require_staff() from public, anon;
revoke all on function public.enquiry_insert_follow_up(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.enquiry_insert_pnr(uuid, uuid, jsonb, timestamptz, text) from public, anon, authenticated;
revoke all on function public.record_enquiry_interaction(uuid, jsonb, jsonb, jsonb, uuid) from public, anon;
revoke all on function public.add_quotation_pnr(uuid, jsonb) from public, anon;
revoke all on function public.create_enquiry_follow_up(uuid, jsonb) from public, anon;
revoke all on function public.update_enquiry_follow_up(uuid, text, jsonb) from public, anon;
revoke all on function public.set_enquiry_stage(uuid, text, text) from public, anon;

grant execute on function public.can_view_costs() to authenticated;
grant execute on function public.enquiry_require_staff() to authenticated;
grant execute on function public.record_enquiry_interaction(uuid, jsonb, jsonb, jsonb, uuid) to authenticated;
grant execute on function public.add_quotation_pnr(uuid, jsonb) to authenticated;
grant execute on function public.create_enquiry_follow_up(uuid, jsonb) to authenticated;
grant execute on function public.update_enquiry_follow_up(uuid, text, jsonb) to authenticated;
grant execute on function public.set_enquiry_stage(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. Row Level Security — any signed-in staff member, no overall assignee
-- ---------------------------------------------------------------------------

drop policy if exists "staff can read enquiries" on public.enquiries;
create policy "staff can read enquiries" on public.enquiries
  for select to authenticated using (public.is_staff());

drop policy if exists "staff can update visible enquiries" on public.enquiries;
create policy "staff can update visible enquiries" on public.enquiries
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

alter table public.enquiry_quotations enable row level security;
alter table public.enquiry_quotation_costs enable row level security;
alter table public.enquiry_pnrs enable row level security;
alter table public.enquiry_follow_ups enable row level security;

drop policy if exists "staff can read quotations" on public.enquiry_quotations;
create policy "staff can read quotations" on public.enquiry_quotations
  for select to authenticated using (public.is_staff());

drop policy if exists "cost-authorised staff can read internal costs" on public.enquiry_quotation_costs;
create policy "cost-authorised staff can read internal costs" on public.enquiry_quotation_costs
  for select to authenticated using (public.can_view_costs());

drop policy if exists "staff can read pnrs" on public.enquiry_pnrs;
create policy "staff can read pnrs" on public.enquiry_pnrs
  for select to authenticated using (public.is_staff());

drop policy if exists "staff can read follow-ups" on public.enquiry_follow_ups;
create policy "staff can read follow-ups" on public.enquiry_follow_ups
  for select to authenticated using (public.is_staff());

-- Writes to these tables only happen through the functions above.
revoke all on public.enquiry_quotations, public.enquiry_quotation_costs, public.enquiry_pnrs, public.enquiry_follow_ups
  from anon, authenticated;
grant select on public.enquiry_quotations, public.enquiry_quotation_costs, public.enquiry_pnrs, public.enquiry_follow_ups
  to authenticated;

-- Direct interaction inserts are no longer used by the app (they go through
-- record_enquiry_interaction), but the existing insert policy is kept.

-- ---------------------------------------------------------------------------
-- 10. Overview used by the enquiry list (respects the RLS above)
-- ---------------------------------------------------------------------------

drop view if exists public.enquiry_overview;
create view public.enquiry_overview with (security_invoker = true) as
select
  e.id, e.reference, e.customer_name, e.phone, e.whatsapp_number, e.email,
  e.enquiry_type, e.source, e.departure_location, e.destination, e.departure_date, e.return_date,
  e.travellers, e.requirements, e.initial_message,
  e.created_by, e.created_by_name, e.received_by_id, e.received_by_name,
  e.date_received, e.created_at, e.updated_at,
  e.possible_duplicate, e.duplicate_of,
  e.booked_at, e.booked_by_name, e.booking_notes,
  e.completed_at, e.completed_by_name, e.completion_notes,
  e.closed_at, e.closed_by_name, e.closed_reason,
  e.archived_at, e.archived_by_name,
  li.occurred_at       as latest_interaction_at,
  li.method            as latest_interaction_method,
  li.agent_name        as latest_interaction_agent,
  li.outcome           as latest_outcome,
  coalesce(li.awaits_customer, false) as latest_awaits_customer,
  coalesce(ic.n, 0)    as interaction_count,
  coalesce(qc.n, 0)    as quotation_count,
  nf.id                as next_follow_up_id,
  nf.due_at            as next_follow_up_at,
  nf.action            as next_follow_up_action,
  nf.responsible_agent_id   as next_follow_up_agent_id,
  nf.responsible_agent_name as next_follow_up_agent_name,
  coalesce(fa.ids, '{}'::uuid[]) as follow_up_agent_ids,
  coalesce(hb.ids, '{}'::uuid[]) as handled_by_ids,
  case
    when e.closed_at is not null then 'Closed'
    when e.completed_at is not null then 'Completed'
    when e.booked_at is not null then 'Booked'
    when nf.due_at is not null and nf.due_at <= now() + interval '24 hours' then 'Follow-up due'
    when coalesce(li.awaits_customer, false) then 'Awaiting customer'
    when coalesce(qc.n, 0) > 0 then 'Quoted'
    when coalesce(ic.n, 0) > 0 then 'Contact made'
    else 'New enquiry'
  end as progress
from public.enquiries e
left join lateral (
  select i.occurred_at, i.method, i.agent_name, i.outcome, i.awaits_customer
    from public.enquiry_interactions i
   where i.enquiry_id = e.id
   order by i.occurred_at desc, i.interaction_no desc
   limit 1
) li on true
left join lateral (select count(*)::int as n from public.enquiry_interactions i where i.enquiry_id = e.id) ic on true
left join lateral (select count(*)::int as n from public.enquiry_quotations q where q.enquiry_id = e.id) qc on true
left join lateral (
  select f.id, f.due_at, f.action, f.responsible_agent_id, f.responsible_agent_name
    from public.enquiry_follow_ups f
   where f.enquiry_id = e.id and f.status = 'open'
   order by f.due_at
   limit 1
) nf on true
left join lateral (
  select array_agg(distinct f.responsible_agent_id) filter (where f.responsible_agent_id is not null) as ids
    from public.enquiry_follow_ups f
   where f.enquiry_id = e.id and f.status = 'open'
) fa on true
left join lateral (
  select array_agg(distinct x.agent_id) filter (where x.agent_id is not null) as ids
    from (
      select i.agent_id from public.enquiry_interactions i where i.enquiry_id = e.id
      union all
      select p.agent_id from public.enquiry_pnrs p where p.enquiry_id = e.id
      union all
      select f.completed_by from public.enquiry_follow_ups f where f.enquiry_id = e.id
    ) x
) hb on true;

revoke all on public.enquiry_overview from anon;
grant select on public.enquiry_overview to authenticated;

commit;
