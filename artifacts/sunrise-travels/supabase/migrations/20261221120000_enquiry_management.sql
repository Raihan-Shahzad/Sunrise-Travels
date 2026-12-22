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
