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
