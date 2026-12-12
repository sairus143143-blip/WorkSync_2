import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { AuthLayout } from '../components/auth/AuthLayout';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useToast } from '../contexts/ToastContext';
import type { EmployeePreview } from '../types/employees';
import { validateEmail } from '../utils/validation';

interface SignUpErrors {
  employeeId?: string;
  invitationCode?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
}

export function SignUp() {
  const { verifyEmployeeInvitation, registerEmployee, resendSignupConfirmation } = useAuth();
  const { settings } = useSettings();
  const { toast } = useToast();
  const [values, setValues] = useState({ employeeId: '', invitationCode: '', email: '', password: '', confirmPassword: '' });
  const [errors, setErrors] = useState<SignUpErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [preview, setPreview] = useState<EmployeePreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [accountCreated, setAccountCreated] = useState(false);

  const validate = (formValues = values): SignUpErrors => {
    const next: SignUpErrors = { email: validateEmail(formValues.email) };
    if (!formValues.employeeId.trim()) next.employeeId = 'Employee ID is required.';
    if (!formValues.invitationCode.trim()) next.invitationCode = 'Invitation code is required.';
    if (formValues.password.length < 8) next.password = 'Password must be at least 8 characters.';
    if (!formValues.confirmPassword) next.confirmPassword = 'Please confirm your password.';
    else if (formValues.password !== formValues.confirmPassword) next.confirmPassword = 'Passwords do not match.';
    return next;
  };

  const update = (field: keyof typeof values, value: string) => {
    const next = { ...values, [field]: value };
    setValues(next);
    setPreview(null);
    setErrorMessage(null);
    if (submitted) setErrors(validate(next));
  };

  const verify = async () => {
    if (!values.employeeId.trim() || !values.invitationCode.trim()) {
      setErrors((current) => ({
        ...current,
        employeeId: values.employeeId.trim() ? undefined : 'Employee ID is required.',
        invitationCode: values.invitationCode.trim() ? undefined : 'Invitation code is required.'
      }));
      return;
    }
    setPreviewLoading(true);
    setErrorMessage(null);
    try {
      setPreview(await verifyEmployeeInvitation(values.employeeId, values.invitationCode));
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to verify this employee invitation.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;
    if (!preview) {
      setErrorMessage('Verify your Employee ID and invitation code before creating the account.');
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    try {
      await registerEmployee(values.employeeId, values.invitationCode, values.email, values.password);
      setAccountCreated(true);
      try {
        await resendSignupConfirmation(values.email);
        setSent(true);
        toast({ title: 'Confirmation email sent', description: `Your registration for ${settings.systemName} is pending email confirmation.` });
      } catch (failure) {
        setErrorMessage(`Your registration is pending and your employee record is not yet claimed. The confirmation email could not be sent. ${failure instanceof Error ? failure.message : 'Try resending or contact an administrator.'}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to create the account.';
      setErrorMessage(message);
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      await resendSignupConfirmation(values.email);
      setSent(true);
      setErrorMessage(null);
    } catch (failure) {
      setErrorMessage(failure instanceof Error ? failure.message : 'Unable to send the verification email.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Create your employee account" description={`Join ${settings.systemName} to access your work and updates.`} bordered>
      {accountCreated ? (
        <div className="space-y-4">
          <Alert tone={sent ? 'success' : 'warning'} title={sent ? 'Verify your email to finish signing up.' : 'Registration is pending email confirmation.'}>
            {sent
              ? `A confirmation link has been sent to ${values.email}. Your employee record will be linked after the exact account email is confirmed.`
              : `The employee record is not claimed. A confirmation email could not be sent to ${values.email}; retry below or ask an administrator to recover this pending registration.`}
          </Alert>
          {errorMessage && <Alert tone="danger" title={errorMessage} />}
          <Button type="button" variant="secondary" className="w-full" loading={loading} onClick={() => void resend()}>
            Resend verification email
          </Button>
          <p className="text-center text-[13px] text-muted">
            After confirming, <Link to="/login" className="font-medium text-primary hover:text-primary-hover">sign in</Link>.
          </p>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {errorMessage && <Alert tone="danger" title={errorMessage} />}
          <Input
            label="Employee ID"
            autoComplete="off"
            value={values.employeeId}
            onChange={(event) => update('employeeId', event.target.value)}
            error={errors.employeeId}
          />
          <Input
            label="Administrator invitation code"
            type="password"
            autoComplete="off"
            value={values.invitationCode}
            onChange={(event) => update('invitationCode', event.target.value)}
            error={errors.invitationCode}
          />
          <Button type="button" variant="secondary" className="w-full" loading={previewLoading} onClick={() => void verify()}>
            {previewLoading ? 'Verifying…' : 'Verify employee record'}
          </Button>

          {preview && (
            <section className="space-y-2 rounded-xl border border-line bg-surface p-4" aria-label="Verified employee record">
              <p className="text-[13px] font-semibold text-ink">Verified employee record</p>
              <dl className="grid gap-2 text-[13px] sm:grid-cols-2">
                <div><dt className="text-muted">Name</dt><dd className="font-medium text-ink">{preview.fullName}</dd></div>
                <div><dt className="text-muted">Employee ID</dt><dd className="font-medium text-ink">{preview.employeeId}</dd></div>
                <div><dt className="text-muted">Job title</dt><dd className="font-medium text-ink">{preview.jobTitle || '—'}</dd></div>
                <div><dt className="text-muted">Team</dt><dd className="font-medium text-ink">{preview.team || '—'}</dd></div>
              </dl>
              <p className="text-xs text-muted">Name, job title, and team are managed by an administrator.</p>
            </section>
          )}

          <Input label="Work email" type="email" autoComplete="email" placeholder="name@company.com" value={values.email} onChange={(event) => update('email', event.target.value)} error={errors.email} />
          <Input label="Password" type="password" autoComplete="new-password" value={values.password} onChange={(event) => update('password', event.target.value)} error={errors.password} hint="Use at least 8 characters." />
          <Input label="Confirm password" type="password" autoComplete="new-password" value={values.confirmPassword} onChange={(event) => update('confirmPassword', event.target.value)} error={errors.confirmPassword} />
          <Button type="submit" className="h-10 w-full" loading={loading} disabled={!preview}>
            {loading ? 'Creating account…' : 'Create employee account'}
          </Button>
        </form>
      )}
      {!accountCreated && (
        <p className="mt-6 text-center text-[13px] text-muted">
          Already have an account?{' '}
          <Link to="/login" className="font-medium text-primary hover:text-primary-hover">Sign in</Link>
        </p>
      )}
    </AuthLayout>
  );
}
