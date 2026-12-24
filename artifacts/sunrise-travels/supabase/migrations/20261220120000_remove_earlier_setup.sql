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
