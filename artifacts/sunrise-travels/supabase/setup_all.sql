-- Sunrise Travels — every enquiry migration in one file, in order:
--   20261221120000_enquiry_management.sql
--   20261222120000_agent_profile.sql
--   20261223120000_enquiry_refinement.sql
-- Paste into the Supabase SQL Editor and run. Safe to re-run; it keeps all
-- existing data. Works on the live database (which also ran the earlier
-- one-off admin setup script) and on a fresh project.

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
-- ============================================================================
-- Sunrise Travels — Enquiry Manager refinement (corrected, complete replacement)
--
-- Replaces the earlier 20261223120000_enquiry_refinement.sql. Written against
-- the live database inspected on 24 Dec 2026, which holds tables from three
-- earlier setups:
--   * the first admin setup (umrah_packages, storage, private.is_admin),
--   * the one-off "admin setup" script (st_* functions and triggers; the old
--     layouts of enquiry_quotations, enquiry_quotation_costs,
--     enquiry_follow_ups, enquiry_issues, enquiry_audit_log, retention_settings),
--   * 20261221120000_enquiry_management.sql and 20261222120000_agent_profile.sql
--     (enquiries, enquiry_interactions, enquiry_audit, list_staff, ...).
-- It also works on a fresh project after 20261221 and 20261222.
--
-- Principles:
--   * Additive. No table is dropped, renamed or emptied. Old columns stay and
--     are kept filled in, so nothing that reads them breaks.
--   * Everything runs in one transaction: if any step fails, nothing changes.
--   * Safe to re-run: every step checks before it acts.
--   * Writes to quotations, costs, PNRs and follow-ups only happen through the
--     audited functions in section 9. History tables are append-only.
--   * Internal costs are readable only by agents whose admin_users row has
--     can_view_costs = true. Nothing else grants cost access.
--   * Archiving is never automatic. It is an explicit action, allowed only
--     after 90 days without activity, with no unresolved issue and no open
--     follow-up, and it is audited.
--
-- What it removes (all are replaced by the items noted, none hold data):
--   * Triggers: st_admin_users_guard, st_quotations_before, st_quotations_after,
--     st_costs_before, st_follow_ups_before, st_follow_ups_after.
--   * Policies that relied on the old "admin" role or on
--     st_can_access_enquiry (which refers to a column that no longer exists),
--     and "admins can delete enquiries". See section 10.
--   * The old lifecycle functions are kept by name but now only explain that
--     they were replaced; nobody can run them from the app.
-- ============================================================================

begin;
set local client_min_messages = warning;

set local lock_timeout = '15s';
set local check_function_bodies = on;

-- ---------------------------------------------------------------------------
-- 0. Preconditions and small helpers used only while this script runs
-- ---------------------------------------------------------------------------

do $$
begin
  if to_regclass('public.admin_users') is null
     or to_regclass('public.enquiries') is null
     or to_regclass('public.enquiry_interactions') is null
     or to_regclass('public.enquiry_audit') is null then
    raise exception 'Run 20261221120000_enquiry_management.sql and 20261222120000_agent_profile.sql first.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'enquiries' and column_name = 'date_received') then
    raise exception 'public.enquiries does not have the expected layout (date_received is missing). Nothing was changed.';
  end if;
end
$$;

-- Adds a constraint only if no constraint of that name exists on the table.
-- New rows are checked at once; existing rows are then checked separately, so
-- an old row that breaks the rule is reported instead of stopping the update.
create or replace function pg_temp.st_add_constraint(p_table text, p_name text, p_definition text)
returns void language plpgsql as $$
begin
  if exists (select 1 from pg_constraint where conrelid = p_table::regclass and conname = p_name) then
    return;
  end if;
  execute format('alter table %s add constraint %I %s not valid', p_table, p_name, p_definition);
  begin
    execute format('alter table %s validate constraint %I', p_table, p_name);
  exception when others then
    raise warning 'Constraint % on % is enforced for new rows, but some existing rows do not meet it (%). Review them before validating.',
      p_name, p_table, sqlerrm;
  end;
end
$$;

-- Unique constraints cannot be NOT VALID, so they are added directly.
create or replace function pg_temp.st_add_unique(p_table text, p_name text, p_columns text)
returns void language plpgsql as $$
begin
  if not exists (select 1 from pg_constraint where conrelid = p_table::regclass and conname = p_name) then
    execute format('alter table %s add constraint %I unique (%s)', p_table, p_name, p_columns);
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 1. Shared helpers (kept or replaced in place)
-- ---------------------------------------------------------------------------

-- True for the Supabase dashboard / SQL Editor and trusted server code
-- (service_role); false for anything coming from the website or the app.
create or replace function public.enquiry_is_dashboard()
returns boolean
language sql
stable
as $$
  select current_user not in ('anon', 'authenticated')
     and coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '')
         not in ('anon', 'authenticated');
$$;

-- Lifecycle and follow-up columns may only change inside the functions in
-- section 9, which switch this transaction-local flag on. A browser request
-- cannot set it.
create or replace function public.enquiry_internal_write()
returns boolean
language sql
stable
as $$
  select coalesce(current_setting('sunrise.internal_write', true), '') = 'on';
$$;

-- New agents start without cost access; it is granted one by one.
alter table public.admin_users add column if not exists can_view_costs boolean not null default false;

create or replace function public.can_view_costs()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid() and can_view_costs);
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
-- 2. Agents and the cost permission
-- ---------------------------------------------------------------------------

alter table public.admin_users alter column can_view_costs set default false;
alter table public.admin_users add column if not exists updated_at timestamptz not null default now();
-- Everyone is an agent; the role column is kept for earlier records only.
alter table public.admin_users alter column role set default 'agent';

-- The old guard only let the "admin" role change permissions, and it also
-- blocked the SQL Editor itself. Replaced by guard_admin_user_permissions.
drop trigger if exists st_admin_users_guard on public.admin_users;

-- Keep cost access exactly as it is today. Until now an account with the old
-- "admin" role could see costs through st_can_view_costs() even when
-- can_view_costs was false. That role no longer grants anything, so those
-- accounts get the flag set once. This runs only while the old rule is still
-- in place, so a re-run never turns access back on for anyone.
do $$
begin
  if to_regprocedure('public.st_can_view_costs()') is not null then
    if pg_get_functiondef(to_regprocedure('public.st_can_view_costs()')) like '%role = ''admin''%' then
      update public.admin_users set can_view_costs = true
       where role = 'admin' and can_view_costs is distinct from true;
    end if;
  end if;
end
$$;

create or replace function public.st_can_view_costs()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.can_view_costs();
$$;

-- Agents may never change cost access, roles or user ids from the app. Only
-- the Supabase dashboard / SQL Editor can.
create or replace function public.guard_admin_user_permissions()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.enquiry_is_dashboard()
     and (new.can_view_costs is distinct from old.can_view_costs
          or new.role is distinct from old.role
          or new.user_id is distinct from old.user_id) then
    raise exception 'Permissions can only be changed in the Supabase dashboard.' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists guard_admin_user_permissions on public.admin_users;
create trigger guard_admin_user_permissions
  before update on public.admin_users
  for each row execute function public.guard_admin_user_permissions();

-- ---------------------------------------------------------------------------
-- 3. Enquiries: who created/received it and its explicit lifecycle
-- ---------------------------------------------------------------------------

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

select pg_temp.st_add_constraint('public.enquiries', 'enquiries_received_by_id_fkey',
  'foreign key (received_by_id) references public.admin_users(user_id) on delete set null');

comment on column public.enquiries.assigned_agent_id is
  'Retired. Kept so earlier records stay intact; the app no longer reads or writes it.';
comment on column public.enquiries.status is
  'Maintained automatically for compatibility (New / Pending / Quoted / Confirmed / Lost). Use enquiry_overview.progress instead.';

create index if not exists enquiries_created_by_idx on public.enquiries (created_by);
create index if not exists enquiries_archived_idx   on public.enquiries (archived_at);

-- ---------------------------------------------------------------------------
-- 4. Interactions
-- ---------------------------------------------------------------------------

alter table public.enquiry_interactions add column if not exists awaits_customer boolean not null default false;
alter table public.enquiry_interactions add column if not exists follow_up_id uuid;

