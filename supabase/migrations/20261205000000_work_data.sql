create or replace function public.is_current_employee(p_employee_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.employees e
    where e.employee_id::text = p_employee_id
      and e.auth_user_id = (select auth.uid())
  )
$$;

revoke all on function public.is_current_employee(text) from public, anon;
grant execute on function public.is_current_employee(text) to authenticated;

create table if not exists public.positions (
  id text primary key,
  name text not null,
  code text not null unique,
  description text not null default '',
  status text not null check (status in ('active', 'inactive'))
);

create table if not exists public.projects (
  id text primary key,
  name text not null,
  code text not null unique,
  description text not null default '',
  start_date date not null,
  deadline date not null,
  status text not null check (status in ('planning', 'active', 'on_hold', 'completed', 'cancelled')),
  progress integer not null check (progress between 0 and 100),
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.project_members (
  id text primary key,
  project_id text not null references public.projects(id),
  employee_id text not null,
  assigned_at timestamptz not null default now(),
  status text not null check (status in ('active', 'removed')),
  unique (project_id, employee_id)
);

create table if not exists public.project_activities (
  id text primary key,
  project_id text not null references public.projects(id),
  action text not null check (action in ('project_created', 'project_updated', 'status_changed', 'progress_updated', 'member_added', 'member_removed')),
  description text not null,
  performed_by text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id text primary key,
  task_code text not null unique,
  project_id text not null references public.projects(id),
  title text not null,
  description text not null default '',
  assigned_employee_id text not null,
  created_by_user_id text not null,
  start_date date not null,
  due_date date not null,
  priority text not null check (priority in ('low', 'medium', 'high', 'critical')),
  status text not null check (status in ('todo', 'in_progress', 'in_review', 'completed', 'blocked')),
  progress integer not null check (progress between 0 and 100),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.task_activities (
  id text primary key,
  task_id text not null references public.tasks(id),
  type text not null check (type in ('created', 'assigned', 'reassigned', 'status_changed', 'priority_changed', 'progress_updated', 'deadline_updated')),
  description text not null,
  created_by_user_id text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.attendance_records (
  id text primary key,
  employee_id text not null,
  date date not null,
  check_in time,
  check_out time,
  status text not null check (status in ('present', 'late', 'absent', 'on_leave', 'half_day', 'incomplete')),
  notes text not null default '',
  unique (employee_id, date)
);

create table if not exists public.notifications (
  id text primary key,
  title text not null,
  message text not null,
  created_at timestamptz not null default now(),
  type text not null check (type in ('attendance', 'task', 'project', 'system')),
  recipient_id text not null,
  read boolean not null default false,
  related_entity_id text,
  destination text,
  dismissed boolean not null default false
);

create table if not exists public.weekly_reports (
  id text primary key,
  task_id text not null references public.tasks(id),
  task_code text not null,
  task_title text not null,
  employee_id text not null,
  employee_name text not null,
  period_start date not null,
  period_end date not null,
  status text not null check (status in ('submitted', 'reviewed', 'needs_revision')),
  unique (task_id, employee_id, period_start)
);

create table if not exists public.weekly_report_versions (
  id text primary key,
  report_id text not null references public.weekly_reports(id),
  summary text not null,
  progress integer not null check (progress between 0 and 100),
  task_status text not null check (task_status in ('todo', 'in_progress', 'in_review', 'completed', 'blocked')),
  submitted_at timestamptz not null default now()
);

create table if not exists public.weekly_report_reviews (
  id text primary key,
  report_id text not null references public.weekly_reports(id),
  version_id text not null references public.weekly_report_versions(id),
  action text not null check (action in ('reviewed', 'revision_requested')),
  feedback text not null default '',
  reviewer_user_id text not null,
  reviewer_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id text primary key,
  actor_id text not null,
  actor_name text not null,
  actor_role text not null check (actor_role in ('admin', 'employee')),
  action text not null,
  module text not null,
  description text not null,
  related_record text,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.work_sync_settings (
  id text primary key check (id = 'global'),
  settings jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.positions enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.project_activities enable row level security;
alter table public.tasks enable row level security;
alter table public.task_activities enable row level security;
alter table public.attendance_records enable row level security;
alter table public.notifications enable row level security;
alter table public.weekly_reports enable row level security;
alter table public.weekly_report_versions enable row level security;
alter table public.weekly_report_reviews enable row level security;
alter table public.activity_logs enable row level security;
alter table public.work_sync_settings enable row level security;

grant select, insert, update on public.positions, public.projects, public.project_members,
  public.tasks, public.attendance_records, public.notifications, public.weekly_reports,
  public.weekly_report_versions, public.weekly_report_reviews, public.work_sync_settings
  to authenticated;
grant select, insert on public.project_activities, public.task_activities, public.activity_logs
  to authenticated;

create policy positions_read_authenticated on public.positions
  for select to authenticated using (true);
create policy positions_admin_write on public.positions for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy projects_read_member_or_admin on public.projects
  for select to authenticated using (
    (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or exists (
      select 1 from public.project_members pm
      where pm.project_id = projects.id and pm.status = 'active'
        and public.is_current_employee(pm.employee_id)
    )
  );
create policy projects_admin_write on public.projects for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy project_members_read_member_or_admin on public.project_members
  for select to authenticated using (
    (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or public.is_current_employee(project_members.employee_id)
  );
create policy project_members_admin_write on public.project_members for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy project_activities_read_member_or_admin on public.project_activities
  for select to authenticated using (
    (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or exists (
      select 1 from public.project_members pm
      where pm.project_id = project_activities.project_id and pm.status = 'active'
        and public.is_current_employee(pm.employee_id)
    )
  );
create policy project_activities_admin_insert on public.project_activities
  for insert to authenticated with check (
    (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy tasks_read_assigned_or_admin on public.tasks
  for select to authenticated using (
    (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or public.is_current_employee(tasks.assigned_employee_id)
  );
create policy tasks_admin_write on public.tasks for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
create policy tasks_assignee_update on public.tasks for update to authenticated
  using (public.is_current_employee(tasks.assigned_employee_id))
  with check (public.is_current_employee(tasks.assigned_employee_id));

create policy task_activities_read_parent_task on public.task_activities
  for select to authenticated using (
    exists (select 1 from public.tasks t where t.id = task_activities.task_id)
  );
create policy task_activities_insert_parent_task on public.task_activities
  for insert to authenticated with check (
    created_by_user_id = (select auth.uid())::text
    and exists (select 1 from public.tasks t where t.id = task_activities.task_id)
  );

create policy attendance_admin_all on public.attendance_records for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
create policy attendance_employee_read_own on public.attendance_records
  for select to authenticated using (
    public.is_current_employee(attendance_records.employee_id)
  );

create policy notifications_recipient_read on public.notifications for select to authenticated
  using (
    recipient_id = (select auth.uid())::text
    or (recipient_id = 'admin' and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  );
create policy notifications_recipient_update on public.notifications for update to authenticated
  using (
    recipient_id = (select auth.uid())::text
    or (recipient_id = 'admin' and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  )
  with check (
    recipient_id = (select auth.uid())::text
    or (recipient_id = 'admin' and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  );
create policy notifications_authenticated_insert on public.notifications for insert to authenticated
  with check (
    recipient_id = (select auth.uid())::text
    or (recipient_id = 'admin' and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'employee')
    or (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy weekly_reports_read_owner_or_admin on public.weekly_reports
  for select to authenticated using (
    (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or public.is_current_employee(weekly_reports.employee_id)
  );
create policy weekly_reports_insert_owner on public.weekly_reports for insert to authenticated
  with check (public.is_current_employee(weekly_reports.employee_id));
create policy weekly_reports_admin_update on public.weekly_reports for update to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create policy weekly_report_versions_read_parent on public.weekly_report_versions
  for select to authenticated using (
    exists (select 1 from public.weekly_reports r where r.id = weekly_report_versions.report_id)
  );
create policy weekly_report_versions_insert_owner on public.weekly_report_versions
  for insert to authenticated with check (
    exists (
      select 1 from public.weekly_reports r
      where r.id = weekly_report_versions.report_id
        and public.is_current_employee(r.employee_id)
    )
  );

create policy weekly_report_reviews_read_parent on public.weekly_report_reviews
  for select to authenticated using (
    exists (select 1 from public.weekly_reports r where r.id = weekly_report_reviews.report_id)
  );
create policy weekly_report_reviews_admin_insert on public.weekly_report_reviews
  for insert to authenticated with check (
    (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy activity_logs_admin_read on public.activity_logs for select to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
create policy activity_logs_authenticated_insert on public.activity_logs for insert to authenticated
  with check (actor_id = (select auth.uid())::text);

create policy work_sync_settings_authenticated_read on public.work_sync_settings
  for select to authenticated using (true);
create policy work_sync_settings_admin_write on public.work_sync_settings for all to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create or replace function public.guard_assigned_task_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'admin'
    and row(new.id, new.task_code, new.project_id, new.title, new.description,
      new.assigned_employee_id, new.created_by_user_id, new.start_date,
      new.due_date, new.priority, new.created_at)
      is distinct from
      row(old.id, old.task_code, old.project_id, old.title, old.description,
      old.assigned_employee_id, old.created_by_user_id, old.start_date,
      old.due_date, old.priority, old.created_at) then
    raise exception 'Employees may only update task status and progress';
  end if;
  return new;
end;
$$;

create trigger tasks_guard_employee_updates
  before update on public.tasks
  for each row execute function public.guard_assigned_task_update();
