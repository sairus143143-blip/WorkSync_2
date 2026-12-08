import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SearchXIcon, UserPlusIcon } from 'lucide-react';
import { DeactivateUserDialog } from '../components/users/DeactivateUserDialog';
import { UserDetailsModal } from '../components/users/UserDetailsModal';
import { UserFilters } from '../components/users/UserFilters';
import { UserSummary } from '../components/users/UserSummary';
import { UserTable } from '../components/users/UserTable';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { LoadingState } from '../components/ui/LoadingState';
import { PageHeader } from '../components/ui/PageHeader';
import { useToast } from '../contexts/ToastContext';
import { useUsers } from '../contexts/UsersContext';
import { useUserDirectory } from '../hooks/useUserDirectory';
import type { SystemUser } from '../types/users';
import { canModifyUser, displayName } from '../utils/users';

export function Users() {
  const { users, loading, error, refresh, setEmployeeStatus } = useUsers();
  const { toast } = useToast();
  const directory = useUserDirectory(users);
  const [viewing, setViewing] = useState<SystemUser | null>(null);
  const [deactivating, setDeactivating] = useState<SystemUser | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const toggleStatus = async (account: SystemUser) => {
    if (!canModifyUser(account)) return;
    if (account.status === 'active') {
      setDeactivating(account);
      return;
    }
    setSavingId(account.id);
    setActionError(null);
    try {
      await setEmployeeStatus(account.id, 'active');
      toast({ title: 'Employee account activated.', description: `${displayName(account)} can sign in again.` });
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Unable to activate this account.');
    } finally {
      setSavingId(null);
    }
  };

  const confirmDeactivate = async (account: SystemUser) => {
    setSavingId(account.id);
    setActionError(null);
    try {
      await setEmployeeStatus(account.id, 'inactive');
      setDeactivating(null);
      toast({ tone: 'info', title: 'Employee account deactivated.', description: `${displayName(account)} can no longer sign in.` });
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Unable to deactivate this account.');
    } finally {
      setSavingId(null);
    }
  };

  const addButton = (
    <Link to="/employees">
      <Button leftIcon={<UserPlusIcon className="h-4 w-4" />}>Add employee and invite</Button>
    </Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="User Management" description="Review Supabase Auth accounts and control employee sign-in access." actions={addButton} />
      {error && <Alert tone="danger" title="Unable to load user accounts">{error}<Button variant="secondary" size="sm" onClick={() => void refresh()}>Retry</Button></Alert>}
      {actionError && <Alert tone="danger" title="Account update failed">{actionError}</Alert>}
      <UserSummary users={users} />
      <Card bodyClassName="p-0">
        <UserFilters
          query={directory.query}
          onQueryChange={directory.setQuery}
          role={directory.role}
          onRoleChange={directory.setRole}
          status={directory.status}
          onStatusChange={directory.setStatus}
          hasFilters={directory.hasFilters}
          onClear={directory.clearFilters}
          resultCount={directory.visible.length}
        />
        {loading ? (
          <LoadingState variant="table" rows={6} columns={4} label="Loading accounts from Supabase…" />
        ) : directory.visible.length === 0 ? (
          <EmptyState
            icon={SearchXIcon}
            title={users.length ? 'No users found.' : 'No Auth accounts found.'}
            description={directory.hasFilters ? 'Try adjusting your search or filters.' : 'Employee accounts appear here after employees accept their invitations.'}
            action={directory.hasFilters ? <Button variant="secondary" onClick={directory.clearFilters}>Clear filters</Button> : addButton}
          />
        ) : (
          <UserTable
            users={directory.visible}
            sort={directory.sort}
            onSort={directory.toggleSort}
            onView={setViewing}
            onToggleStatus={(account) => { void toggleStatus(account); }}
          />
        )}
      </Card>
      <UserDetailsModal user={viewing} onClose={() => setViewing(null)} />
      <DeactivateUserDialog
        user={deactivating}
        onClose={() => { if (!savingId) setDeactivating(null); }}
        onConfirm={confirmDeactivate}
      />
    </div>
  );
}