alter table public.enquiry_interactions drop constraint if exists enquiry_interactions_method_check;
alter table public.enquiry_interactions add constraint enquiry_interactions_method_check
  check (method in ('Appointment', 'In Person', 'Phone Call', 'WhatsApp', 'Email', 'Video Call', 'Other'));

-- Lets quotations and follow-ups prove their interaction belongs to the same enquiry.
select pg_temp.st_add_unique('public.enquiry_interactions', 'enquiry_interactions_id_enquiry_key', 'id, enquiry_id');
create index if not exists enquiry_interactions_agent_idx on public.enquiry_interactions (agent_id);

-- ---------------------------------------------------------------------------
-- 5. Quotations
-- ---------------------------------------------------------------------------

create table if not exists public.enquiry_quotations (
  id             uuid primary key default gen_random_uuid(),
  enquiry_id     uuid not null,
  interaction_id uuid,
  quotation_no   integer,
  details        text,
  quoted_price   numeric(12, 2),
  agreed_price   numeric(12, 2),
  currency       text not null default 'GBP',
  notes          text,
  quoted_at      timestamptz not null default now(),
  agent_id       uuid,
  agent_name     text,
  created_by     uuid,
  created_at     timestamptz not null default now(),
  migrated       boolean not null default false
);

alter table public.enquiry_quotations add column if not exists interaction_id   uuid;
alter table public.enquiry_quotations add column if not exists quotation_no     integer;
alter table public.enquiry_quotations add column if not exists details          text;
alter table public.enquiry_quotations add column if not exists agent_id         uuid;
alter table public.enquiry_quotations add column if not exists agent_name       text;
alter table public.enquiry_quotations add column if not exists created_by       uuid;
alter table public.enquiry_quotations add column if not exists migrated         boolean not null default false;
-- Columns from the earlier layout. Kept, and filled in on every new quotation.
alter table public.enquiry_quotations add column if not exists prepared_by      uuid;
alter table public.enquiry_quotations add column if not exists prepared_by_name text;
alter table public.enquiry_quotations add column if not exists item_details     text;
-- A quotation may be price-only, so the old "details required" rule is relaxed.
-- Existing values are not touched.
alter table public.enquiry_quotations alter column item_details drop not null;
alter table public.enquiry_quotations alter column prepared_by_name drop not null;

-- The old triggers overwrote authorship and wrote to the old audit log.
drop trigger if exists st_quotations_before on public.enquiry_quotations;
drop trigger if exists st_quotations_after  on public.enquiry_quotations;

-- ---------------------------------------------------------------------------
-- 6. Internal costs (kept apart so only cost-authorised agents can read them)
-- ---------------------------------------------------------------------------

create table if not exists public.enquiry_quotation_costs (
  quotation_id     uuid primary key references public.enquiry_quotations(id) on delete cascade,
  enquiry_id       uuid not null,
  internal_cost    numeric(12, 2) not null check (internal_cost >= 0),
  created_by       uuid,
  recorded_by      uuid,
  recorded_by_name text,
  created_at       timestamptz not null default now()
);

alter table public.enquiry_quotation_costs add column if not exists created_by       uuid;
alter table public.enquiry_quotation_costs add column if not exists recorded_by      uuid;
alter table public.enquiry_quotation_costs add column if not exists recorded_by_name text;

drop trigger if exists st_costs_before on public.enquiry_quotation_costs;

-- ---------------------------------------------------------------------------
-- 7. Follow-ups
-- ---------------------------------------------------------------------------

create table if not exists public.enquiry_follow_ups (
  id                        uuid primary key default gen_random_uuid(),
  enquiry_id                uuid not null,
  interaction_id            uuid,
  due_at                    timestamptz not null,
  action                    text,
  notes                     text,
  responsible_agent_id      uuid,
  responsible_agent_name    text,
  status                    text not null default 'open',
  completed_at              timestamptz,
  completed_by              uuid,
  completed_by_name         text,
  completion_outcome        text,
  completion_interaction_id uuid,
  created_by                uuid,
  created_by_name           text,
  created_at                timestamptz not null default now(),
  migrated                  boolean not null default false
);

alter table public.enquiry_follow_ups add column if not exists interaction_id            uuid;
alter table public.enquiry_follow_ups add column if not exists action                    text;
alter table public.enquiry_follow_ups add column if not exists responsible_agent_id      uuid;
alter table public.enquiry_follow_ups add column if not exists responsible_agent_name    text;
alter table public.enquiry_follow_ups add column if not exists completion_outcome        text;
alter table public.enquiry_follow_ups add column if not exists completion_interaction_id uuid;
alter table public.enquiry_follow_ups add column if not exists completed_by_name         text;
alter table public.enquiry_follow_ups add column if not exists created_by_name           text;
alter table public.enquiry_follow_ups add column if not exists migrated                  boolean not null default false;
-- Columns from the earlier layout. Kept, and filled in on every change.
alter table public.enquiry_follow_ups add column if not exists assigned_to           uuid;
alter table public.enquiry_follow_ups add column if not exists assigned_to_name      text;
alter table public.enquiry_follow_ups add column if not exists outcome               text;
alter table public.enquiry_follow_ups add column if not exists result_interaction_id uuid;

-- The old triggers forced status 'pending', applied the admin role and wrote
-- to the old audit log. Replaced in section 8.
drop trigger if exists st_follow_ups_before on public.enquiry_follow_ups;
drop trigger if exists st_follow_ups_after  on public.enquiry_follow_ups;
-- The old status rule (pending / done / cancelled) is replaced in 8c, after
-- 'pending' becomes 'open'.
alter table public.enquiry_follow_ups drop constraint if exists enquiry_follow_ups_status_check;

-- ---------------------------------------------------------------------------
-- 8a. PNRs (new) and issues (kept)
-- ---------------------------------------------------------------------------

