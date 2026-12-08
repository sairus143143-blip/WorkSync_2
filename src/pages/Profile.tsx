import { Alert } from '../components/ui/Alert';
import { Avatar } from '../components/ui/Avatar';
import { Badge } from '../components/ui/Badge';
import { Card } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useEmployees } from '../contexts/EmployeesContext';
import { roleLabels } from '../utils/users';

export function Profile() {
  const { user, account } = useAuth();
  const { employees, loading, error } = useEmployees();
  const employee = employees.find((record) => record.userId === user?.id);

  return (
    <div className="space-y-6">
      <PageHeader title="Profile" description="Review your WorkSync account and employee details." />
      {error && <Alert tone="danger" title="Unable to load employee details.">{error}</Alert>}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-4 border-b border-line pb-5">
          <Avatar name={user?.name ?? 'WorkSync user'} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold text-ink">{user?.name ?? 'WorkSync user'}</h2>
            <p className="truncate text-sm text-muted">{user?.email}</p>
          </div>
          {account && <Badge tone="primary">{roleLabels[account.role]}</Badge>}
        </div>
        <div className="space-y-5 pt-5">
          {loading ? (
            <p className="text-sm text-muted" role="status">Loading employee details…</p>
          ) : employee ? (
            <>
              <h3 className="text-sm font-semibold text-ink">Employee details</h3>
              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                <div><dt className="text-muted">Employee ID</dt><dd className="mt-1 font-medium text-ink">{employee.id}</dd></div>
                <div><dt className="text-muted">Full name</dt><dd className="mt-1 font-medium text-ink">{employee.fullName}</dd></div>
                <div><dt className="text-muted">Job title</dt><dd className="mt-1 font-medium text-ink">{employee.jobTitle || '—'}</dd></div>
                <div><dt className="text-muted">Team</dt><dd className="mt-1 font-medium text-ink">{employee.team || '—'}</dd></div>
              </dl>
              <p className="border-t border-line pt-4 text-xs text-muted">
                Employee name, job title, and team are managed by an authorized administrator.
              </p>
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                {account?.role === 'admin'
                  ? 'Administrator account details are managed in Supabase.'
                  : 'No employee record is linked to this account.'}
              </p>
              {account && (
                <dl className="grid gap-4 text-sm sm:grid-cols-2">
                  <div><dt className="text-muted">Role</dt><dd className="mt-1 font-medium text-ink">{roleLabels[account.role]}</dd></div>
                  <div><dt className="text-muted">Account status</dt><dd className="mt-1 font-medium text-ink">Active</dd></div>
                </dl>
              )}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
