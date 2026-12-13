import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../components/auth/AuthLayout';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';

export function ResetPassword() {
  const { isAuthenticated, loading: authLoading, updatePassword, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [complete, setComplete] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await updatePassword(password);
      setComplete(true);
      toast({ title: 'Password updated', description: 'Sign in with your new password.' });
      try {
        await logout();
      } catch (signOutFailure) {
        setError(`Your password was updated, but this session could not be ended: ${signOutFailure instanceof Error ? signOutFailure.message : 'sign out failed.'}`);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to update your password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Choose a new password" description="Set a new password for your WorkSync account." bordered>
      {complete ? (
        <Alert tone={error ? 'warning' : 'success'} title="Password updated">
          {error ?? <>You can now <Link to="/login" className="font-medium text-primary hover:text-primary-hover">sign in</Link> with your new password.</>}
        </Alert>
      ) : authLoading ? (
        <p className="text-sm text-muted" role="status">Checking your password reset session…</p>
      ) : !isAuthenticated ? (
        <div className="space-y-4">
          <Alert tone="danger" title="This password reset link is invalid or expired." />
          <Button className="w-full" onClick={() => navigate('/forgot-password')}>Request another reset link</Button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-5">
          {error && <Alert tone="danger" title={error} />}
          <Input label="New password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} hint="Use at least 8 characters." />
          <Input label="Confirm new password" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
          <Button type="submit" className="h-10 w-full" loading={loading}>{loading ? 'Updating…' : 'Update password'}</Button>
        </form>
      )}
    </AuthLayout>
  );
}
