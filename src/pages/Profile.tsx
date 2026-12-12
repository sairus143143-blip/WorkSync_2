import { useRef, useState, type ChangeEvent } from 'react';
import { ImagePlusIcon } from 'lucide-react';
import { Alert } from '../components/ui/Alert';
import { Avatar } from '../components/ui/Avatar';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useEmployees } from '../contexts/EmployeesContext';
import { useToast } from '../contexts/ToastContext';
import { roleLabels } from '../utils/users';

export function Profile() {
  const { user, account, updateAvatar, removeAvatar } = useAuth();
  const { employees, loading, error } = useEmployees();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(user?.avatarUrl);
  const employee = employees.find((record) => record.userId === user?.id);

  const onAvatarChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const nextAvatarUrl = await updateAvatar(file);
      setAvatarUrl(nextAvatarUrl);
      toast({ title: 'Profile photo updated', description: 'Your new profile photo is now saved.' });
    } catch (failure) {
      toast({
        tone: 'error',
        title: 'Unable to update profile photo',
        description: failure instanceof Error ? failure.message : 'Please try another image.'
      });
    } finally {
      setUploading(false);
    }
  };

  const onRemoveAvatar = async () => {
    setUploading(true);
    try {
      await removeAvatar();
      setAvatarUrl(undefined);
      toast({ title: 'Profile photo removed', description: 'Your initials are now shown instead.' });
    } catch (failure) {
      toast({
        tone: 'error',
        title: 'Unable to remove profile photo',
        description: failure instanceof Error ? failure.message : 'Please try again.'
      });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Profile" description="Review your WorkSync account and employee details." />
      {error && <Alert tone="danger" title="Unable to load employee details.">{error}</Alert>}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-4 border-b border-line pb-5">
          <Avatar name={user?.name ?? 'WorkSync user'} src={avatarUrl} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-lg font-semibold text-ink">{user?.name ?? 'WorkSync user'}</h2>
            <p className="truncate text-sm text-muted">{user?.email}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<ImagePlusIcon className="h-4 w-4" />}
                loading={uploading}
                onClick={() => fileInputRef.current?.click()}>
                {avatarUrl ? 'Change photo' : 'Upload photo'}
              </Button>
              {avatarUrl && (
                <Button variant="ghost" size="sm" disabled={uploading} onClick={onRemoveAvatar}>
                  Remove
                </Button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="sr-only"
                onChange={onAvatarChange}
              />
            </div>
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
