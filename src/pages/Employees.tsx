import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { CloudOffIcon, PencilIcon, PlusIcon, SearchIcon, TicketCheckIcon } from 'lucide-react';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { LoadingState } from '../components/ui/LoadingState';
import { Modal } from '../components/ui/Modal';
import { PageHeader } from '../components/ui/PageHeader';
import { Table, type TableColumn, type TableSort } from '../components/ui/Table';
import { useAuth } from '../contexts/AuthContext';
import { useEmployees } from '../contexts/EmployeesContext';
import { useToast } from '../contexts/ToastContext';
import { useSimulatedLoad } from '../hooks/useSimulatedLoad';
import type { Employee } from '../types/employees';

interface EditValues {
  fullName: string;
  jobTitle: string;
  team: string;
}

export function Employees({ simulateLoadError = false }: { simulateLoadError?: boolean }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const {
    employees,
    pendingRegistrationIds,
    loading,
    error,
    refresh,
    createEmployee,
    updateEmployee,
    issueInvitation,
    recoverRegistration
  } = useEmployees();
  const { toast } = useToast();
  const { state: simulatedState, retry: retrySimulatedLoad } = useSimulatedLoad(simulateLoadError);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<TableSort>({ key: 'name', direction: 'asc' });
  const [editing, setEditing] = useState<Employee | null>(null);
  const [editValues, setEditValues] = useState<EditValues>({ fullName: '', jobTitle: '', team: '' });
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [invitationCode, setInvitationCode] = useState<string | null>(null);
  const [issuingId, setIssuingId] = useState<string | null>(null);
  const [recoveringId, setRecoveringId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createValues, setCreateValues] = useState({ employeeId: '', fullName: '', email: '', jobTitle: '', team: '' });
  const [createSaving, setCreateSaving] = useState(false);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = employees.filter((employee) =>
      `${employee.id} ${employee.fullName} ${employee.jobTitle ?? ''} ${employee.team ?? ''}`.toLowerCase().includes(needle)
    );
    const direction = sort.direction === 'asc' ? 1 : -1;
    const valueOf = (employee: Employee) => {
      switch (sort.key) {
        case 'id': return employee.id;
        case 'title': return employee.jobTitle ?? '';
        case 'team': return employee.team ?? '';
        default: return employee.fullName;
      }
    };
    return [...filtered].sort((a, b) => valueOf(a).localeCompare(valueOf(b)) * direction);
  }, [employees, query, sort]);

  const toggleSort = (key: string) => {
    setSort((current) => current.key === key
      ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
      : { key, direction: 'asc' });
  };

  const openEdit = (employee: Employee) => {
    setEditing(employee);
    setEditValues({
      fullName: employee.fullName,
      jobTitle: employee.jobTitle ?? '',
      team: employee.team ?? ''
    });
    setActionError(null);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing || !editValues.fullName.trim()) {
      setActionError('Employee name is required.');
      return;
    }
    setSaving(true);
    setActionError(null);
    try {
      await updateEmployee(editing.id, {
        fullName: editValues.fullName,
        jobTitle: editValues.jobTitle,
        team: editValues.team
      });
      setEditing(null);
      toast({ title: 'Employee record updated.' });
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Unable to update this employee record.');
    } finally {
      setSaving(false);
    }
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!createValues.employeeId.trim() || !createValues.fullName.trim()) {
      setActionError('Employee ID and full name are required.');
      return;
    }
    setCreateSaving(true);
    setActionError(null);
    try {
      await createEmployee({
        employeeId: createValues.employeeId,
        fullName: createValues.fullName,
        email: createValues.email || null,
        jobTitle: createValues.jobTitle || null,
        team: createValues.team || null
      });
      setCreateValues({ employeeId: '', fullName: '', email: '', jobTitle: '', team: '' });
      setCreating(false);
      toast({ title: 'Employee record created.', description: 'Issue an invitation when you are ready to activate the employee account.' });
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Unable to create the employee record.');
    } finally {
      setCreateSaving(false);
    }
  };

  const issue = async (employee: Employee) => {
    setIssuingId(employee.id);
    setActionError(null);
    try {
      setInvitationCode(await issueInvitation(employee.id));
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Unable to issue an invitation.');
    } finally {
      setIssuingId(null);
    }
  };

  const recover = async (employee: Employee) => {
    setRecoveringId(employee.id);
    setActionError(null);
    try {
      await recoverRegistration(employee.id);
      toast({ title: 'Pending registration recovered', description: 'The unverified account was removed. Issue a new invitation for this employee.' });
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Unable to recover this pending registration.');
    } finally {
      setRecoveringId(null);
    }
  };

  const columns: TableColumn<Employee>[] = [
    { key: 'id', header: 'Employee ID', sortKey: 'id', render: (employee) => <span className="font-medium tabular-nums">{employee.id}</span> },
    { key: 'name', header: 'Employee', sortKey: 'name', render: (employee) => <span className="font-medium">{employee.fullName}</span> },
    { key: 'title', header: 'Job title', sortKey: 'title', render: (employee) => employee.jobTitle || '—' },
    { key: 'team', header: 'Team', sortKey: 'team', render: (employee) => employee.team || '—' },
    ...(isAdmin ? [{
      key: 'actions',
      header: 'Actions',
      align: 'right' as const,
      render: (employee: Employee) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="sm" onClick={() => openEdit(employee)} leftIcon={<PencilIcon className="h-4 w-4" />}>
            Edit
          </Button>
          {pendingRegistrationIds.includes(employee.id) ? (
            <Button
              variant="secondary"
              size="sm"
              loading={recoveringId === employee.id}
              disabled={Boolean(recoveringId)}
              onClick={() => void recover(employee)}
            >
              Recover signup
            </Button>
          ) : !employee.userId && (
            <Button
              variant="secondary"
              size="sm"
              loading={issuingId === employee.id}
              disabled={Boolean(issuingId)}
              onClick={() => void issue(employee)}
              leftIcon={<TicketCheckIcon className="h-4 w-4" />}
            >
              Issue invitation
            </Button>
          )}
        </div>
      )
    }] : [])
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={isAdmin ? 'Employee Management' : 'Employee Directory'}
        description={isAdmin
          ? 'Manage employee records and administrator-issued account invitations.'
          : 'Browse employee names, job titles, and teams.'}
        actions={isAdmin && <Button onClick={() => { setCreating(true); setActionError(null); }} leftIcon={<PlusIcon className="h-4 w-4" />}>Add employee</Button>}
      />

      {actionError && <Alert tone="danger" title={actionError} />}
      {isAdmin && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="p-5">
            <p className="text-sm text-muted">Employee records</p>
            <p className="mt-1 text-2xl font-semibold text-ink">{loading ? '—' : employees.length}</p>
          </Card>
          <Card className="p-5">
            <p className="text-sm text-muted">Unclaimed employee records</p>
            <p className="mt-1 text-2xl font-semibold text-ink">{loading ? '—' : employees.filter((employee) => !employee.userId).length}</p>
          </Card>
        </div>
      )}

      <Card bodyClassName="p-0">
        {loading || simulatedState === 'loading' ? (
          <LoadingState variant="table" rows={6} columns={5} label="Loading employees from Supabase…" />
          ) : simulatedState === 'error' || error ? (
          <EmptyState
            icon={CloudOffIcon}
            title="Unable to load employee records."
              description={error ?? 'A test load error was simulated.'}
              action={<Button onClick={() => { retrySimulatedLoad(); void refresh(); }}>Try again</Button>}
            className="py-16"
          />
        ) : employees.length === 0 ? (
          <EmptyState
            icon={SearchIcon}
            title="No employee records found."
            description="The employees table is empty or no records are visible to this account."
            className="py-16"
          />
        ) : (
          <>
            <div className="p-4">
              <Input label="Search employees" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by ID, name, job title, or team" />
            </div>
            {visible.length === 0 ? (
              <EmptyState icon={SearchIcon} title="No employees match your search." description="Try another search term." className="py-12" />
            ) : (
              <Table
                caption="Employees"
                columns={columns}
                rows={visible}
                getRowKey={(employee) => employee.id}
                sort={sort}
                onSort={toggleSort}
              />
            )}
          </>
        )}
      </Card>

      {isAdmin && <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit employee record"
        description="Only an authorized administrator can update an employee name, job title, or team."
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>Cancel</Button>
            <Button type="submit" form="employee-record-form" loading={saving}>Save changes</Button>
          </>
        }
      >
        <form id="employee-record-form" onSubmit={(event) => void save(event)} className="space-y-4">
          {actionError && <Alert tone="danger" title={actionError} />}
          <Input label="Employee ID" value={editing?.id ?? ''} readOnly />
          <Input label="Full name" value={editValues.fullName} onChange={(event) => setEditValues((current) => ({ ...current, fullName: event.target.value }))} required />
          <Input label="Job title" value={editValues.jobTitle} onChange={(event) => setEditValues((current) => ({ ...current, jobTitle: event.target.value }))} />
          <Input label="Team" value={editValues.team} onChange={(event) => setEditValues((current) => ({ ...current, team: event.target.value }))} />
        </form>
      </Modal>}

      {isAdmin && <Modal
        open={creating}
        onClose={() => { if (!createSaving) setCreating(false); }}
        title="Add employee record"
        description="Create the employee record in Supabase first, then issue a one-time invitation to link their account."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreating(false)} disabled={createSaving}>Cancel</Button>
            <Button type="submit" form="create-employee-form" loading={createSaving}>Create record</Button>
          </>
        }
      >
        <form id="create-employee-form" onSubmit={(event) => void create(event)} className="space-y-4">
          {actionError && <Alert tone="danger" title={actionError} />}
          <Input label="Employee ID" value={createValues.employeeId} onChange={(event) => setCreateValues((current) => ({ ...current, employeeId: event.target.value }))} required />
          <Input label="Full name" value={createValues.fullName} onChange={(event) => setCreateValues((current) => ({ ...current, fullName: event.target.value }))} required />
          <Input label="Email" type="email" value={createValues.email} onChange={(event) => setCreateValues((current) => ({ ...current, email: event.target.value }))} />
          <Input label="Job title" value={createValues.jobTitle} onChange={(event) => setCreateValues((current) => ({ ...current, jobTitle: event.target.value }))} />
          <Input label="Team" value={createValues.team} onChange={(event) => setCreateValues((current) => ({ ...current, team: event.target.value }))} />
        </form>
      </Modal>}

      {isAdmin && <Modal
        open={Boolean(invitationCode)}
        onClose={() => setInvitationCode(null)}
        title="Employee invitation code"
        description="This code is shown only once. Share it securely with the employee and ask them to keep it private."
        footer={<Button onClick={() => setInvitationCode(null)}>Done</Button>}
      >
        {invitationCode && (
          <div className="space-y-3">
            <p className="break-all rounded-lg border border-line bg-bg p-3 font-mono text-sm text-ink">{invitationCode}</p>
            <p className="text-xs text-muted">The invitation expires in 24 hours and cannot be reused after the employee claims their record.</p>
          </div>
        )}
      </Modal>}
    </div>
  );
}
