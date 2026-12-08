# WorkSync

React + TypeScript + Vite frontend.

## Getting Started

1. Run `npm install`
2. Run `npm run dev`

## Supabase Integration

The browser uses the existing Supabase client in `src/lib/supabase.ts`. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the Supabase project URL and public anon/publishable key. Never put a service-role key in the Vite environment.

The employee onboarding backend and the operational data schema use the SQL migrations under `supabase/migrations/`. The operational migration creates the Positions, Projects, Tasks, Attendance, Notifications, Weekly Reports, Activity Logs, and settings tables with role-based RLS policies. It depends on the existing `employees` table and the employee-auth migration. Review both migrations against your current schema and policies before applying; `db push` applies all pending migrations.

Link the Supabase CLI to your project, then deploy:

```sh
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push
npx supabase functions deploy verify-employee-invitation
npx supabase functions deploy register-employee
npx supabase functions deploy finalize-employee-registration
npx supabase functions deploy recover-employee-registration
npx supabase functions deploy issue-employee-invitation
```

Confirm the Edge Functions have the platform-provided `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` secrets. The service-role key is used only inside Edge Functions.

Create the initial administrator in Supabase Auth, then set the trusted role on that account from the Supabase SQL Editor (replace the address):

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
where email = 'admin@example.com';
```

Sign out and back in after setting the role so the JWT includes the updated `app_metadata`. Do not assign roles through user metadata or the browser.

An administrator issues a one-time invitation from Employee Management and shares the returned code securely with that employee. Codes expire after 24 hours. An employee record remains unclaimed until Supabase confirms the email address and the authenticated account exactly matches the pending employee registration. If confirmation email delivery fails, the employee can retry sending it; an administrator can recover an unverified pending signup, then issue a new invitation. Recovery never removes a confirmed account. Configure Supabase Auth email confirmation and the project's redirect URL allow-list to include the WorkSync origin and `/reset-password`. Signup confirmation and password reset emails require working Supabase email delivery.

The employee-auth migration adds only an auth-user link to the existing `employees` table and separate private invitation/pending-registration tables; it does not create another employee table. It replaces all existing `employees` RLS policies and table grants to enforce the directory and administrator-only update rules. The `employee_directory` view uses `security_invoker` and exposes only employee ID, name, job title, and team to authenticated users; its base-table privileges are limited to those columns. Review any existing custom policies before applying the migration.

## Employee Workflow

Employees claim an existing employee record using an administrator-issued invitation. Name, job title, and team are read from Supabase; only an authorized administrator can update them. Admin task management is separate from employee-owned task updates.

Weekly progress periods are inclusive seven-day windows anchored to each task's start date, clipped at the due date or an explicit early completion date. Submissions retain immutable progress/status snapshots and append-only revision and review history. Admin weekly review is separate from the existing analytics Reports page.

Positions, projects, project memberships and activity, tasks and task activity, attendance, and system settings use Supabase. Notifications, weekly reports and their review history, activity logs, and user-account administration still need frontend integration. Applying the schema migration does not import the prototype fixtures or local browser data. Existing employee IDs must match the IDs in Supabase `employees`; import or map them before expecting project memberships, task assignments, attendance, or reports to resolve correctly.

Run `npm run build` to create a production bundle and `npm run lint` for ESLint checks.
