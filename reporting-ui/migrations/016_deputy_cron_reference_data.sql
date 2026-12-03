-- Premier Data x Deputy integration
-- Migration: 016_deputy_cron_reference_data.sql
-- (Numbering: 005-015 already exist, so this is 016.)
--
-- Problem: new Deputy employees and areas (operational units) showed as raw
-- numeric ids because the scheduled syncs only sent Timesheet + Roster, so
-- deputy.employees / deputy.operational_units were never refreshed.
--
-- Fix: both recurring functions now ALSO post OperationalUnit + Employee to
-- deputy-sync, as a separate pg_net request fired BEFORE the existing
-- Timesheet + Roster request (which is unchanged). A reference failure cannot
-- affect the Timesheet/Roster sync. Reference resources ignore dates (full read,
-- idempotent upsert on deputy_id).
--
-- Replaces deputy.run_daily_timesheet_sync() (from 004, 22:30 Sydney gate) and
-- deputy.run_noon_timesheet_sync() (from 012, 12:00 Sydney gate). Same
-- signatures, gates, Vault lookups, window and return value. Cron jobs call the
-- functions by name, so nothing is re-scheduled.
--
-- Apply through the Supabase SQL Editor as a project administrator. No secrets.
-- Idempotent: create or replace; re-applying is safe.
begin;
create or replace function deputy.run_daily_timesheet_sync()
returns bigint
language plpgsql
security definer
set search_path = public, extensions, vault
as $$
declare
  v_local     timestamp   := (now() at time zone 'Australia/Sydney');
  v_today     date;
  v_hour      int;
  v_minute    int;
  v_start     date;
  v_end       date;
  v_url       text;
  v_secret    text;
  v_body      jsonb;
  v_ref_body  jsonb;
  v_ref_req   bigint;
  v_request   bigint;
begin
  v_hour   := extract(hour   from v_local)::int;
  v_minute := extract(minute from v_local)::int;

  -- Time gate: only act at 22:30 Sydney local time. The cron entry runs every
  -- 30 minutes, so this matches exactly once per day.
  if not (v_hour = 22 and v_minute >= 30 and v_minute < 60) then
    return null;
  end if;

  -- Window in Sydney local dates: today - 13 .. today + 28 (inclusive).
  v_today := (v_local)::date;
  v_start := v_today - 13;
  v_end   := v_today + 28;

  -- Pull the secrets from Vault.
  select decrypted_secret into v_url
    from vault.decrypted_secrets where name = 'deputy_sync_url';
  select decrypted_secret into v_secret
    from vault.decrypted_secrets where name = 'deputy_sync_secret';

  if v_url is null or v_secret is null then
    raise exception 'deputy cron: missing Vault secret (deputy_sync_url / deputy_sync_secret)';
  end if;

  -- Reference data (employees + areas) so new people/areas show by name. Sent as
  -- a SEPARATE request, first, so a failure here cannot affect Timesheet/Roster.
  v_ref_body := jsonb_build_object(
    'resources', jsonb_build_array('OperationalUnit', 'Employee'),
    'mode', 'incremental',
    'dryRun', false
  );
  select net.http_post(
    url     := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', v_secret
    ),
    body    := v_ref_body
  ) into v_ref_req;  v_body := jsonb_build_object(
    'resources', jsonb_build_array('Timesheet', 'Roster'),
    'mode', 'incremental',
    'startDate', to_char(v_start, 'YYYY-MM-DD'),
    'endDate',   to_char(v_end,   'YYYY-MM-DD'),
    'dryRun', false
  );

  -- Fire-and-forget async POST (pg_net). The Edge Function records the run in
  -- deputy.sync_runs, so results are observable there regardless of this call.
  select net.http_post(
    url     := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', v_secret
    ),
    body    := v_body
  ) into v_request;

  return v_request;
end;
$$;

revoke all on function deputy.run_daily_timesheet_sync() from public, anon, authenticated;
create or replace function deputy.run_noon_timesheet_sync()
returns bigint
language plpgsql
security definer
set search_path = public, extensions, vault
as $$
declare
  v_local     timestamp   := (now() at time zone 'Australia/Sydney');
  v_today     date;
  v_hour      int;
  v_minute    int;
  v_start     date;
  v_end       date;
  v_url       text;
  v_secret    text;
  v_body      jsonb;
  v_ref_body  jsonb;
  v_ref_req   bigint;
  v_request   bigint;
begin
  v_hour   := extract(hour   from v_local)::int;
  v_minute := extract(minute from v_local)::int;

  -- Time gate: only act at 12:00 Sydney local time. The cron entry runs every
  -- 30 minutes, so this matches exactly once per day.
  if not (v_hour = 12 and v_minute >= 0 and v_minute < 30) then
    return null;
  end if;

  -- Window in Sydney local dates: today - 13 .. today + 28 (inclusive).
  v_today := (v_local)::date;
  v_start := v_today - 13;
  v_end   := v_today + 28;

  -- Pull the secrets from Vault.
  select decrypted_secret into v_url
    from vault.decrypted_secrets where name = 'deputy_sync_url';
  select decrypted_secret into v_secret
    from vault.decrypted_secrets where name = 'deputy_sync_secret';

  if v_url is null or v_secret is null then
    raise exception 'deputy cron: missing Vault secret (deputy_sync_url / deputy_sync_secret)';
  end if;

  -- Reference data (employees + areas) so new people/areas show by name. Sent as
  -- a SEPARATE request, first, so a failure here cannot affect Timesheet/Roster.
  v_ref_body := jsonb_build_object(
    'resources', jsonb_build_array('OperationalUnit', 'Employee'),
    'mode', 'incremental',
    'dryRun', false
  );
  select net.http_post(
    url     := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', v_secret
    ),
    body    := v_ref_body
  ) into v_ref_req;  v_body := jsonb_build_object(
    'resources', jsonb_build_array('Timesheet', 'Roster'),
    'mode', 'incremental',
    'startDate', to_char(v_start, 'YYYY-MM-DD'),
    'endDate',   to_char(v_end,   'YYYY-MM-DD'),
    'dryRun', false
  );

  -- Fire-and-forget async POST (pg_net). The Edge Function records the run in
  -- deputy.sync_runs.
  select net.http_post(
    url     := v_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-sync-secret', v_secret
    ),
    body    := v_body
  ) into v_request;

  return v_request;
end;
$$;

revoke all on function deputy.run_noon_timesheet_sync() from public, anon, authenticated;
commit;
-- VERIFY (run separately):
--   select pg_get_functiondef('deputy.run_daily_timesheet_sync()'::regprocedure);
--   select pg_get_functiondef('deputy.run_noon_timesheet_sync()'::regprocedure);
--   select * from deputy.sync_runs order by started_at desc limit 10;
--
-- ROLLBACK (run separately): re-apply the function definitions from
-- 004_deputy_cron_forward_window.sql and 012_deputy_cron_noon.sql.