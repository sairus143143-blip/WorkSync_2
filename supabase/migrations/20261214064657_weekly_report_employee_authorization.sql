create or replace function public.submit_weekly_report(
  p_task_id text,
  p_period_start date,
  p_period_end date,
  p_summary text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  employee_role text;
  employee_id_value text;
  task_record record;
  employee_name_value text;
  final_date date;
  expected_period_end date;
  report_id_value text;
  report_status text;
begin
  employee_role := (select auth.jwt() -> 'app_metadata' ->> 'role');
  if employee_role = 'admin' then
    raise exception 'Employee access required';
  end if;

  employee_id_value := public.current_employee_id();
  if employee_id_value is null then
    raise exception 'No employee record is linked to this account';
  end if;
  if length(trim(coalesce(p_summary, ''))) < 10 then
    raise exception 'Report summary must contain at least 10 characters';
  end if;

  select t.id, t.task_code, t.title, t.assigned_employee_id, t.start_date, t.due_date,
         t.status, t.progress, t.completed_at
    into task_record
  from public.tasks t
  where t.id = p_task_id and t.assigned_employee_id = employee_id_value;
  if not found then
    raise exception 'Task is not assigned to this employee';
  end if;
  if p_period_start < task_record.start_date or p_period_start > task_record.due_date
    or mod(p_period_start - task_record.start_date, 7) <> 0 then
    raise exception 'Invalid reporting period start';
  end if;

  final_date := task_record.due_date;
  if task_record.status = 'completed' and task_record.completed_at is not null then
    final_date := least(final_date, task_record.completed_at::date);
  end if;
  expected_period_end := least(p_period_start + 6, final_date);
  if p_period_end <> expected_period_end then
    raise exception 'Invalid reporting period end';
  end if;

  select e.full_name into employee_name_value
  from public.employees e
  where e.employee_id::text = employee_id_value;

  select r.id, r.status into report_id_value, report_status
  from public.weekly_reports r
  where r.task_id = p_task_id
    and r.employee_id = employee_id_value
    and r.period_start = p_period_start
  for update;

  if found then
    if report_status <> 'needs_revision' then
      raise exception 'This reporting period has already been submitted';
    end if;
    update public.weekly_reports r set status = 'submitted' where r.id = report_id_value;
  else
    report_id_value := 'RPT-' || gen_random_uuid()::text;
    insert into public.weekly_reports (
      id, task_id, task_code, task_title, employee_id, employee_name,
      period_start, period_end, status
    ) values (
      report_id_value, task_record.id, task_record.task_code, task_record.title,
      employee_id_value, coalesce(employee_name_value, 'Employee'),
      p_period_start, p_period_end, 'submitted'
    );
  end if;

  insert into public.weekly_report_versions (
    id, report_id, summary, progress, task_status
  ) values (
    'VER-' || gen_random_uuid()::text, report_id_value, trim(p_summary),
    task_record.progress, task_record.status
  );

  return report_id_value;
end;
$$;

revoke all on function public.submit_weekly_report(text, date, date, text) from public, anon;
grant execute on function public.submit_weekly_report(text, date, date, text) to authenticated;
