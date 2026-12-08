create extension if not exists pgcrypto with schema extensions;

alter table public.employees
  add column if not exists auth_user_id uuid unique references auth.users (id) on delete set null;

create table if not exists public.employee_invitations (
  employee_id text primary key,
  invitation_hash text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.employee_registration_pending (
  employee_id text primary key,
  auth_user_id uuid not null unique references auth.users (id) on delete cascade,
  email text not null,
  invitation_hash text not null,
  created_at timestamptz not null default now(),
  recovery_started_at timestamptz
);

alter table public.employee_invitations enable row level security;
alter table public.employee_registration_pending enable row level security;
alter table public.employees enable row level security;

revoke all on public.employee_invitations from public, anon, authenticated;
revoke all on public.employee_registration_pending from public, anon, authenticated;
revoke all on public.employees from public, anon, authenticated;
grant select (employee_id, full_name, job_title, team) on public.employees to authenticated;
grant update (full_name, job_title, team) on public.employees to authenticated;

do $$
declare
  existing_policy record;
begin
  for existing_policy in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'employees'
  loop
    execute format('drop policy %I on public.employees', existing_policy.policyname);
  end loop;
end
$$;

create policy employees_directory_select
  on public.employees
  for select
  to authenticated
  using (true);

create policy employees_admin_update
  on public.employees
  for update
  to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

drop view if exists public.employee_directory;
create view public.employee_directory
  with (security_invoker = true, security_barrier = true)
  as
  select employee_id, full_name, job_title, team
  from public.employees;

revoke all on public.employee_directory from public, anon;
grant select on public.employee_directory to authenticated;

create or replace function public.current_employee_id()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select e.employee_id::text
  from public.employees e
  where auth.uid() is not null
    and e.auth_user_id = (select auth.uid())
  limit 1
$$;

create or replace function public.admin_employee_account_links()
returns table (employee_id text, auth_user_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise exception 'Administrator access required';
  end if;

  return query
    select e.employee_id::text, e.auth_user_id
    from public.employees e
    where e.auth_user_id is not null;
end;
$$;

create or replace function public.admin_pending_employee_registrations()
returns table (employee_id text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin' then
    raise exception 'Administrator access required';
  end if;

  return query
    select p.employee_id, p.created_at
    from public.employee_registration_pending p
    order by p.created_at;
end;
$$;

create or replace function public.verify_employee_invitation(
  p_employee_id text,
  p_invitation_code text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  employee_record record;
begin
  select e.employee_id::text, e.full_name, e.job_title, e.team
    into employee_record
  from public.employees e
  join public.employee_invitations i on i.employee_id = e.employee_id::text
  where e.employee_id::text = p_employee_id
    and e.auth_user_id is null
    and i.expires_at > now()
    and i.invitation_hash = extensions.crypt(p_invitation_code, i.invitation_hash)
    and not exists (
      select 1
      from public.employee_registration_pending p
      where p.employee_id = e.employee_id::text
    );

  if not found then
    raise exception 'Invalid employee invitation';
  end if;

  return jsonb_build_object(
    'employee_id', employee_record.employee_id,
    'full_name', employee_record.full_name,
    'job_title', employee_record.job_title,
    'team', employee_record.team
  );
end;
$$;

create or replace function public.begin_employee_registration(
  p_employee_id text,
  p_user_id uuid,
  p_email text,
  p_invitation_code text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  invitation_hash_value text;
begin
  if not exists (
    select 1
    from auth.users u
    where u.id = p_user_id
      and u.email_confirmed_at is null
      and lower(u.email) = lower(trim(p_email))
  ) then
    raise exception 'Pending authentication account does not match the registration email';
  end if;

  perform 1
  from public.employees e
  where e.employee_id::text = p_employee_id
    and e.auth_user_id is null
  for update;

  if not found then
    raise exception 'Employee invitation is invalid or already claimed';
  end if;

  select i.invitation_hash
    into invitation_hash_value
  from public.employee_invitations i
  where i.employee_id = p_employee_id
    and i.expires_at > now()
    and i.invitation_hash = extensions.crypt(p_invitation_code, i.invitation_hash)
  for update;

  if not found or exists (
    select 1
    from public.employee_registration_pending p
    where p.employee_id = p_employee_id
  ) then
    raise exception 'Employee invitation is invalid, expired, or already in use';
  end if;

  insert into public.employee_registration_pending (
    employee_id, auth_user_id, email, invitation_hash
  )
  values (
    p_employee_id, p_user_id, lower(trim(p_email)), invitation_hash_value
  );
end;
$$;

create or replace function public.finalize_employee_registration(
  p_user_id uuid,
  p_email text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  pending_record record;
  confirmed_email text;
begin
  select lower(u.email)
    into confirmed_email
  from auth.users u
  where u.id = p_user_id
    and u.email_confirmed_at is not null;

  if not found or confirmed_email is distinct from lower(trim(p_email)) then
    raise exception 'The authenticated account email is not confirmed';
  end if;

  select p.employee_id, p.auth_user_id, p.email, p.invitation_hash, p.recovery_started_at
    into pending_record
  from public.employee_registration_pending p
  where p.auth_user_id = p_user_id
  for update;

  if not found then
    return false;
  end if;
  if pending_record.recovery_started_at is not null
    or pending_record.email is distinct from confirmed_email then
    raise exception 'Pending employee registration does not match the confirmed account';
  end if;

  perform 1
  from public.employees e
  where e.employee_id::text = pending_record.employee_id
    and e.auth_user_id is null
  for update;

  if not found or not exists (
    select 1
    from public.employee_invitations i
    where i.employee_id = pending_record.employee_id
      and i.invitation_hash = pending_record.invitation_hash
  ) then
    raise exception 'The employee invitation is no longer valid';
  end if;

  update public.employees e
  set auth_user_id = p_user_id
  where e.employee_id::text = pending_record.employee_id
    and e.auth_user_id is null;

  if not found then
    raise exception 'Employee record has already been claimed';
  end if;

  delete from public.employee_invitations i
  where i.employee_id = pending_record.employee_id;
  delete from public.employee_registration_pending p
  where p.auth_user_id = p_user_id;

  return true;
end;
$$;

create or replace function public.begin_employee_registration_recovery(
  p_employee_id text
)
returns table (auth_user_id uuid, email text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  pending_record record;
begin
  select p.auth_user_id, p.email, u.email_confirmed_at
    into pending_record
  from public.employee_registration_pending p
  join auth.users u on u.id = p.auth_user_id
  where p.employee_id = p_employee_id
  for update of p;

  if not found or pending_record.email_confirmed_at is not null then
    raise exception 'No unverified pending registration is available for recovery';
  end if;

  update public.employee_registration_pending p
  set recovery_started_at = now()
  where p.employee_id = p_employee_id;

  return query select pending_record.auth_user_id, pending_record.email;
end;
$$;

create or replace function public.abort_employee_registration_recovery(
  p_employee_id text,
  p_user_id uuid
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.employee_registration_pending p
  set recovery_started_at = null
  where p.employee_id = p_employee_id
    and p.auth_user_id = p_user_id
$$;

create or replace function public.complete_employee_registration_recovery(
  p_employee_id text,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from auth.users u
    where u.id = p_user_id
  ) then
    raise exception 'Pending authentication account has not been removed';
  end if;

  if exists (
    select 1
    from public.employees e
    where e.employee_id::text = p_employee_id
      and e.auth_user_id is not null
  ) then
    raise exception 'Employee record has already been claimed';
  end if;

  delete from public.employee_registration_pending p
  where p.employee_id = p_employee_id
    and p.auth_user_id = p_user_id
    and p.recovery_started_at is not null;

  if not found and exists (
    select 1
    from public.employee_registration_pending p
    where p.employee_id = p_employee_id
  ) then
    raise exception 'Pending registration recovery is no longer active';
  end if;

  delete from public.employee_invitations i
  where i.employee_id = p_employee_id;
end;
$$;

create or replace function public.issue_employee_invitation(
  p_employee_id text,
  p_invitation_code text,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  employee_auth_user_id uuid;
begin
  if length(p_invitation_code) < 32 or p_expires_at <= now()
    or p_expires_at > now() + interval '7 days' then
    raise exception 'Invalid invitation parameters';
  end if;

  select e.auth_user_id
    into employee_auth_user_id
  from public.employees e
  where e.employee_id::text = p_employee_id
  for update;

  if not found or employee_auth_user_id is not null or exists (
    select 1
    from public.employee_registration_pending p
    where p.employee_id = p_employee_id
  ) then
    raise exception 'Employee is already claimed, pending registration, or does not exist';
  end if;

  insert into public.employee_invitations (employee_id, invitation_hash, expires_at)
  values (
    p_employee_id,
    extensions.crypt(p_invitation_code, extensions.gen_salt('bf', 12)),
    p_expires_at
  )
  on conflict (employee_id) do update
    set invitation_hash = excluded.invitation_hash,
        expires_at = excluded.expires_at,
        created_at = now();
end;
$$;

revoke all on function public.current_employee_id() from public, anon;
revoke all on function public.admin_employee_account_links() from public, anon;
revoke all on function public.admin_pending_employee_registrations() from public, anon;
revoke all on function public.verify_employee_invitation(text, text) from public, anon, authenticated;
revoke all on function public.begin_employee_registration(text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.finalize_employee_registration(uuid, text) from public, anon, authenticated;
revoke all on function public.begin_employee_registration_recovery(text) from public, anon, authenticated;
revoke all on function public.abort_employee_registration_recovery(text, uuid) from public, anon, authenticated;
revoke all on function public.complete_employee_registration_recovery(text, uuid) from public, anon, authenticated;
revoke all on function public.issue_employee_invitation(text, text, timestamptz) from public, anon, authenticated;

grant execute on function public.current_employee_id() to authenticated;
grant execute on function public.admin_employee_account_links() to authenticated;
grant execute on function public.admin_pending_employee_registrations() to authenticated;
grant execute on function public.verify_employee_invitation(text, text) to service_role;
grant execute on function public.begin_employee_registration(text, uuid, text, text) to service_role;
grant execute on function public.finalize_employee_registration(uuid, text) to service_role;
grant execute on function public.begin_employee_registration_recovery(text) to service_role;
grant execute on function public.abort_employee_registration_recovery(text, uuid) to service_role;
grant execute on function public.complete_employee_registration_recovery(text, uuid) to service_role;
grant execute on function public.issue_employee_invitation(text, text, timestamptz) to service_role;