create table if not exists public.enquiry_pnrs (
  id           uuid primary key default gen_random_uuid(),
  enquiry_id   uuid not null references public.enquiries(id) on delete cascade,
  quotation_id uuid not null,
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

-- Issues decide whether an enquiry may be archived. The live table already
-- exists; this only creates it on a fresh project.
create table if not exists public.enquiry_issues (
  id               uuid primary key default gen_random_uuid(),
  enquiry_id       uuid not null,
  issue_type       text not null check (issue_type in ('flight_delay_cancellation', 'flight_rescheduling',
                     'refund_pending', 'complaint', 'payment_issue', 'other')),
  description      text,
  raised_at        timestamptz not null default now(),
  raised_by        uuid references auth.users(id) on delete set null,
  raised_by_name   text,
  resolved_at      timestamptz,
  resolved_by      uuid references auth.users(id) on delete set null,
  resolved_by_name text,
  resolution       text
);
create index if not exists enquiry_issues_open_idx on public.enquiry_issues (enquiry_id) where resolved_at is null;

-- Settings: archiving rule (manual only).
create table if not exists public.retention_settings (
  key         text primary key,
  value       integer not null,
  description text,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null
);
insert into public.retention_settings (key, value, description) values
  ('archive_after_inactive_days', 90,
   'An agent may archive an enquiry only after this many days with no activity, no unresolved issue and no open follow-up. Archiving is never automatic.')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- 8b. Carry existing data over to the new columns
--     Triggers are paused so nothing is re-audited mid-way. Every step only
--     touches rows that have not been carried over yet.
-- ---------------------------------------------------------------------------

alter table public.enquiries               disable trigger user;
alter table public.enquiry_interactions    disable trigger user;
alter table public.enquiry_quotations      disable trigger user;
alter table public.enquiry_quotation_costs disable trigger user;
alter table public.enquiry_follow_ups      disable trigger user;

-- Enquiries: Created By / Received By snapshots, earlier statuses.
update public.enquiries e
   set created_by_name = case when e.created_by is null then 'Website'
                              else coalesce(public.staff_name(e.created_by), 'Staff member') end
 where e.created_by_name is null;

update public.enquiries e
   set received_by_id   = e.created_by,
       received_by_name = case when e.created_by is null then 'Website enquiry form'
                               else coalesce(public.staff_name(e.created_by), 'Staff member') end
 where e.received_by_name is null;

update public.enquiries e
   set booked_at = e.updated_at, booked_by_name = 'Earlier status: Confirmed', booking_notes = e.status_outcome
 where e.status = 'Confirmed' and e.booked_at is null;

update public.enquiries e
   set closed_at = e.updated_at, closed_by_name = 'Earlier status: Lost',
       closed_reason = coalesce(nullif(trim(e.status_outcome), ''), 'Marked as Lost before this update')
 where e.status = 'Lost' and e.closed_at is null;

-- Quotations from the earlier layout: copy authorship and details across.
update public.enquiry_quotations q
   set details    = coalesce(q.details, q.item_details),
       agent_id   = coalesce(q.agent_id, q.prepared_by),
       agent_name = coalesce(q.agent_name, nullif(trim(q.prepared_by_name), ''),
                             public.staff_name(q.prepared_by), 'Staff member'),
       created_by = coalesce(q.created_by, q.prepared_by)
 where q.agent_name is null or q.created_by is null and q.prepared_by is not null
    or q.details is null and q.item_details is not null;

-- Priced interactions from before quotations existed become quotations.
insert into public.enquiry_quotations (
  enquiry_id, interaction_id, quoted_price, agreed_price, currency, notes,
  quoted_at, agent_id, agent_name, created_by, created_at, migrated,
  prepared_by, prepared_by_name
)
select i.enquiry_id, i.id, i.quoted_price, i.agreed_price, 'GBP', i.price_notes,
       i.occurred_at, i.agent_id, i.agent_name, i.created_by, i.created_at, true,
       i.agent_id, i.agent_name
  from public.enquiry_interactions i
 where (i.quoted_price is not null or i.agreed_price is not null or i.internal_cost is not null)
   and not exists (select 1 from public.enquiry_quotations q where q.interaction_id = i.id);

-- Number any quotation that has no number yet, per enquiry, in date order,
-- after the numbers already used.
with numbered as (
  select q.id,
         coalesce((select max(q2.quotation_no) from public.enquiry_quotations q2 where q2.enquiry_id = q.enquiry_id), 0)
           + row_number() over (partition by q.enquiry_id order by q.quoted_at, q.created_at, q.id) as n
    from public.enquiry_quotations q
   where q.quotation_no is null
)
update public.enquiry_quotations q set quotation_no = numbered.n from numbered where numbered.id = q.id;

update public.enquiry_quotations q
   set prepared_by = coalesce(q.prepared_by, q.agent_id),
       prepared_by_name = coalesce(q.prepared_by_name, q.agent_name),
       item_details = coalesce(q.item_details, q.details)
 where q.prepared_by_name is null or q.prepared_by is null and q.agent_id is not null
    or q.item_details is null and q.details is not null;

-- Internal costs that were recorded on interactions move to the protected
-- cost table, linked to the quotation made for that interaction.
insert into public.enquiry_quotation_costs (
  quotation_id, enquiry_id, internal_cost, created_by, recorded_by, recorded_by_name, created_at
)
select q.id, q.enquiry_id, i.internal_cost, i.created_by, i.created_by,
       coalesce(public.staff_name(i.created_by), i.agent_name, 'Staff member'), i.created_at
  from public.enquiry_quotations q
  join public.enquiry_interactions i on i.id = q.interaction_id
 where i.internal_cost is not null
on conflict (quotation_id) do nothing;

-- Once safely copied, the cost is cleared from the interaction, which every
-- agent can read. The copy is checked first; nothing is cleared otherwise.
update public.enquiry_interactions i
   set internal_cost = null
 where i.internal_cost is not null
   and exists (select 1 from public.enquiry_quotations q
                 join public.enquiry_quotation_costs c on c.quotation_id = q.id
                where q.interaction_id = i.id and c.internal_cost = i.internal_cost);

-- Costs from the earlier layout: fill the new authorship column, and the old
-- one for any row that lacks it.
update public.enquiry_quotation_costs c
   set created_by = coalesce(c.created_by, c.recorded_by),
       recorded_by = coalesce(c.recorded_by, c.created_by),
       recorded_by_name = coalesce(c.recorded_by_name, public.staff_name(coalesce(c.recorded_by, c.created_by)), 'Staff member')
 where c.created_by is null and c.recorded_by is not null
    or c.recorded_by is null and c.created_by is not null
    or c.recorded_by_name is null;

-- Each cost row belongs to its quotation's enquiry.
update public.enquiry_quotation_costs c
   set enquiry_id = q.enquiry_id
  from public.enquiry_quotations q
 where q.id = c.quotation_id and c.enquiry_id is distinct from q.enquiry_id;

-- Follow-ups from the earlier layout.
update public.enquiry_follow_ups f
   set status = 'open'
 where f.status = 'pending';

update public.enquiry_follow_ups f
   set action                    = coalesce(f.action, 'Call customer'),
       responsible_agent_id      = coalesce(f.responsible_agent_id, f.assigned_to),
       responsible_agent_name    = coalesce(f.responsible_agent_name, nullif(trim(f.assigned_to_name), ''),
                                            public.staff_name(f.assigned_to), 'Not set'),
       completion_outcome        = coalesce(f.completion_outcome, f.outcome),
       completion_interaction_id = coalesce(f.completion_interaction_id, f.result_interaction_id),
       created_by_name           = coalesce(f.created_by_name, public.staff_name(f.created_by), 'Earlier follow-up'),
       migrated                  = case when f.action is null then true else f.migrated end
 where f.action is null or f.responsible_agent_name is null or f.created_by_name is null
    or f.completion_outcome is null and f.outcome is not null
    or f.completion_interaction_id is null and f.result_interaction_id is not null;

-- An enquiry's single follow-up date from before follow-up records existed.
insert into public.enquiry_follow_ups (
  enquiry_id, due_at, action, notes, responsible_agent_id, responsible_agent_name,
  status, created_by, created_by_name, created_at, migrated
)
select e.id, e.next_follow_up_at, 'Call customer', 'Carried over from the earlier follow-up date.',
       coalesce(e.assigned_agent_id, e.created_by),
       coalesce(public.staff_name(coalesce(e.assigned_agent_id, e.created_by)), 'Not set'),
       'open', null, 'Earlier follow-up date', now(), true
  from public.enquiries e
 where e.next_follow_up_at is not null
   and e.closed_at is null
   and not exists (select 1 from public.enquiry_follow_ups f where f.enquiry_id = e.id);

update public.enquiry_follow_ups f
   set assigned_to = f.responsible_agent_id, assigned_to_name = f.responsible_agent_name
 where f.assigned_to_name is null and f.responsible_agent_name is not null;

alter table public.enquiries               enable trigger user;
alter table public.enquiry_interactions    enable trigger user;
alter table public.enquiry_quotations      enable trigger user;
alter table public.enquiry_quotation_costs enable trigger user;
alter table public.enquiry_follow_ups      enable trigger user;

-- ---------------------------------------------------------------------------
-- 8c. Rules (constraints and indexes), now that every row is filled in
-- ---------------------------------------------------------------------------

-- Quotations
alter table public.enquiry_quotations alter column quotation_no set not null;
alter table public.enquiry_quotations alter column agent_name set not null;
select pg_temp.st_add_unique('public.enquiry_quotations', 'enquiry_quotations_enquiry_id_quotation_no_key', 'enquiry_id, quotation_no');
select pg_temp.st_add_unique('public.enquiry_quotations', 'enquiry_quotations_id_enquiry_key', 'id, enquiry_id');
select pg_temp.st_add_constraint('public.enquiry_quotations', 'enquiry_quotations_enquiry_id_fkey',
  'foreign key (enquiry_id) references public.enquiries(id) on delete cascade');
select pg_temp.st_add_constraint('public.enquiry_quotations', 'enquiry_quotations_interaction_fk',
  'foreign key (interaction_id, enquiry_id) references public.enquiry_interactions(id, enquiry_id) on delete cascade');
select pg_temp.st_add_constraint('public.enquiry_quotations', 'enquiry_quotations_agent_id_fkey',
  'foreign key (agent_id) references public.admin_users(user_id) on delete set null');
select pg_temp.st_add_constraint('public.enquiry_quotations', 'enquiry_quotations_quoted_price_check',
  'check (quoted_price is null or quoted_price >= 0)');
select pg_temp.st_add_constraint('public.enquiry_quotations', 'enquiry_quotations_agreed_price_check',
  'check (agreed_price is null or agreed_price >= 0)');
select pg_temp.st_add_constraint('public.enquiry_quotations', 'enquiry_quotations_currency_check',
  'check (currency ~ ''^[A-Z]{3}$'')');
drop index if exists public.enquiry_quotations_enquiry_idx;  -- replaced by the unique (enquiry_id, quotation_no) index
create index if not exists enquiry_quotations_interaction_idx on public.enquiry_quotations (interaction_id);

-- Costs
alter table public.enquiry_quotation_costs alter column recorded_by_name set not null;
select pg_temp.st_add_constraint('public.enquiry_quotation_costs', 'enquiry_quotation_costs_enquiry_id_fkey',
  'foreign key (enquiry_id) references public.enquiries(id) on delete cascade');
select pg_temp.st_add_constraint('public.enquiry_quotation_costs', 'enquiry_quotation_costs_same_enquiry_fk',
  'foreign key (quotation_id, enquiry_id) references public.enquiry_quotations(id, enquiry_id) on delete cascade');
create index if not exists enquiry_quotation_costs_enquiry_idx on public.enquiry_quotation_costs (enquiry_id);

-- PNRs: a PNR can only point at a quotation of the same enquiry.
select pg_temp.st_add_constraint('public.enquiry_pnrs', 'enquiry_pnrs_quotation_fk',
  'foreign key (quotation_id, enquiry_id) references public.enquiry_quotations(id, enquiry_id) on delete cascade');
select pg_temp.st_add_constraint('public.enquiry_pnrs', 'enquiry_pnrs_agent_id_fkey',
  'foreign key (agent_id) references public.admin_users(user_id) on delete set null');
create index if not exists enquiry_pnrs_quotation_idx on public.enquiry_pnrs (quotation_id, quoted_at);
create index if not exists enquiry_pnrs_enquiry_idx   on public.enquiry_pnrs (enquiry_id);

-- Follow-ups
alter table public.enquiry_follow_ups alter column status set default 'open';
alter table public.enquiry_follow_ups add constraint enquiry_follow_ups_status_check
  check (status in ('open', 'done', 'cancelled'));
alter table public.enquiry_follow_ups alter column action set not null;
alter table public.enquiry_follow_ups alter column responsible_agent_name set not null;
alter table public.enquiry_follow_ups alter column created_by_name set not null;
select pg_temp.st_add_constraint('public.enquiry_follow_ups', 'enquiry_follow_ups_action_check',
  'check (action in (''Call customer'', ''Send quotation'', ''Await customer response'', ''Arrange appointment'', ''Confirm booking'', ''Resolve an issue'', ''Other''))');
select pg_temp.st_add_unique('public.enquiry_follow_ups', 'enquiry_follow_ups_id_enquiry_key', 'id, enquiry_id');
select pg_temp.st_add_constraint('public.enquiry_follow_ups', 'enquiry_follow_ups_enquiry_id_fkey',
  'foreign key (enquiry_id) references public.enquiries(id) on delete cascade');
select pg_temp.st_add_constraint('public.enquiry_follow_ups', 'enquiry_follow_ups_interaction_fk',
  'foreign key (interaction_id, enquiry_id) references public.enquiry_interactions(id, enquiry_id) on delete cascade');
select pg_temp.st_add_constraint('public.enquiry_follow_ups', 'enquiry_follow_ups_completion_interaction_fk',
  'foreign key (completion_interaction_id, enquiry_id) references public.enquiry_interactions(id, enquiry_id) on delete cascade');
select pg_temp.st_add_constraint('public.enquiry_follow_ups', 'enquiry_follow_ups_responsible_agent_fkey',
  'foreign key (responsible_agent_id) references public.admin_users(user_id) on delete set null');
select pg_temp.st_add_constraint('public.enquiry_follow_ups', 'enquiry_follow_ups_finished_check',
  'check ((status = ''open'') = (completed_at is null))');
drop index if exists public.enquiry_follow_ups_due_idx;      -- replaced by the two indexes below
drop index if exists public.enquiry_follow_ups_enquiry_idx;
create index if not exists enquiry_follow_ups_enquiry_status_idx on public.enquiry_follow_ups (enquiry_id, status, due_at);
create index if not exists enquiry_follow_ups_agent_idx on public.enquiry_follow_ups (responsible_agent_id, status, due_at);

-- Interactions: the follow-up an interaction answered, from the same enquiry.
select pg_temp.st_add_constraint('public.enquiry_interactions', 'enquiry_interactions_follow_up_fk',
  'foreign key (follow_up_id, enquiry_id) references public.enquiry_follow_ups(id, enquiry_id) on delete cascade');
-- Internal costs are never stored on interactions any more (every agent can read them).
select pg_temp.st_add_constraint('public.enquiry_interactions', 'enquiry_interactions_no_internal_cost',
  'check (internal_cost is null)');

-- Issues and the old audit log lost their link to enquiries in an earlier setup.
select pg_temp.st_add_constraint('public.enquiry_issues', 'enquiry_issues_enquiry_id_fkey',
  'foreign key (enquiry_id) references public.enquiries(id) on delete cascade');

-- Audit: the app reads it per enquiry, newest first.
create index if not exists enquiry_audit_enquiry_created_idx on public.enquiry_audit (enquiry_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 8d. Triggers
-- ---------------------------------------------------------------------------

-- Enquiries ------------------------------------------------------------------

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
  elsif public.enquiry_is_dashboard() and new.created_by is not null then
    new.created_by_name := coalesce(new.created_by_name, public.staff_name(new.created_by), 'Staff member');
    new.received_by_id := coalesce(new.received_by_id, new.created_by);
    new.received_by_name := coalesce(new.received_by_name, public.staff_name(new.received_by_id), new.created_by_name);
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
    if not public.enquiry_is_dashboard() then
      raise exception 'The reference, Created By, Received By and creation time cannot be changed.'
        using errcode = '42501';
    end if;
  end if;

  if not public.enquiry_internal_write() and not public.enquiry_is_dashboard() then
    if old.archived_at is not null then
      raise exception 'This enquiry is archived. Restore it before changing anything.' using errcode = '42501';
    end if;
    if new.booked_at is distinct from old.booked_at or new.booked_by is distinct from old.booked_by
      or new.booked_by_name is distinct from old.booked_by_name or new.booking_notes is distinct from old.booking_notes
      or new.completed_at is distinct from old.completed_at or new.completed_by is distinct from old.completed_by
      or new.completed_by_name is distinct from old.completed_by_name or new.completion_notes is distinct from old.completion_notes
      or new.closed_at is distinct from old.closed_at or new.closed_by is distinct from old.closed_by
      or new.closed_by_name is distinct from old.closed_by_name or new.closed_reason is distinct from old.closed_reason
      or new.archived_at is distinct from old.archived_at or new.archived_by is distinct from old.archived_by
      or new.archived_by_name is distinct from old.archived_by_name
      or new.assigned_agent_id is distinct from old.assigned_agent_id
      or new.status is distinct from old.status
      or new.status_outcome is distinct from old.status_outcome then
      raise exception 'Booking, completion, closing and archiving are recorded with the enquiry actions, not edited directly.'
        using errcode = '42501';
    end if;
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

-- Customer-detail edits are audited here; lifecycle actions and follow-ups
-- write their own audit entries, so nothing is logged twice.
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
    values (new.id, 'created', auth.uid(), public.actor_name(),
            jsonb_build_object('reference', new.reference, 'source', new.source, 'received_by', new.received_by_name));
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
    values (new.id, 'customer_details_updated', auth.uid(), public.actor_name(),
            jsonb_build_object('fields', to_jsonb(v_changed)));
  end if;
  return new;
end;
$$;

-- These three triggers already exist with these names; recreating them keeps
-- exactly one of each.
drop trigger if exists enquiries_before_insert on public.enquiries;
create trigger enquiries_before_insert before insert on public.enquiries
  for each row execute function public.enquiries_before_insert();
drop trigger if exists enquiries_guard_update on public.enquiries;
create trigger enquiries_guard_update before update on public.enquiries
  for each row execute function public.enquiries_guard_update();
drop trigger if exists enquiries_after_change on public.enquiries;
create trigger enquiries_after_change after insert or update on public.enquiries
  for each row execute function public.enquiries_after_change();

-- Interactions --------------------------------------------------------------

create or replace function public.enquiry_interactions_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Authorship always comes from the signed-in agent.
  if auth.uid() is not null then
    new.agent_id := auth.uid();
    new.agent_name := coalesce(public.staff_name(auth.uid()), new.agent_name, 'Staff member');
    new.created_by := auth.uid();
  end if;
  if new.agent_name is null or trim(new.agent_name) = '' then
    raise exception 'An interaction needs the staff member who dealt with the customer.' using errcode = '22023';
  end if;

  -- Lock the enquiry so two interactions saved at the same moment cannot get
  -- the same number. Archived enquiries are read-only.
  perform 1 from public.enquiries where id = new.enquiry_id for update;
  if exists (select 1 from public.enquiries where id = new.enquiry_id and archived_at is not null)
     and not public.enquiry_is_dashboard() then
    raise exception 'This enquiry is archived. Restore it before recording anything new.' using errcode = '22023';
  end if;

  select coalesce(max(interaction_no), 0) + 1 into new.interaction_no
    from public.enquiry_interactions where enquiry_id = new.enquiry_id;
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
  perform set_config('sunrise.internal_write', 'on', true);
  update public.enquiries
     set last_interaction_at = greatest(coalesce(last_interaction_at, new.occurred_at), new.occurred_at)
   where id = new.enquiry_id;
  perform set_config('sunrise.internal_write', 'off', true);

  insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
  values (new.enquiry_id, 'interaction_added', new.created_by,
          coalesce(public.staff_name(new.created_by), new.agent_name),
          jsonb_build_object('interaction_no', new.interaction_no, 'method', new.method,
                             'occurred_at', new.occurred_at, 'outcome', new.outcome, 'agent', new.agent_name));
  return new;
end;
$$;

-- Saved records never change. Owner corrections are possible from the
-- Supabase dashboard / SQL Editor only.
create or replace function public.enquiry_permanent_record()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.enquiry_is_dashboard() then
    raise exception '% records are permanent. Add a new one instead.',
      case tg_table_name when 'enquiry_interactions' then 'Interaction'
                         when 'enquiry_quotations' then 'Quotation'
                         when 'enquiry_quotation_costs' then 'Internal cost'
                         when 'enquiry_pnrs' then 'PNR'
                         else 'These' end
      using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create or replace function public.enquiry_interactions_immutable()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.enquiry_is_dashboard() then
    raise exception 'Interaction records are permanent. Add a new interaction instead.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists enquiry_interactions_before_insert on public.enquiry_interactions;
create trigger enquiry_interactions_before_insert before insert on public.enquiry_interactions
  for each row execute function public.enquiry_interactions_before_insert();
drop trigger if exists enquiry_interactions_after_insert on public.enquiry_interactions;
create trigger enquiry_interactions_after_insert after insert on public.enquiry_interactions
  for each row execute function public.enquiry_interactions_after_insert();
drop trigger if exists enquiry_interactions_immutable on public.enquiry_interactions;
create trigger enquiry_interactions_immutable before update or delete on public.enquiry_interactions
  for each row execute function public.enquiry_interactions_immutable();

-- Quotations ----------------------------------------------------------------

create or replace function public.enquiry_quotations_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null then
    new.agent_id := auth.uid();
    new.agent_name := public.actor_name();
    new.created_by := auth.uid();
  end if;
  new.agent_name := coalesce(public.enquiry_clean(new.agent_name), public.staff_name(new.agent_id), 'Staff member');

  -- Lock the enquiry, then take the next number. Two quotations saved at the
  -- same moment wait for each other instead of clashing.
  perform 1 from public.enquiries where id = new.enquiry_id for update;
  select coalesce(max(quotation_no), 0) + 1 into new.quotation_no
    from public.enquiry_quotations where enquiry_id = new.enquiry_id;

  -- Keep the earlier layout's columns filled in.
  new.prepared_by := new.agent_id;
  new.prepared_by_name := new.agent_name;
  new.item_details := new.details;
  new.created_at := now();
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
  perform set_config('sunrise.internal_write', 'on', true);
  update public.enquiries set updated_at = now() where id = new.enquiry_id;
  perform set_config('sunrise.internal_write', 'off', true);
  if not new.migrated then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (new.enquiry_id, 'quotation_added', auth.uid(), public.actor_name(),
            jsonb_build_object('quotation_no', new.quotation_no, 'quoted_price', new.quoted_price,
                               'agreed_price', new.agreed_price, 'currency', new.currency,
                               'quoted_at', new.quoted_at, 'agent', new.agent_name,
                               'interaction_no', (select i.interaction_no from public.enquiry_interactions i
                                                   where i.id = new.interaction_id)));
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
create trigger enquiry_quotations_permanent before update or delete on public.enquiry_quotations
  for each row execute function public.enquiry_permanent_record();

-- Internal costs --------------------------------------------------------------

create or replace function public.enquiry_quotation_costs_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- Checked against the signed-in agent, even inside other functions.
  if auth.uid() is not null and not public.can_view_costs() then
    raise exception 'Your account is not authorised to record internal costs.' using errcode = '42501';
  end if;
  if auth.uid() is null and not public.enquiry_is_dashboard() then
    raise exception 'Internal costs can only be recorded by an authorised agent.' using errcode = '42501';
  end if;
  new.enquiry_id := (select q.enquiry_id from public.enquiry_quotations q where q.id = new.quotation_id);
  if auth.uid() is not null then
    new.created_by := auth.uid();
  end if;
  new.recorded_by := new.created_by;
  new.recorded_by_name := coalesce(public.staff_name(new.created_by), public.enquiry_clean(new.recorded_by_name), 'Staff member');
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists enquiry_quotation_costs_before_insert on public.enquiry_quotation_costs;
create trigger enquiry_quotation_costs_before_insert before insert on public.enquiry_quotation_costs
  for each row execute function public.enquiry_quotation_costs_before_insert();
drop trigger if exists enquiry_quotation_costs_permanent on public.enquiry_quotation_costs;
create trigger enquiry_quotation_costs_permanent before update or delete on public.enquiry_quotation_costs
  for each row execute function public.enquiry_permanent_record();

-- PNRs --------------------------------------------------------------------------

create or replace function public.enquiry_pnrs_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- The PNR always belongs to its quotation's enquiry.
  new.enquiry_id := (select q.enquiry_id from public.enquiry_quotations q where q.id = new.quotation_id);
  if auth.uid() is not null then
    new.agent_id := auth.uid();
    new.agent_name := public.actor_name();
    new.created_by := auth.uid();
  end if;
  new.agent_name := coalesce(public.enquiry_clean(new.agent_name), public.staff_name(new.agent_id), 'Staff member');
  new.created_at := now();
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
  values (new.enquiry_id, 'pnr_added', auth.uid(), public.actor_name(),
          jsonb_build_object('pnr', new.pnr, 'airline', new.airline, 'quoted_price', new.quoted_price,
                             'currency', new.currency, 'quoted_at', new.quoted_at, 'agent', new.agent_name,
                             'quotation_no', (select q.quotation_no from public.enquiry_quotations q
                                               where q.id = new.quotation_id)));
  return new;
end;
$$;

drop trigger if exists enquiry_pnrs_before_insert on public.enquiry_pnrs;
create trigger enquiry_pnrs_before_insert before insert on public.enquiry_pnrs
  for each row execute function public.enquiry_pnrs_before_insert();
drop trigger if exists enquiry_pnrs_after_insert on public.enquiry_pnrs;
create trigger enquiry_pnrs_after_insert after insert on public.enquiry_pnrs
  for each row execute function public.enquiry_pnrs_after_insert();
drop trigger if exists enquiry_pnrs_permanent on public.enquiry_pnrs;
create trigger enquiry_pnrs_permanent before update or delete on public.enquiry_pnrs
  for each row execute function public.enquiry_permanent_record();

-- Follow-ups --------------------------------------------------------------------

-- Keeps the earlier layout's columns in step with the current ones.
create or replace function public.enquiry_follow_ups_sync()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.assigned_to := new.responsible_agent_id;
  new.assigned_to_name := new.responsible_agent_name;
  new.outcome := new.completion_outcome;
  new.result_interaction_id := new.completion_interaction_id;
  if tg_op = 'INSERT' then
    new.status := 'open';
    new.completed_at := null; new.completed_by := null; new.completed_by_name := null;
    new.completion_outcome := null; new.completion_interaction_id := null;
    new.outcome := null; new.result_interaction_id := null;
    new.created_at := now();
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
  if public.enquiry_is_dashboard() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Follow-ups are never deleted. Cancel it instead.' using errcode = '42501';
  end if;
  if not public.enquiry_internal_write() then
    raise exception 'Follow-ups are updated with the follow-up actions.' using errcode = '42501';
  end if;
  if old.status <> 'open' then
    raise exception 'This follow-up is already finished. Create a new one instead.' using errcode = '22023';
  end if;
  if new.enquiry_id is distinct from old.enquiry_id or new.created_by is distinct from old.created_by
     or new.created_by_name is distinct from old.created_by_name
     or new.created_at is distinct from old.created_at or new.action is distinct from old.action
     or new.interaction_id is distinct from old.interaction_id then
    raise exception 'A follow-up''s enquiry, action and creator cannot be changed.' using errcode = '42501';
  end if;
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
  perform set_config('sunrise.internal_write', 'on', true);
  update public.enquiries set updated_at = now() where id = new.enquiry_id;
  perform set_config('sunrise.internal_write', 'off', true);

  if tg_op = 'INSERT' then
    if not new.migrated then
      insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
      values (new.enquiry_id, 'follow_up_created', auth.uid(), public.actor_name(),
              jsonb_build_object('action', new.action, 'due_at', new.due_at, 'responsible', new.responsible_agent_name));
    end if;
    return new;
  end if;

  if new.status is distinct from old.status and new.status = 'done' then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (new.enquiry_id, 'follow_up_completed', auth.uid(), public.actor_name(),
            jsonb_build_object('action', new.action, 'due_at', new.due_at, 'outcome', new.completion_outcome,
                               'responsible', new.responsible_agent_name,
                               'interaction_no', (select i.interaction_no from public.enquiry_interactions i
                                                   where i.id = new.completion_interaction_id)));
  elsif new.status is distinct from old.status and new.status = 'cancelled' then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (new.enquiry_id, 'follow_up_cancelled', auth.uid(), public.actor_name(),
            jsonb_build_object('action', new.action, 'due_at', new.due_at, 'reason', new.completion_outcome));
  end if;

  if new.responsible_agent_id is distinct from old.responsible_agent_id then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (new.enquiry_id, 'follow_up_reassigned', auth.uid(), public.actor_name(),
            jsonb_build_object('action', new.action, 'from', old.responsible_agent_name, 'to', new.responsible_agent_name));
  end if;

  if new.due_at is distinct from old.due_at then
    insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
    values (new.enquiry_id, 'follow_up_rescheduled', auth.uid(), public.actor_name(),
            jsonb_build_object('action', new.action, 'from', old.due_at, 'to', new.due_at));
  end if;
  return new;
end;
$$;

drop trigger if exists enquiry_follow_ups_sync on public.enquiry_follow_ups;
create trigger enquiry_follow_ups_sync before insert or update on public.enquiry_follow_ups
  for each row execute function public.enquiry_follow_ups_sync();
drop trigger if exists enquiry_follow_ups_guard on public.enquiry_follow_ups;
create trigger enquiry_follow_ups_guard before update or delete on public.enquiry_follow_ups
  for each row execute function public.enquiry_follow_ups_guard();
drop trigger if exists enquiry_follow_ups_after_change on public.enquiry_follow_ups;
create trigger enquiry_follow_ups_after_change after insert or update on public.enquiry_follow_ups
  for each row execute function public.enquiry_follow_ups_after_change();

-- Issues: the existing triggers stay; they now write to the same audit trail
-- the app shows (enquiry_audit) instead of the old enquiry_audit_log.
create or replace function public.st_log(p_enquiry uuid, p_reference text, p_action text, p_details jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_enquiry is null then return; end if;
  insert into public.enquiry_audit (enquiry_id, action, actor_id, actor_name, details)
  values (p_enquiry, p_action, auth.uid(), public.actor_name(), coalesce(p_details, '{}'::jsonb));
end;
$$;

create or replace function public.st_issues_before()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if public.enquiry_is_dashboard() and auth.uid() is null then
    return new;
  end if;
  if not public.is_staff() then
    raise exception 'Not authorised.' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    if exists (select 1 from public.enquiries where id = new.enquiry_id and archived_at is not null) then
      raise exception 'This enquiry is archived. Restore it before raising an issue.' using errcode = '22023';
    end if;
    new.raised_by := auth.uid(); new.raised_by_name := public.actor_name();
    new.raised_at := now(); new.resolved_at := null; new.resolved_by := null;
    new.resolved_by_name := null; new.resolution := null;
    return new;
  end if;
  if old.resolved_at is not null then
    raise exception 'This issue is already resolved.' using errcode = '22023';
  end if;
  if coalesce(trim(new.resolution), '') = '' then
    raise exception 'Please describe how the issue was resolved.' using errcode = '22023';
  end if;
  new.id := old.id; new.enquiry_id := old.enquiry_id; new.issue_type := old.issue_type; new.description := old.description;
  new.raised_at := old.raised_at; new.raised_by := old.raised_by; new.raised_by_name := old.raised_by_name;
  new.resolved_at := now(); new.resolved_by := auth.uid(); new.resolved_by_name := public.actor_name();
  return new;
end;
$$;

create or replace function public.st_issues_after()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' and old.resolved_at is not distinct from new.resolved_at then
    return new;
  end if;
  perform public.st_log(new.enquiry_id, null,
    case when tg_op = 'INSERT' then 'issue_raised' else 'issue_resolved' end,
    jsonb_strip_nulls(jsonb_build_object('issue_type', new.issue_type, 'resolution', new.resolution)));
  return new;
end;
$$;

drop trigger if exists st_issues_before on public.enquiry_issues;
create trigger st_issues_before before insert or update on public.enquiry_issues
  for each row execute function public.st_issues_before();
drop trigger if exists st_issues_after on public.enquiry_issues;
create trigger st_issues_after after insert or update on public.enquiry_issues
  for each row execute function public.st_issues_after();

-- ---------------------------------------------------------------------------
-- 9. Actions the app calls
-- ---------------------------------------------------------------------------

-- The latest moment anything happened on an enquiry: received, any audited
-- action (interaction, quotation, PNR, follow-up, issue, edit, lifecycle),
-- or a follow-up still due in the future.
create or replace function public.enquiry_last_activity(p_enquiry uuid)
returns timestamptz
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select greatest(
    e.date_received, e.created_at, e.last_interaction_at,
    (select max(a.created_at) from public.enquiry_audit a where a.enquiry_id = e.id),
    (select max(i.occurred_at) from public.enquiry_interactions i where i.enquiry_id = e.id),
    (select max(q.created_at) from public.enquiry_quotations q where q.enquiry_id = e.id),
    (select max(f.due_at) from public.enquiry_follow_ups f where f.enquiry_id = e.id and f.status = 'open'),
    (select max(greatest(s.raised_at, s.resolved_at)) from public.enquiry_issues s where s.enquiry_id = e.id),
    e.booked_at, e.completed_at, e.closed_at)
  from public.enquiries e where e.id = p_enquiry;
$$;

create or replace function public.enquiry_insert_follow_up(p_enquiry uuid, p_interaction uuid, p_payload jsonb)
returns uuid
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

  begin
    v_agent := coalesce(nullif(p_payload ->> 'responsible_agent_id', '')::uuid, auth.uid());
  exception when others then
    raise exception 'Choose a member of staff.' using errcode = '22023';
  end;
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
-- in it (with its PNRs and internal cost), a next follow-up, and the
-- follow-up this conversation completes.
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

  select * into v_enquiry from public.enquiries where id = p_enquiry for update;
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

  if p_completes_follow_up is not null and not exists (
       select 1 from public.enquiry_follow_ups
        where id = p_completes_follow_up and enquiry_id = p_enquiry and status = 'open') then
    raise exception 'That follow-up is no longer open.' using errcode = '22023';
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

    if public.enquiry_clean(p_quotation ->> 'details') is null
       and public.enquiry_money(p_quotation ->> 'quoted_price') is null
       and public.enquiry_money(p_quotation ->> 'agreed_price') is null then
      raise exception 'Add the package or flight details, or the quoted price.' using errcode = '22023';
    end if;

    v_cost := public.enquiry_money(p_quotation ->> 'internal_cost');
    if v_cost is not null and not public.can_view_costs() then
      raise exception 'Your account is not authorised to record internal costs.' using errcode = '42501';
    end if;

    insert into public.enquiry_quotations (
      enquiry_id, interaction_id, details, quoted_price, agreed_price, currency, notes,
      quoted_at, agent_id, agent_name, created_by
    ) values (
      p_enquiry, v_interaction.id,
      public.enquiry_clean(p_quotation ->> 'details'),
      public.enquiry_money(p_quotation ->> 'quoted_price'),
      public.enquiry_money(p_quotation ->> 'agreed_price'),
      coalesce(upper(public.enquiry_clean(p_quotation ->> 'currency')), 'GBP'),
      public.enquiry_clean(p_quotation ->> 'notes'),
      v_quoted_at, auth.uid(), public.actor_name(), auth.uid()
    ) returning * into v_quotation;

    if v_cost is not null then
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
  if exists (select 1 from public.enquiries where id = v_quotation.enquiry_id and archived_at is not null) then
    raise exception 'This enquiry is archived. Restore it before adding a PNR.' using errcode = '22023';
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
  select * into v_row from public.enquiry_follow_ups where id = p_follow_up for update;
  if v_row.id is null then
    raise exception 'That follow-up could not be found.' using errcode = '22023';
  end if;
  if v_row.status <> 'open' then
    raise exception 'This follow-up is already finished.' using errcode = '22023';
  end if;
  if exists (select 1 from public.enquiries where id = v_row.enquiry_id and archived_at is not null) then
    raise exception 'This enquiry is archived. Restore it first.' using errcode = '22023';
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
    begin
      v_agent := nullif(p_payload ->> 'responsible_agent_id', '')::uuid;
    exception when others then
      v_agent := null;
    end;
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

-- p_action: 'book', 'unbook', 'complete', 'close', 'reopen', 'archive', 'restore'.
-- Nothing here runs automatically; every action is taken by a signed-in agent
-- and audited with their name.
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
  v_days integer;
  v_last timestamptz;
  v_open_issues integer;
  v_open_follow_ups integer;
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

  if p_action = 'archive' then
    v_days := greatest(coalesce((select value from public.retention_settings where key = 'archive_after_inactive_days'), 90), 90);
    v_last := public.enquiry_last_activity(p_enquiry);
    select count(*) into v_open_issues from public.enquiry_issues where enquiry_id = p_enquiry and resolved_at is null;
    select count(*) into v_open_follow_ups from public.enquiry_follow_ups where enquiry_id = p_enquiry and status = 'open';
    if v_open_issues > 0 then
      raise exception 'This enquiry has % unresolved issue(s). Resolve them before archiving.', v_open_issues using errcode = '22023';
    end if;
    if v_open_follow_ups > 0 then
      raise exception 'This enquiry has % open follow-up(s). Complete or cancel them before archiving.', v_open_follow_ups using errcode = '22023';
    end if;
    if v_last > now() - make_interval(days => v_days) then
      raise exception 'An enquiry can be archived after % days without activity. The last activity was on %; it can be archived from %.',
        v_days, to_char(v_last, 'DD Mon YYYY'), to_char(v_last + make_interval(days => v_days), 'DD Mon YYYY')
        using errcode = '22023';
    end if;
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
    jsonb_strip_nulls(jsonb_build_object(
      'note', v_note,
      'last_activity_at', case when p_action = 'archive' then v_last end))
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 9b. Earlier functions that could bypass these rules
--     They refer to columns that no longer exist (status 'archived',
--     assigned_to, legal_hold, ...). They are kept by name so nothing that
--     mentions them breaks, but they now only explain what replaced them, and
--     nobody can run them from the website or the app.
-- ---------------------------------------------------------------------------

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname, pg_get_function_result(p.oid) as result,
           format('public.%I(%s)', p.proname, pg_get_function_arguments(p.oid)) as decl
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('archive_enquiry', 'auto_archive_enquiries', 'complete_enquiry', 'keep_enquiry_open',
                         'reopen_enquiry', 'delete_enquiry_permanently')
  loop
    execute format($f$
      create or replace function %s returns %s
      language plpgsql security definer set search_path = public, pg_temp as $body$
      begin
        raise exception '%s was replaced by set_enquiry_stage(). Archiving is a manual action after 90 days without activity, and enquiries are never deleted from the app.'
          using errcode = '0A000';
      end;
      $body$
    $f$, f.decl, f.result, f.proname);
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;

  -- Any nightly job that called the old automatic archive is removed.
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(j.jobid) from cron.job j
     where j.command ilike '%auto_archive_enquiries%' or j.jobname = 'sunrise-auto-archive';
  end if;
end
$$;

-- st_can_access_enquiry referred to enquiries.assigned_to, which no longer
-- exists, so every rule that used it failed. Everyone is an agent: any
-- signed-in agent can open any enquiry.
create or replace function public.st_can_access_enquiry(p_enquiry uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select public.is_staff() and exists (select 1 from public.enquiries e where e.id = p_enquiry);
$$;

-- ---------------------------------------------------------------------------
-- 10. Row Level Security and table permissions
--     Permissive policies combine with OR, so every older policy on these
--     tables is removed and replaced by exactly one per action.
-- ---------------------------------------------------------------------------

alter table public.enquiries               enable row level security;
alter table public.enquiry_interactions    enable row level security;
alter table public.enquiry_quotations      enable row level security;
alter table public.enquiry_quotation_costs enable row level security;
alter table public.enquiry_pnrs            enable row level security;
alter table public.enquiry_follow_ups      enable row level security;
alter table public.enquiry_issues          enable row level security;
alter table public.enquiry_audit           enable row level security;
alter table public.retention_settings      enable row level security;
alter table public.admin_users             enable row level security;
do $$ begin
  if to_regclass('public.enquiry_audit_log') is not null then
    execute 'alter table public.enquiry_audit_log enable row level security';
  end if;
  if to_regclass('public.enquiry_whatsapp_messages') is not null then
    execute 'alter table public.enquiry_whatsapp_messages enable row level security';
  end if;
end $$;

-- Remove every existing policy on the enquiry tables, then add the intended set.
do $$
declare
  p record;
begin
  for p in
    select schemaname, tablename, policyname from pg_policies
     where schemaname = 'public'
       and tablename in ('enquiries', 'enquiry_interactions', 'enquiry_quotations', 'enquiry_quotation_costs',
                         'enquiry_pnrs', 'enquiry_follow_ups', 'enquiry_issues', 'enquiry_audit',
                         'enquiry_audit_log', 'retention_settings')
  loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end
$$;

create policy "staff can read enquiries" on public.enquiries
  for select to authenticated using (public.is_staff());
create policy "staff can create enquiries" on public.enquiries
  for insert to authenticated with check (public.is_staff());
create policy "staff can update enquiries" on public.enquiries
  for update to authenticated using (public.is_staff()) with check (public.is_staff());
-- No delete policy: enquiries are never deleted from the app.

create policy "staff can read interactions" on public.enquiry_interactions
  for select to authenticated using (public.is_staff());
create policy "staff can add interactions" on public.enquiry_interactions
  for insert to authenticated with check (public.is_staff());

create policy "staff can read quotations" on public.enquiry_quotations
  for select to authenticated using (public.is_staff());

create policy "cost-authorised staff can read internal costs" on public.enquiry_quotation_costs
  for select to authenticated using (public.is_staff() and public.can_view_costs());

create policy "staff can read pnrs" on public.enquiry_pnrs
  for select to authenticated using (public.is_staff());

create policy "staff can read follow-ups" on public.enquiry_follow_ups
  for select to authenticated using (public.is_staff());

create policy "staff can read issues" on public.enquiry_issues
  for select to authenticated using (public.is_staff());
create policy "staff can raise issues" on public.enquiry_issues
  for insert to authenticated with check (public.is_staff());
create policy "staff can resolve issues" on public.enquiry_issues
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

create policy "staff can read audit" on public.enquiry_audit
  for select to authenticated using (public.is_staff());

do $$ begin
  if to_regclass('public.enquiry_audit_log') is not null then
    execute 'create policy "staff can read the earlier audit log" on public.enquiry_audit_log
               for select to authenticated using (public.is_staff())';
  end if;
end $$;

create policy "staff can read settings" on public.retention_settings
  for select to authenticated using (public.is_staff());

-- admin_users: agents read the staff directory; nobody edits it from the app
-- (names go through update_own_profile; permissions through the dashboard).
drop policy if exists st_admin_users_admin_all on public.admin_users;
drop policy if exists st_admin_users_self_update on public.admin_users;

-- Table permissions. The website (anon) gets nothing directly; it only calls
-- submit_website_enquiry. History tables are read-only to agents.
revoke all on public.enquiries, public.enquiry_interactions, public.enquiry_quotations,
              public.enquiry_quotation_costs, public.enquiry_pnrs, public.enquiry_follow_ups,
              public.enquiry_issues, public.enquiry_audit, public.retention_settings, public.admin_users
  from anon, authenticated;
do $$ begin
  if to_regclass('public.enquiry_audit_log') is not null then
    execute 'revoke all on public.enquiry_audit_log from anon, authenticated';
    execute 'grant select on public.enquiry_audit_log to authenticated';
  end if;
  if to_regclass('public.enquiry_whatsapp_messages') is not null then
    execute 'revoke all on public.enquiry_whatsapp_messages from anon, authenticated';
    execute 'grant select on public.enquiry_whatsapp_messages to authenticated';
  end if;
end $$;

grant select, insert, update on public.enquiries to authenticated;
grant select, insert on public.enquiry_interactions to authenticated;
grant select on public.enquiry_quotations, public.enquiry_quotation_costs, public.enquiry_pnrs,
                public.enquiry_follow_ups, public.enquiry_audit, public.retention_settings, public.admin_users
  to authenticated;
grant select, insert, update on public.enquiry_issues to authenticated;
grant usage on sequence public.enquiry_reference_seq to authenticated;

-- ---------------------------------------------------------------------------
-- 11. Function permissions
-- ---------------------------------------------------------------------------

revoke all on function public.enquiry_is_dashboard() from public, anon;
revoke all on function public.can_view_costs() from public, anon;
revoke all on function public.st_can_view_costs() from public, anon;
revoke all on function public.st_can_access_enquiry(uuid) from public, anon;
revoke all on function public.enquiry_require_staff() from public, anon;
revoke all on function public.enquiry_last_activity(uuid) from public, anon;
revoke all on function public.st_log(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.enquiry_insert_follow_up(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.enquiry_insert_pnr(uuid, uuid, jsonb, timestamptz, text) from public, anon, authenticated;
revoke all on function public.record_enquiry_interaction(uuid, jsonb, jsonb, jsonb, uuid) from public, anon;
revoke all on function public.add_quotation_pnr(uuid, jsonb) from public, anon;
revoke all on function public.create_enquiry_follow_up(uuid, jsonb) from public, anon;
revoke all on function public.update_enquiry_follow_up(uuid, text, jsonb) from public, anon;
revoke all on function public.set_enquiry_stage(uuid, text, text) from public, anon;

grant execute on function public.enquiry_is_dashboard() to authenticated;
grant execute on function public.can_view_costs() to authenticated;
grant execute on function public.st_can_view_costs() to authenticated;
grant execute on function public.st_can_access_enquiry(uuid) to authenticated;
grant execute on function public.enquiry_require_staff() to authenticated;
grant execute on function public.enquiry_last_activity(uuid) to authenticated;
grant execute on function public.record_enquiry_interaction(uuid, jsonb, jsonb, jsonb, uuid) to authenticated;
grant execute on function public.add_quotation_pnr(uuid, jsonb) to authenticated;
grant execute on function public.create_enquiry_follow_up(uuid, jsonb) to authenticated;
grant execute on function public.update_enquiry_follow_up(uuid, text, jsonb) to authenticated;
grant execute on function public.set_enquiry_stage(uuid, text, text) to authenticated;

-- Trigger functions are never called directly.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- 12. Overview used by the enquiry list (respects the rules above)
-- ---------------------------------------------------------------------------

do $view$
declare
  v_sql text := $sql$
    create or replace view public.enquiry_overview with (security_invoker = true) as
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
      end as progress,
      coalesce(oi.n, 0)    as open_issue_count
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
    ) hb on true
    left join lateral (
      select count(*)::int as n from public.enquiry_issues s where s.enquiry_id = e.id and s.resolved_at is null
    ) oi on true
  $sql$;
begin
  begin
    execute v_sql;
  exception when invalid_table_definition or duplicate_column or feature_not_supported then
    -- An older, incompatible version of the view exists: nothing depends on
    -- it except the app, so it is replaced.
    execute 'drop view public.enquiry_overview';
    execute v_sql;
  end;
end
$view$;

revoke all on public.enquiry_overview from anon, authenticated;
grant select on public.enquiry_overview to authenticated;

-- ---------------------------------------------------------------------------
-- 13. Final checks: if any of these fail, the whole update is undone
-- ---------------------------------------------------------------------------

do $$
declare
  v_missing text;
  v_dupes text;
begin
  select string_agg(t || '.' || c, ', ') into v_missing
    from (values
      ('enquiry_quotations', 'quotation_no'), ('enquiry_quotations', 'details'), ('enquiry_quotations', 'agent_id'),
      ('enquiry_quotations', 'agent_name'), ('enquiry_quotations', 'created_by'), ('enquiry_quotations', 'migrated'),
      ('enquiry_quotation_costs', 'created_by'), ('enquiry_pnrs', 'quotation_id'),
      ('enquiry_follow_ups', 'interaction_id'), ('enquiry_follow_ups', 'action'),
      ('enquiry_follow_ups', 'responsible_agent_id'), ('enquiry_follow_ups', 'responsible_agent_name'),
      ('enquiry_follow_ups', 'completion_outcome'), ('enquiry_follow_ups', 'completion_interaction_id'),
      ('enquiry_follow_ups', 'migrated'), ('enquiry_interactions', 'awaits_customer'),
      ('enquiry_interactions', 'follow_up_id'), ('enquiries', 'archived_at'), ('admin_users', 'can_view_costs')
    ) as x(t, c)
   where not exists (select 1 from information_schema.columns
                      where table_schema = 'public' and table_name = x.t and column_name = x.c);
  if v_missing is not null then
    raise exception 'Update stopped, nothing was changed: missing columns %', v_missing;
  end if;

  if exists (select 1 from public.enquiry_follow_ups where status not in ('open', 'done', 'cancelled')) then
    raise exception 'Update stopped, nothing was changed: some follow-ups have an unknown status.';
  end if;

  -- The old triggers must be gone, so nothing runs twice.
  select string_agg(tgname, ', ') into v_dupes
    from pg_trigger
   where not tgisinternal
     and tgname in ('st_admin_users_guard', 'st_quotations_before', 'st_quotations_after', 'st_costs_before',
                    'st_follow_ups_before', 'st_follow_ups_after', 'st_enquiries_before', 'st_enquiries_audit',
                    'st_interactions_before', 'st_interactions_after');
  if v_dupes is not null then
    raise exception 'Update stopped, nothing was changed: old triggers still present: %', v_dupes;
  end if;

  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'enquiry_quotation_costs'
               and (roles @> array['anon']::name[] or roles @> array['public']::name[]
                    or qual not like '%can_view_costs%')) then
    raise exception 'Update stopped, nothing was changed: internal costs would be readable without permission.';
  end if;
end
$$;

-- Tell the API about the new columns, tables and functions straight away.
notify pgrst, 'reload schema';

commit;
